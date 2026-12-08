// A session that ends while the app is open takes the person back to the sign-in screen. The unit
// test in api_test pins that the token is cleared; this pins what a person sees, because that is
// what a shadowed assignment broke silently: the token stayed, every call failed, and the app sat
// on a shell that could not load anything and never said why.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/i18n.dart';
import 'package:mis_campus/main.dart';
import 'package:mis_campus/screens/login.dart';
import 'package:mis_campus/screens/shell.dart';
import 'package:shared_preferences/shared_preferences.dart';

http.Response j(Object body, [int code = 200]) => http.Response(jsonEncode(body), code, headers: {'content-type': 'application/json'});

void main() {
  testWidgets('a session that ends while the app is open returns to the sign-in screen', (t) async {
    SharedPreferences.setMockInitialValues({});
    await I18n.i.load(json: File('assets/ar.json').readAsStringSync());
    var expired = false;
    final secondInFlight = Completer<void>();
    final client = MockClient((r) async {
      final p = r.url.path.replaceFirst('/api/v1', '');
      if (p == '/login') return j({'token': 't1', 'user': {'role': 'finance', 'name': 'F'}});
      if (!expired) {
        if (p == '/me') return j({'perms': []});
        return j({});
      }
      // The second call is already in flight when the first one comes back 401: it answers after
      // the session is gone.
      if (p == '/invoices/1') {
        await secondInFlight.future;
        return j({'error': 'Session ended'}, 401);
      }
      return j({'error': 'Session ended'}, 401);
    });
    final api = Api(client: client);
    await t.runAsync(() => api.login('finance1', 'password-1'));
    expect(api.token, 't1');

    // The real app, the real shell, the real routing between the shell and the sign-in screen.
    await t.pumpWidget(MisApp(api: api));
    await t.pump(const Duration(milliseconds: 50));
    expect(find.byType(Shell), findsOneWidget, reason: 'the app did not open on the shell while signed in');
    expect(find.byType(LoginScreen), findsNothing);

    // The session ends on the server, and the next call comes back 401.
    expired = true;
    late Future<dynamic> first, second;
    await t.runAsync(() async {
      first = api.call('GET', '/invoices');
      second = api.call('GET', '/invoices/1');
      await expectLater(first, throwsA(isA<ApiError>()));
    });
    await t.pumpAndSettle();

    expect(find.byType(LoginScreen), findsOneWidget, reason: 'the app did not return to the sign-in screen after the session ended');
    expect(find.byType(Shell), findsNothing, reason: 'the shell is still in the tree over a dead session');
    expect(find.byType(TextField), findsWidgets, reason: 'the sign-in screen is showing but has no field to sign in with');
    expect(api.token, isNull, reason: 'the dead token is still held');

    // The call that was in flight when the 401 landed fails cleanly and leaves the app on the
    // sign-in screen instead of dragging it back to the shell.
    await t.runAsync(() async {
      secondInFlight.complete();
      await expectLater(second, throwsA(isA<ApiError>()));
    });
    await t.pumpAndSettle();
    expect(find.byType(LoginScreen), findsOneWidget, reason: 'the late 401 moved the app off the sign-in screen');
    expect(find.byType(Shell), findsNothing);
  });
}
