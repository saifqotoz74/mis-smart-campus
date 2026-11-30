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

## Next
 the rest of the menu (library, events, clinic, cafeteria, transport, admissions, and so on).
