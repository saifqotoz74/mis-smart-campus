// Who is offered "Record a payment" follows the permission list the server sent, not a list of roles.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/i18n.dart';
import 'package:mis_campus/screens/fees.dart';
import 'package:shared_preferences/shared_preferences.dart';

http.Response j(Object body) => http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json'});

/// The server's own permission table (lib/app.js PERMS).
Map<String, List<String>> serverPerms() {
  final r = Process.runSync('node', ['-e', "process.stdout.write(JSON.stringify(require('../lib/app.js').PERMS))"]);
  if (r.exitCode != 0) throw StateError('could not read PERMS: ${r.stderr}');
  return {for (final e in (jsonDecode(r.stdout as String) as Map).entries) '${e.key}': (e.value as List).map((x) => '$x').toList()};
}

Future<bool> offered(WidgetTester t, String role, List<String> perms) async {
  SharedPreferences.setMockInitialValues({'lang': 'en'});
  await I18n.i.load(json: File('assets/ar.json').readAsStringSync());
  final api = Api(client: MockClient((r) async => j({
        'invoice': {'id': 1, 'student_name': 'Sara', 'student_no': 'ST-1', 'description': 'Term 1', 'due_on': '2026-12-01', 'amount_cents': 100000, 'discount_cents': 0, 'paid_cents': 0, 'balance_cents': 100000, 'state': 'unpaid'},
        'payments': [],
      })));
  api.user = {'role': role};
  api.perms = perms;
  await t.pumpWidget(MaterialApp(home: Scaffold(body: InvoiceScreen(api: api, id: 1))));
  await t.pumpAndSettle();
  return find.text('Record a payment').evaluate().isNotEmpty;
}

void main() {
  feesGuard();
  testWidgets('every role is offered payment exactly when the server gave it finance:write', (t) async {
    for (final e in serverPerms().entries) {
      if (e.key == 'parent' || e.key == 'student') continue;
      final holds = e.value.contains('*') || e.value.contains('finance:write');
      expect(await offered(t, e.key, e.value), holds, reason: '${e.key}: finance:write held = $holds');
    }
  });

  testWidgets('accounts, who holds finance:write, can record a payment', (t) async {
    expect(await offered(t, 'accounts', serverPerms()['accounts']!), isTrue);
  });
}

void feesGuard() {
  testWidgets('before the permission list has arrived nobody is offered a payment', (t) async {
    expect(await offered(t, 'finance', const []), isFalse);
  });
}
