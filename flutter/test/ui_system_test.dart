// The three rules this branch is about, checked on every screen that takes an API: one filled
// action per region, an empty state that says something, and a layout that survives a larger
// system text. Every screen here answers with empty lists, which is the state the owner
// complained about, so the empty state is what is on screen at 1.0, 1.3 and 1.6.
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

import 'cut_short.dart';
import 'real_fonts.dart';

import 'package:mis_campus/screens/academics.dart';
import 'package:mis_campus/screens/account.dart';
import 'package:mis_campus/screens/admin.dart';
import 'package:mis_campus/screens/admissions.dart';
import 'package:mis_campus/screens/attendance.dart';
import 'package:mis_campus/screens/bi.dart';
import 'package:mis_campus/screens/cafeteria.dart';
import 'package:mis_campus/screens/chat.dart';
import 'package:mis_campus/screens/clinic.dart';
import 'package:mis_campus/screens/comms.dart';
import 'package:mis_campus/screens/courses.dart';
import 'package:mis_campus/screens/events.dart';
import 'package:mis_campus/screens/exams.dart';
import 'package:mis_campus/screens/fees.dart';
import 'package:mis_campus/screens/grades.dart';
import 'package:mis_campus/screens/home.dart';
import 'package:mis_campus/screens/homework.dart';
import 'package:mis_campus/screens/hr.dart';
import 'package:mis_campus/screens/hr_plus.dart';
import 'package:mis_campus/screens/inventory.dart';
import 'package:mis_campus/screens/library.dart';
import 'package:mis_campus/screens/lmsstats.dart';
import 'package:mis_campus/screens/notifications.dart';
import 'package:mis_campus/screens/office.dart';
import 'package:mis_campus/screens/payroll_edit.dart';
import 'package:mis_campus/screens/portal.dart';
import 'package:mis_campus/screens/procure.dart';
import 'package:mis_campus/screens/questions.dart';
import 'package:mis_campus/screens/smartid.dart';
import 'package:mis_campus/screens/students.dart';
import 'package:mis_campus/screens/teaching.dart';
import 'package:mis_campus/screens/timetable.dart';
import 'package:mis_campus/screens/transport.dart';

/// Every list comes back empty. That is the point: the empty state is the screen.
///
/// The nine keys a screen reads without a null check get an empty list, and the two it reads as a
/// map get an empty map, so a screen that assumes the server always sends a list still renders
/// its empty state here instead of throwing.
const _listKeys = ['alerts', 'classes', 'messages', 'notifications', 'options', 'questions', 'roster', 'students', 'subjects', 'terms', 'threads', 'years'];
const _mapKeys = ['certificate', 'student'];

Api emptyApi(String role) {
  final empty = <String, Object?>{for (final k in _listKeys) k: <Object?>[], for (final k in _mapKeys) k: <String, Object?>{}};
  final api = Api(client: MockClient((r) async {
    final p = r.url.path.replaceFirst('/api/v1', '');
    final body = <String, Object?>{...empty};
    if (p == '/dashboard') body['students'] = 312;
    return http.Response(jsonEncode(body), 200, headers: {'content-type': 'application/json'});
  }));
  api.token = 'x';
  api.user = {'role': role, 'name': 'Nour', 'id': 1, 'branch_id': 2};
  return api;
}

