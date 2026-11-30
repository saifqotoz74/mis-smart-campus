# Flutter app progress

Source: flutter/. Same /api/v1 and roles as the web. Arabic (default) and English, RTL. UX per UX-GUIDELINES.md.

## Batch 1 (v2.1.0+3): student detail, attendance, grades
- Student detail: profile, 30 day attendance, guardians, fees, report card by term, behaviour notes (add note for admin and teacher).
- Attendance: class and day picker, four-way marks, mark all present, saves only changed rows, unsaved-changes guard.
- Grades: assessments per class, score entry with range check, new assessment.
- Foundation: i18n (assets/ar.json is the web dictionary, lib/ar_extra.dart adds app texts), shared widgets in lib/ui.dart, full role menu in lib/nav.dart. Menu items without a screen yet say so.
- Tests: flutter test (11 pass). Not run on a real phone.

## Next
LMS courses, homework, timetable, fees, messages, then the rest of the menu.
