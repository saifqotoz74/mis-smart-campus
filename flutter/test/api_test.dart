import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/nav.dart';
import 'package:shared_preferences/shared_preferences.dart';

String tok(int exp) => '${base64Url.encode(utf8.encode(jsonEncode({'exp': exp}))).replaceAll('=', '')}.sig';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  test('menus match roles', () {
    expect(destsFor('parent').map((d) => d.route), ['portal', 'chat', 'lms', 'account']);
    expect(destsFor('teacher').any((d) => d.route == 'teacher'), true);
    expect(destsFor('student').any((d) => d.route == 'students'), false);
  });
  test('token expiry is read', () {
    final exp = DateTime.now().add(const Duration(hours: 5)).millisecondsSinceEpoch;
    expect(tokenExpiry(tok(exp))!.millisecondsSinceEpoch, exp);
    expect(tokenExpiry('garbage'), null);
  });
  test('login stores token, errors carry the server message, 401 signs out', () async {
    final api = Api(client: MockClient((r) async {
      if (r.url.path.endsWith('/login')) {
        final b = jsonDecode(r.body);
        return b['password'] == 'good' ? http.Response(jsonEncode({'token': 't1', 'user': {'role': 'teacher', 'name': 'T'}}), 200) : http.Response(jsonEncode({'error': 'Wrong username or password'}), 401);
      }
      return http.Response(jsonEncode({'error': 'Session ended'}), 401);
    }));
    await expectLater(api.login('a', 'bad'), throwsA(predicate((e) => e is ApiError && e.message == 'Wrong username or password')));
    await api.login('a', 'good');
    expect(api.token, 't1');
    var out = false;
    api.onSignedOut = () => out = true;
    await expectLater(api.call('GET', '/students'), throwsA(isA<ApiError>()));
    expect(api.token, null);
    expect(out, true);
  });
  test('logout runs the push hook once, before the token is cleared', () async {
    final calls = <String>[];
    late Api api;
    api = Api(client: MockClient((r) async {
      calls.add('${r.url.path}:${api.token}');
      return http.Response('{}', 200);
    }));
    api.token = 't9';
    api.beforeLogout = () async => calls.add('hook:${api.token}');
    await api.logout();
    expect(calls.first, 'hook:t9');
    expect(api.token, null);
    expect(api.beforeLogout, null);
  });
}
