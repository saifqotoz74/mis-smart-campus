// Rows that hold a real record, not an empty state, at 360 wide and two text scales.
//
// The empty-state sweep in ui_system_test.dart never lays out a populated row, so a Row that
// only overflows once a card has a name, a number and a pill in it slips through. These are the
// screens where that happened: the assessment card, the score field, the leave decision row, the
// stock figures and the HR record cards. Each case renders one record and asserts nothing
// overflows.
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

import 'real_fonts.dart';

import 'package:mis_campus/screens/grades.dart';
import 'package:mis_campus/screens/hr.dart';
import 'package:mis_campus/screens/hr_plus.dart';
import 'package:mis_campus/screens/inventory.dart';
import 'package:mis_campus/screens/payroll_edit.dart';

/// One plausible record for every list these screens read, long enough to be a real name and a
/// real amount rather than a stub.
Api recordApi(String role) {
  final api = Api(client: MockClient((r) async {
    final p = r.url.path.replaceFirst('/api/v1', '');
    Map<String, Object?> body;
    switch (p) {
      case '/classes':
        body = {
          'classes': [
            {'id': 1, 'grade_name': 'Grade 10', 'name': 'A', 'enrolled': 28, 'year_id': 1}
          ]
        };
      case '/classes/1/assessments':
        body = {
          'assessments': [
            {'id': 5, 'title': 'Algebra quiz one', 'subject_name': 'Mathematics', 'kind': 'quiz', 'held_on': '2026-11-20', 'scored': 3, 'max_score': 20, 'weight': 10}
          ]
        };
      case '/assessments/5':
        body = {
          'assessment': {'id': 5, 'title': 'Algebra quiz one', 'subject_name': 'Mathematics', 'max_score': 20, 'weight': 10},
          'roster': [
            {'student_id': 1, 'full_name': 'Youssef Abdelrahman Mohamed Sallam', 'student_no': 'ST-2026-0142', 'score': 17.5},
            {'student_id': 2, 'full_name': 'Mariam El Sayed', 'student_no': 'ST-2026-0143', 'score': 9},
          ]
        };
      case '/employees':
        body = {
          'employees': [
            {'id': 1, 'full_name': 'Abdelrahman Mohamed Sallam', 'job_title': 'Mathematics teacher', 'department': 'Science and mathematics', 'base_salary_cents': 1250000}
          ]
        };
      case '/leave':
        body = {
          'leave': [
            {'id': 1, 'full_name': 'Abdelrahman Mohamed Sallam', 'status': 'pending', 'kind': 'sick', 'from_on': '2026-11-20', 'to_on': '2026-11-24', 'reason': 'Hospital appointment for the second day, back the day after.'}
          ]
        };
      case '/inventory/items':
        body = {
          'items': [
            {'id': 1, 'name': 'A4 paper ream', 'sku': 'SKU-004512', 'location': 'Store room B', 'qty': 1200, 'unit': 'pieces', 'low': true}
          ]
        };
      case '/inventory/items/1/moves':
        body = {
          'item': {'name': 'A4 paper ream', 'sku': 'SKU-004512', 'qty': 1200, 'unit': 'pieces', 'reorder_level': 50},
          'moves': [
            {'delta': -2, 'reason': 'Given to the front office for printing', 'ts': '2026-11-20', 'by': 'Nour'}
          ]
        };
      case '/payroll':
        body = {
          'runs': [
            {'id': 1, 'month': '2026-11-01', 'status': 'draft', 'total_net_cents': 4523000, 'slips': 34}
          ]
        };
      case '/payroll/1':
        body = {
          'run': {'month': '2026-11-01', 'status': 'draft'},
          'payslips': [
            {'full_name': 'Abdelrahman Mohamed Sallam', 'base_cents': 1250000, 'allowances_cents': 250000, 'deductions_cents': 100000, 'unpaid_days': 2, 'net_cents': 1400000}
          ]
        };
      case '/openings':
        body = {
          'openings': [
            {'id': 1, 'title': 'Mathematics teacher', 'department': 'Science and mathematics', 'status': 'open', 'candidates': 7}
          ]
        };
      case '/openings/1/candidates':
        body = {
          'opening': {'title': 'Mathematics teacher', 'status': 'open', 'description': 'Grade 10 and 11, full time.'},
          'candidates': [
            {'full_name': 'Abdelrahman Mohamed Sallam', 'stage': 'interview', 'phone': '+201016181260', 'email': 'abdelrahman.sallam@example.com', 'note': 'Second interview booked for Sunday.'}
          ]
        };
      case '/trainings':
        body = {
          'trainings': [
            {'id': 1, 'title': 'First aid refresher', 'held_on': '2026-11-10', 'hours': 6, 'completed': 12, 'attendees': 20}
          ]
        };
      case '/trainings/1':
        body = {
          'training': {'title': 'First aid refresher', 'provider': 'Red Crescent', 'held_on': '2026-11-10', 'hours': 6},
          'attendees': [
            {'full_name': 'Abdelrahman Mohamed Sallam', 'status': 'enrolled'}
          ]
        };
      case '/employees/1/reviews':
        body = {
          'reviews': [
            {'period': '2026 Q3', 'quality': 4, 'teamwork': 4, 'punctuality': 5, 'initiative': 3, 'comments': 'Steady through the term.', 'average': 4.0}
          ]
        };
      case '/employees/1/trainings':
        body = {
          'trainings': [
            {'title': 'First aid refresher', 'held_on': '2026-11-10', 'expires_on': '2027-11-10', 'status': 'completed', 'expired': false}
          ],
          'total_hours': 12
        };
      default:
        body = {};
    }
    return http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json'});
  }));
  api.token = 'x';
  api.user = {'role': role, 'name': 'Nour', 'id': 1, 'branch_id': 2};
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

void main() {
  // The real fonts are loaded once, before any tree is built: loading them inside a test schedules
  // a system-fonts relayout after the tree is gone.
  setUpAll(loadRealFonts);

  final cases = <String, Widget Function(Api)>{
    'the assessment card': (a) => GradesScreen(api: a),
    'the score field': (a) => ScoresScreen(api: a, assessmentId: 5, title: 'Algebra quiz one'),
    'the staff card': (a) => HrScreen(api: a),
    'a stock item': (a) => ItemScreen(api: a, id: 1),
    'a payroll run': (a) => PayrollTab(api: a),
    'a payroll payslip': (a) => PayrollRunScreen(api: a, id: 1),
    'a job opening': (a) => HiringTab(api: a),
    'a candidate': (a) => OpeningScreen(api: a, id: 1),
    'a training': (a) => TrainingTab(api: a),
    'a training attendee': (a) => TrainingScreen(api: a, id: 1),
    'an employee record': (a) => EmployeeScreen(api: a, employee: {'id': 1, 'full_name': 'Abdelrahman Mohamed Sallam', 'job_title': 'Mathematics teacher'}),
  };
  for (final ar in [false, true]) {
    for (final scale in [1.0, 1.3]) {
      for (final e in cases.entries) {
        testWidgets('${e.key} fits at 360 in ${ar ? 'Arabic' : 'English'} at ${scale}x', (t) async {
          await boot(t, e.value(recordApi('super_admin')), ar: ar, scale: scale);
          expect(t.takeException(), isNull);
        });
      }
      // The leave tab is behind a tab, so it gets its own case: the decision buttons are the row
      // that used to run off the card once the labels grew.
      testWidgets('a leave request fits at 360 in ${ar ? 'Arabic' : 'English'} at ${scale}x', (t) async {
        await boot(t, HrScreen(api: recordApi('super_admin')), ar: ar, scale: scale);
        await t.tap(find.byType(Tab).at(1));
        await t.pumpAndSettle();
        expect(t.takeException(), isNull);
      });
    }
  }
}