Future<void> bootScale(WidgetTester t, Widget w, {required double scale, required bool ar}) async {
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

typedef ScreenBuilder = Widget Function(Api);

final screens = <String, ScreenBuilder>{
  'home': (a) => HomeScreen(api: a),
  'students': (a) => StudentsScreen(api: a),
  'attendance': (a) => AttendanceScreen(api: a),
  'grades': (a) => GradesScreen(api: a),
  'courses': (a) => CoursesScreen(api: a),
  'my homework': (a) => MyHomeworkScreen(api: a),
  'homework': (a) => HomeworkScreen(api: a),
  'timetable': (a) => TimetableScreen(api: a),
  'fees': (a) => FeesScreen(api: a),
  'chat': (a) => ChatScreen(api: a),
  'library': (a) => LibraryScreen(api: a),
  'my library': (a) => MyLibraryScreen(api: a),
  'events': (a) => EventsScreen(api: a),
  'clinic': (a) => ClinicScreen(api: a),
  'admissions': (a) => AdmissionsScreen(api: a),
  'cafeteria': (a) => CafeteriaScreen(api: a),
  'transport': (a) => TransportScreen(api: a),
  'my exams': (a) => MyExamsScreen(api: a),
  'questions': (a) => QuestionsScreen(api: a),
  'comms': (a) => CommsScreen(api: a),
  'portal': (a) => PortalScreen(api: a),
  'bi': (a) => BiScreen(api: a),
  'inventory': (a) => InventoryScreen(api: a),
  'smart id': (a) => SmartIdScreen(api: a),
  'procurement': (a) => ProcureScreen(api: a),
  'lms stats': (a) => LmsStatsScreen(api: a),
  'hr': (a) => HrScreen(api: a),
  'office': (a) => OfficeScreen(api: a),
  'academics': (a) => AcademicsScreen(api: a),
  'admin': (a) => AdminScreen(api: a),
  'teaching': (a) => TeachingScreen(api: a),
  'notifications': (a) => NotificationsScreen(api: a),
  'payroll': (a) => PayrollTab(api: a),
};

void main() {
  // The notifications header is reached only by the bell, so the rig cannot open it by URL. This is
  // the header itself: a trailing action with a long label at 1.6 may take at most 60% of the row,
  // and its own words wrap inside that instead of pushing the row past the screen edge.
  testWidgets('a section header action with a long label stays inside its share of the row', (t) async {
    for (final ar in [false, true]) {
      SharedPreferences.setMockInitialValues({'lang': ar ? 'ar' : 'en'});
      await I18n.i.load(json: File('assets/ar.json').readAsStringSync());
      await t.binding.setSurfaceSize(const Size(360, 800));
      for (final scale in [1.3, 1.6]) {
        await t.pumpWidget(MaterialApp(
          theme: realFontTheme(I18n.i.ar),
          builder: (c, ch) => MediaQuery(data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(scale)), child: ch!),
          home: Scaffold(
            body: SectionTitle('Latest', trailing: TextButton(onPressed: () {}, child: const Text('Mark all read'))),
          ),
        ));
        await t.pumpAndSettle();
        expect(t.takeException(), isNull, reason: 'the header overflowed at ${scale}x (ar=$ar)');
        final row = t.getRect(find.byType(Row).first);
        final action = t.getRect(find.byType(TextButton));
        expect(action.width, lessThanOrEqualTo(row.width * 0.6 + 1), reason: 'the action took more than its share at ${scale}x (ar=$ar): $action in $row');
        expect(t.getRect(find.text('Latest')).width, greaterThan(0), reason: 'the title was squeezed to nothing at ${scale}x (ar=$ar)');
        await t.pumpWidget(const SizedBox());
        await t.pumpAndSettle();
      }
    }
  });


  // The real fonts are loaded once, before any tree is built: loading them inside a test schedules
  // a system-fonts relayout after the tree is gone.
  setUpAll(loadRealFonts);

  // A state you read must not look like a control you press. The badge carries no fill; the chip
  // keeps its own, which is what makes the difference visible on a screen that has both.
  testWidgets('a state badge carries no fill, a control keeps one', (t) async {
    for (final ar in [false, true]) {
      await bootScale(t, Column(children: [const Pill('Paid', color: okColor), ChoiceChip(label: Text('Paid'), selected: true, onSelected: (_) {})]), scale: 1.6, ar: ar);
      final box = t.widget<Container>(find.descendant(of: find.byType(Pill), matching: find.byType(Container)).first).decoration! as BoxDecoration;
      expect(box.color, anyOf(isNull, Colors.transparent), reason: 'the badge is filled (ar=$ar)');
      expect(box.border, isNotNull, reason: 'the badge has no outline to carry its colour (ar=$ar)');
      final chipTheme = Theme.of(t.element(find.byType(ChoiceChip))).chipTheme;
      expect(chipTheme.selectedColor?.a ?? 0, greaterThan(0), reason: 'the selected chip lost its fill (ar=$ar)');
      await t.pumpWidget(const SizedBox());
      await t.pumpAndSettle();
    }
  });

  // 1.3 and 1.6 are the two scales the owner asked for, in both languages, at 360 wide.
  for (final e in screens.entries) {
    testWidgets('${e.key}: lays out at 1.3x and 1.6x, both languages, and its empty state speaks', (t) async {
      for (final scale in [1.3, 1.6]) {
        for (final ar in [false, true]) {
          await bootScale(t, e.value(emptyApi('branch_admin')), scale: scale, ar: ar);
          final ex = t.takeException();
          expect(ex, isNull, reason: '${e.key} at ${scale}x (ar=$ar): $ex');
          for (final el in find.byType(EmptyBox).evaluate()) {
            final box = el.widget as EmptyBox;
            expect(box.text.trim().split(RegExp(r'\s+')).length, greaterThan(2), reason: '${e.key} (ar=$ar) prints "${box.text}" for an empty list, which is a bare word and not a sentence');
          }
          await t.pumpWidget(const SizedBox());
          await t.pumpAndSettle();
        }
      }
    });
  }

  for (final e in screens.entries) {
    testWidgets('${e.key}: one filled action on the screen, for every role', (t) async {
      for (final role in ['super_admin', 'branch_admin', 'teacher', 'finance', 'parent', 'student']) {
        await bootScale(t, e.value(emptyApi(role)), scale: 1.0, ar: false);
        // A screen that failed to load shows Retry instead of its own actions; that is the error
        // state, not a design decision about weight, so it is not counted here.
        if (find.byType(ErrorBox).evaluate().isEmpty) {
          final body = find.descendant(of: find.byType(Scaffold), matching: find.byType(FilledButton));
          expect(body.evaluate().length, lessThanOrEqualTo(1), reason: '${e.key} ($role) shows ${body.evaluate().length} filled actions at once');
        }
        await t.pumpWidget(const SizedBox());
        await t.pumpAndSettle();
      }
    });
  }

  // The complaint was a bare sentence: "You have no notification yet." with nothing about what
  // belongs there or what to do. Every empty state now carries a detail line under it. The ones
  // below are exempt because the text itself already says the whole thing.
  test('every empty state says what will appear there, or why nothing will', () {
    final exempt = <String, String>{
      'smartid.dart|No card has been issued yet': 'the sentence already says what a card shows',
      'clinic.dart|No vaccine is overdue': 'a good-news state: nothing is missing and there is nothing to do',
      'shell.dart|This screen is not in the app yet': 'it already gives the next step: open the website',
      'exams.dart|Handed in.': 'a result, not an empty state',
      'exams.dart|You already handed this in.': 'a result, not an empty state',
      'office.dart|No request is waiting for a decision': 'the text says what appears here and the box carries the action',
    };
    final misses = <String>[];
    final files = Directory('lib/screens').listSync().whereType<File>().where((f) => f.path.endsWith('.dart'));
    for (final f in files) {
      final src = f.readAsStringSync();
      final name = f.path.split('/').last;
      for (var i = src.indexOf('EmptyBox('); i >= 0; i = src.indexOf('EmptyBox(', i + 1)) {
        var depth = 0, j = i + 'EmptyBox'.length;
        for (; j < src.length; j++) {
          if (src[j] == '(') depth++;
          if (src[j] == ')') {
            depth--;
            if (depth == 0) break;
          }
        }
        final call = src.substring(i, j);
        if (call.contains('detail:')) continue;
        final excused = exempt.keys.any((k) => k.split('|')[0] == name && call.contains(k.split('|')[1]));
        if (!excused) misses.add('$name: ${call.replaceAll(RegExp(r'\s+'), ' ').substring(0, 100)}');
      }
    }
    expect(misses, isEmpty, reason: 'an empty state with no detail line: ${misses.join(' ; ')}');
  });

  // The card line is where the joined values live on most screens, so the separator rule is proven
  // through InfoCard as well as through a bare Text.
  testWidgets('a card line never ends with a separator', (t) async {
    for (final ar in [false, true]) {
      await bootScale(
          t,
          const Scaffold(
              body: Padding(
            padding: EdgeInsets.all(8),
            child: InfoCard(icon: Icons.school, title: 'Grade 1 class', lines: [
              ['Term 1 tuition for the whole year', 'Grade 1', 'Mariam El Sayed'],
            ]),
          )),
          scale: 1.6,
          ar: ar);
      expect(danglingSeparator(t), isEmpty, reason: 'a card line ends with a separator (ar=$ar)');
      for (final part in ['tuition', 'Mariam', 'Sayed']) {
        expect(find.textContaining(part), findsWidgets, reason: '$part is missing from the card (ar=$ar)');
      }
      await t.pumpWidget(const SizedBox());
      await t.pumpAndSettle();
    }
  });
}
