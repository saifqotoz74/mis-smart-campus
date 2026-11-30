# Flutter app progress

Source: flutter/. Same /api/v1 and roles as the web. Arabic (default) and English, RTL. UX per UX-GUIDELINES.md.

## Batch 1 (v2.1.0+3): student detail, attendance, grades
- Student detail: profile, 30 day attendance, guardians, fees, report card by term, behaviour notes (add note for admin and teacher).
- Attendance: class and day picker, four-way marks, mark all present, saves only changed rows, unsaved-changes guard.
- Grades: assessments per class, score entry with range check, new assessment.
- Foundation: i18n (assets/ar.json is the web dictionary, lib/ar_extra.dart adds app texts), shared widgets in lib/ui.dart, full role menu in lib/nav.dart. Menu items without a screen yet say so.
- Tests: flutter test (11 pass). Not run on a real phone.

## Batch 2 (v2.2.0+4): courses, homework, timetable
- Courses (LMS): list for every role, course detail with lessons (open, mark as done for students), quizzes list, progress and certificate. Taking quizzes is not in the app yet.
- Homework: student list, text hand-in (no file attach yet); staff: per class list, new homework, hand-ins, grading with feedback.
- Timetable: by class for staff, "My schedule" for teachers, grouped by weekday (Sunday first, as in the web).
- Tests: 16 pass, including a test that every t() text has an Arabic translation. Not run on a real phone.

## Batch 3 (v2.3.0+5): fees, messages, account
- Fees: totals, state filter, search, invoice detail with payments, record a payment (finance role only, asks to confirm, refuses more than the balance).
- Messages: threads with unread counts, new chat (from /chat/teachers), thread view refreshing every 8 s, send, note when a message is held for a moderator.
- Account: profile, language, change password, signed-in devices, sign out other devices, sign out.
- Tests: 21 pass. Not run on a real phone, no pixel check.

## Batch 4 (v2.4.0+6): library, events, clinic
- Library (staff): books with search and copies, loans filtered (on loan, overdue, unpaid fines), mark a fine paid (asks first), desk to check out and return by barcode.
- Library (student): my loans, reservations, catalogue with reserve.
- Events: parents and students see events per child, register and cancel (cancel asks first); staff see events with registered and checked-in counts, check a student in, open or close registration, cancel an event.
- Clinic (admin): visits list and vaccines due. Recording a new visit is not in the app yet.
- Tests: 27 pass. Not run on a real phone, no pixel check.

## Batch 5 (v2.5.0+7): admissions, cafeteria, transport
- Admissions: funnel counts, status filter, search, application detail, move along the flow (decisions ask first, interview asks for date and time; the server still limits who may decide). Enrolling into a class and new applications are not in the app yet.
- Cafeteria (read only): 30 day sales, best sellers, daily totals, menu with prices and allergens. Sales, top-ups and refunds are not in the app.
- Transport (read only): routes, stops, riders and who boarded today.
- Tests: 31 pass. Not run on a real phone, no pixel check.

## Batch 6 (v2.6.0+8): my exams, question bank, announcements
- My exams (student): open exams, sit one question by question, hand in once (asks first, says how many are unanswered, warns before leaving), score shown after.
- Question bank (staff, read only): questions with the correct answer marked and search. Adding questions is not in the app yet.
- Announcements: sent messages with read and confirmed counts; admins can send a new one to everyone, parents, staff or students, or as an emergency alert (asks first, in-app only; SMS, WhatsApp and email queues are not in the app).
- Tests: 36 pass. Not run on a real phone, no pixel check.

## Batch 7 (v2.7.0+9): My family (parent and student home)
- One page per child (chips to switch when there are several): attendance last 30 days with recent days, fees with balances, cafeteria wallet (balance, spent today, daily limit, recent purchases), school bus stop and driver, health notes and vaccines. Read only: setting the wallet limit is not in the app yet.
- Tests: 38 pass. Not run on a real phone, no pixel check.

## Next
 the rest of the menu (library, events, clinic, cafeteria, transport, admissions, and so on).

## Batch 8 (v2.8.0+10): dashboards, inventory, smart ID
- Dashboards (`bi`): executive, principal, teacher and finance views, chosen by role.
- Inventory: stock and assets tabs, low stock filter, stock change with a confirm step (sends delta and reason).
- Smart ID: card list and code lookup.
- 44 tests pass. Not run on a real phone.
- Not in the app: issue or deactivate cards, add inventory items.

## Batch 9 (v2.9.0+11): purchasing, LMS statistics, staff and pay
- Purchasing: requests (new request, detail, approve or reject, place order), orders (receive), suppliers to read. Approve, order and receive ask first.
- LMS statistics: read-only. Courses, learners, quizzes, homework, forum, progress by class, students to check on, teacher workload.
- Staff and pay: staff list, leave (approve or reject asks first), payroll runs and payslips to read.
- 50 tests pass. Not run on a real phone.
- Not in the app: add supplier, hiring, reviews, training, new leave request, new employee, payroll create, edit or finalize.
- Still without a Flutter screen: office, academics, admin, teacher ("Teaching").

