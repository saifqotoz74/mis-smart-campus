// The screens you only reach by pushing: a FAB, a card, a tab. The app-wide sweep renders the tab
// screens, so a pushed screen was never laid out at 360 wide and 1.6 in any test, which is how the
// clinic's "Log a visit" row kept a Text that ran past the card edge. These render each of them with
// one real record, in the real fonts, at 1.3 and 1.6 in both languages.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mis_campus/api.dart';
import 'package:mis_campus/i18n.dart';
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
import 'package:mis_campus/screens/admissions.dart';
import 'package:mis_campus/screens/chat.dart';
import 'package:mis_campus/screens/export_screen.dart';
import 'package:mis_campus/screens/driver.dart';
import 'package:mis_campus/screens/grading.dart';
import 'package:mis_campus/screens/homework.dart';
import 'package:mis_campus/screens/import_students.dart';
import 'package:mis_campus/screens/new_application.dart';
import 'package:mis_campus/screens/new_leave.dart';
import 'package:mis_campus/screens/new_stock.dart';
import 'package:mis_campus/screens/quiz.dart';
import 'package:mis_campus/screens/teaching.dart';
import 'package:mis_campus/screens/transport.dart';
import 'package:mis_campus/screens/fees.dart';
import 'package:mis_campus/screens/grades.dart';
import 'package:mis_campus/screens/hr_plus.dart';
import 'package:mis_campus/screens/inventory.dart';
import 'package:mis_campus/screens/notifications.dart';
import 'package:mis_campus/screens/payroll_edit.dart';

