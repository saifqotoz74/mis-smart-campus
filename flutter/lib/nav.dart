const _all = ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher', 'finance'];

/// Same menu and roles as the web apps. [route, label, roles]
const nav = <List<Object>>[
  ['', 'Home', _all],
  ['portal', 'My family', ['parent', 'student']],
  ['students', 'Students', _all],
  ['teacher', 'Teaching', ['super_admin', 'branch_admin', 'principal', 'teacher']],
  ['account', 'Account', [..._all, 'parent', 'student']],
];

List<List<Object>> navFor(String role) => nav.where((n) => (n[2] as List).contains(role)).toList();
