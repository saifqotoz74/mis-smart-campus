import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import 'form_screen.dart';

Future<List<Map>> _list(Api api, String path, String key, String Function(Map) label) async => ((((await api.call('GET', path)) as Map)[key] as List?) ?? []).cast<Map>().map((x) => {...x, 'label': label(x)}).toList();

int? _branchOf(Map<String, dynamic> v, {String via = 'year_id'}) => (v['branch_id'] ?? (v['_raw_$via'] as Map?)?['branch_id']) as int?;

Widget yearForm(Api api) {
  final b = branchSpec(api);
  return FormScreen(
    title: 'New school year',
    saved: 'Year saved.',
    fields: [if (b != null) b, const FieldSpec('name', 'Name (for example 2026-27)', Kind.text, required: true, max: 20), const FieldSpec('starts_on', 'Starts on', Kind.date, required: true), const FieldSpec('ends_on', 'Ends on', Kind.date, required: true)],
    problem: (v) => (v['ends_on'] as String).compareTo(v['starts_on'] as String) <= 0 ? t('The year must end after it starts.') : null,
    submit: (v) => api.call('POST', '/years', body: {'name': v['name'], 'starts_on': v['starts_on'], 'ends_on': v['ends_on'], if (v['branch_id'] != null) 'branch_id': v['branch_id']}),
  );
}

Widget termForm(Api api) => FormScreen(
      title: 'New term',
      saved: 'Term saved.',
      fields: [
        FieldSpec('year_id', 'School year', Kind.remote, required: true, load: () => _list(api, '/years', 'years', (y) => '${y['name']}')),
        const FieldSpec('name', 'Name (for example Term 1)', Kind.text, required: true, max: 30),
        const FieldSpec('starts_on', 'Starts on', Kind.date, required: true),
        const FieldSpec('ends_on', 'Ends on', Kind.date, required: true),
      ],
      problem: (v) {
        if ((v['ends_on'] as String).compareTo(v['starts_on'] as String) <= 0) return t('A term must end after it starts.');
        final y = v['_raw_year_id'] as Map?;
        if (y != null && ((v['starts_on'] as String).compareTo('${y['starts_on']}') < 0 || (v['ends_on'] as String).compareTo('${y['ends_on']}') > 0)) return t('A term must sit inside its school year.');
        return null;
      },
      submit: (v) => api.call('POST', '/years/${v['year_id']}/terms', body: {'name': v['name'], 'starts_on': v['starts_on'], 'ends_on': v['ends_on']}),
    );

Widget gradeForm(Api api) {
  final b = branchSpec(api);
  return FormScreen(
    title: 'New grade',
    saved: 'Grade saved.',
    fields: [
      if (b != null) b,
      const FieldSpec('name', 'Name', Kind.text, required: true, max: 40),
      const FieldSpec('curriculum', 'Curriculum', Kind.choice, initial: 'national', options: [('national', 'National'), ('ib', 'IB'), ('american', 'American'), ('british', 'British')]),
      const FieldSpec('ordinal', 'Order (0 to 30)', Kind.int, minInt: 0, maxInt: 30),
    ],
    submit: (v) => api.call('POST', '/grades', body: {'name': v['name'], 'curriculum': v['curriculum'] ?? 'national', 'ordinal': v['ordinal'] ?? 0, if (v['branch_id'] != null) 'branch_id': v['branch_id']}),
  );
}

Widget subjectForm(Api api) {
  final b = branchSpec(api);
  return FormScreen(
    title: 'New subject',
    saved: 'Subject saved.',
    fields: [if (b != null) b, const FieldSpec('code', 'Code (for example MATH)', Kind.text, required: true, max: 12, upper: true), const FieldSpec('name', 'Name', Kind.text, required: true, max: 60)],
    submit: (v) => api.call('POST', '/subjects', body: {'code': v['code'], 'name': v['name'], if (v['branch_id'] != null) 'branch_id': v['branch_id']}),
  );
}

Widget classForm(Api api) => FormScreen(
      title: 'New class',
      saved: 'Class saved.',
      fields: [
        FieldSpec('year_id', 'School year', Kind.remote, required: true, load: () => _list(api, '/years', 'years', (y) => '${y['name']}')),
        FieldSpec('grade_id', 'Grade', Kind.remote, required: true, load: () => _list(api, '/grades', 'grades', (g) => '${g['name']}'), filter: (v, o) => _branchOf(v) == null || o['branch_id'] == _branchOf(v)),
        const FieldSpec('name', 'Name (for example A)', Kind.text, required: true, max: 20),
        const FieldSpec('capacity', 'Seats', Kind.int, required: true, minInt: 1, maxInt: 100),
        FieldSpec('homeroom_id', 'Homeroom teacher (optional)', Kind.remote, load: () => _list(api, '/users', 'users', (u) => '${u['name']}').then((l) => l.where((u) => u['role'] == 'teacher' && (u['active'] == 1 || u['active'] == true)).toList()), filter: (v, o) => _branchOf(v) == null || o['branch_id'] == _branchOf(v)),
      ],
      submit: (v) => api.call('POST', '/classes', body: {'branch_id': _branchOf(v), 'year_id': v['year_id'], 'grade_id': v['grade_id'], 'name': v['name'], 'capacity': v['capacity'], if (v['homeroom_id'] != null) 'homeroom_id': v['homeroom_id']}),
    );

