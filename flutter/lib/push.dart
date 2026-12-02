import 'dart:async';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart' show kIsWeb, defaultTargetPlatform, TargetPlatform, debugPrint;
import 'package:flutter/material.dart';
import 'api.dart';
import 'i18n.dart';
import 'screens/notifications.dart';

/// Public client config for the Firebase project "mis-smart-campus" (it ships inside every APK; it is not a secret).
const _options = FirebaseOptions(
  apiKey: 'AIzaSyDm_gGoPFlsjecutZIxPWrX0Y_PTBigx30',
  appId: '1:544872697219:android:f81a546ec3522cd501bab6',
  messagingSenderId: '544872697219',
  projectId: 'mis-smart-campus',
);

/// Runs in its own isolate when a push arrives with the app closed. The system tray shows the notice itself.
@pragma('vm:entry-point')
Future<void> misBackgroundMessage(RemoteMessage message) async {}

/// Push notifications (Firebase Cloud Messaging). Android only: the web preview skips all of this.
/// The server writes every notification to the bell list first; the push is the same notice, delivered sooner.
class Push with WidgetsBindingObserver {
  Push._();
  static final Push i = Push._();

  final navigatorKey = GlobalKey<NavigatorState>();
  final messengerKey = GlobalKey<ScaffoldMessengerState>();
  Api? _api;
  String? _token;
  bool _ready = false;
  bool _observing = false;
  DateTime _lastRegister = DateTime.fromMillisecondsSinceEpoch(0);
  final List<StreamSubscription<dynamic>> _subs = [];

  /// Called once from main(). Never throws: a missing Google Play services must not stop the app.
  Future<void> init() async {
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    try {
      await Firebase.initializeApp(options: _options);
      FirebaseMessaging.onBackgroundMessage(misBackgroundMessage);
      _ready = true;
    } catch (e) {
      debugPrint('push init failed: $e');
    }
  }

  /// Call after sign-in (and on every app start while signed in): asks permission, registers this device, wires the handlers.
  Future<void> start(Api api) async {
    if (!_ready) return;
    _api = api;
    api.beforeLogout = stop;
    if (!_observing) {
      WidgetsBinding.instance.addObserver(this);
      _observing = true;
    }
    try {
      final m = FirebaseMessaging.instance;
      await m.requestPermission();
      _token = await m.getToken();
      await _register();
      for (final s in _subs) {
        await s.cancel();
      }
      _subs
        ..clear()
        ..add(m.onTokenRefresh.listen((t) {
          _token = t;
          _register();
        }))
        ..add(FirebaseMessaging.onMessage.listen(_foreground))
        ..add(FirebaseMessaging.onMessageOpenedApp.listen((_) => open()));
      final first = await m.getInitialMessage();
      if (first != null) open();
    } catch (e) {
      debugPrint('push start failed: $e');
    }
  }

  /// Back in the foreground: register again so the server always has a live token (at most once per 30 seconds).
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed || !_ready) return;
    if (DateTime.now().difference(_lastRegister).inSeconds < 30) return;
    () async {
      try {
        final fresh = await FirebaseMessaging.instance.getToken();
        if (fresh != null) _token = fresh;
      } catch (_) {}
      await _register();
    }();
  }

  Future<void> _register() async {
    final t = _token, api = _api;
    if (t == null || api == null || api.token == null) return;
    _lastRegister = DateTime.now();
    try {
      await api.call('POST', '/devices', body: {'token': t, 'platform': 'android'});
    } catch (_) {}
  }

  /// Before sign-out: stop this phone from getting the next user's alerts.
  Future<void> stop() async {
    final t = _token, api = _api;
    for (final s in _subs) {
      await s.cancel();
    }
    _subs.clear();
    if (t == null || api == null || api.token == null) return;
    try {
      await api.call('POST', '/devices/remove', body: {'token': t});
    } catch (_) {}
  }

  /// App is open: show the notice as a banner with a button to the list, instead of a system notification.
  void _foreground(RemoteMessage m) {
    final n = m.notification;
    final text = [if (n?.title != null) n!.title!, if (n?.body != null) n!.body!].join('\n');
    if (text.isEmpty) return;
    messengerKey.currentState
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(
        content: Text(text, maxLines: 3, overflow: TextOverflow.ellipsis),
        duration: const Duration(seconds: 6),
        behavior: SnackBarBehavior.floating,
        action: SnackBarAction(label: t('Open notifications'), onPressed: open),
      ));
  }

  /// Deep link: a tap on a push opens the notifications screen.
  void open() {
    final api = _api, nav = navigatorKey.currentState;
    if (api == null || api.token == null || nav == null) return;
    nav.push(MaterialPageRoute(builder: (_) => NotificationsScreen(api: api)));
  }
}
