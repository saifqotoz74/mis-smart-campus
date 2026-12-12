import 'package:flutter/foundation.dart' show ValueNotifier;
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

const baseUrl = String.fromEnvironment('MIS_BASE', defaultValue: 'https://mis-smart-campus.vercel.app');

class ApiError implements Exception {
  final String message;
  final int status;
  ApiError(this.message, this.status);
  @override
  String toString() => message;
}

/// One client for the same /api/v1 the web apps use.
class Api {
  /// True after a request failed to reach the server, false after the next one works.
  static final ValueNotifier<bool> offline = ValueNotifier<bool>(false);
  Api({http.Client? client}) : _http = client ?? http.Client();
  final http.Client _http;
  String? token;
  Map<String, dynamic>? user;

  /// The permission list GET /me reports for this user. The menu is built from it,
  /// so a role whose permissions change on the server sees the change without an app update.
  List<String> perms = const [];
  void Function()? onSignedOut;

  /// Set by push: runs before sign-out so this phone stops getting the next alerts.
  Future<void> Function()? beforeLogout;

  Future<void> load() async {
    final p = await SharedPreferences.getInstance();
    token = p.getString('token');
    final u = p.getString('user');
    user = u == null ? null : jsonDecode(u) as Map<String, dynamic>;
    final pm = p.getString('perms');
    perms = pm == null ? const [] : (jsonDecode(pm) as List).map((e) => '$e').toList();
  }

  /// Reads the permissions the server gives this role. Keeps the last known list when the call fails.
  Future<void> loadPerms() async {
    try {
      final j = await call('GET', '/me');
      final list = j is Map ? j['perms'] : null;
      if (list is List) {
        perms = list.map((e) => '$e').toList();
        final p = await SharedPreferences.getInstance();
        await p.setString('perms', jsonEncode(perms));
      }
    } catch (_) {}
  }

  Future<void> _save() async {
    final p = await SharedPreferences.getInstance();
    if (token == null) {
      await p.remove('token');
      await p.remove('user');
      await p.remove('perms');
    } else {
      await p.setString('token', token!);
      await p.setString('user', jsonEncode(user));
    }
  }

  /// [token] is for a surface that signs in on its own, such as a bus driver: that token is used
  /// for this call only and the school session stays as it is.
  Future<dynamic> call(String method, String path, {Map<String, dynamic>? body, String? token}) async {
    final req = http.Request(method, Uri.parse('$baseUrl/api/v1$path'));
    req.headers['content-type'] = 'application/json';
    final auth = token ?? this.token;
    if (auth != null) req.headers['authorization'] = 'Bearer $auth';
    if (body != null) req.body = jsonEncode(body);
    final http.Response res;
    try {
      res = await http.Response.fromStream(await _http.send(req));
    } catch (e) {
      offline.value = true;
      rethrow;
    }
    offline.value = false;
    dynamic j;
    try {
      j = jsonDecode(utf8.decode(res.bodyBytes));
    } catch (_) {
      j = {};
    }
    if (res.statusCode == 401 && auth != null && !path.startsWith('/login') && !path.startsWith('/driver/')) {
      // The [token] parameter shadows the field, so the session token has to be cleared by name or
      // a 401 left the app holding a dead token.
      this.token = null;
      user = null;
      // The next person on this phone must not see the last one's buttons while their own list loads.
      perms = const [];
      await _save();
      onSignedOut?.call();
      throw ApiError('Session ended. Please sign in again.', 401);
    }
    if (res.statusCode >= 400) throw ApiError((j is Map ? j['error'] : null)?.toString() ?? 'Request failed (${res.statusCode})', res.statusCode);
    // A CSV document arrives as text/csv, so it does not parse as JSON and the body was dropped:
    // every export and every report card reached the screen as an empty map and said there was
    // nothing to export. Hand it over as the csv field the export screens read.
    if ('${res.headers['content-type'] ?? ''}'.contains('text/csv')) {
      // utf8.decode drops the byte-order mark the server writes so Excel reads Arabic, so put it back.
      final body = utf8.decode(res.bodyBytes);
      return {'csv': body.startsWith('\ufeff') ? body : '\ufeff' + body};
    }
    return j;
  }

  Future<void> login(String username, String password, {String? code}) async {
    final j = await call('POST', '/login', body: {'username': username, 'password': password, if (code != null && code.isNotEmpty) 'code': code});
    token = j['token'];
    user = Map<String, dynamic>.from(j['user']);
    await _save();
  }

  Future<void> logout() async {
    try {
      await beforeLogout?.call();
    } catch (_) {}
    beforeLogout = null;
    try {
      await call('POST', '/logout', body: {});
    } catch (_) {}
    token = null;
    user = null;
    perms = const [];
    await _save();
  }

  /// Swap the token for a fresh one when under 3 hours are left (server stops this 7 days after sign-in).
  Future<void> refreshIfNeeded() async {
    final t = token;
    if (t == null) return;
    final exp = tokenExpiry(t);
    if (exp == null || exp.difference(DateTime.now()).inHours >= 3) return;
    try {
      final j = await call('POST', '/session/refresh', body: {});
      token = j['token'];
      user = Map<String, dynamic>.from(j['user']);
      await _save();
    } catch (_) {}
  }
}

DateTime? tokenExpiry(String token) {
  try {
    final body = token.split('.')[0];
    final j = jsonDecode(utf8.decode(base64Url.decode(base64Url.normalize(body)))) as Map<String, dynamic>;
    return DateTime.fromMillisecondsSinceEpoch((j['exp'] as num).toInt());
  } catch (_) {
    return null;
  }
}
