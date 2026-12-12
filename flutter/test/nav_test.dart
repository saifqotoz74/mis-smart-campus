import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:mis_campus/nav.dart';
import 'package:mis_campus/screens/office.dart';

/// The menu the app shipped before the restructure (lib/nav.dart at c43bc36): the
/// contract the new menu must not change.
const legacy = <String, List<String>>{
  "super_admin": ["", "bi", "students", "admissions", "attendance", "grades", "library", "events", "smartid", "comms", "chat", "clinic", "cafeteria", "transport", "inventory", "procure", "questions", "lms", "lmsstats", "homework", "teacher", "timetable", "hr", "office", "fees", "academics", "admin", "account"],
  "executive": ["", "bi", "students", "admissions", "attendance", "grades", "library", "events", "comms", "cafeteria", "transport", "inventory", "procure", "questions", "lms", "lmsstats", "timetable", "hr", "office", "fees", "academics", "admin", "account"],
  "branch_admin": ["", "bi", "students", "admissions", "attendance", "grades", "library", "events", "smartid", "comms", "chat", "clinic", "cafeteria", "transport", "inventory", "procure", "questions", "lms", "lmsstats", "homework", "teacher", "timetable", "hr", "office", "fees", "academics", "admin", "account"],
  "principal": ["", "bi", "students", "admissions", "attendance", "grades", "library", "events", "comms", "cafeteria", "transport", "inventory", "procure", "lms", "lmsstats", "homework", "teacher", "timetable", "office", "fees", "academics", "admin", "account"],
  "teacher": ["", "bi", "students", "attendance", "grades", "library", "events", "chat", "procure", "questions", "lms", "lmsstats", "homework", "teacher", "timetable", "office", "account"],
  "finance": ["", "bi", "students", "events", "cafeteria", "inventory", "procure", "office", "fees", "account"],
  "parent": ["portal", "chat", "lms", "account"],
  "student": ["portal", "mylib", "myexams", "lms", "myhw", "account"],
};

/// The permission list GET /me returns for each role: read from the server's own table (lib/app.js
/// PERMS), so a change there reaches this test and nothing here restates it.
final Map<String, List<String>> perms = () {
  final r = Process.runSync('node', ['-e', "process.stdout.write(JSON.stringify(require('../lib/app.js').PERMS))"]);
  if (r.exitCode != 0) throw StateError('could not read PERMS from the server: ${r.stderr}');
  return {for (final e in (jsonDecode(r.stdout as String) as Map).entries) '${e.key}': (e.value as List).map((x) => '$x').toList()};
}();

