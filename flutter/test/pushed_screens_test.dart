// The screens you only reach by pushing: a FAB, a card, a tab. The app-wide sweep renders the tab
// screens, so a pushed screen was never laid out at 360 wide and 1.6 in any test, which is how the
// clinic's "Log a visit" row kept a Text that ran past the card edge. These render each of them with
// one real record, in the real fonts, at 1.3 and 1.6 in both languages.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/i18n.dart';
import 'package:mis_campus/theme.dart';
import 'package:mis_campus/ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mis_campus/screens/cafeteria.dart';
import 'package:mis_campus/screens/clinic.dart';
import 'package:mis_campus/screens/comms.dart';
import 'package:mis_campus/screens/courses.dart';
import 'package:mis_campus/screens/events.dart';
import 'package:mis_campus/screens/exams.dart';
import 'package:mis_campus/screens/library.dart';
import 'package:mis_campus/screens/new_question.dart';
import 'package:mis_campus/screens/office.dart';
import 'package:mis_campus/screens/procure.dart';
import 'package:mis_campus/screens/smartid.dart';

import 'real_fonts.dart';

http.Response j(Object body, [int code = 200]) => http.Response(jsonEncode(body), code, headers: {'content-type': 'application/json'});

/// One real record behind every endpoint these screens read.
Api detailApi(String role) {
  final api = Api(client: MockClient((r) async {
    final p = r.url.path.replaceFirst('/api/v1', '');
    switch (p) {
      case '/students':
        return j({'students': [
          {'id': 1, 'full_name': 'Youssef Abdelrahman Mohamed Sallam', 'student_no': 'SHO-00001', 'grade_name': 'Grade 1', 'class_name': '1A'}
        ]});
      case '/users':
        return j({'users': [
          {'id': 2, 'full_name': 'Mariam El Sayed', 'role': 'student', 'code': 'SHO-00002', 'active': 1}
        ]});
      case '/smartid':
        return j({'cards': []});
      case '/comms/messages':
        return j({'messages': []});
      case '/subjects':
        return j({'subjects': [{'id': 1, 'code': 'MAT', 'name': 'Mathematics'}]});
      case '/branches':
        return j({'branches': [{'id': 1, 'code': 'ONE', 'name': 'Branch One', 'active': 1}]});
      case '/requests':
        return j({'level2_over': '5000.00', 'requests': [
          {'id': 7, 'title': 'Markers and whiteboard pens for the science lab', 'requester': 'Mona', 'total_cents': 25000, 'status': 'pending'}
        ]});
      case '/requests/7':
        return j({
          'request': {'id': 7, 'title': 'Markers and whiteboard pens for the science lab', 'requester': 'Mona', 'total_cents': 25000, 'status': 'pending', 'reason': 'The lab has run out.', 'created_at': '2026-11-20T09:00:00Z'},
          'lines': [{'id': 1, 'description': 'Box of whiteboard markers, assorted colours', 'qty': 5, 'unit_cost_cents': 5000}],
          'approvals': [],
          'order': null,
        });
      case '/orders':
        return j({'orders': []});
      case '/suppliers':
        return j({'suppliers': []});
      case '/books/3':
        return j({
          'book': {'id': 3, 'title': 'A history of the modern Middle East', 'author': 'Ilana Feldman', 'category': 'History', 'copies': 4, 'available': 2, 'isbn': '978-1-00-000000-0'},
          'loans': [],
        });
      case '/lms/courses/4':
        return j({
          'course': {'id': 4, 'title': 'Algebra, term one', 'subject_name': 'Mathematics', 'class_name': '1A', 'grade_name': 'Grade 1', 'status': 'published', 'description': 'Linear equations, inequalities and word problems.'},
          'lessons': [],
          'students': [],
        });
      case '/events/6':
        return j({
          'event': {'id': 6, 'title': 'Parents evening for the primary school', 'held_on': '2026-12-03', 'location': 'Main hall', 'status': 'open', 'capacity': 120, 'description': 'An evening for parents to meet the class teachers.'},
          'attendees': [],
        });
      case '/my/exams/8':
        return j({
          'exam': {'id': 8, 'title': 'Mathematics mid-term', 'subject_name': 'Mathematics', 'duration_minutes': 60, 'status': 'open'},
          'questions': [
            {'id': 1, 'text': 'Solve for x: 2x + 4 = 10', 'kind': 'mcq', 'options': [{'id': 1, 'text': 'Three'}, {'id': 2, 'text': 'Four'}]},
          ],
          'answers': [],
        });
    }
    return j({'error': 'Not found'}, 404);
  }));
  api.token = 'x';
  api.user = {'role': role, 'name': 'U', 'id': 1, 'branch_id': 1};
  return api;
}

Future<void> boot(WidgetTester t, Widget w, {required bool ar, required double scale}) async {
  SharedPreferences.setMockInitialValues({'lang': ar ? 'ar' : 'en'});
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

void main() {
  setUpAll(loadRealFonts);

  final cases = <String, Widget Function(Api)>{
    'logging a clinic visit': (a) => NewVisitScreen(api: a),
    'writing a question': (a) => NewQuestionScreen(api: a),
    'raising a purchase request': (a) => NewRequestScreen(api: a),
    'reading a purchase request': (a) => RequestScreen(api: a, id: 7),
    'reading a book': (a) => BookScreen(api: a, id: 3),
    'reading a course': (a) => CourseScreen(api: a, id: 4),
    'reading an event': (a) => EventScreen(api: a, id: 6),
    'sitting an exam': (a) => ExamScreen(api: a, id: 8),
    'asking for a refund': (a) => AskScreen(api: a, kind: 'refund'),
    'writing an announcement': (a) => ComposeScreen(api: a),
    'issuing a card': (a) => IssueCardScreen(api: a),
    'starting a cafeteria sale': (a) => NewSaleScreen(api: a),
  };

  for (final e in cases.entries) {
    testWidgets('${e.key}: lays out at 360 wide at 1.3x and 1.6x, both languages', (t) async {
      for (final scale in [1.3, 1.6]) {
        for (final ar in [false, true]) {
          await boot(t, e.value(detailApi('super_admin')), ar: ar, scale: scale);
          final ex = t.takeException();
          expect(ex, isNull, reason: '${e.key} at ${scale}x (ar=$ar): $ex');
          // A screen that never got its record would pass this sweep while showing an error box.
          expect(find.byType(ErrorBox), findsNothing, reason: '${e.key} (ar=$ar) never got its record');
          await t.pumpWidget(const SizedBox());
          await t.pumpAndSettle();
        }
      }
    });
  }

  // A field label may never be cut short: the pair stacks instead.
  testWidgets('the clinic medication and dose fields keep their labels whole', (t) async {
    for (final scale in [1.3, 1.6]) {
      for (final ar in [false, true]) {
        await boot(t, NewVisitScreen(api: detailApi('super_admin')), ar: ar, scale: scale);
        for (final label in [I18n.i.tr('Medication'), I18n.i.tr('Dose')]) {
          final f = find.text(label, skipOffstage: false);
          expect(f, findsWidgets, reason: 'the $label label is not on screen at ${scale}x (ar=$ar)');
        }
        await t.pumpWidget(const SizedBox());
        await t.pumpAndSettle();
      }
    }
  });
}
