// One screen, one scroll.
//
// Every screen with a search field or a filter strip above a list has to keep that strip either
// pinned and on screen, or inside the single scroll view the page has. What it must never do is
// stack a second scroll area above the list: the inner one is undiscoverable, and at a larger
// system text it is where the search field and the chips disappear to. Fees did exactly that at
// 1.3 and the field and chips fell out of view.
//
// So: exactly one vertical scroll view per screen, and the search field and the chips sit inside
// the 360x800 viewport at every scale without anyone scrolling anything.
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/i18n.dart';
import 'package:mis_campus/theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mis_campus/screens/admissions.dart';
import 'package:mis_campus/screens/clinic.dart';
import 'package:mis_campus/screens/fees.dart';
import 'package:mis_campus/screens/grades.dart';
import 'package:mis_campus/screens/inventory.dart';
import 'package:mis_campus/screens/library.dart';
import 'package:mis_campus/screens/office.dart';
import 'package:mis_campus/screens/portal.dart';
import 'package:mis_campus/screens/questions.dart';
import 'package:mis_campus/screens/smartid.dart';
import 'package:mis_campus/screens/students.dart';
import 'package:mis_campus/ui.dart';

/// Empty lists everywhere, so the search field and the chips are the whole of what is above the
/// list, and the summary cards still render on the screens that have them.
Api emptyApi(String role) {
  const listKeys = ['alerts', 'classes', 'messages', 'notifications', 'options', 'questions', 'roster', 'students', 'subjects', 'terms', 'threads', 'years', 'invoices', 'items', 'assets', 'loans', 'visitors'];
  const mapKeys = ['certificate', 'student'];
  final empty = <String, Object?>{for (final k in listKeys) k: <Object?>[], for (final k in mapKeys) k: <String, Object?>{}};
  final api = Api(client: MockClient((r) async => http.Response(jsonEncode(empty), 200, headers: {'content-type': 'application/json'})));
  api.token = 'x';
  api.user = {'role': role, 'name': 'Nour', 'id': 1, 'branch_id': 2};
  return api;
}

Future<void> boot(WidgetTester t, Widget w, {required bool ar, required double scale}) async {
  SharedPreferences.setMockInitialValues({'lang': ar ? 'ar' : 'en'});
  await I18n.i.load(json: File('assets/ar.json').readAsStringSync());
  await t.binding.setSurfaceSize(const Size(360, 800));
  await t.pumpWidget(MaterialApp(
    theme: buildTheme(I18n.i.ar),
    builder: (c, ch) => MediaQuery(
      data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(scale)),
      child: Directionality(textDirection: I18n.i.ar ? TextDirection.rtl : TextDirection.ltr, child: ch!),
    ),
    home: Scaffold(body: w),
  ));
  await t.pumpAndSettle();
}

/// Vertical scroll views only: a single line TextField carries a horizontal one of its own.
int verticalScrolls(WidgetTester t) => t
    .widgetList<Scrollable>(find.byType(Scrollable))
    .where((s) => s.axisDirection == AxisDirection.down || s.axisDirection == AxisDirection.up)
    .length;

void expectOnScreen(WidgetTester t, Finder f, String what) {
  expect(f, findsWidgets, reason: '$what is not on the screen at all');
  final r = t.getRect(f.first);
  expect(r.top >= 0 && r.bottom <= 800, isTrue, reason: '$what is not fully inside the 360x800 viewport: $r');
}

