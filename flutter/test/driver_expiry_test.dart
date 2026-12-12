// A bus driver whose own token is refused goes back to the bus sign-in with the reason. The school
// session is not touched either way: his token is his own.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/i18n.dart';
import 'package:mis_campus/screens/driver.dart';
import 'package:shared_preferences/shared_preferences.dart';

http.Response j(Object body, [int code = 200]) => http.Response(jsonEncode(body), code, headers: {'content-type': 'application/json'});

void main() {
  for (final ar in [false, true]) {
  testWidgets('a refused bus token returns the driver to the bus sign-in, school session untouched (${ar ? 'ar' : 'en'})', (t) async {
    SharedPreferences.setMockInitialValues({'lang': ar ? 'ar' : 'en'});
    await I18n.i.load(json: File('assets/ar.json').readAsStringSync());
    final api = Api(client: MockClient((r) async => j({'error': 'Session ended'}, 401)));
    api.token = 'school-token';
    var signedOut = false;
    api.onSignedOut = () => signedOut = true;
    await t.pumpWidget(MaterialApp(home: DriverScreen(api: api, token: 'dead-bus-token', name: 'Omar')));
    await t.pumpAndSettle();
    expect(find.byType(DriverLoginScreen), findsOneWidget, reason: 'the driver is stranded on a screen that can only fail');
    expect(find.text(ar ? 'انتهت جلسة الحافلة. سجّل الدخول من جديد.' : 'Your bus session ended. Sign in again.'), findsOneWidget, reason: 'he is not told why');
    expect(find.byType(TextField), findsNWidgets(2), reason: 'his own sign-in door has no fields');
    expect(api.token, 'school-token', reason: 'a bus 401 touched the school session');
    expect(signedOut, isFalse);
  });
  }
}