## Batch 10 (v2.10.0+12): office, academics, admin
- Office: approvals (approve or reject asks first, ask for a refund or a grade change), visitors (check in, check out), alumni search. Roles without org access see approvals only.
- Academics: years, grade levels, subjects and classes to read. Making a year current asks first.
- Admin: branches to read, users with disable (asks first) and enable.
- 57 tests pass. Not run on a real phone.
- Not in the app: student CSV import, alumni edit, add year, term, grade, subject or class, add branch or user, CSV export.
- Still without a Flutter screen: teacher ("Teaching").

## Batch 11 (v2.11.0+13): teaching
- To mark: homework hand-ins open the marking screen. Written quiz answers are listed (marked on the website).
- Lesson plans: teachers create, edit, submit (asks first) and delete (asks first). Principals and admins approve (asks first) or return with a note.
- 61 tests pass. Not run on a real phone.
- Every menu item now has a Flutter screen. What is left are write actions listed under each batch as "Not in the app".

## Batch 12 (v2.12.0+14): homework file attach, quiz taking, new clinic visit

- Homework: students can attach a JPG, PNG, PDF or text file (up to 300 KB) to a hand-in. Sent as file_data, file_mime and file_name.
- Quiz: students start a quiz run, answer multiple-choice and written questions with a countdown, confirm, then see the score and review. Auto-submits when time runs out.
- Clinic: super_admin and branch_admin can log a visit (student search, complaint, action, medication, dose, outcome). Sent home or referred asks for confirmation first because the parent is told.
- New dependency: file_picker ^13.4.1 (only imported in lib/files.dart). It is not build-tested here. If the Android build fails on it, remove it from pubspec.yaml and make the picker in lib/files.dart throw "not available".
- Tests: 67 pass.

## Batch 13 (v2.13.0+15): cafeteria sales, wallet limit, issue and deactivate smart ID

- Cafeteria: super_admin and branch_admin get a "New sale" button. Pick a student, see balance, spent today and limit, pick menu items, confirm, charge. An allergy warning from the server asks again before it overrides.
- Wallet limit: admins set it in the sale screen. A parent sets it for their own child on the family home. Amount is in pounds, empty means no limit.
- Smart ID: admins issue a card to a student or a staff member (parents are not listed) after confirming that the old card stops working. Tapping an active card deactivates it with a reason after confirming.
- Tests: all pass. Not run on a phone.

## Batch 14 (v2.14.0+16): add question, add inventory item, add supplier

- Question bank: teachers and admins add a multiple-choice question (subject, text, 2 to 6 options, correct answer, points, difficulty). Empty options are dropped and the correct index follows. The server still checks that a teacher teaches the subject and shows its message.
- Inventory: admins add an item (SKU, name, category, unit, location, opening stock, reorder level).
- Suppliers: admins add a supplier on the Suppliers tab.
- A super_admin picks a branch for items and suppliers; everyone else sends none. Questions use the subject's branch.
- Tests: all pass. Not run on a phone.

## Batch 15 (v2.15.0+17): student CSV import, new leave request, new application and enroll

- Students: admins import students from a CSV (pick a file or paste). It always checks first (dry run), lists problem rows, and only imports after a confirm. All or nothing, as on the server. Optional class. Super admin picks a branch.
- HR: admins add a leave request (staff member, type, first and last day, reason). The server rejects overlaps and shows its message.
- Admissions: admins add an application (year, grade, child, birth date, gender, guardian). The branch comes from the chosen year. An accepted application can be enrolled into a class of the same year and grade that has a free seat, after a confirm that says it creates the student and guardian records.
- lib/files.dart now also has a CSV picker (same file_picker dependency as batch 12, extensions csv and txt).
- Tests: all pass. Not run on a phone.

## Batch 16 (v2.16.0+18)
- Academics: add school year, term, grade, subject and class from an Add button (super admin and branch admin). A class takes its branch from the chosen year; the grade list shows only that branch.
- Admin: add user, and add branch (super admin only). The user's password is typed in the form and sent to the API as the web does. The branch field is hidden for global roles.
- Alumni: admins tap a row to edit the profile (PUT /alumni/:id).
- New generic FormScreen (lib/screens/form_screen.dart) with field specs and checks; builders in lib/screens/forms.dart.
- 104 tests pass. Not run on a phone or in an Android build.

## Batch 17 (v2.17.0+19)
- HR gets two new tabs: Hiring and Training.
- Hiring: job openings (admins add, close, reopen), candidates per opening, stage moves that follow the server rules (reject and move ask first), and hire (asks first, then salary and start date; salary is sent in pounds as the web does).
- Reviews: tap a staff member to see reviews and trainings (with expiry); admins add a review (period, four scores 1 to 5, goals, comments).
- Training: sessions list, new session, attendees, mark completed or absent (asks first).
- 114 tests pass. Not run on a phone or in an Android build.

## Batch 18 (v2.18.0+20)
- Payroll: new draft run (month, branch for super admin), edit a payslip on a draft (allowances and deductions, sent in pounds), finalise (asks first, cannot be undone). Final runs are read only.
- CSV export: Admin tab has Export CSV listing the 13 server exports plus course progress. The file is shown (first 40 rows) and copied to the clipboard. Saving a file is not done because it needs a plugin that is not in the app. The server checks the role and shows its refusal.
- Written quiz grading: staff open a quiz in a course to see written answers (to mark first), the model answer, and give a score within the points plus feedback.
- 124 tests pass. Not run on a phone or in an Android build.
- The planned list is now finished.
