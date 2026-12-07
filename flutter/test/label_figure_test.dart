// A label on one side and a figure on the other is the family the owner read as "Pens (box)20 pcs":
// the two texts met with no gap at all. Every screen that puts a label and a figure side by side
// renders one real record at 360 wide, at 1.3 and 1.6 in both languages, and the two rows that had
// no gap are measured rather than eyeballed.
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/i18n.dart';
import 'package:mis_campus/screens/bi.dart';
import 'package:mis_campus/screens/cafeteria.dart';
import 'package:mis_campus/screens/fees.dart';
import 'package:mis_campus/screens/inventory.dart';
import 'package:mis_campus/screens/payroll_edit.dart';
import 'package:mis_campus/screens/portal.dart';
import 'package:mis_campus/screens/procure.dart';
import 'package:mis_campus/screens/smartid.dart';
import 'package:mis_campus/screens/student_detail.dart';
import 'package:mis_campus/theme.dart';
import 'package:mis_campus/ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'real_fonts.dart';

http.Response j(Object body, [int code = 200]) => http.Response(jsonEncode(body), code, headers: {'content-type': 'application/json'});

/// One real record for every list these screens read. The names are long enough and the amounts
/// are real amounts, because a stub of "x" never wraps.
Api rowsApi(String role) {
  final api = Api(client: MockClient((r) async {
    final p = r.url.path.replaceFirst('/api/v1', '');
    switch (p) {
      case '/inventory/items':
        return j({'items': [
          {'id': 1, 'name': 'A4 paper ream', 'sku': 'SKU-004512', 'location': 'Store room B', 'qty': 1200, 'unit': 'pieces', 'low': true}
        ]});
      case '/assets':
        return j({'assets': []});
      case '/cafeteria/analytics':
        return j({'daily': [{'day': '2026-11-29', 'sales_cents': 5000, 'tx': 4}], 'top_items': [{'name': 'Chicken sandwich', 'qty': 9, 'revenue_cents': 4500}], 'wallet_liability_cents': 12000});
      case '/cafeteria/menu':
        return j({'items': [{'id': 1, 'name': 'Chicken sandwich with garlic sauce', 'category': 'Food', 'price_cents': 2500, 'allergens': 'wheat, milk', 'active': 0}]});
      case '/portal':
        return j({'children': [
          {'id': 7, 'full_name': 'Sara Abdelrahman Mohamed Sallam', 'student_no': 'SHO-00001', 'class_name': '1A', 'grade_name': 'Grade 1', 'attendance_30d': {'present': 18, 'absent': 2}, 'recent_attendance': [{'day': '2026-11-29', 'status': 'absent'}], 'invoices': [{'id': 1, 'description': 'Term 1 tuition - Grade 1', 'due_on': '2026-12-01', 'balance_cents': 50000, 'state': 'open'}], 'balance_cents': 50000}
        ]});
      case '/my/wallet':
        return j({'children': [
          {'student': {'id': 7, 'full_name': 'Sara'}, 'wallet': {'balance_cents': 12000, 'daily_limit_cents': 0, 'spent_today_cents': 500}, 'transactions': [{'kind': 'purchase', 'amount_cents': -500, 'day': '2026-11-30', 'note': 'Juice and a sandwich'}]}
        ]});
      case '/my/transport':
        return j({'children': [{'student': {'id': 7}, 'route': {'name': 'Route A', 'stop': 'Gate', 'pickup_time': '07:00'}, 'today': []}]});
      case '/my/health':
        return j({'children': [{'student': {'id': 7}, 'profile': {'allergies': 'Peanuts'}, 'overdue': 1}]});
      case '/bi/principal':
        return j({
          'classes': [{'grade_name': 'Grade 1', 'name': '1A', 'students': 28, 'attendance_rate': 92}],
          'subjects': [{'subject': 'Mathematics', 'avg_percent': 71}],
          'teacher_workload': [{'name': 'Abdelrahman Mohamed Sallam', 'periods_per_week': 22, 'classes': 6}],
        });
      case '/students/5':
        return j({'student': {'id': 5, 'full_name': 'Youssef Abdelrahman Mohamed Sallam', 'student_no': 'SHO-00001', 'grade_name': 'Grade 1', 'class_name': '1A', 'status': 'active'}, 'attendance_30d': {'present': 18}, 'guardians': [], 'enrollments': []});
      case '/students/5/report':
        return j({'report': {'overall': 71, 'letter': 'C', 'gpa': 2.4, 'class_rank': 12, 'ranked_of': 28, 'subjects': [
          {'subject_name': 'Mathematics and applied sciences', 'percent': 71, 'letter': 'C', 'class_average': 68}
        ]}});
      case '/students/5/behaviour':
        return j({'total_points': 12, 'notes': [{'kind': 'positive', 'title': 'Helped at the school gate', 'points': 2, 'happened_on': '2026-11-20', 'by_name': 'Mona'}]});
      case '/payroll':
        return j({'runs': [{'id': 1, 'month': '2026-11', 'status': 'final', 'total_net_cents': 1250000, 'slips': 12}]});
      case '/requests':
        return j({'level2_over': '5000.00', 'requests': [{'id': 7, 'title': 'Markers and whiteboard pens for the science lab', 'requester': 'Mona', 'total_cents': 25000, 'status': 'pending'}]});
      case '/orders':
        return j({'orders': []});
      case '/suppliers':
        return j({'suppliers': []});
      case '/invoices/1':
        return j({'invoice': {'id': 1, 'student_name': 'Youssef Abdelrahman Mohamed Sallam', 'student_no': 'ST-2026-0142', 'description': 'Term 1 tuition - Grade 1', 'due_on': '2026-12-01', 'amount_cents': 50000, 'discount_cents': 0, 'paid_cents': 0, 'balance_cents': 50000, 'state': 'open'}, 'payments': []});
      case '/invoices':
        return j({'invoices': [
          {'id': 1, 'student_name': 'Youssef Abdelrahman Mohamed Sallam', 'student_no': 'ST-2026-0142', 'description': 'Term 1 tuition - Grade 1', 'due_on': '2026-12-01', 'balance_cents': 50000, 'state': 'open', 'total_cents': 50000}
        ]});
      case '/smartid':
        return j({'cards': []});
      case '/finance/summary':
        return j({'billed_cents': 50000, 'collected_cents': 0, 'outstanding_cents': 50000});
    }
    return j({'error': 'Not found'}, 404);
  }));
  api.token = 'x';
  api.user = {'role': role, 'name': 'U'};
  return api;
}

