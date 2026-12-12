// The app menu, as domains and destinations.
//
// Six domains, the ones approved in the nav study (§4): Students, Study, Money,
// Operations, Communication, Admin. A domain with a single destination is shown as
// a direct row; two or more stay a grouped container that opens the domain page.
//
// Who sees a destination comes from the permission list GET /me returns (`perms`),
// so a permission change on the server moves the menu with it. The server has no
// permission key for a few screens (Office, Teaching, Courses, Question bank,
// Homework, Academics, System admin, Home, Account, My family,
// My exams, My homework, My library), and for those the shipped role list decides.
// Both live in one table below; `flutter/test/nav_test.dart` checks that the result
// is exactly the menu that ships today.

/// One destination: a screen in the app.
class Dest {
  const Dest(this.route, this.label, this.subtitle, {this.perm, this.short, required this.roles});
  final String route;

  /// English key for t().
  final String label;

  /// One line under the label, English key for t().
  final String subtitle;

  /// Comma separated permission keys from GET /me; any one of them shows this row.
  final String? perm;

  /// The menu that ships today: used when the server has no key for this screen.
  final List<String> roles;

  /// A shorter English key for t(), used only in the bar and only when the full label
  /// does not fit. The bar never shrinks text to fit, it picks this or drops the place.
  final String? short;
}

/// A domain: a named group of destinations.
class Domain {
  const Domain(this.key, this.label, this.routes);
  final String key;
  final String label;
  final List<String> routes;
}

/// A domain with the destinations this role can open.
class DomainView {
  const DomainView(this.domain, this.dests);
  final Domain domain;
  final List<Dest> dests;

  /// One destination left: the sheet shows it as a direct row, with no domain page.
  bool get single => dests.length == 1;
}

const _all = ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher', 'finance', 'nurse', 'librarian', 'accounts'];
/// Who opens Dashboards and Office when the server has sent no permission list. The nurse and the librarian
/// have neither; accounts has the finance dashboard only.
const _dash = ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher', 'finance', 'accounts'];
const _office = ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher', 'finance'];
const _staff = ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher'];
const _leaders = ['super_admin', 'executive', 'branch_admin', 'principal'];
const _everyone = [..._all, 'parent', 'student'];

