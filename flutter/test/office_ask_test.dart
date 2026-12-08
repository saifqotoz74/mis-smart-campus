import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/i18n.dart';
import 'package:mis_campus/screens/office.dart';

http.Response jr(Object o) => http.Response(jsonEncode(o), 200, headers: {'content-type': 'application/json; charset=utf-8'});
Api apiFor(String role, List<String> perms, {bool staff = false}) {
  final api = Api(client: MockClient((r) async => jr({'requests': [
        {'id': 1, 'kind': 'refund', 'status': 'pending', 'student': 'Sara', 'amount': 20, 'old_value': 100, 'reason': 'Overpaid', 'requested_by': 9, 'requested_name': 'Mona', 'created_at': '2026-12-08T08:00:00Z'},
      ]})));
  api.token = 'x';
  api.user = {'id': 5, 'role': role, 'name': 'U', if (staff) 'staff': true};
  api.perms = perms;
  return api;
}

Future<void> show(WidgetTester t, Api api) async {
  await t.binding.setSurfaceSize(const Size(390, 844));
  await t.pumpWidget(const SizedBox());
  await t.pumpWidget(MaterialApp(home: Scaffold(body: OfficeScreen(api: api))));
  await t.pump(const Duration(milliseconds: 300));
  await t.pump(const Duration(seconds: 2));
}

void main() {
  setUp(() => I18n.i.ar = false);
  testWidgets('a role that can ask for nothing sees the list with no action bar (it used to show "Ask for grade change" and crash on tap)', (t) async {
    await show(t, apiFor('principal', ['approvals:read', 'visitors:read']));
    expect(find.textContaining('Sara'), findsOneWidget);
    expect(find.textContaining('Ask for'), findsNothing);
  });
  testWidgets('a finance user is offered the refund request only; a teacher the grade change only', (t) async {
    await show(t, apiFor('finance', ['approvals:read', 'finance:write']));
    expect(find.text('Ask for refund'), findsOneWidget);
    expect(find.text('Ask for grade change'), findsNothing);
    await show(t, apiFor('teacher', ['approvals:read']));
    expect(find.text('Ask for grade change'), findsOneWidget);
    expect(find.text('Ask for refund'), findsNothing);
  });
  testWidgets('a staff session with finance:write is not offered the refund request', (t) async {
    await show(t, apiFor('accounts', ['approvals:read', 'finance:write'], staff: true));
    expect(find.textContaining('Ask for'), findsNothing);
  });

  testWidgets('a 403 on the approvals list says who can do it and offers no Retry; a network failure still offers Retry', (t) async {
    final denied = Api(client: MockClient((r) async => http.Response(jsonEncode({'error': 'Your role cannot do this'}), 403, headers: {'content-type': 'application/json; charset=utf-8'})));
    denied.token = 'x';
    denied.user = {'id': 5, 'role': 'accounts', 'name': 'U', 'staff': true};
    denied.perms = ['finance:write'];
    await show(t, denied);
    expect(find.text('Refund requests are filed by a finance user or an administrator. Ask one of them to file it for you.'), findsOneWidget);
    expect(find.text('Retry'), findsNothing);
    final down = Api(client: MockClient((r) async => throw Exception('offline')));
    down.token = 'x';
    down.user = {'id': 5, 'role': 'finance', 'name': 'U'};
    down.perms = ['approvals:read', 'finance:write'];
    await show(t, down);
    expect(find.text('Retry'), findsOneWidget);
  });
}