void main() {
  test('every role still sees exactly the destinations it shipped with', () {
    for (final e in legacy.entries) {
      expect(destsFor(e.key).map((d) => d.route).toList(), e.value, reason: e.key);
    }
  });

  test('the server permission list alone gives the same menu', () {
    for (final e in legacy.entries) {
      expect(destsFor(e.key, perms: perms[e.key]!).map((d) => d.route).toList(), e.value, reason: e.key);
    }
  });

  test('a door the server has a permission for is open to exactly the roles that hold it, staff jobs included', () {
    for (final e in perms.entries) {
      final role = e.key;
      final shown = destsFor(role, perms: e.value).map((d) => d.route).toSet();
      for (final d in dests) {
        final p = d.perm;
        if (p == null) continue;
        final holds = e.value.contains('*') || p.split(',').any(e.value.contains);
        expect(shown.contains(d.route), holds, reason: '$role and ${d.route}: permission $p, held: $holds');
      }
    }
  });

  test('nurse, librarian and accounts are not offered a door they hold no permission for', () {
    for (final role in ['nurse', 'librarian', 'accounts']) {
      final held = perms[role]!;
      for (final d in destsFor(role, perms: held)) {
        final p = d.perm;
        if (p == null) {
          expect(['', 'account'], contains(d.route), reason: '$role is offered ${d.route}, which the server gives no permission for');
        } else {
          expect(p.split(',').any(held.contains), true, reason: '$role is offered ${d.route} without $p');
        }
      }
    }
  });

  test('Office shows the visitors and alumni tabs to exactly the roles whose list holds visitors:read', () {
    for (final e in perms.entries) {
      final holds = e.value.contains('*') || e.value.contains('visitors:read');
      expect(seesOrg(e.key, e.value), holds, reason: e.key);
    }
  });

  test('Office offers check-in and decisions to exactly the roles whose list holds office:manage', () {
    for (final e in perms.entries) {
      final holds = e.value.contains('*') || e.value.contains('office:manage');
      expect(isAdmin(e.key, e.value), holds, reason: e.key);
    }
  });

  test('every destination sits in exactly one domain, and home and account in none', () {
    final seen = <String, int>{};
    for (final d in domains) {
      for (final r in d.routes) {
        seen[r] = (seen[r] ?? 0) + 1;
      }
    }
    for (final d in dests) {
      if (d.route == '' || d.route == 'account') {
        expect(seen.containsKey(d.route), false, reason: d.route);
      } else {
        expect(seen[d.route], 1, reason: d.route);
      }
    }
  });

  test('branch manager: six domains, five open a page and one goes straight there', () {
    final s = sheetFor('branch_admin');
    expect(s.map((v) => v.domain.key).toList(), ['students', 'study', 'money', 'ops', 'comms', 'admin']);
    expect(s.map((v) => v.dests.length).toList(), [3, 9, 1, 4, 3, 3]);
    expect(s.firstWhere((v) => v.domain.key == 'money').single, true);
    expect(s.firstWhere((v) => v.domain.key == 'money').dests.single.route, 'cafeteria');
  });

  test('teacher: the study domain keeps its seven places together, single ones collapse', () {
    final s = sheetFor('teacher');
    expect(s.map((v) => '${v.domain.key}:${v.dests.length}').toList(), ['study:7', 'ops:2', 'comms:2', 'admin:1']);
    expect(s.last.single, true);
    expect(s.last.dests.single.route, 'bi');
  });

  test('the parent sheet has no domain left: the three places are in the bar', () {
    expect(sheetFor('parent'), isEmpty);
    expect(barFor('parent').map((d) => d.route).toList(), ['portal', 'chat', 'lms']);
  });

  test('the student keeps one place under More', () {
    final s = sheetFor('student');
    expect(s.map((v) => v.domain.key).toList(), ['study']);
    expect(s.single.single, true);
    expect(s.single.dests.single.route, 'mylib');
  });

  test('every place the bar names is one its role can open', () {
    // The bar list is a config, not a filter: a key the role has no permission for
    // would silently shorten the bar instead of failing, so check the config itself.
    for (final e in bar.entries) {
      final can = destsFor(e.key).map((d) => d.route).toSet();
      for (final r in e.value) {
        expect(can.contains(r), true, reason: '${e.key} -> $r');
      }
    }
  });

  test('every role fills four tabs wherever it has four places to put there', () {
    for (final role in legacy.keys) {
      final places = destsFor(role).where((d) => d.route != 'account').length;
      expect(barFor(role).length, places >= 4 ? 4 : places, reason: role);
    }
  });

  test('the bar never points at a page the role cannot open', () {
    for (final role in legacy.keys) {
      final can = destsFor(role).map((d) => d.route).toSet();
      final b = barFor(role);
      expect(b.length, lessThanOrEqualTo(4));
      expect(b.isEmpty, false, reason: role);
      for (final d in b) {
        expect(can.contains(d.route), true, reason: '$role ${d.route}');
      }
      expect(b.first.route == '' || role == 'parent' || role == 'student', true, reason: role);
    }
  });

  test('home offers four shortcuts, none of them home itself', () {
    for (final role in legacy.keys) {
      final s = shortcutsFor(role);
      // The parent and the student have no home page: their bar is the whole menu.
      expect(s.length, role == 'parent' ? 3 : 4, reason: role);
      expect(s.any((d) => d.route == ''), false, reason: role);
    }
  });

  test('the same domain key means the same word in every role', () {
    for (final role in legacy.keys) {
      for (final v in domainsFor(role)) {
        final same = domains.where((d) => d.key == v.domain.key).single;
        expect(v.domain.label, same.label, reason: '$role ${v.domain.key}');
      }
    }
  });

  test('a place has one name: the short label when the full one does not fit the bar, the full one when it does', () {
    final admin = destOf('admin'), fees = destOf('fees'), bi = destOf('bi');
    String tr(String k) => k;
    // Wider than barRoom: the full label does not fit, so the place is called the short name.
    double wide(String l) => l.length * 10.0;
    expect(destName(admin, 'super_admin', width: wide, tr: tr), 'Admin');
    expect(destName(bi, 'super_admin', width: wide, tr: tr), 'Insights');
    // Narrower than barRoom: the full label fits, so it is the name and no short label is used.
    double narrow(String l) => l.length * 2.0;
    expect(destName(admin, 'super_admin', width: narrow, tr: tr), 'System admin');
    expect(destName(fees, 'finance', width: wide, tr: tr), 'Fees');
  });

  test('no screen can build a place name except through destName', () {
    final files = Directory('lib').listSync(recursive: true).whereType<File>().where((f) => f.path.endsWith('.dart'));
    for (final f in files) {
      if (f.path.endsWith('nav.dart')) continue;
      final src = f.readAsStringSync();
      expect(src.contains('destLabel('), false, reason: '${f.path} builds a place name by hand; use destName so a place is not called two things');
    }
  });

  test('a place the bar cannot hold moves to the sheet instead of vanishing', () {
    final all = destsFor('branch_admin').map((d) => d.route).toSet();
    bool noAttendance(Dest d) => d.route != 'attendance';
    final inBar = barFor('branch_admin', fits: noAttendance).map((d) => d.route).toList();
    expect(inBar.contains('attendance'), false);
    final inSheet = sheetFor('branch_admin', fits: noAttendance).expand((v) => v.dests).map((d) => d.route).toSet();
    expect(inSheet.contains('attendance'), true);
    expect({...inBar, ...inSheet, 'account'}, all);
  });

  test('a bar that fits nothing holds one place, not four', () {
    final none = barPlan('branch_admin', screenWidth: 360, width: (_) => 999, tr: (s) => s);
    expect(none.dests.length, 1, reason: 'the fallback put back the places it had measured as too wide');
    final all = barPlan('branch_admin', screenWidth: 360, width: (_) => 10, tr: (s) => s);
    expect(all.dests.length, barFor('branch_admin').length);
  });

  test('the refund request is offered to exactly the roles the money route lets in, and never to a staff account', () {
    for (final e in perms.entries) {
      final routeLetsIn = e.value.contains('*') || e.value.contains('finance:write');
      expect(canAskRefund(e.key, e.value), routeLetsIn, reason: e.key);
      expect(canAskRefund(e.key, e.value, staff: true), false, reason: 'staff ${e.key}');
    }
    final shown = {for (final e in perms.entries) if (canAskRefund(e.key, e.value)) e.key};
    // accounts holds finance:write but is only ever a staff account, which the next line removes.
    expect(shown, {'super_admin', 'branch_admin', 'finance', 'accounts'});
    for (final r in ['teacher', 'librarian', 'parent', 'student', 'nurse']) {
      expect(canAskRefund(r, perms[r] ?? const []), false, reason: r);
    }
    expect(canAskRefund('accounts', perms['accounts']!, staff: true), false);
  });

  test('the accounts clerk never has the Office destination, so the approvals list is not a screen the clerk can land on', () {
    final dests = destsFor('accounts', perms: perms['accounts']!).map((d) => d.route).toList();
    expect(dests.contains('office'), false, reason: dests.join(','));
  });
}