void main() {
  final cases = <String, Widget Function(Api)>{
    'admissions': (a) => AdmissionsScreen(api: a),
    'clinic': (a) => ClinicScreen(api: a),
    'fees': (a) => FeesScreen(api: a),
    'inventory': (a) => InventoryScreen(api: a),
    'library': (a) => LibraryScreen(api: a),
    'office': (a) => OfficeScreen(api: a),
    'portal': (a) => PortalScreen(api: a),
    'questions': (a) => QuestionsScreen(api: a),
    'smart id': (a) => SmartIdScreen(api: a),
    'students': (a) => StudentsScreen(api: a),
  };
  for (final ar in [false, true]) {
    for (final scale in [1.0, 1.3, 1.6]) {
      for (final e in cases.entries) {
        testWidgets('${e.key} has one scroll and its controls on screen at ${ar ? 'Arabic' : 'English'} ${scale}x', (t) async {
          await boot(t, e.value(emptyApi('super_admin')), ar: ar, scale: scale);
          expect(verticalScrolls(t), 1, reason: '${e.key} has more than one vertical scroll view');
          final search = find.byType(TextField);
          if (search.evaluate().isNotEmpty) expectOnScreen(t, search, 'the search field');
          final chip = find.byType(ChoiceChip).evaluate().isNotEmpty ? find.byType(ChoiceChip) : find.byType(FilterChip);
          if (chip.evaluate().isNotEmpty) expectOnScreen(t, chip, 'the first chip');
          expect(t.takeException(), isNull);
        });
      }
    }
  }

  for (final e in {'fees': cases['fees']!, 'students': cases['students']!, 'inventory': cases['inventory']!}.entries) {
    testWidgets('the pinned strip on ${e.key} reads as one bar, not as a bare gap', (t) async {
      // A card scrolling up under a strip with no surface of its own is cut flush against the
      // chips below it and reads as a broken layout. The strip carries the page background, one
      // hairline under the whole group, and a few pixels of page under the line so nothing that
      // passes under it touches the rule.
      await boot(t, e.value(emptyApi('super_admin')), ar: false, scale: 1.3);
      final strip = find.byType(PinnedStrip).first;
      expect(strip, findsOneWidget);
      final material = t.widget<Material>(find.descendant(of: strip, matching: find.byType(Material)).first);
      expect(material.color!.a, 1.0, reason: 'the strip surface is not opaque, so text shows through it');
      final rules = t
          .widgetList<DecoratedBox>(find.descendant(of: strip, matching: find.byType(DecoratedBox)))
          .where((b) => b.decoration is BoxDecoration && (b.decoration as BoxDecoration).border != null)
          .length;
      expect(rules, 1, reason: 'the pinned group draws $rules rules, not one');
      final gap = t
          .widgetList<Container>(find.descendant(of: strip, matching: find.byType(Container)))
          .where((b) => b.constraints?.maxHeight == 6)
          .length;
      expect(gap, 1, reason: 'there is no page background between the rule and the clipped content');
    });
  }

  testWidgets('grades pins its class picker as one strip over one scroll', (t) async {
    // The class picker is the control for the list under it, so it is pinned and the assessment
    // cards scroll under a single rule with a gap, the same as a search field.
    final api = Api(client: MockClient((r) async {
      final p = r.url.path.replaceFirst('/api/v1', '');
      final body = switch (p) {
        '/classes' => {
            'classes': [
              {'id': 1, 'grade_name': 'Grade 10', 'name': 'A', 'enrolled': 28, 'year_id': 1}
            ]
          },
        '/classes/1/assessments' => {
            'assessments': [
              for (var i = 1; i <= 6; i++) {'id': i, 'title': 'Algebra quiz $i', 'subject_name': 'Mathematics', 'kind': 'midterm', 'held_on': '2026-11-20', 'scored': 3, 'max_score': 20, 'weight': 10}
            ]
          },
        _ => <String, Object?>{},
      };
      return http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json'});
    }));
    api.token = 'x';
    api.user = {'role': 'teacher', 'name': 'Nour', 'id': 1, 'branch_id': 2};
    await boot(t, GradesScreen(api: api), ar: false, scale: 1.6);
    expect(verticalScrolls(t), 1, reason: 'grades has more than one vertical scroll view');
    final strip = find.byType(PinnedStrip).first;
    expect(strip, findsOneWidget, reason: 'the class picker is not pinned in a strip');
    final rules = t
        .widgetList<DecoratedBox>(find.descendant(of: strip, matching: find.byType(DecoratedBox)))
        .where((b) => b.decoration is BoxDecoration && (b.decoration as BoxDecoration).border != null)
        .length;
    expect(rules, 1, reason: 'the picker strip draws $rules rules, not one');
    expect(t.takeException(), isNull);
  });

  testWidgets('fees scrolls its summary and its invoices as one page', (t) async {
    // One scroll, and dragging it moves the summary under the pinned search field rather than
    // sliding the top half of the page around under a list that stays put.
    final api = Api(client: MockClient((r) async {
      final p = r.url.path.replaceFirst('/api/v1', '');
      final body = switch (p) {
        '/finance/summary' => {'outstanding_cents': 1240000, 'billed_cents': 3000000, 'collected_cents': 1760000, 'overdue_cents': 240000},
        '/invoices' => {
            'invoices': [
              for (var i = 1; i <= 6; i++) {'id': i, 'student_name': 'Youssef Abdelrahman $i', 'student_no': 'ST-2026-014$i', 'description': 'Term two fees', 'due_on': '2026-12-15', 'balance_cents': 120000, 'state': 'overdue'}
            ]
          },
        _ => <String, Object?>{},
      };
      return http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json'});
    }));
    api.token = 'x';
    api.user = {'role': 'super_admin', 'name': 'Nour', 'id': 1, 'branch_id': 2};
    await boot(t, FeesScreen(api: api), ar: false, scale: 1.3);
    expect(verticalScrolls(t), 1);
    final before = t.getRect(find.byType(HeroCard).first);
    final fieldBefore = t.getRect(find.byType(TextField).first);
    await t.drag(find.byType(ListView).first, const Offset(0, -260));
    await t.pumpAndSettle();
    final after = t.getRect(find.byType(HeroCard).first);
    expect(after.top < before.top, isTrue, reason: 'the summary did not move with the page');
    expect(t.getRect(find.byType(TextField).first), fieldBefore, reason: 'the search field should stay where it is');
    expect(t.takeException(), isNull);
  });
}
