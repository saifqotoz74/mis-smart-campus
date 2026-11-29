# DESIGN: MIS Smart Campus

Node 22 API, Turso (libSQL/SQLite) database, plain JS web app. One deployable on Vercel.

## Multi-branch model
One database. Every branch-owned table has `branch_id`. Users have a role and a branch.
- `super_admin` and `executive` are global (`branch_id` NULL, enforced by a CHECK). They may pick a branch with `branch_id`.
- All other roles are locked to their own branch in code. A request for another branch gives 403, a record from another branch gives 404 (it does not reveal that the record exists).
- Record rules on top of roles: a teacher sees only students of classes where they are homeroom or subject teacher. A parent sees only linked children. A student sees only themselves.

## Roles
super_admin (everything), executive (read all branches, export), branch_admin (run one branch), principal (read, decide admissions), teacher (own classes, attendance), finance (fees), parent and student (portal only). The matrix is `PERMS` in `lib/app.js`.

## Tables (lib/schema.js)
| Table | Purpose | Key constraints and indexes |
|---|---|---|
| branches | Campuses | UNIQUE code |
| users | Logins | UNIQUE username, role CHECK, global/branch CHECK, index (branch_id, role) |
| sessions | Revocable sessions | index (user_id, revoked) |
| login_attempts | Lockout counter | PK username |
| academic_years | Year per branch | UNIQUE (branch, name), partial UNIQUE one current year per branch, end > start |
| terms | Terms of a year | UNIQUE (year, name) |
| grade_levels | Grades with curriculum | UNIQUE (branch, name), curriculum CHECK |
| subjects | Subjects | UNIQUE (branch, code) |
| classes | A class in a year | UNIQUE (year, grade, name), capacity 1..100 |
| class_subjects | Subject, teacher per class | PK (class, subject) |
| students | Student record | UNIQUE student_no, partial UNIQUE (branch, national_id) when set |
| guardians | Parents | optional user_id for portal login |
| student_guardians | Link, relation, primary | PK (student, guardian) |
| enrollments | Student in class per year | partial UNIQUE one active enrolment per student and year |
| applications | Admissions pipeline | CHECK status enrolled iff student_id set, UNIQUE (branch, year, phone, name) |
| attendance | One mark per student and day | UNIQUE (student, day), indexes by class and day, branch and day |
| fee_plans | Fee per grade and year | UNIQUE (year, grade, name), amount > 0 |
| invoices | One per student and plan | UNIQUE (student, plan), CHECK discount <= amount, paid <= amount - discount |
| payments | Money received | amount > 0, method CHECK |
| assessments | Exam, quiz, project per class, subject, term | kind CHECK, max_score > 0, weight 0..100, index (class, subject, term) |
| scores | Score per student per assessment | PK (assessment, student), score >= 0 (upper bound checked in API against max_score) |
| homework | Homework per class and subject | index (class, due date) |
| homework_status | Done, late or missing per student | PK (homework, student) |
| timetable_slots | Weekly periods | UNIQUE (class, weekday, period), partial UNIQUE (teacher, weekday, period) so a teacher cannot be in two classes at once |
| notifications | In app alerts | index (user, read_at) |
| audit | Who did what | index (branch, id) |

Money is stored as integer cents.

## Concurrency and integrity
- Class seats: one conditional INSERT checks capacity, so two clerks cannot overfill a class.
- Payments: one conditional UPDATE `paid + x <= amount - discount` so concurrent payments cannot overpay (tested with 4 parallel requests).
- Invoice generation: `INSERT OR IGNORE` on UNIQUE(student, plan), safe to run twice.
- Application status changes use compare and set on the old status. Enrolment from an application creates the student once and rolls back on a full class.
- Attendance uses upsert on (student, day).

## Grading rule
Subject percent = sum(score / max * weight) / sum(weight) over the assessments the student has a score for. Letter: A 90+, B 80+, C 70+, D 60+, F below. Overall = average of subject percents. Class rank = 1 + number of classmates with a higher overall.

## API
`/api/v1/...` (the old `/api/...` path also works). JSON, `Authorization: Bearer`. Errors are `{ "error": "message" }`. Rate limits: 300 requests per minute per user, 60 per minute per IP on public routes (per server instance). CSV exports for students, applications, attendance, invoices, with formula injection protection.