Future<void> boot(WidgetTester t, Widget w, {required bool ar, required double scale}) async {
  SharedPreferences.setMockInitialValues({'lang': ar ? 'ar' : 'en'});
  await loadRealFonts();
  await I18n.i.load(json: File('assets/ar.json').readAsStringSync());
  await t.binding.setSurfaceSize(const Size(360, 800));
  await t.pumpWidget(MaterialApp(
    theme: realFontTheme(I18n.i.ar),
    builder: (c, ch) => MediaQuery(
      data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(scale)),
      child: Directionality(textDirection: I18n.i.ar ? TextDirection.rtl : TextDirection.ltr, child: ch!),
    ),
    home: Scaffold(body: w),
  ));
  await t.pumpAndSettle();
}

/// Scrolls the page down until the record is on screen. A list builds lazily, so a card below the
/// fold is not in the tree yet and a plain finder would report the screen as empty.
Future<void> findDown(WidgetTester t, Finder f) async {
  for (var i = 0; i < 20 && f.evaluate().isEmpty; i++) {
    await t.drag(find.byType(Scrollable).first, const Offset(0, -220));
    await t.pumpAndSettle();
  }
}

/// Every rendered text, with the non-breaking spaces a phrase uses put back so a phrase can be
/// compared as a phrase.
List<String> _texts(WidgetTester t) => [
      for (final e in t.widgetList<Text>(find.byType(Text, skipOffstage: false))) (e.data ?? '').replaceAll('\u00A0', ' ')
    ];