const dests = <Dest>[
  Dest('', 'Home', '', roles: _all),
  Dest('portal', 'My family', 'The student, the bills and the bus', roles: ['parent', 'student']),
  Dest('bi', 'Dashboards', 'The numbers for your school', perm: 'bi:teacher,bi:branch,bi:executive,finance:read', short: 'Insights', roles: _dash),
  Dest('students', 'Students', 'Profiles and lists', perm: 'students:read', roles: _all),
  Dest('admissions', 'Admissions', 'Applications and interviews', perm: 'admissions:read', roles: _leaders),
  Dest('attendance', 'Attendance', 'Mark and review the day', perm: 'attendance:read', short: 'Roll call', roles: _staff),
  Dest('grades', 'Grades', 'Enter and review marks', perm: 'grades:read', roles: _staff),
  Dest('library', 'Library', 'Books and loans', perm: 'library:read', roles: [..._staff, 'librarian']),
  Dest('mylib', 'My library', 'My books and loans', roles: ['student']),
  Dest('events', 'Events', 'What is on and who signed up', perm: 'events:read', roles: _all),
  Dest('smartid', 'Smart ID', 'Issue student cards', perm: 'smartid:read', roles: ['super_admin', 'branch_admin']),
  Dest('comms', 'Announcements', 'Send a message to the school', perm: 'comms:read', roles: _leaders),
  Dest('chat', 'Messages', 'Talk to teachers and parents', perm: 'chat', roles: ['super_admin', 'branch_admin', 'teacher', 'parent']),
  Dest('clinic', 'Clinic', 'Visits and vaccinations', perm: 'health:read', roles: ['super_admin', 'branch_admin', 'nurse']),
  Dest('cafeteria', 'Cafeteria', 'Wallets and sales', perm: 'cafeteria:read', roles: [..._leaders, 'finance']),
  Dest('transport', 'Transport', 'Buses and routes', perm: 'transport:read', roles: _leaders),
  Dest('inventory', 'Inventory', 'Stock and items', perm: 'inventory:read', roles: [..._leaders, 'finance']),
  Dest('procure', 'Purchasing', 'Purchase requests', perm: 'procure:read,procure:request', roles: [..._leaders, 'finance', 'teacher']),
  Dest('questions', 'Question bank', 'Exam questions', roles: ['super_admin', 'executive', 'branch_admin', 'teacher']),
  Dest('myexams', 'My exams', 'My exams and results', roles: ['student']),
  Dest('lms', 'Courses', 'Courses and lessons', roles: ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher', 'student', 'parent']),
  Dest('lmsstats', 'LMS statistics', 'How the courses are doing', perm: 'bi:teacher,bi:branch,bi:executive', roles: _staff),
  Dest('myhw', 'My homework', 'My homework and hand-ins', short: 'Tasks', roles: ['student']),
  Dest('homework', 'Homework', 'Assignments and marking', roles: ['super_admin', 'branch_admin', 'principal', 'teacher']),
  Dest('teacher', 'Teaching', 'Lesson plans', roles: ['super_admin', 'branch_admin', 'principal', 'teacher']),
  Dest('timetable', 'Timetable', 'The week of lessons', perm: 'timetable:read', roles: _staff),
  Dest('hr', 'Staff & pay', 'People, pay and leave', perm: 'hr:read', roles: ['super_admin', 'executive', 'branch_admin']),
  Dest('office', 'Office', 'Requests and visitors', perm: 'approvals:read', roles: _office),
  Dest('fees', 'Fees', 'Invoices and payments', perm: 'finance:read', roles: [..._leaders, 'finance', 'accounts']),
  Dest('academics', 'Academics', 'Years, classes and subjects', roles: ['super_admin', 'branch_admin', 'principal', 'executive']),
  Dest('admin', 'System admin', 'Users and branches', short: 'Admin', roles: ['super_admin', 'branch_admin', 'executive', 'principal']),
  Dest('account', 'Account', 'Settings and language', roles: _everyone),
];

/// The six domains, in the study's order, plus the family page that only the
/// parent and the student have.
const domains = <Domain>[
  Domain('family', 'My family', ['portal']),
  Domain('students', 'Students', ['students', 'admissions', 'smartid', 'clinic']),
  Domain('study', 'Study', ['attendance', 'grades', 'homework', 'teacher', 'timetable', 'questions', 'lms', 'lmsstats', 'academics', 'library', 'myhw', 'myexams', 'mylib']),
  Domain('money', 'Money', ['fees', 'cafeteria']),
  Domain('ops', 'Operations', ['inventory', 'procure', 'transport', 'office']),
  Domain('comms', 'Communication', ['chat', 'comms', 'events']),
  Domain('admin', 'Admin', ['hr', 'admin', 'bi']),
];

/// Domains in the order the sheet shows them: the family page first for the family.
const _domainOrder = ['family', 'students', 'study', 'money', 'ops', 'comms', 'admin'];

/// The four places in the bar, per role: from the study (§4) and the approved mocks.
/// A route the role cannot open is skipped, so the bar never points at a page the
/// role has no permission for.
const bar = <String, List<String>>{
  'super_admin': ['', 'students', 'bi', 'admin'],
  'executive': ['', 'bi', 'students', 'fees'],
  'branch_admin': ['', 'students', 'attendance', 'fees'],
  'principal': ['', 'attendance', 'students', 'grades'],
  'teacher': ['', 'students', 'attendance', 'grades'],
  'finance': ['', 'fees', 'cafeteria', 'office'],
  // The three staff jobs: home, the one place their work lives, and the student list they need.
  'nurse': ['', 'clinic', 'students'],
  'librarian': ['', 'library', 'students'],
  'accounts': ['', 'fees', 'students'],
  'parent': ['portal', 'chat', 'lms'],
  'student': ['portal', 'myhw', 'myexams', 'lms'],
};

Dest destOf(String route) => dests.firstWhere((d) => d.route == route);

/// A word that changes with the role: the student's family page is their own file.
String destLabel(Dest d, String role) => d.route == 'portal' && role == 'student' ? 'My file' : d.label;
String destSubtitle(Dest d, String role) => d.route == 'portal' && role == 'student' ? 'My details and cards' : d.subtitle;

bool _allowed(Dest d, String role, List<String> perms) {
  final p = d.perm;
  if (p != null && perms.isNotEmpty) {
    if (perms.contains('*')) return true;
    return p.split(',').any(perms.contains);
  }
  return d.roles.contains(role);
}

/// Every destination this role can open, in menu order.
List<Dest> destsFor(String role, {List<String> perms = const []}) => dests.where((d) => _allowed(d, role, perms)).toList();

/// The role's domains, each with the destinations it can open. A domain with none is left out.
List<DomainView> domainsFor(String role, {List<String> perms = const []}) {
  final visible = {for (final d in destsFor(role, perms: perms)) d.route};
  final out = <DomainView>[];
  for (final key in _domainOrder) {
    final dm = domains.firstWhere((x) => x.key == key);
    final ds = [for (final r in dm.routes) if (visible.contains(r)) destOf(r)];
    if (ds.isNotEmpty) out.add(DomainView(dm, ds));
  }
  return out;
}

/// The bar: at most four destinations, Home first for every role that has a home.
///
/// [fits] says whether a place can be drawn in the bar at all (see [barLabel]); a place
/// that cannot is left out of the bar and shows up in the sheet like any other.
List<Dest> barFor(String role, {List<String> perms = const [], bool Function(Dest)? fits}) {
  final visible = destsFor(role, perms: perms);
  final byRoute = {for (final d in visible) d.route: d};
  final out = [for (final r in bar[role] ?? const <String>[]) if (byRoute.containsKey(r) && (fits?.call(byRoute[r]!) ?? true)) byRoute[r]!];
  if (out.isEmpty) out.addAll(visible.where((d) => fits?.call(d) ?? true).take(4));
  return out.take(4).toList();
}

/// The More sheet: every domain of the role, without the places already in the bar.
/// A domain left with one destination becomes a direct row; two or more open the domain page.
List<DomainView> sheetFor(String role, {List<String> perms = const [], bool Function(Dest)? fits}) {
  final inBar = {for (final d in barFor(role, perms: perms, fits: fits)) d.route};
  final out = <DomainView>[];
  for (final v in domainsFor(role, perms: perms)) {
    final ds = v.dests.where((d) => !inBar.contains(d.route)).toList();
    if (ds.isNotEmpty) out.add(DomainView(v.domain, ds));
  }
  return out;
}

/// Home shortcuts: the bar without Home, then the first places of the sheet, up to four.
List<Dest> shortcutsFor(String role, {List<String> perms = const [], bool Function(Dest)? fits}) {
  final out = [for (final d in barFor(role, perms: perms)) if (d.route != '' && (fits?.call(d) ?? true)) d];
  for (final v in sheetFor(role, perms: perms)) {
    for (final d in v.dests) {
      if (out.length >= 4) break;
      if ((fits?.call(d) ?? true) && !out.any((x) => x.route == d.route)) out.add(d);
    }
  }
  return out.take(4).toList();
}

/// Measures a label in the bar's one text style, in logical pixels.
typedef LabelWidth = double Function(String label);

/// The room a slot has in the bar on the narrowest phone we target: 360 wide, five slots.
/// A name is chosen against this, so a place is called the same thing on every screen.
const barRoom = (360 - 2 * (16 + 7)) / 5 - 4 - 1;

/// The one name of a place, used wherever it appears: the bar, its row in the sheet, its
/// Home tile and the title of its page. A place with a short label is called the short one
/// when the full one does not fit [barRoom] in this language, and the full one otherwise.
/// Names never change with the width of the screen, so a place cannot be called two things.
String destName(Dest d, String role, {required LabelWidth width, required String Function(String) tr}) {
  final full = tr(destLabel(d, role));
  if (width(full) <= barRoom) return full;
  final short = d.short;
  return short == null ? full : tr(short);
}

/// What the bar holds at [screenWidth], and what each place is called there. The bar and the
/// Home shortcut tiles both read their names from it, so one place is not called two things.
({List<Dest> dests, Map<String, String> labels, bool Function(Dest) fits}) barPlan(
  String role, {
  List<String> perms = const [],
  required double screenWidth,
  required LabelWidth width,
  required String Function(String) tr,
}) {
  final candidates = barFor(role, perms: perms);
  // The bar is inset 16 + 7 on each side; a slot keeps 2 on each side of its label.
  final slot = (screenWidth - 2 * (16 + 7)) / (candidates.length + 1);
  final room = slot - 4 - 1;
  final labels = <String, String>{};
  final held = <Dest>[];
  for (final d in candidates) {
    final name = destName(d, role, width: width, tr: tr);
    // A name that does not fit this screen's slot leaves the bar for the sheet. It is not
    // shrunk and it is not given a third name.
    if (width(name) > room) continue;
    labels[d.route] = name;
    held.add(d);
  }
  // The fallback is only there so the bar is never empty. It used to hold four, which put back
  // every place the loop had just measured as too wide: in Arabic at 360 that showed four places
  // where English showed one, on the same screen at the same scale.
  final out = held.isEmpty ? candidates.take(1).toList() : held;
  bool fits(Dest d) => !candidates.any((c) => c.route == d.route) || labels.containsKey(d.route);
  return (dests: out, labels: labels, fits: fits);
}