Widget branchForm(Api api) => FormScreen(
      title: 'New branch',
      saved: 'Branch saved.',
      fields: const [FieldSpec('code', 'Code (2 to 10 letters or numbers)', Kind.text, required: true, max: 10, upper: true), FieldSpec('name', 'Name', Kind.text, required: true, max: 80), FieldSpec('city', 'City', Kind.text, max: 60)],
      problem: (v) => RegExp(r'^[A-Z0-9]{2,10}$').hasMatch('${v['code']}') ? null : t('Branch code: 2 to 10 letters or numbers.'),
      submit: (v) => api.call('POST', '/branches', body: {'code': v['code'], 'name': v['name'], 'city': v['city']}),
    );

const globalRoles = ['super_admin', 'executive'];
List<String> manageableRoles(String? role) => role == 'super_admin' ? const ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher', 'finance', 'parent', 'student'] : const ['principal', 'teacher', 'finance', 'parent', 'student'];

/// Error text for a new user's username and password, or null when fine.
String? credentialProblem(String username, String password) {
  if (!RegExp(r'^[a-z0-9._-]{3,40}$').hasMatch(username.trim().toLowerCase())) return t('Username: 3 to 40 letters, numbers, dot, dash or underscore.');
  if (password.length < 8) return t('Password must be at least 8 characters.');
  return null;
}

Widget userForm(Api api) {
  final role = api.user?['role'] as String?;
  final b = branchSpec(api);
  return FormScreen(
    title: 'New user',
    saved: 'User saved.',
    fields: [
      const FieldSpec('name', 'Full name', Kind.text, required: true, max: 80),
      const FieldSpec('username', 'Username', Kind.text, required: true, max: 40),
      const FieldSpec('password', 'Password (8 or more characters)', Kind.password, required: true, max: 200),
      FieldSpec('role', 'Role', Kind.choice, required: true, options: [for (final r in manageableRoles(role)) (r, r.replaceAll('_', ' ').replaceFirstMapped(RegExp(r'^.'), (m) => m[0]!.toUpperCase()))]),
      if (b != null) FieldSpec('branch_id', 'Branch', Kind.remote, required: true, load: b.load, visible: (v) => !globalRoles.contains(v['role'])),
    ],
    problem: (v) => credentialProblem('${v['username']}', '${v['password']}'),
    submit: (v) => api.call('POST', '/users', body: {'name': v['name'], 'username': '${v['username']}'.toLowerCase(), 'password': v['password'], 'role': v['role'], if (v['branch_id'] != null && !globalRoles.contains(v['role'])) 'branch_id': v['branch_id']}),
  );
}

/// A nurse, a librarian or an accounts clerk. Not one of the user roles, so it has its own short
/// form: the job, a name, a username and a password.
Widget staffForm(Api api) {
  final b = branchSpec(api);
  return FormScreen(
    title: 'New staff account',
    saved: 'Staff account saved.',
    fields: [
      const FieldSpec('name', 'Full name', Kind.text, required: true, max: 80),
      const FieldSpec('username', 'Username', Kind.text, required: true, max: 40),
      const FieldSpec('password', 'Password (8 or more characters)', Kind.password, required: true, max: 200),
      FieldSpec('role', 'Role', Kind.choice, required: true, options: const [('nurse', 'Nurse'), ('librarian', 'Librarian'), ('accounts', 'Accounts')]),
      if (b != null) FieldSpec('branch_id', 'Branch', Kind.remote, required: true, load: b.load),
    ],
    problem: (v) => credentialProblem('${v['username']}', '${v['password']}'),
    submit: (v) => api.call('POST', '/staff-accounts', body: {'name': v['name'], 'username': '${v['username']}'.toLowerCase(), 'password': v['password'], 'role': v['role'], if (v['branch_id'] != null) 'branch_id': v['branch_id']}),
  );
}

Widget alumniForm(Api api, Map a) => FormScreen(
      title: 'Alumni profile',
      saved: 'Profile saved.',
      fields: [
        FieldSpec('email', 'Email', Kind.text, max: 120, initial: a['email']),
        FieldSpec('phone', 'Phone', Kind.text, max: 30, initial: a['phone']),
        FieldSpec('employer', 'Employer', Kind.text, max: 120, initial: a['employer']),
        FieldSpec('study', 'Studies', Kind.text, max: 120, initial: a['study']),
        FieldSpec('note', 'Note', Kind.multiline, max: 500, initial: a['note']),
      ],
      submit: (v) => api.call('PUT', '/alumni/${a['id']}', body: {'email': v['email'], 'phone': v['phone'], 'employer': v['employer'], 'study': v['study'], 'note': v['note']}),
    );

/// Bottom sheet that lets an admin pick what to add. Returns true when something was saved.
Future<bool> pickAndAdd(BuildContext context, List<(String, IconData, Widget Function())> items) async {
  final chosen = await showModalBottomSheet<Widget Function()>(
    context: context,
    builder: (c) => SafeArea(child: Column(mainAxisSize: MainAxisSize.min, children: [for (final i in items) ListTile(leading: Icon(i.$2), title: Text(t(i.$1)), onTap: () => Navigator.pop(c, i.$3))])),
  );
  if (chosen == null || !context.mounted) return false;
  return (await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => chosen()))) == true;
}
