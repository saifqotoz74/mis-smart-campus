'use strict';
// Every branch-owned table carries branch_id. The API adds it to every query for branch-scoped users.
module.exports = [
  `CREATE TABLE IF NOT EXISTS branches (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, city TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)), created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('super_admin','executive','branch_admin','principal','teacher','finance','parent','student')),
    branch_id INTEGER REFERENCES branches(id), pw TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
    created_at TEXT NOT NULL,
    CHECK ((role IN ('super_admin','executive') AND branch_id IS NULL) OR (role NOT IN ('super_admin','executive') AND branch_id IS NOT NULL)))`,
  `CREATE TABLE IF NOT EXISTS user_mfa (
    user_id INTEGER PRIMARY KEY REFERENCES users(id), secret TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
    last_step INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS user_branch ON users(branch_id, role)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), device TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL, expires_at TEXT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0,1)))`,
  `CREATE INDEX IF NOT EXISTS session_user ON sessions(user_id, revoked)`,
  `CREATE TABLE IF NOT EXISTS login_attempts (
    username TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, locked_until TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS academic_years (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), name TEXT NOT NULL,
    starts_on TEXT NOT NULL, ends_on TEXT NOT NULL, current INTEGER NOT NULL DEFAULT 0 CHECK (current IN (0,1)),
    UNIQUE (branch_id, name), CHECK (ends_on > starts_on))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS year_current ON academic_years(branch_id) WHERE current = 1`,
  `CREATE TABLE IF NOT EXISTS terms (
    id INTEGER PRIMARY KEY AUTOINCREMENT, year_id INTEGER NOT NULL REFERENCES academic_years(id), name TEXT NOT NULL,
    starts_on TEXT NOT NULL, ends_on TEXT NOT NULL, UNIQUE (year_id, name), CHECK (ends_on > starts_on))`,
  `CREATE TABLE IF NOT EXISTS grade_levels (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), name TEXT NOT NULL,
    curriculum TEXT NOT NULL DEFAULT 'national' CHECK (curriculum IN ('national','ib','american','british')),
    ordinal INTEGER NOT NULL DEFAULT 0, UNIQUE (branch_id, name))`,
  `CREATE TABLE IF NOT EXISTS subjects (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), code TEXT NOT NULL, name TEXT NOT NULL,
    UNIQUE (branch_id, code))`,
  `CREATE TABLE IF NOT EXISTS classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), year_id INTEGER NOT NULL REFERENCES academic_years(id),
    grade_id INTEGER NOT NULL REFERENCES grade_levels(id), name TEXT NOT NULL, capacity INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 100),
    homeroom_id INTEGER REFERENCES users(id), UNIQUE (year_id, grade_id, name))`,
  `CREATE INDEX IF NOT EXISTS class_branch ON classes(branch_id, year_id)`,
  `CREATE TABLE IF NOT EXISTS class_subjects (
    class_id INTEGER NOT NULL REFERENCES classes(id), subject_id INTEGER NOT NULL REFERENCES subjects(id),
    teacher_id INTEGER REFERENCES users(id), PRIMARY KEY (class_id, subject_id))`,
  `CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), student_no TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL COLLATE NOCASE, dob TEXT NOT NULL, gender TEXT NOT NULL CHECK (gender IN ('male','female')),
    national_id TEXT NOT NULL DEFAULT '', nationality TEXT NOT NULL DEFAULT '', medical_notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','graduated','transferred','withdrawn')),
    user_id INTEGER REFERENCES users(id), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS student_branch ON students(branch_id, status)`,
  `CREATE INDEX IF NOT EXISTS student_name ON students(full_name)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS student_natid ON students(branch_id, national_id) WHERE national_id <> ''`,
  `CREATE TABLE IF NOT EXISTS guardians (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), full_name TEXT NOT NULL,
    phone TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', user_id INTEGER REFERENCES users(id), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS guardian_phone ON guardians(branch_id, phone)`,
  `CREATE INDEX IF NOT EXISTS guardian_user ON guardians(user_id)`,
  `CREATE TABLE IF NOT EXISTS student_guardians (
    student_id INTEGER NOT NULL REFERENCES students(id), guardian_id INTEGER NOT NULL REFERENCES guardians(id),
    relation TEXT NOT NULL DEFAULT 'parent', is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0,1)),
    PRIMARY KEY (student_id, guardian_id))`,
  `CREATE INDEX IF NOT EXISTS sg_guardian ON student_guardians(guardian_id)`,
  `CREATE TABLE IF NOT EXISTS enrollments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL REFERENCES students(id), class_id INTEGER NOT NULL REFERENCES classes(id),
    year_id INTEGER NOT NULL REFERENCES academic_years(id), status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','transferred','withdrawn')),
    started_on TEXT NOT NULL, ended_on TEXT NOT NULL DEFAULT '')`,
  `CREATE UNIQUE INDEX IF NOT EXISTS enr_active ON enrollments(student_id, year_id) WHERE status = 'active'`,
  `CREATE INDEX IF NOT EXISTS enr_class ON enrollments(class_id, status)`,
  `CREATE TABLE IF NOT EXISTS applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), year_id INTEGER NOT NULL REFERENCES academic_years(id),
    grade_id INTEGER NOT NULL REFERENCES grade_levels(id), applicant_name TEXT NOT NULL, dob TEXT NOT NULL,
    gender TEXT NOT NULL CHECK (gender IN ('male','female')), guardian_name TEXT NOT NULL, guardian_phone TEXT NOT NULL,
    guardian_email TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','review','interview','accepted','waitlisted','rejected','enrolled')),
    score INTEGER CHECK (score IS NULL OR score BETWEEN 0 AND 100), interview_at TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
    student_id INTEGER REFERENCES students(id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    CHECK ((status = 'enrolled') = (student_id IS NOT NULL)))`,
  `CREATE INDEX IF NOT EXISTS app_branch ON applications(branch_id, status)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS app_dupe ON applications(branch_id, year_id, guardian_phone, applicant_name COLLATE NOCASE)`,
  `CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), class_id INTEGER NOT NULL REFERENCES classes(id),
    student_id INTEGER NOT NULL REFERENCES students(id), day TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('present','absent','late','excused')), note TEXT NOT NULL DEFAULT '',
    marked_by INTEGER REFERENCES users(id), marked_at TEXT NOT NULL, UNIQUE (student_id, day))`,
  `CREATE INDEX IF NOT EXISTS att_class_day ON attendance(class_id, day)`,
  `CREATE INDEX IF NOT EXISTS att_branch_day ON attendance(branch_id, day, status)`,
  `CREATE TABLE IF NOT EXISTS fee_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), year_id INTEGER NOT NULL REFERENCES academic_years(id),
    grade_id INTEGER NOT NULL REFERENCES grade_levels(id), name TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    due_on TEXT NOT NULL, UNIQUE (year_id, grade_id, name))`,
  `CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), student_id INTEGER NOT NULL REFERENCES students(id),
    plan_id INTEGER NOT NULL REFERENCES fee_plans(id), description TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    discount_cents INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0 AND discount_cents <= amount_cents),
    paid_cents INTEGER NOT NULL DEFAULT 0 CHECK (paid_cents >= 0 AND paid_cents <= amount_cents - discount_cents),
    due_on TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE (student_id, plan_id))`,
  `CREATE INDEX IF NOT EXISTS inv_branch ON invoices(branch_id, due_on)`,
  `CREATE INDEX IF NOT EXISTS inv_student ON invoices(student_id)`,
  `CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_id INTEGER NOT NULL REFERENCES invoices(id), amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    method TEXT NOT NULL CHECK (method IN ('cash','card','transfer')), paid_on TEXT NOT NULL, received_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS pay_invoice ON payments(invoice_id)`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER REFERENCES branches(id), user_id INTEGER NOT NULL REFERENCES users(id),
    kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, read_at TEXT NOT NULL DEFAULT '')`,
  `CREATE INDEX IF NOT EXISTS notif_user ON notifications(user_id, read_at)`,
  `CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, user_id INTEGER, branch_id INTEGER, action TEXT NOT NULL,
    entity TEXT NOT NULL, entity_id INTEGER, detail TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS assessments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), class_id INTEGER NOT NULL REFERENCES classes(id),
    subject_id INTEGER NOT NULL REFERENCES subjects(id), term_id INTEGER NOT NULL REFERENCES terms(id), title TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('quiz','assignment','midterm','final','project')), max_score REAL NOT NULL CHECK (max_score > 0),
    weight REAL NOT NULL CHECK (weight > 0 AND weight <= 100), held_on TEXT NOT NULL, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS assess_class ON assessments(class_id, subject_id, term_id)`,
  `CREATE TABLE IF NOT EXISTS scores (
    assessment_id INTEGER NOT NULL REFERENCES assessments(id), student_id INTEGER NOT NULL REFERENCES students(id),
    score REAL NOT NULL CHECK (score >= 0), note TEXT NOT NULL DEFAULT '', entered_by INTEGER REFERENCES users(id), entered_at TEXT NOT NULL,
    PRIMARY KEY (assessment_id, student_id))`,
  `CREATE INDEX IF NOT EXISTS score_student ON scores(student_id)`,
  `CREATE TABLE IF NOT EXISTS homework (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), class_id INTEGER NOT NULL REFERENCES classes(id),
    subject_id INTEGER NOT NULL REFERENCES subjects(id), title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', due_on TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS hw_class ON homework(class_id, due_on)`,
  `CREATE TABLE IF NOT EXISTS homework_status (
    homework_id INTEGER NOT NULL REFERENCES homework(id), student_id INTEGER NOT NULL REFERENCES students(id),
    status TEXT NOT NULL CHECK (status IN ('done','late','missing')), feedback TEXT NOT NULL DEFAULT '', marked_at TEXT NOT NULL,
    PRIMARY KEY (homework_id, student_id))`,
  `CREATE TABLE IF NOT EXISTS timetable_slots (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), class_id INTEGER NOT NULL REFERENCES classes(id),
    subject_id INTEGER NOT NULL REFERENCES subjects(id), teacher_id INTEGER REFERENCES users(id),
    weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6), period INTEGER NOT NULL CHECK (period BETWEEN 1 AND 10), room TEXT NOT NULL DEFAULT '',
    UNIQUE (class_id, weekday, period))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS tt_teacher ON timetable_slots(teacher_id, weekday, period) WHERE teacher_id IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS employees (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), user_id INTEGER REFERENCES users(id),
    full_name TEXT NOT NULL, job_title TEXT NOT NULL, department TEXT NOT NULL DEFAULT '', hired_on TEXT NOT NULL,
    base_salary_cents INTEGER NOT NULL CHECK (base_salary_cents > 0), national_id TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','left')), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS emp_branch ON employees(branch_id, status)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS emp_natid ON employees(branch_id, national_id) WHERE national_id <> ''`,
  `CREATE TABLE IF NOT EXISTS leave_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), employee_id INTEGER NOT NULL REFERENCES employees(id),
    kind TEXT NOT NULL CHECK (kind IN ('annual','sick','unpaid')), from_on TEXT NOT NULL, to_on TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')), decided_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL,
    CHECK (to_on >= from_on))`,
  `CREATE INDEX IF NOT EXISTS leave_emp ON leave_requests(employee_id, status)`,
  `CREATE TABLE IF NOT EXISTS payroll_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), month TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','final')), created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL,
    UNIQUE (branch_id, month))`,
  `CREATE TABLE IF NOT EXISTS payslips (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER NOT NULL REFERENCES payroll_runs(id), employee_id INTEGER NOT NULL REFERENCES employees(id),
    base_cents INTEGER NOT NULL CHECK (base_cents >= 0), allowances_cents INTEGER NOT NULL DEFAULT 0 CHECK (allowances_cents >= 0),
    deductions_cents INTEGER NOT NULL DEFAULT 0 CHECK (deductions_cents >= 0), unpaid_days INTEGER NOT NULL DEFAULT 0 CHECK (unpaid_days >= 0),
    net_cents INTEGER NOT NULL CHECK (net_cents >= 0), UNIQUE (run_id, employee_id))`,
  `CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), subject_id INTEGER NOT NULL REFERENCES subjects(id),
    text TEXT NOT NULL, options TEXT NOT NULL, correct_index INTEGER NOT NULL CHECK (correct_index >= 0 AND correct_index <= 5),
    points REAL NOT NULL DEFAULT 1 CHECK (points > 0 AND points <= 100), difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy','medium','hard')),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)), created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS question_subject ON questions(branch_id, subject_id, active)`,
  `CREATE TABLE IF NOT EXISTS exams (
    assessment_id INTEGER PRIMARY KEY REFERENCES assessments(id), status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','open','closed')))`,
  `CREATE TABLE IF NOT EXISTS exam_items (
    assessment_id INTEGER NOT NULL REFERENCES assessments(id), question_id INTEGER NOT NULL REFERENCES questions(id), position INTEGER NOT NULL,
    PRIMARY KEY (assessment_id, question_id))`,
  `CREATE INDEX IF NOT EXISTS exam_item_q ON exam_items(question_id)`,
  `CREATE TABLE IF NOT EXISTS exam_attempts (
    assessment_id INTEGER NOT NULL REFERENCES assessments(id), student_id INTEGER NOT NULL REFERENCES students(id), answers TEXT NOT NULL,
    points REAL NOT NULL CHECK (points >= 0), total_points REAL NOT NULL CHECK (total_points > 0), source TEXT NOT NULL CHECK (source IN ('online','teacher')),
    submitted_at TEXT NOT NULL, PRIMARY KEY (assessment_id, student_id))`,
  `CREATE TABLE IF NOT EXISTS books (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), title TEXT NOT NULL, author TEXT NOT NULL DEFAULT '',
    isbn TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', digital_url TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS book_branch ON books(branch_id, title)`,
  `CREATE TABLE IF NOT EXISTS book_copies (
    id INTEGER PRIMARY KEY AUTOINCREMENT, book_id INTEGER NOT NULL REFERENCES books(id), branch_id INTEGER NOT NULL REFERENCES branches(id),
    barcode TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','loaned','lost')))`,
  `CREATE INDEX IF NOT EXISTS copy_book ON book_copies(book_id, status)`,
  `CREATE TABLE IF NOT EXISTS loans (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), copy_id INTEGER NOT NULL REFERENCES book_copies(id), student_id INTEGER NOT NULL REFERENCES students(id),
    loaned_on TEXT NOT NULL, due_on TEXT NOT NULL, returned_on TEXT, fine_cents INTEGER NOT NULL DEFAULT 0 CHECK (fine_cents >= 0), fine_paid INTEGER NOT NULL DEFAULT 0 CHECK (fine_paid IN (0,1)), created_by INTEGER REFERENCES users(id))`,
  `CREATE INDEX IF NOT EXISTS loan_student ON loans(student_id, returned_on)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS loan_one_open_per_copy ON loans(copy_id) WHERE returned_on IS NULL`,
  `CREATE TABLE IF NOT EXISTS reservations (
    id INTEGER PRIMARY KEY AUTOINCREMENT, book_id INTEGER NOT NULL REFERENCES books(id), student_id INTEGER NOT NULL REFERENCES students(id),
    status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','ready','cancelled','done')), created_at TEXT NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS reservation_one_active ON reservations(book_id, student_id) WHERE status IN ('waiting','ready')`,
  `CREATE TABLE IF NOT EXISTS suppliers (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), name TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)), created_at TEXT NOT NULL, UNIQUE (branch_id, name))`,
  `CREATE TABLE IF NOT EXISTS inv_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), sku TEXT NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT '',
    unit TEXT NOT NULL DEFAULT 'pcs', qty INTEGER NOT NULL DEFAULT 0 CHECK (qty >= 0), reorder_level INTEGER NOT NULL DEFAULT 0 CHECK (reorder_level >= 0), location TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL, UNIQUE (branch_id, sku))`,
  `CREATE TABLE IF NOT EXISTS stock_moves (
    id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL REFERENCES inv_items(id), delta INTEGER NOT NULL CHECK (delta <> 0), reason TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '',
    user_id INTEGER REFERENCES users(id), ts TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS move_item ON stock_moves(item_id, id)`,
  `CREATE TABLE IF NOT EXISTS assets (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), tag TEXT NOT NULL UNIQUE, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '', cost_cents INTEGER NOT NULL CHECK (cost_cents >= 0), purchased_on TEXT NOT NULL, life_years INTEGER NOT NULL CHECK (life_years BETWEEN 1 AND 50),
    status TEXT NOT NULL DEFAULT 'in_use' CHECK (status IN ('in_use','stored','repair','disposed')), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS asset_branch ON assets(branch_id, status)`,
  `CREATE TABLE IF NOT EXISTS purchase_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), requested_by INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
    total_cents INTEGER NOT NULL CHECK (total_cents > 0), status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','pending_l2','approved','rejected','ordered','received')), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS pr_branch ON purchase_requests(branch_id, status)`,
  `CREATE TABLE IF NOT EXISTS pr_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL REFERENCES purchase_requests(id), item_id INTEGER REFERENCES inv_items(id), description TEXT NOT NULL,
    qty INTEGER NOT NULL CHECK (qty > 0), unit_cost_cents INTEGER NOT NULL CHECK (unit_cost_cents >= 0))`,
  `CREATE INDEX IF NOT EXISTS prl_request ON pr_lines(request_id)`,
  `CREATE TABLE IF NOT EXISTS pr_approvals (
    id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL REFERENCES purchase_requests(id), level INTEGER NOT NULL CHECK (level IN (1,2)), user_id INTEGER NOT NULL REFERENCES users(id),
    decision TEXT NOT NULL CHECK (decision IN ('approved','rejected')), note TEXT NOT NULL DEFAULT '', ts TEXT NOT NULL, UNIQUE (request_id, level))`,
  `CREATE TABLE IF NOT EXISTS purchase_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL UNIQUE REFERENCES purchase_requests(id), branch_id INTEGER NOT NULL REFERENCES branches(id), supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
    status TEXT NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered','received')), ordered_on TEXT NOT NULL, expected_on TEXT NOT NULL, received_on TEXT)`,
  `CREATE INDEX IF NOT EXISTS po_supplier ON purchase_orders(supplier_id, status)`,
  `CREATE TABLE IF NOT EXISTS health_profiles (
    student_id INTEGER PRIMARY KEY REFERENCES students(id), blood_type TEXT NOT NULL DEFAULT '', allergies TEXT NOT NULL DEFAULT '', conditions TEXT NOT NULL DEFAULT '',
    emergency_note TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS vaccines (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), name TEXT NOT NULL, due_age_months INTEGER NOT NULL CHECK (due_age_months >= 0), UNIQUE (branch_id, name))`,
  `CREATE TABLE IF NOT EXISTS vaccinations (
    student_id INTEGER NOT NULL REFERENCES students(id), vaccine_id INTEGER NOT NULL REFERENCES vaccines(id), given_on TEXT NOT NULL, user_id INTEGER REFERENCES users(id), PRIMARY KEY (student_id, vaccine_id))`,
  `CREATE TABLE IF NOT EXISTS clinic_visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), student_id INTEGER NOT NULL REFERENCES students(id), complaint TEXT NOT NULL, action TEXT NOT NULL DEFAULT '',
    medication TEXT NOT NULL DEFAULT '', dose TEXT NOT NULL DEFAULT '', outcome TEXT NOT NULL CHECK (outcome IN ('returned_to_class','sent_home','referred')), user_id INTEGER REFERENCES users(id), ts TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS visit_student ON clinic_visits(student_id, id)`,
  `CREATE INDEX IF NOT EXISTS visit_branch ON clinic_visits(branch_id, id)`,
  `CREATE TABLE IF NOT EXISTS wallets (
    student_id INTEGER PRIMARY KEY REFERENCES students(id), balance_cents INTEGER NOT NULL DEFAULT 0 CHECK (balance_cents >= 0), daily_limit_cents INTEGER NOT NULL DEFAULT 0 CHECK (daily_limit_cents >= 0), created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS wallet_tx (
    id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL REFERENCES students(id), kind TEXT NOT NULL CHECK (kind IN ('topup','purchase','refund')), amount_cents INTEGER NOT NULL CHECK (amount_cents <> 0),
    day TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', user_id INTEGER REFERENCES users(id), ts TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS wtx_student ON wallet_tx(student_id, id)`,
  `CREATE INDEX IF NOT EXISTS wtx_day ON wallet_tx(day, kind)`,
  `CREATE TABLE IF NOT EXISTS menu_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), name TEXT NOT NULL, category TEXT NOT NULL DEFAULT '', price_cents INTEGER NOT NULL CHECK (price_cents > 0),
    allergens TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)), UNIQUE (branch_id, name))`,
  `CREATE TABLE IF NOT EXISTS sale_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT, tx_id INTEGER NOT NULL REFERENCES wallet_tx(id), menu_id INTEGER NOT NULL REFERENCES menu_items(id), qty INTEGER NOT NULL CHECK (qty > 0), unit_cents INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sl_tx ON sale_lines(tx_id)`,
  `CREATE TABLE IF NOT EXISTS bus_routes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), name TEXT NOT NULL, plate TEXT NOT NULL DEFAULT '', driver_name TEXT NOT NULL DEFAULT '', driver_phone TEXT NOT NULL DEFAULT '',
    capacity INTEGER NOT NULL CHECK (capacity > 0), active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)), UNIQUE (branch_id, name))`,
  `CREATE TABLE IF NOT EXISTS bus_stops (
    id INTEGER PRIMARY KEY AUTOINCREMENT, route_id INTEGER NOT NULL REFERENCES bus_routes(id), name TEXT NOT NULL, seq INTEGER NOT NULL CHECK (seq > 0), pickup_time TEXT NOT NULL, UNIQUE (route_id, seq))`,
  `CREATE TABLE IF NOT EXISTS bus_riders (
    student_id INTEGER PRIMARY KEY REFERENCES students(id), route_id INTEGER NOT NULL REFERENCES bus_routes(id), stop_id INTEGER NOT NULL REFERENCES bus_stops(id))`,
  `CREATE INDEX IF NOT EXISTS rider_route ON bus_riders(route_id)`,
  `CREATE TABLE IF NOT EXISTS bus_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL REFERENCES students(id), route_id INTEGER NOT NULL REFERENCES bus_routes(id), day TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('boarded','dropped_off','absent')),
    user_id INTEGER REFERENCES users(id), ts TEXT NOT NULL, UNIQUE (student_id, day, kind))`,
  `CREATE INDEX IF NOT EXISTS buslog_route ON bus_log(route_id, day)`,
  `CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', held_on TEXT NOT NULL, location TEXT NOT NULL DEFAULT '',
    capacity INTEGER NOT NULL DEFAULT 0 CHECK (capacity >= 0), status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','cancelled')), created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS event_branch ON events(branch_id, held_on)`,
  `CREATE TABLE IF NOT EXISTS event_regs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, event_id INTEGER NOT NULL REFERENCES events(id), student_id INTEGER NOT NULL REFERENCES students(id), token TEXT NOT NULL UNIQUE,
    checked_in_at TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, UNIQUE (event_id, student_id))`,
  `CREATE TABLE IF NOT EXISTS event_media (
    id INTEGER PRIMARY KEY AUTOINCREMENT, event_id INTEGER NOT NULL REFERENCES events(id), caption TEXT NOT NULL DEFAULT '', url TEXT NOT NULL, added_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS media_event ON event_media(event_id)`,
  `CREATE TABLE IF NOT EXISTS smart_ids (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), student_id INTEGER REFERENCES students(id), user_id INTEGER REFERENCES users(id), code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','deactivated')), reason TEXT NOT NULL DEFAULT '', issued_at TEXT NOT NULL, deactivated_at TEXT NOT NULL DEFAULT '',
    CHECK ((student_id IS NULL) <> (user_id IS NULL)))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS sid_one_student ON smart_ids(student_id) WHERE status = 'active' AND student_id IS NOT NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS sid_one_user ON smart_ids(user_id) WHERE status = 'active' AND user_id IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS comm_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), kind TEXT NOT NULL CHECK (kind IN ('announcement','emergency')), title TEXT NOT NULL, body TEXT NOT NULL,
    audience TEXT NOT NULL CHECK (audience IN ('all','parents','staff','students','class')), class_id INTEGER REFERENCES classes(id), created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS comm_branch ON comm_messages(branch_id, id)`,
  `CREATE TABLE IF NOT EXISTS outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT, message_id INTEGER NOT NULL REFERENCES comm_messages(id), user_id INTEGER REFERENCES users(id), channel TEXT NOT NULL CHECK (channel IN ('in_app','sms','whatsapp','email')),
    address TEXT NOT NULL DEFAULT '', status TEXT NOT NULL CHECK (status IN ('delivered','queued','sent_manually','failed')), ts TEXT NOT NULL, UNIQUE (message_id, user_id, channel, address))`,
  `CREATE INDEX IF NOT EXISTS outbox_msg ON outbox(message_id, channel, status)`,
  `CREATE TABLE IF NOT EXISTS msg_acks (
    message_id INTEGER NOT NULL REFERENCES comm_messages(id), user_id INTEGER NOT NULL REFERENCES users(id), ts TEXT NOT NULL, PRIMARY KEY (message_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS chat_threads (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), student_id INTEGER NOT NULL REFERENCES students(id), parent_id INTEGER NOT NULL REFERENCES users(id),
    teacher_id INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, UNIQUE (student_id, parent_id, teacher_id))`,
  `CREATE INDEX IF NOT EXISTS thread_parent ON chat_threads(parent_id)`,
  `CREATE INDEX IF NOT EXISTS thread_teacher ON chat_threads(teacher_id)`,
  `CREATE TABLE IF NOT EXISTS chat_msgs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, thread_id INTEGER NOT NULL REFERENCES chat_threads(id), sender_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('approved','held','rejected')), reason TEXT NOT NULL DEFAULT '', moderated_by INTEGER REFERENCES users(id), ts TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS chatmsg_thread ON chat_msgs(thread_id, id)`,
  `CREATE INDEX IF NOT EXISTS chatmsg_held ON chat_msgs(status)`,
  `CREATE INDEX IF NOT EXISTS audit_branch ON audit(branch_id, id)`
];
