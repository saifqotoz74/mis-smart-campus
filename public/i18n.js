'use strict';
// Arabic UI labels. Exact-match translation of interface text only: names, notes and other data are shown as entered.
(function () {
  const AR = {
    'Academic year': 'العام الدراسي', 'Academic years': 'الأعوام الدراسية', 'Academics': 'الشؤون الأكاديمية', 'Account': 'الحساب', 'Action': 'الإجراء', 'Active': 'نشط',
    'Active students': 'الطلاب النشطون', 'Add': 'إضافة', 'Add branch': 'إضافة فرع', 'Add class': 'إضافة فصل', 'Add employee': 'إضافة موظف', 'Add grade': 'إضافة صف', 'Add guardian': 'إضافة ولي أمر',
    'Add student': 'إضافة طالب', 'Add subject': 'إضافة مادة', 'Add term': 'إضافة فصل دراسي', 'Add user': 'إضافة مستخدم', 'Add year': 'إضافة عام', 'Admin': 'الإدارة', 'Admissions': 'القبول',
    'All': 'الكل', 'All branches': 'كل الفروع', 'All runs': 'كل الدفعات', 'All students': 'كل الطلاب', 'Allowances': 'البدلات', 'Amount': 'المبلغ', 'Annual': 'سنوية', 'Applicant name': 'اسم المتقدم',
    'Attendance': 'الحضور', 'Attendance watch (rule based)': 'مراقبة الحضور (بالقواعد)', 'Audit log': 'سجل التدقيق', 'Back': 'رجوع', 'Back to class': 'العودة إلى الفصل', 'Balance': 'الرصيد',
    'Bank transfer': 'تحويل بنكي', 'Billed': 'المفوتر', 'Branch': 'الفرع', 'Branches': 'الفروع', 'CSV export': 'تصدير CSV', 'CSV': 'CSV', 'Cancel': 'إلغاء', 'Capacity': 'السعة', 'Card': 'بطاقة', 'Cash': 'نقداً',
    'Change password': 'تغيير كلمة المرور', 'Change status': 'تغيير الحالة', 'Choose a class': 'اختر فصلاً', 'City': 'المدينة', 'Class': 'الفصل', 'Class (optional)': 'الفصل (اختياري)',
    'Class history': 'سجل الفصول', 'Class rank': 'الترتيب في الفصل', 'Classes': 'الفصول', 'Close exam': 'إغلاق الاختبار', 'Closed': 'مغلق', 'Code': 'الرمز', 'Code from the app': 'الرمز من التطبيق',
    'Collected': 'المحصّل', 'Confirm': 'تأكيد', 'Correct option': 'الخيار الصحيح', 'Create': 'إنشاء', 'Create draft': 'إنشاء مسودة', 'Create login': 'إنشاء حساب دخول', 'Create owner account': 'إنشاء حساب المالك',
    'Current': 'الحالي', 'Current code': 'الرمز الحالي', 'Current password': 'كلمة المرور الحالية', 'Curriculum': 'المنهج', 'Date': 'التاريخ', 'Date of birth': 'تاريخ الميلاد', 'Day': 'اليوم',
    'Deductions': 'الخصومات', 'Delete': 'حذف', 'Department': 'القسم', 'Detail': 'التفصيل', 'Details': 'التفاصيل', 'Difficulty': 'الصعوبة', 'Discount': 'الخصم', 'Done': 'تم', 'Due': 'الاستحقاق',
    'Due date': 'تاريخ الاستحقاق', 'Easy': 'سهل', 'Edit': 'تعديل', 'Edit profile': 'تعديل الملف', 'Email': 'البريد الإلكتروني', 'Employee': 'الموظف', 'Ends': 'ينتهي', 'Enrol': 'تسجيل',
    'Enrol in a class': 'تسجيل في فصل', 'Enter a paper': 'إدخال ورقة إجابة', 'Exam closed': 'تم إغلاق الاختبار', 'Exam is open': 'الاختبار مفتوح', 'Exam paper': 'ورقة الاختبار', 'Fee plans': 'خطط الرسوم',
    'Feedback': 'الملاحظات', 'Fees': 'الرسوم', 'Fees due': 'الرسوم المستحقة', 'Fees outstanding': 'الرسوم المتبقية', 'Female': 'أنثى', 'Finalize': 'اعتماد', 'First branch name': 'اسم الفرع الأول',
    'From': 'من', 'Full name': 'الاسم الكامل', 'Gender': 'الجنس', 'Generate invoices': 'إصدار الفواتير', 'Give login': 'منح حساب دخول', 'Grade': 'الصف', 'Grade level': 'المرحلة', 'Grade levels': 'المراحل',
    'Grades': 'الدرجات', 'Grades and exams': 'الدرجات والاختبارات', 'Graduated': 'متخرج', 'Guardian email': 'بريد ولي الأمر', 'Guardian name': 'اسم ولي الأمر', 'Guardian phone': 'هاتف ولي الأمر',
    'Guardians': 'أولياء الأمور', 'Hard': 'صعب', 'Hired on': 'تاريخ التعيين', 'Home': 'الرئيسية', 'Homeroom teacher': 'مربي الفصل', 'Homework': 'الواجبات', 'Interview date and time': 'موعد المقابلة',
    'Invoices': 'الفواتير', 'Job title': 'المسمى الوظيفي', 'Late': 'متأخر', 'Leave': 'الإجازات', 'Leave request': 'طلب إجازة', 'Left': 'غادر', 'MIS Smart Campus': 'حرم المقتدر الذكي',
    'Make current': 'اجعله الحالي', 'Male': 'ذكر', 'Mark': 'تسجيل', 'Mark all read': 'تعليم الكل كمقروء', 'Max score': 'الدرجة العظمى', 'Medical notes': 'ملاحظات طبية', 'Medium': 'متوسط', 'Method': 'الطريقة',
    'Missing': 'مفقود', 'Month': 'الشهر', 'Monthly salary': 'الراتب الشهري', 'My classes': 'فصولي', 'My exams': 'اختباراتي', 'My family': 'عائلتي', 'My week': 'أسبوعي', 'Name': 'الاسم', 'National ID': 'رقم الهوية',
    'National ID (optional)': 'رقم الهوية (اختياري)', 'Nationality': 'الجنسية', 'New': 'جديد', 'New application': 'طلب جديد', 'New assessment': 'تقييم جديد', 'New branch': 'فرع جديد', 'New fee plan': 'خطة رسوم جديدة',
    'New payroll run': 'دفعة رواتب جديدة', 'New question': 'سؤال جديد', 'New request': 'طلب جديد', 'New user': 'مستخدم جديد', 'No': 'لا', 'No answer': 'بلا إجابة', 'No class yet': 'لا فصل بعد', 'None': 'لا شيء',
    'Not marked': 'غير مسجل', 'Notes': 'ملاحظات', 'Open': 'مفتوح', 'Open applications': 'الطلبات المفتوحة', 'Open to students': 'فتح للطلاب', 'Option A': 'الخيار أ', 'Option B': 'الخيار ب',
    'Option C (optional)': 'الخيار ج (اختياري)', 'Option D (optional)': 'الخيار د (اختياري)', 'Outstanding': 'المتبقي', 'Overall': 'الإجمالي', 'Overdue': 'متأخر السداد', 'Paid': 'مدفوع', 'Partial': 'جزئي',
    'Password': 'كلمة المرور', 'Payroll': 'الرواتب', 'Payroll finalized': 'تم اعتماد الرواتب', 'Phone': 'الهاتف', 'Points': 'النقاط', 'Present today': 'الحاضرون اليوم', 'Primary contact': 'جهة الاتصال الأساسية',
    'Profile': 'الملف الشخصي', 'Question': 'السؤال', 'Question bank': 'بنك الأسئلة', 'Reason': 'السبب', 'Recent attendance': 'الحضور الأخير', 'Reject': 'رفض', 'Relation': 'الصلة', 'Report card': 'بطاقة التقرير',
    'Role': 'الدور', 'Room': 'القاعة', 'Save': 'حفظ', 'Save attendance': 'حفظ الحضور', 'Save paper': 'حفظ الورقة', 'Save payment': 'حفظ الدفعة', 'Save scores': 'حفظ الدرجات', 'Search': 'بحث',
    'Set as current': 'تعيين كحالي', 'Set homework': 'تعيين واجب', 'Set up': 'إعداد', 'Setup key': 'مفتاح الإعداد', 'Sick': 'مرضية', 'Sign in': 'تسجيل الدخول', 'Sign out': 'تسجيل الخروج',
    'Sign out other devices': 'إخراج الأجهزة الأخرى', 'Staff': 'الموظفون', 'Staff & pay': 'الموظفون والرواتب', 'Staff and pay': 'الموظفون والرواتب', 'Starts': 'يبدأ', 'Status': 'الحالة', 'Student': 'الطالب',
    'Student login': 'حساب دخول الطالب', 'Student no': 'رقم الطالب', 'Students': 'الطلاب', 'Subject': 'المادة', 'Subjects': 'المواد', 'Submit': 'إرسال', 'Take attendance': 'تسجيل الحضور', 'Take payment': 'تحصيل دفعة',
    'Term': 'الفصل الدراسي', 'Timetable': 'الجدول الدراسي', 'Title': 'العنوان', 'To': 'إلى', 'Today': 'اليوم', 'Total discount': 'إجمالي الخصم', 'Transferred out': 'منقول', 'Turn off': 'إيقاف', 'Turn on': 'تشغيل',
    'Two-factor sign-in': 'الدخول بخطوتين', 'Type': 'النوع', 'Unpaid': 'غير مدفوعة', 'Username': 'اسم المستخدم', 'Users': 'المستخدمون', 'View audit log': 'عرض سجل التدقيق', 'When': 'متى', 'Who': 'من',
    'Withdrawn': 'منسحب', 'Yes': 'نعم', 'Your name': 'اسمك', 'Notifications': 'الإشعارات', 'Signed-in devices': 'الأجهزة المسجلة', 'Mon': 'الإثنين', 'Tue': 'الثلاثاء', 'Wed': 'الأربعاء', 'Thu': 'الخميس',
    'Fri': 'الجمعة', 'Sat': 'السبت', 'Sun': 'الأحد', 'Username or password': 'اسم المستخدم أو كلمة المرور', 'Authentication code (only if two-factor is on)': 'رمز التحقق (إذا كان الدخول بخطوتين مفعلاً)',
    'Branch': 'الفرع', 'Language': 'اللغة', 'Nothing yet.': 'لا شيء بعد.', 'Try again': 'حاول مجدداً'
  };
  const lang = () => (localStorage.getItem('mis-lang') === 'ar' ? 'ar' : 'en');
  const tr = (s) => (lang() === 'ar' && typeof s === 'string' && AR[s]) || s;
  function apply() { document.documentElement.lang = lang(); document.documentElement.dir = lang() === 'ar' ? 'rtl' : 'ltr'; }
  apply();
  window.MIS_I18N = { tr, lang, apply, set(l) { localStorage.setItem('mis-lang', l === 'ar' ? 'ar' : 'en'); apply(); } };
})();