## Security
PBKDF2-SHA256 (120k rounds) passwords, HMAC signed tokens that point at a server session row (revoke on logout, on password change, per device), lockout after repeated failures, first-run setup protected by `SETUP_KEY`, all queries parameterised, audit log for writes and exports, security headers on responses.
Not built: MFA, SSO, encryption at rest per field.

## AI
Only rule based logic exists (attendance risk). It is labelled "rule based" in the app and the API response (`method: "rules"`). No language model is used.

## Adapters for paid or hardware items
Added with their phase: a `provider` interface plus an outbox table, so the app records the message or payment request and a manual mode lets staff mark it sent or paid. See CHECKLIST.md.

## HR and payroll (Phase 2b)
- `employees` (branch_id FK, full_name, job_title, department, hired_on, base_salary_cents, status active|left, national_id). Index on branch_id.
- `leave_requests` (employee_id FK, kind annual|sick|unpaid, from_on, to_on, status pending|approved|rejected, decided_by). Overlapping pending or approved ranges for one employee are refused (409). A decision is final.
- `payroll_runs` (branch_id, month YYYY-MM, status draft|final). UNIQUE(branch_id, month).
- `payslips` (run_id FK, employee_id FK, base, allowances, deductions, unpaid_days, net, all in cents). UNIQUE(run_id, employee_id). Draft only edits; finalize locks the run.
- Permissions: `hr:read` (branch admin, executive, super admin) and `hr:write` (branch admin, super admin). All queries are branch scoped.

## Two-factor (TOTP)
- `user_mfa` (user_id PK FK, secret base32, enabled 0|1, last_step, created_at). RFC 6238: SHA1, 6 digits, 30 s, plus or minus one step. `last_step` blocks reuse of a code. Failed codes count toward the same lockout as wrong passwords.
- Turning it off needs the password and a current code. The secret is encrypted at rest with AES-256-GCM. The key comes from the `MFA_KEY` env var (32+ characters, run through HKDF-SHA256). Stored form is `v1:iv:tag:ciphertext`, and the user id is bound as authenticated data so a row cannot be copied to another user. Rows written before this change (plain text) are re-encrypted on the first request after deploy. If `MFA_KEY` is missing, two-factor setup and sign-in for users who have it on both fail closed (503). Losing or changing the key locks those users out, so keep it. Not covered: key rotation (a new key needs users to set up again).

## Question bank and exams (Phase 2b)
- `questions` (branch_id, subject_id FK, text, options JSON array of 2 to 6, correct_index CHECK 0..5, points, difficulty, active). Index (branch_id, subject_id, active). A question used by an exam is archived (active = 0), not deleted.
- `exams` (assessment_id PK FK, status draft|open|closed). One paper per assessment. `exam_items` (assessment_id, question_id, position) PK pair. The paper is editable only in draft; opening locks it. Questions must be active and of the assessment's subject and branch.
- `exam_attempts` (assessment_id, student_id) PK, answers JSON, points, total_points, source online|teacher. One attempt per student: the online submit inserts a placeholder only if none exists (a second submit gets 409), then marks. A teacher can enter or replace a paper.
- Marking (rule based): full points when the chosen option equals correct_index, otherwise 0. Score = points / total points x max score of the assessment, written to `scores` (so report cards and rank pick it up). Students never receive `correct_index`.
- Item analysis: percent of attempts correct per question, flag when below 40 percent. Labelled `method: rules`.

## Library (Phase 3a)
- `books` (branch_id, title, author, isbn, category, digital_url https only, active) and `book_copies` (book_id, branch_id, barcode UNIQUE, status available|loaned|lost). Barcode is `BRANCHCODE-B<bookid>-<nn>`.
- `loans` (copy_id, student_id, loaned_on, due_on, returned_on, fine_cents, fine_paid). Partial UNIQUE index `loan_one_open_per_copy` (copy_id WHERE returned_on IS NULL) makes double check out impossible even with two desks. Checkout also claims the copy with a conditional update.
- Rules (constants in code): 14 day loan, fine 100 cents per day late, max 3 open loans, an overdue book or an unpaid fine blocks new loans.
- `reservations` (book_id, student_id, status waiting|ready|done|cancelled). Partial UNIQUE index allows one active reservation per student and book. Only when no copy is available. A return makes the oldest waiting reservation `ready`.
- Permissions: `library:read` (executive, branch admin, principal, teacher), `library:write` (branch admin, super admin). Students use `/my/library` and `/my/reserve` for their own record only.