/// A phrase as it is rendered: non-breaking spaces put back, and the separator that belongs to the
/// phrase before it taken off, so the phrase itself can be compared.
String _plain(String s) => s.replaceAll('\u00A0', ' ').replaceAll(RegExp(r'\s*·\s*$'), '').trim();

/// The Text showing exactly this phrase.
Finder _findText(WidgetTester t, String phrase) =>
    find.byWidgetPredicate((w) => w is Text && _plain(w.data ?? '') == phrase, skipOffstage: false);

void main() {
  // The real fonts are loaded once, before any tree is built: loading them inside a test schedules
  // a system-fonts relayout after the tree is gone.
  setUpAll(loadRealFonts);

  // The probe is a piece of the record itself, so a screen that quietly fell back to an error box
  // cannot pass by rendering nothing.
  final cases = <String, (String, Widget Function(Api), String, int)>{
    'the stock list': ('branch_admin', (a) => InventoryScreen(api: a), 'A4 paper ream', -1),
    'the cafeteria menu': ('branch_admin', (a) => CafeteriaScreen(api: a), 'Chicken sandwich with garlic sauce', 1),
    'the parent portal': ('parent', (a) => PortalScreen(api: a), 'Sara Abdelrahman Mohamed Sallam', -1),
    'the dashboard': ('principal', (a) => BiScreen(api: a), 'Mathematics', -1),
    'a student record': ('super_admin', (a) => StudentDetailScreen(api: a, id: 5), 'Youssef Abdelrahman Mohamed Sallam', -1),
    'the payroll runs': ('branch_admin', (a) => PayrollTab(api: a), 'Net', -1),
    'the purchase requests': ('branch_admin', (a) => ProcureScreen(api: a), 'Markers and whiteboard pens for the science lab', -1),
    'the fee invoices': ('finance', (a) => FeesScreen(api: a), 'Youssef Abdelrahman Mohamed Sallam', -1),
  };

  for (final e in cases.entries) {
    testWidgets('${e.key}: a label and a figure side by side fit at 360, 1.3x and 1.6x', (t) async {
      for (final scale in [1.3, 1.6]) {
        for (final ar in [false, true]) {
          await boot(t, e.value.$2(rowsApi(e.value.$1)), ar: ar, scale: scale);
          final ex = t.takeException();
          expect(ex, isNull, reason: '${e.key} at ${scale}x (ar=$ar): $ex');
          expect(find.byType(ErrorBox), findsNothing, reason: '${e.key} (ar=$ar) never got its record');
          if (e.value.$4 >= 0) {
            await t.tap(find.byType(Tab).at(e.value.$4));
            await t.pumpAndSettle();
          }
          // The probe is translated at assert time, so it matches whichever language the screen is in.
          final probe = find.textContaining(I18n.i.tr(e.value.$3), skipOffstage: false);
          await findDown(t, probe);
          expect(probe, findsWidgets, reason: '${e.key} (ar=$ar) did not render its record');
          await t.pumpWidget(const SizedBox());
          await t.pumpAndSettle();
        }
      }
    });
  }

  // The invoice body is one phrase, in the reader's language, and a server row that ends in a
  // separator does not print that separator or start a line with it.
  testWidgets('an invoice body is a phrase in the reader\'s language, both halves translated', (t) async {
    SharedPreferences.setMockInitialValues({'lang': 'ar'});
    await loadRealFonts();
  await I18n.i.load(json: File('assets/ar.json').readAsStringSync());
    // The description the server stores is the plan name, and the plan name is named for its grade:
    // every invoice in the live data reads "Term 1 tuition - Grade 1". The separator is in the middle,
    // so this is the shape the test has to use.
    expect(invoiceBody('Term 1 tuition - Grade 1'), 'رسوم الفصل الأول · الصف الأول');
    expect(invoiceBody('Term 2 tuition - Grade 3'), 'رسوم الفصل الثاني · الصف الثالث');
    expect(invoiceBody('Term 1 tuition -'), 'رسوم الفصل الأول');
    expect(invoiceBody('Bus service - Grade 10'), 'Bus service · الصف العاشر');
    expect(invoiceBody('Grade 11'), 'الصف الحادي عشر');
    expect(invoiceBody('Grade 12'), 'الصف الثاني عشر');
    // Outside the table the number is all there is to go on: KG and anything the school adds later.
    expect(invoiceBody('Grade 13'), 'الصف 13');
    await I18n.i.setArabic(false);
    expect(invoiceBody('Term 1 tuition - Grade 1'), 'Term 1 tuition · Grade 1');
    expect(invoiceBody('Term 1 tuition -'), 'Term 1 tuition');
    await I18n.i.setArabic(true);
  });

  testWidgets('one table for a grade name: the string, the bare number, and the fallback', (t) async {
    SharedPreferences.setMockInitialValues({'lang': 'ar'});
    await loadRealFonts();
  await I18n.i.load(json: File('assets/ar.json').readAsStringSync());
    expect(gradeLabel('Grade 1'), 'الصف الأول');
    expect(gradeLabel('Grade 12'), 'الصف الثاني عشر');
    expect(gradeLabel('1'), 'الصف 1');
    expect(gradeLabel('12'), 'الصف 12');
    expect(gradeLabel('KG1'), 'KG1');
    expect(gradeLabel('  '), '');
    await I18n.i.setArabic(false);
    expect(gradeLabel('Grade 1'), 'Grade 1');
    expect(gradeLabel('1'), '1');
    await I18n.i.setArabic(true);
  });

  // The header under a child's name: the grade in Arabic, the section and the number untouched, and
  // no screen printing an English grade name inside the Arabic app.
  testWidgets('a student header reads in Arabic and keeps the section and the number as they are', (t) async {
    for (final scale in [1.3, 1.6]) {
      await boot(t, PortalScreen(api: rowsApi('parent')), ar: true, scale: scale);
      expect(find.textContaining('الصف', skipOffstage: false), findsWidgets, reason: 'the portal header grade is not Arabic at ${scale}x');
      expect(find.textContaining('1A', skipOffstage: false), findsWidgets, reason: 'the section was changed');
      expect(find.textContaining('SHO-00001', skipOffstage: false), findsWidgets, reason: 'the student number was changed');
      expect(find.textContaining('Grade 1', skipOffstage: false), findsNothing);
      await t.pumpWidget(const SizedBox());
      await t.pumpAndSettle();
    }
    for (final e in <String, Widget Function(Api)>{
      'the student record': (a) => StudentDetailScreen(api: a, id: 5),
      'the dashboard': (a) => BiScreen(api: a),
    }.entries) {
      await boot(t, e.value(rowsApi(e.key == 'the dashboard' ? 'principal' : 'super_admin')), ar: true, scale: 1.6);
      expect(find.textContaining('Grade ', skipOffstage: false), findsNothing, reason: '${e.key} still prints an English grade name');
      expect(find.textContaining('الصف', skipOffstage: false), findsWidgets, reason: '${e.key} does not print the grade in Arabic');
      await t.pumpWidget(const SizedBox());
      await t.pumpAndSettle();
    }
  });

  // A narrow column forces a shrink, and both phrases have to come down together: two lines of one
  // sentence at two sizes reads as a typo rather than as a fit.
  testWidgets('a phrase line shrinks its phrases together, not one at a time', (t) async {
    for (final scale in [1.3, 1.6]) {
      await boot(
        t,
        const Align(
          alignment: AlignmentDirectional.centerStart,
          child: SizedBox(width: 40, child: PhraseLine(['رسوم الفصل الأول', 'الصف الأول'], style: TextStyle(fontSize: 14))),
        ),
        ar: true,
        scale: scale,
      );
      final a = t.widget<Text>(_findText(t, 'رسوم الفصل الأول').first).style!.fontSize!;
      final b = t.widget<Text>(_findText(t, 'الصف الأول').first).style!.fontSize!;
      expect(a, b, reason: 'the phrases shrank to different sizes at ${scale}x');
      expect(a, lessThan(14), reason: 'nothing shrank at ${scale}x, so the test is not testing the shrink');
      // And what is actually painted is the same height, which is what a reader sees.
      final ha = t.getRect(_findText(t, 'رسوم الفصل الأول').first).height;
      final hb = t.getRect(_findText(t, 'الصف الأول').first).height;
      expect(ha, closeTo(hb, 0.5), reason: 'the two lines paint at different heights at ${scale}x ($ha vs $hb)');
      await t.pumpWidget(const SizedBox());
      await t.pumpAndSettle();
    }
  });

  // A figure slot that says there is no limit, in words, rather than printing a bare "None".
  testWidgets('a wallet with no daily limit says so instead of printing "None"', (t) async {
    for (final ar in [false, true]) {
      await boot(t, PortalScreen(api: rowsApi('parent')), ar: ar, scale: 1.6);
      await findDown(t, find.textContaining(I18n.i.tr('No limit')));
      expect(find.textContaining(I18n.i.tr('No limit'), skipOffstage: false), findsWidgets, reason: 'the daily limit tile (ar=$ar)');
      expect(find.text('None', skipOffstage: false), findsNothing, reason: 'a bare "None" is in a figure slot (ar=$ar)');
      await t.pumpWidget(const SizedBox());
      await t.pumpAndSettle();
    }
  });

  // Smart ID: the empty state the sweep missed. It says what is missing and what the first step is.
  testWidgets('the smart id screen explains an empty card list instead of saying "No cards yet."', (t) async {
    for (final ar in [false, true]) {
      for (final scale in [1.3, 1.6]) {
        await boot(t, SmartIdScreen(api: rowsApi('super_admin')), ar: ar, scale: scale);
        expect(t.takeException(), isNull);
        expect(find.text('No cards yet.'), findsNothing, reason: 'ar=$ar');
        expect(find.byType(EmptyBox), findsOneWidget, reason: 'ar=$ar');
        final box = t.widget<EmptyBox>(find.byType(EmptyBox));
        expect(box.text.split(RegExp(r'\s+')).length, greaterThan(4), reason: 'ar=$ar says "${box.text}"');
        await t.pumpWidget(const SizedBox());
        await t.pumpAndSettle();
      }
    }
  });

  // The fee invoice card, checked the way it failed: at 1.3 and 1.6 the card must show the two
  // phrases whole, with the break between them and never inside one, and the separator on screen.
  testWidgets('the fee invoice card keeps each phrase whole and shows the separator', (t) async {
    for (final ar in [true, false]) {
      for (final scale in [1.3, 1.6]) {
        await boot(t, FeesScreen(api: rowsApi('finance')), ar: ar, scale: scale);
        final plan = ar ? 'رسوم الفصل الأول' : 'Term 1 tuition';
        final grade = ar ? 'الصف الأول' : 'Grade 1';
        final texts = _texts(t).map(_plain).toList();
        final where = 'ar=$ar at ${scale}x';
        expect(texts, contains(plan), reason: 'the plan phrase is not on screen whole, $where');
        expect(texts, contains(grade), reason: 'the grade phrase is not on screen whole, $where');
        // No fragment of either phrase may be rendered on its own: that is the three-line scramble.
        for (final fragment in [ar ? 'رسوم الفصل' : 'Term 1', ar ? 'الفصل' : 'tuition', ar ? 'الصف' : 'Grade']) {
          expect(texts, isNot(contains(fragment)), reason: '"$fragment" is on screen on its own, $where');
        }
        // A middot belongs between two phrases: it is on screen when they share a line, and gone
        // when the line breaks between them. Either way it never ends a line, which is what it did
        // in Arabic at 1.6 («رسوم الفصل الأول ·» with the grade pushed down).
        for (final x in _texts(t)) {
          expect(x.trim().length > 1 && x.trim().endsWith('·'), isFalse, reason: 'a separator ends a line: "$x", $where');
        }
        final onOneLine = t.getRect(_findText(t, plan).first).top == t.getRect(_findText(t, grade).first).top;
        expect(_texts(t).any((x) => x.trim() == '·'), onOneLine, reason: 'the separator and the line break disagree, $where');
        // One sentence, one size: the two phrases must not come out at different scales.
        final sizes = [for (final phrase in [plan, grade]) t.widget<Text>(_findText(t, phrase).first).style?.fontSize];
        expect(sizes.first, sizes.last, reason: 'the two phrases are set at different sizes ($sizes), $where');
        // Each phrase stays inside the box it is given rather than being cut.
        for (final phrase in [plan, grade]) {
          final f = _findText(t, phrase);
          expect(f, findsWidgets, reason: '"$phrase" not found, $where');
          final box = t.getRect(f.first);
          final wrap = t.getRect(find.ancestor(of: f.first, matching: find.byType(Wrap)).first);
          expect(box.width, lessThanOrEqualTo(wrap.width + 0.5), reason: '"$phrase" is wider than its line, $where');
        }
        await t.pumpWidget(const SizedBox());
        await t.pumpAndSettle();
      }
    }
    // The invoice detail header carries the same field through the same widget.
    await boot(t, InvoiceScreen(api: rowsApi('finance'), id: 1), ar: true, scale: 1.6);
    expect(_texts(t).map(_plain), contains('رسوم الفصل الأول'));
    expect(_texts(t).map(_plain), contains('الصف الأول'));
    // And the parent portal's invoice line.
    await boot(t, PortalScreen(api: rowsApi('parent')), ar: true, scale: 1.3);
    await findDown(t, _findText(t, 'رسوم الفصل الأول'));
    expect(_texts(t).map(_plain), contains('رسوم الفصل الأول'), reason: 'the portal invoice line is not whole');
    expect(_texts(t).map(_plain), contains('الصف الأول'), reason: 'the portal invoice line lost its grade');
  });

  // The rows that had no gap at all: measured, not assumed.
  testWidgets('a figure keeps 12px of air from the label it sits beside, at 1.6x', (t) async {
    for (final ar in [false, true]) {
      await boot(t, const Padding(padding: EdgeInsets.all(16), child: RateRow('Attendance, 30 days', 92)), ar: ar, scale: 1.6);
      final label = t.getRect(find.text('Attendance, 30 days'));
      final figure = t.getRect(find.text('92%'));
      expect(ar ? (label.left - figure.right) : (figure.left - label.right), greaterThanOrEqualTo(11.5), reason: 'the dashboard row (ar=$ar)');
      await t.pumpWidget(const SizedBox());
      await t.pumpAndSettle();
    }
  });

  testWidgets('a stock figure keeps 12px of air from the item name, at 1.6x', (t) async {
    for (final ar in [false, true]) {
      await boot(t, InventoryScreen(api: rowsApi('branch_admin')), ar: ar, scale: 1.6);
      final name = t.getRect(find.text('A4 paper ream'));
      final qty = t.getRect(find.textContaining('pieces'));
      expect(ar ? (name.left - qty.right) : (qty.left - name.right), greaterThanOrEqualTo(11.5), reason: 'the stock row (ar=$ar)');
      await t.pumpWidget(const SizedBox());
      await t.pumpAndSettle();
    }
  });
}
