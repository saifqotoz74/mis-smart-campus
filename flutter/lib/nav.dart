const _all = ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher', 'finance'];
const _staff = ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher'];

/// Same menu and roles as the web apps (web/src/lib/nav.js). [route, label, roles]
const nav = <List<Object>>[
  ['', 'Home', _all],
  ['portal', 'My family', ['parent', 'student']],
  ['bi', 'Dashboards', _all],
  ['students', 'Students', _all],
  ['admissions', 'Admissions', ['super_admin', 'executive', 'branch_admin', 'principal']],
  ['attendance', 'Attendance', _staff],
  ['grades', 'Grades', _staff],
  ['library', 'Library', _staff],
  ['mylib', 'Library', ['student']],
  ['events', 'Events', _all],
  ['smartid', 'Smart ID', ['super_admin', 'branch_admin']],
  ['comms', 'Announcements', ['super_admin', 'executive', 'branch_admin', 'principal']],
  ['chat', 'Messages', ['super_admin', 'branch_admin', 'teacher', 'parent']],
  ['clinic', 'Clinic', ['super_admin', 'branch_admin']],
  ['cafeteria', 'Cafeteria', ['super_admin', 'executive', 'branch_admin', 'principal', 'finance']],
  ['transport', 'Transport', ['super_admin', 'executive', 'branch_admin', 'principal']],
  ['inventory', 'Inventory', ['super_admin', 'executive', 'branch_admin', 'principal', 'finance']],
  ['procure', 'Purchasing', ['super_admin', 'executive', 'branch_admin', 'principal', 'finance', 'teacher']],
  ['questions', 'Question bank', ['super_admin', 'executive', 'branch_admin', 'teacher']],
  ['myexams', 'My exams', ['student']],
  ['lms', 'Courses', ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher', 'student', 'parent']],
  ['lmsstats', 'LMS statistics', _staff],
  ['myhw', 'My homework', ['student']],
  ['homework', 'Homework', ['super_admin', 'branch_admin', 'principal', 'teacher']],
  ['teacher', 'Teaching', ['super_admin', 'branch_admin', 'principal', 'teacher']],
  ['timetable', 'Timetable', _staff],
  ['hr', 'Staff & pay', ['super_admin', 'executive', 'branch_admin']],
  ['office', 'Office', _all],
  ['fees', 'Fees', ['super_admin', 'executive', 'branch_admin', 'principal', 'finance']],
  ['academics', 'Academics', ['super_admin', 'branch_admin', 'principal', 'executive']],
  ['admin', 'Admin', ['super_admin', 'branch_admin', 'executive', 'principal']],
  ['account', 'Account', [..._all, 'parent', 'student']],
];

List<List<Object>> navFor(String role) => nav.where((n) => (n[2] as List).contains(role)).toList();
