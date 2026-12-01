import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/i18n.dart';
import 'package:mis_campus/theme.dart';
import 'package:mis_campus/screens/notifications.dart';
import 'package:shared_preferences/shared_preferences.dart';

http.Response j(Object o, [int c = 200]) => http.Response(jsonEncode(o), c, headers: {'content-type': 'application/json; charset=utf-8'});

Api notificationsApi(List<String> log, {bool Function()? read}) {
  var isRead = false;
  final api = Api(client: MockClient((r) async {
    final p = r.url.path.replaceFirst('/api/v1', '');
    log.add('${r.method} $p');
    if (p == '/notifications') {
      final done = read?.call() ?? isRead;
      return j({
        'unread': done ? 0 : 2,
        'notifications': [
          {'id': 1, 'kind': 'homework', 'title': 'New homework: Math sheet', 'body': 'Due 2026-12-03', 'created_at': '2026-12-01T08:00:00.000Z', 'read_at': done ? '2026-12-01T09:00:00.000Z' : ''},
          {'id': 2, 'kind': 'fees', 'title': 'Fee installment overdue', 'body': '150.00', 'created_at': '2026-11-30T08:00:00.000Z', 'read_at': done ? '2026-12-01T09:00:00.000Z' : ''},
        ]
      });
    }
    if (p == '/notifications/read') {
      isRead = true;
      return j({'ok': true});
    }
    if (p == '/my/alerts') {
      return j({
        'alerts': [
          {'id': 9, 'title': 'Storm tomorrow', 'body': 'School closes early', 'created_at': '2026-12-01T07:00:00.000Z', 'acked': null}
        ]
      });
    }
    if (p == '/my/alerts/9/ack') return j({'ok': true});
    return j({}, 404);
  }));
  api.token = 'x';
  api.user = {'id': 1, 'role': 'parent', 'name': 'Parent One', 'username': 'p1', 'branch_id': 1, 'active': true};
  return api;
}

Future<void> setupI18n(bool ar) async {
  SharedPreferences.setMockInitialValues({'lang': ar ? 'ar' : 'en'});
  await I18n.i.load(json: File('assets/ar.json').readAsStringSync());
}

void main() {
  for (final ar in [false, true]) {
    testWidgets('notifications screen: list, unread, mark all read, ack alert (ar=$ar)', (t) async {
      await setupI18n(ar);
      final log = <String>[];
      final api = notificationsApi(log);
      await t.binding.setSurfaceSize(const Size(420, 900));
      await t.pumpWidget(MaterialApp(
        theme: buildTheme(I18n.i.ar),
        builder: (c, ch) => Directionality(textDirection: I18n.i.ar ? TextDirection.rtl : TextDirection.ltr, child: ch!),
        home: NotificationsScreen(api: api),
      ));
      await t.pumpAndSettle();
      expect(find.textContaining('homework'), findsWidgets);
      expect(find.textContaining('Fee'), findsWidgets);
      expect(find.textContaining('Storm'), findsWidgets);
      expect(log.where((s) => s == 'GET /notifications').isNotEmpty, true);
      expect(log.where((s) => s == 'GET /my/alerts').isNotEmpty, true);

      await t.tap(find.text(ar ? 'تعليم الكل كمقروء' : 'Mark all read'));
      await t.pumpAndSettle();
      expect(log.any((s) => s == 'POST /notifications/read'), true);

      await t.tap(find.text(ar ? 'فهمت' : 'I got it'));
      await t.pumpAndSettle();
      expect(log.any((s) => s == 'POST /my/alerts/9/ack'), true);
    });
  }

  testWidgets('bell shows the unread count and opens the notifications screen', (t) async {
    await setupI18n(false);
    final log = <String>[];
    final api = notificationsApi(log);
    await t.binding.setSurfaceSize(const Size(420, 900));
    await t.pumpWidget(MaterialApp(
      theme: buildTheme(false),
      home: Scaffold(appBar: AppBar(actions: [NotificationBell(api: api)]), body: const SizedBox()),
    ));
    await t.pumpAndSettle();
    expect(find.text('2'), findsOneWidget);
    await t.tap(find.byIcon(Icons.notifications_outlined));
    await t.pumpAndSettle();
    expect(find.textContaining('homework'), findsWidgets);
    // dispose the bell so its polling timer is cancelled before the test ends
    await t.pumpWidget(const SizedBox());
  });
}