import 'cut_short.dart';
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
      case '/years':
        return j({'years': [{'id': 1, 'name': '2026 / 2027', 'branch_id': 1}]});
      case '/grades':
        return j({'grades': [{'id': 1, 'name': 'Grade 1', 'branch_id': 1}]});
      case '/classes':
        return j({'classes': [{'id': 1, 'name': '1A', 'grade_name': 'Grade 1', 'grade_id': 1, 'year_id': 1, 'enrolled': 20, 'capacity': 30, 'branch_id': 1}]});
      case '/employees':
        return j({'employees': [{'id': 1, 'full_name': 'Mariam El Sayed'}]});
      case '/applications/12':
        return j({
          'application': {
            'id': 12, 'applicant_name': 'Youssef Abdelrahman Mohamed Sallam', 'status': 'waitlisted', 'grade_name': 'Grade 1', 'year_name': '2026 / 2027',
            'dob': '2019-04-12', 'guardian_name': 'Abdelrahman Mohamed Sallam', 'guardian_phone': '+201016181260', 'guardian_email': 'guardian@example.com',
            'interview_at': '2026-12-10T09:00:00Z', 'notes': 'The family moved from Alexandria in the summer and would like a place in the primary school.',
          },
        });
      case '/lms/quizzes/9/grading':
        return j({
          'pending': 2,
          'answers': [
            {
              'id': 1, 'full_name': 'Youssef Abdelrahman Mohamed Sallam', 'text': 'Explain how you would check the answer.',
              'answer': 'I would put the number back into the equation and see if both sides match.',
              'model_answer': 'Substitute the value for x and check that both sides are equal.', 'score': null, 'points': 5,
            },
            {'id': 2, 'full_name': 'Mariam El Sayed', 'text': 'Explain how you would check the answer.', 'answer': 'Work backwards.', 'model_answer': '', 'score': 3, 'points': 5},
          ],
        });
      case '/lms/quizzes/9/start':
        return j({
          'run_id': 1,
          'questions': [
            {'id': 1, 'text': 'Solve for x: 2x + 4 = 10', 'kind': 'mcq', 'options': ['Three', 'Four', 'Five', 'Six']},
            {'id': 2, 'text': 'Explain how you would check the answer you gave above.', 'kind': 'written'},
          ],
        });
      case '/transport/routes/5':
        return j({
          'route': {'id': 5, 'name': 'El Shorouk and Madinaty morning run', 'plate': 'ABC 1234', 'driver_name': 'Hassan Ibrahim', 'driver_phone': '+201001234567'},
          'stops': [
            {'id': 1, 'seq': 1, 'name': 'El Shorouk, gate two', 'pickup_time': '06:40'},
            {'id': 2, 'seq': 2, 'name': 'Madinaty, market square', 'pickup_time': '07:05'},
          ],
          'riders': [
            {'id': 1, 'full_name': 'Youssef Abdelrahman Mohamed Sallam', 'student_no': 'SHO-00001', 'stop': 'El Shorouk, gate two', 'today': '2026-12-07'},
            {'id': 2, 'full_name': 'Mariam El Sayed', 'student_no': 'SHO-00002', 'stop': 'Madinaty, market square', 'today': ''},
          ],
        });
      case '/homework/6/submissions':
        return j({
          'homework': {'id': 6, 'title': 'Essay on the water cycle', 'max_score': 20},
          'submissions': [
            {'id': 1, 'full_name': 'Youssef Abdelrahman Mohamed Sallam', 'submitted_at': '2026-12-05T18:00:00Z', 'graded_at': '2026-12-06T09:00:00Z', 'late': 0, 'score': 17},
            {'id': 2, 'full_name': 'Mariam El Sayed', 'submitted_at': '2026-12-06T21:00:00Z', 'graded_at': null, 'late': 1, 'score': null},
            {'id': 3, 'full_name': 'Omar Khaled', 'submitted_at': null, 'graded_at': null, 'late': 0, 'score': null},
          ],
        });
      case '/export/students':
        return j({'csv': 'full_name,student_no,class_name\nYoussef Abdelrahman Mohamed Sallam,SHO-00001,1A\nMariam El Sayed,SHO-00002,1B'});
      case '/students/import':
        return j({
          'rows': 3, 'valid': 2,
          'errors': [{'row': 2, 'error': 'The date of birth must be written as YYYY-MM-DD.'}],
        });
      case '/chat/threads/9':
        return j({
          'me': 1,
          'thread': {'id': 9, 'other': 'Mariam El Sayed'},
          'messages': [
            {'id': 1, 'sender_id': 2, 'body': 'Good morning. Youssef was not in class yesterday, is he well?'},
            {'id': 2, 'sender_id': 1, 'body': 'Good morning. He had a fever, he will be back tomorrow.'},
          ],
        });
      case '/chat/threads/9/poll':
        return j({
          'messages': [
            {'id': 3, 'sender_id': 2, 'body': 'Thank you for letting me know. I will send him the work he missed today.'},
          ],
        });
      case '/chat/threads/9/read':
        return j({'ok': true});
      case '/inventory/items/7/moves':
        return j({
          'item': {'id': 7, 'name': 'Whiteboard markers, assorted colours', 'sku': 'STA-0041', 'unit': 'box', 'qty': 4, 'reorder_level': 6},
          'moves': [
            {'id': 1, 'ts': '2026-12-04T09:00:00Z', 'delta': -2, 'qty': 4, 'reason': 'Issued to the science lab', 'by': 'Mona Fahmy', 'role': 'store'},
            {'id': 2, 'ts': '2026-11-28T11:30:00Z', 'delta': 6, 'qty': 6, 'reason': 'Delivery from the supplier', 'by': 'Hassan Ibrahim', 'role': 'store'},
          ],
        });
      case '/trainings/4':
        return j({
          'training': {'id': 4, 'title': 'First aid for the primary school', 'provider': 'The Egyptian Red Crescent', 'held_on': '2026-11-15', 'hours': 6, 'status': 'done'},
          'attendees': [
            {'id': 1, 'full_name': 'Mariam El Sayed', 'status': 'attended'},
            {'id': 2, 'full_name': 'Omar Khaled', 'status': 'absent'},
          ],
        });
      case '/openings/3/candidates':
        return j({
          'opening': {'id': 3, 'title': 'Grade 1 class teacher', 'description': 'A full time class teacher for grade 1, starting in January.', 'status': 'open'},
          'candidates': [
            {'id': 1, 'full_name': 'Nourhan Adel', 'stage': 'interview', 'email': 'nourhan@example.com', 'phone': '+201001234567', 'note': 'Two years in a British curriculum school.'},
            {'id': 2, 'full_name': 'Khaled Mostafa', 'stage': 'new', 'email': '', 'phone': '+201009876543', 'note': ''},
          ],
        });
      case '/employees/2/reviews':
        return j({'reviews': [
          {'id': 1, 'period': '2026 / 2027 first term', 'average': 4.4, 'punctuality': 5, 'quality': 4, 'initiative': 4, 'teamwork': 5, 'comments': 'Reliable and well prepared.'},
        ]});
      case '/employees/2/trainings':
        return j({'trainings': [
          {'id': 1, 'title': 'First aid for the primary school', 'held_on': '2026-11-15', 'expires_on': '2028-11-15', 'total_hours': 6},
        ]});
      case '/assessments/4':
        return j({
          'assessment': {'id': 4, 'subject_name': 'Mathematics', 'max_score': 20, 'weight': 30},
          'roster': [
            {'student_id': 1, 'full_name': 'Youssef Abdelrahman Mohamed Sallam', 'student_no': 'SHO-00001', 'score': 17},
            {'student_id': 2, 'full_name': 'Mariam El Sayed', 'student_no': 'SHO-00002', 'score': null},
          ],
        });
      case '/payroll/3':
        return j({
          'run': {'id': 3, 'month': '2026-11', 'status': 'draft'},
          'payslips': [
            {'id': 1, 'full_name': 'Mariam El Sayed', 'base_cents': 800000, 'allowances_cents': 50000, 'deductions_cents': 12000, 'net_cents': 838000, 'unpaid_days': 0},
            {'id': 2, 'full_name': 'Omar Khaled', 'base_cents': 650000, 'allowances_cents': 0, 'deductions_cents': 32500, 'net_cents': 617500, 'unpaid_days': 2},
          ],
        });
      case '/driver/route':
        return j({
          'driver': 'Omar',
          'route': {'id': 1, 'name': 'Route A - Nasr City', 'plate': 'ABC 1234'},
          'stops': [{'id': 1, 'name': 'Gate', 'seq': 1, 'pickup_time': '07:00'}],
          'riders': [
            {'id': 7, 'full_name': 'Youssef Abdelrahman Mohamed Sallam', 'stop': 'Gate', 'seq': 1, 'today': 'dropped_off'},
            {'id': 8, 'full_name': 'Mariam El Sayed', 'stop': 'Gate', 'seq': 1, 'today': ''},
          ],
        });
      case '/notifications':
        return j({'unread': 2, 'notifications': [
          {'id': 1, 'title': 'A new application for grade 1', 'body': 'Youssef Abdelrahman Mohamed Sallam applied for a place in grade 1.', 'kind': 'admissions', 'created_at': '2026-12-07T08:00:00Z', 'read_at': null},
          {'id': 2, 'title': 'An invoice is overdue', 'body': 'The invoice for Mariam El Sayed was due on 1 December.', 'kind': 'fees', 'created_at': '2026-12-02T08:00:00Z', 'read_at': '2026-12-02T09:00:00Z'},
        ]});
      case '/my/alerts':
        return j({'alerts': [
          {'id': 1, 'title': 'School closed tomorrow', 'body': 'The school is closed tomorrow because of the weather.', 'acked': null},
        ]});
      case '/invoices/9':
        return j({
          'invoice': {'id': 9, 'student_name': 'Youssef Abdelrahman Mohamed Sallam', 'student_no': 'SHO-00001', 'description': 'Term 1 tuition - Grade 1', 'amount_cents': 900000, 'discount_cents': 50000, 'paid_cents': 300000, 'balance_cents': 550000, 'due_on': '2026-12-01', 'state': 'partly_paid'},
          'payments': [
            {'id': 1, 'paid_on': '2026-11-20', 'amount_cents': 300000, 'method': 'bank', 'received_by_name': 'Mona Fahmy'},
          ],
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
    // The thirteen that had no layout test at all, or only a 1.0 English behavioural one.
    'planning a lesson': (a) => PlanForm(api: a),
    'editing a lesson plan': (a) => PlanForm(api: a, plan: {
          'id': 3,
          'topic': 'Adding and subtracting fractions with different denominators',
          'objectives': 'By the end of the week the class can add two fractions with different denominators.',
          'activities': 'Worked examples on the board, then pairs on the worksheet, then a short quiz.',
          'resources': 'Textbook pages 44 to 47, the fraction strips, the whiteboard.',
          'homework_note': 'Finish the worksheet. Bring the fraction strips back on Thursday.',
        }),
    'reading an application': (a) => ApplicationScreen(api: a, id: 12),
    'choosing an export': (a) => ExportScreen(api: a),
    'one export sheet': (a) => ExportView(api: a, path: '/export/students', title: 'Students'),
    'marking written answers': (a) => GradingScreen(api: a, id: 9, title: 'Quiz 1'),
    'importing students': (a) => ImportStudentsScreen(api: a),
    'adding an application': (a) => NewApplicationScreen(api: a),
    'adding an item': (a) => NewItemScreen(api: a),
    'asking for leave': (a) => NewLeaveScreen(api: a),
    'adding a supplier': (a) => NewSupplierScreen(api: a),
    'sitting a quiz': (a) => QuizScreen(api: a, id: 9, title: 'Quiz 1'),
    'reading a route': (a) => RouteScreen(api: a, id: 5),
    'reading submissions': (a) => SubmissionsScreen(api: a, id: 6, title: 'Essay on the water cycle'),
    'a message thread': (a) => ThreadScreen(api: a, id: 9, title: 'Mariam El Sayed'),
    // The rest of the pushed screens, which only had a 1.0 and 1.3 behavioural test before.
    'reading a stock item': (a) => ItemScreen(api: a, id: 7),
    'reading a training': (a) => TrainingScreen(api: a, id: 4),
    'reading a job opening': (a) => OpeningScreen(api: a, id: 3),
    'reading a staff record': (a) => EmployeeScreen(api: a, employee: {'id': 2, 'full_name': 'Mariam El Sayed', 'job_title': 'Grade 1 class teacher', 'phone': '+201001234567'}),
    'entering scores': (a) => ScoresScreen(api: a, assessmentId: 4, title: 'Quiz 1'),
    'reading a payroll run': (a) => PayrollRunScreen(api: a, id: 3),
    'reading notifications': (a) => NotificationsScreen(api: a),
    'reading an invoice': (a) => InvoiceScreen(api: a, id: 9),
    'the bus a driver drives': (a) => DriverScreen(api: a, token: 'x', name: 'Omar'),
  };

  for (final e in cases.entries) {
    testWidgets('${e.key}: lays out at 360 wide at 1.3x and 1.6x, both languages', (t) async {
      for (final scale in [1.3, 1.6]) {
        for (final ar in [false, true]) {
          await boot(t, e.value(detailApi('super_admin')), ar: ar, scale: scale);
          final ex = t.takeException();
          expect(ex, isNull, reason: '${e.key} at ${scale}x (ar=$ar): $ex');
          final cut = cutShort(t);
          expect(cut, isEmpty, reason: '${e.key} at ${scale}x (ar=$ar) cut short: ${cut.join('; ')}');
          final dot = danglingSeparator(t);
          expect(dot, isEmpty, reason: '${e.key} at ${scale}x (ar=$ar) ends a line with a separator: ${dot.join('; ')}');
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

  // The thread polls on a timer. Rather than shortening the interval, let the test clock fire it,
  // so what is proven is the layout after a poll, not a schedule nobody ships.
  testWidgets('a message thread: a poll lands and the bubbles still lay out at 1.6x', (t) async {
    for (final scale in [1.3, 1.6]) {
      for (final ar in [false, true]) {
        await boot(t, ThreadScreen(api: detailApi('parent'), id: 9, title: 'Mariam El Sayed'), ar: ar, scale: scale);
        expect(t.takeException(), isNull, reason: 'the thread before the poll at ${scale}x (ar=$ar)');
        expect(find.text(I18n.i.tr('Write a message')), findsOneWidget, reason: 'the parent has no composer at ${scale}x (ar=$ar)');
        await t.pump(const Duration(seconds: 8));
        await t.pump();
        await t.pumpAndSettle();
        final ex = t.takeException();
        expect(ex, isNull, reason: 'the thread after one poll at ${scale}x (ar=$ar): $ex');
        expect(find.textContaining('I will send him the work he missed'), findsOneWidget,
            reason: 'the polled message never reached the thread at ${scale}x (ar=$ar)');
        await t.pumpWidget(const SizedBox());
        await t.pumpAndSettle();
      }
    }
  });

  // The import screen's real content is the check result, so render it: stat row, an error card, and
  // the line that says nothing was added.
  testWidgets('importing students: the check result lays out at 1.6x', (t) async {
    for (final scale in [1.3, 1.6]) {
      for (final ar in [false, true]) {
        await boot(t, ImportStudentsScreen(api: detailApi('principal')), ar: ar, scale: scale);
        await t.enterText(find.byType(TextField), 'Full Name,DOB,Gender\nYoussef Abdelrahman Mohamed Sallam,2019-04-12,male\nMariam El Sayed,not-a-date,female\nOmar Khaled,2019-08-01,male');
        await t.pump();
        await t.scrollUntilVisible(find.text(I18n.i.tr('Check the file')), 200, scrollable: find.byType(Scrollable).first);
        await t.ensureVisible(find.text(I18n.i.tr('Check the file')));
        await t.pumpAndSettle();
        await t.tap(find.text(I18n.i.tr('Check the file')));
        await t.pumpAndSettle();
        final ex = t.takeException();
        expect(ex, isNull, reason: 'the import check result at ${scale}x (ar=$ar): $ex');
        expect(find.byType(ErrorBox), findsNothing, reason: 'the check never reached the server at ${scale}x (ar=$ar)');
        expect(find.text(I18n.i.tr('Check result')), findsOneWidget, reason: 'the check never ran at ${scale}x (ar=$ar)');
        // The result sits below an eight line box that scrolls itself, so walk the list to its end
        // rather than dragging over the box: the whole list has to lay out, not just the top of it.
        final list = t.state<ScrollableState>(find.byType(Scrollable).first).position;
        list.jumpTo(list.maxScrollExtent);
        await t.pumpAndSettle();
        final ex2 = t.takeException();
        expect(ex2, isNull, reason: 'the import problem row at ${scale}x (ar=$ar): $ex2');
        expect(find.textContaining('must be written as YYYY-MM-DD'), findsOneWidget,
            reason: 'the problem row is not on screen at ${scale}x (ar=$ar)');
        await t.pumpWidget(const SizedBox());
        await t.pumpAndSettle();
      }
    }
  });

  // A picker with no options is a screen that never got its list, and these three show a bare line
  // of red text when their list fails, which the sweep's ErrorBox guard would not catch.
  testWidgets('the forms that open with a picker get their lists', (t) async {
    final forms = <String, (Widget Function(Api), String)>{
      'lesson plan': ((a) => PlanForm(api: a), 'Class'),
      'new application': ((a) => NewApplicationScreen(api: a), 'School year'),
      'new leave request': ((a) => NewLeaveScreen(api: a), 'Staff member'),
    };
    for (final e in forms.entries) {
      for (final scale in [1.3, 1.6]) {
        for (final ar in [false, true]) {
          await boot(t, e.value.$1(detailApi('teacher')), ar: ar, scale: scale);
          expect(t.takeException(), isNull, reason: '${e.key} at ${scale}x (ar=$ar)');
          expect(find.text(I18n.i.tr(e.value.$2)), findsWidgets, reason: '${e.key} has no ${e.value.$2} picker at ${scale}x (ar=$ar)');
          expect(find.byType(LinearProgressIndicator), findsNothing, reason: '${e.key} never got its list at ${scale}x (ar=$ar)');
          expect(find.byType(Skeleton), findsNothing, reason: '${e.key} is still loading at ${scale}x (ar=$ar)');
          await t.pumpWidget(const SizedBox());
          await t.pumpAndSettle();
        }
      }
    }
  });
}