## Inventory, assets and procurement (Phase 3b)
- suppliers(branch_id, name unique per branch, contact, phone, email).
- inv_items(branch_id, sku unique per branch, name, unit, qty >= 0, reorder_level, location). stock_moves(item_id, delta, reason, ref, by, at) is the append-only history; qty only changes with a move row.
- assets(branch_id, tag unique, name, category, cost_cents, purchased_on, life_years, status in_use/stored/repair/disposed; disposed is final). Book value is computed, straight line.
- purchase_requests(branch_id, requester, title, status pending/pending_l2/approved/rejected/ordered/received, total_cents), pr_lines(request_id, item_id nullable, description, qty, unit_cost_cents), pr_approvals(request_id, level, decision, by, note).
- purchase_orders(request_id unique, supplier_id, expected_on, status ordered/received, received_on). Receiving adds stock for lines linked to an item and sets on-time data for the supplier.
- Rules: total above 5,000.00 needs level 2 from a super admin; nobody approves their own request. Indexes on branch_id, status, item_id, request_id.

## Clinic, cafeteria wallet and transport (Phase 3c)
- Clinic: health_profiles(student_id PK, blood_type, allergies, conditions, emergency_note), vaccines(branch_id, name unique per branch, due_age_months), vaccinations(student_id, vaccine_id PK pair, given_on), clinic_visits(student_id, complaint, action, medication, dose, outcome in returned_to_class/sent_home/referred). Overdue is computed: age in months >= due age and no vaccinations row. Medical routes need health:read/write (branch admin and owner). Parents read only their own child through /my/health. Index visit_student, visit_branch.
- Wallet: wallets(student_id PK, balance_cents CHECK >= 0, daily_limit_cents), wallet_tx(kind topup/purchase/refund, signed amount_cents, day), menu_items(branch_id, name unique, price_cents > 0, allergens), sale_lines(tx_id, menu_id, qty, unit_cents). A sale is one guarded UPDATE (balance >= total) so a wallet cannot go negative, even with two tills. The daily limit counts purchases less refunds for today. A refund is inserted only if none exists for that purchase. Allergy rule: the student's allergy text is matched against menu allergens; the sale is refused unless staff confirm. Parents set the limit for their own children only.
- Transport: bus_routes(branch_id, name unique, capacity), bus_stops(route_id, seq unique, pickup_time), bus_riders(student_id PK, route_id, stop_id) so a student has one bus, bus_log(student_id, day, kind unique) so each event is logged once a day. Capacity is checked on assign; moving stops does not use a new seat. Logging notifies the guardians.

## Events, Smart ID, communication center (Phase 3d)
- events(branch_id, title, held_on, capacity, status open/closed/cancelled), event_regs(event_id, student_id unique pair, token unique, checked_in_at), event_media(event_id, https url). Registration checks status, date and capacity. Check-in is one conditional UPDATE so a ticket works once. A certificate is only issued when checked_in_at is set.
- smart_ids(branch_id, student_id XOR user_id by CHECK, code unique, status active/deactivated). Partial unique indexes allow one active card per holder. Every scan reads the status from the database, so deactivation is immediate. Gate scan uses INSERT OR IGNORE on attendance(student_id, day) so it never overwrites a teacher's mark.
- comm_messages(kind announcement/emergency, audience, class_id), outbox(message_id, user_id, channel in_app/sms/whatsapp/email, address, status delivered/queued/sent_manually/failed, unique per message, user, channel, address), msg_acks(message_id, user_id). In-app rows are delivered at once and also create a notification. Other channels are queued until a provider is connected in deliver().
- chat_threads(student_id, parent_id, teacher_id unique triple; the teacher must teach the child and the parent must be a guardian), chat_msgs(status approved/held/rejected). Messages with a link, a phone number or a blocked word are held for a branch admin. Moderators read but do not post.
- public/qr.js: QR encoder (byte mode, level M, versions 1 to 5).

## BI and insights (Phase 3e)
- No new tables. /bi/* routes are read only SQL aggregates over attendance, scores, invoices, payments, payslips, timetable_slots, employees and leave_requests, using the existing branch and class indexes.
- Permissions: bi:executive (executive), bi:branch (branch_admin, principal, executive), bi:teacher (own classes only), finance:read, hr:read, insights (early warning). Parents and students are refused.
- Forecasts are averages or a straight line and are labelled in the response. Nothing is machine learning.
