const ALL = ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher', 'finance'];
// [route, label, roles]. Same list and same roles as the classic UI.
export const NAV = [
  ['', 'Home', ALL], ['portal', 'My family', ['parent', 'student']],
  ['bi', 'Dashboards', ALL], ['students', 'Students', ALL],
  ['admissions', 'Admissions', ['super_admin', 'executive', 'branch_admin', 'principal']],
  ['attendance', 'Attendance', ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher']],
  ['grades', 'Grades', ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher']],
  ['library', 'Library', ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher']], ['mylib', 'Library', ['student']],
  ['events', 'Events', ALL], ['smartid', 'Smart ID', ['super_admin', 'branch_admin']],
  ['comms', 'Announcements', ['super_admin', 'executive', 'branch_admin', 'principal']],
  ['chat', 'Messages', ['super_admin', 'branch_admin', 'teacher', 'parent']],
  ['clinic', 'Clinic', ['super_admin', 'branch_admin']],
  ['cafeteria', 'Cafeteria', ['super_admin', 'executive', 'branch_admin', 'principal', 'finance']],
  ['transport', 'Transport', ['super_admin', 'executive', 'branch_admin', 'principal']],
  ['inventory', 'Inventory', ['super_admin', 'executive', 'branch_admin', 'principal', 'finance']],
  ['procure', 'Purchasing', ['super_admin', 'executive', 'branch_admin', 'principal', 'finance', 'teacher']],
  ['questions', 'Question bank', ['super_admin', 'executive', 'branch_admin', 'teacher']], ['myexams', 'My exams', ['student']],
  ['lms', 'Courses', ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher', 'student', 'parent']],
  ['lmsstats', 'LMS statistics', ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher']],
  ['myhw', 'My homework', ['student']], ['homework', 'Homework', ['super_admin', 'branch_admin', 'principal', 'teacher']],
  ['teacher', 'Teaching', ['super_admin', 'branch_admin', 'principal', 'teacher']],
  ['timetable', 'Timetable', ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher']],
  ['hr', 'Staff & pay', ['super_admin', 'executive', 'branch_admin']],
  ['office', 'Office', ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher', 'finance']],
  ['fees', 'Fees', ['super_admin', 'executive', 'branch_admin', 'principal', 'finance']],
  ['academics', 'Academics', ['super_admin', 'branch_admin', 'principal', 'executive']],
  ['admin', 'Admin', ['super_admin', 'branch_admin', 'executive', 'principal']],
  ['account', 'Account', [...ALL, 'parent', 'student']]
];
export const navFor = (role) => NAV.filter((n) => n[2].includes(role));
export const money = (cents) => (cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
