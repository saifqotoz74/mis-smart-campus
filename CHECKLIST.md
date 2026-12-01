# PDF checklist: MIS Smart Campus Ecosystem

Reference: the 47 page proposal "MIS Smart Campus Ecosystem". Status words:

- **Done**: built, tested, live.
- **Partial**: the core works, named parts are missing.
- **Planned**: will be built in the phase shown, same repo, same database.
- **Needs key/hardware**: the model, screens and a manual mode are built or planned. Only the paid service or device is missing.
- **Not possible free**: cannot be done on free tiers, and why.

Last updated: batch 12 (teacher portal, session refresh, bus driver login). Rows 7, 11, 12 and 13 above were stale and are corrected. The per-batch sections at the bottom are the detailed record, including every Not done line; where a row above and a batch section differ, the batch section is newer.

## Core modules (PDF "Core Modules")

| # | PDF module | Status | Notes |
|---|---|---|---|
| 1 | Authentication & Identity | Partial | Done: username and password (PBKDF2), signed revocable sessions, login lockout, device list, sign out other devices, password change, optional TOTP two-factor (authenticator app, replay protected, secrets encrypted with AES-GCM). Not done: SSO (Google/Microsoft/Nafath) needs provider keys, MFA is planned (Phase 2, TOTP). |
| 2 | User Management | Done | Create, disable and enable users per branch, role limits per creator. |
| 3 | Roles & Permissions | Done | 8 roles, permission matrix plus record rules (own branch, own classes, own children). Tested. |
| 4 | Admissions | Done | Application, review, interview, accept, waitlist, reject, enrol into class (creates the student and guardian once). Funnel and conversion. Online public application form: Planned (Phase 2). Document upload: Planned (needs object storage, see Architecture). |
| 5 | Academic Structure | Done | Branches, years, terms, grade levels with curriculum, subjects, classes, class subjects and teachers. |
| 6 | Attendance | Done | Daily class attendance, parent alert, rule based risk list. Biometric/RFID capture: Needs hardware (manual entry works). |
| 7 | Timetable & Scheduling | Done except auto-generation limits | Weekly grid, double booking blocked, teacher week view, substitutions with parent notice. See batch 9 and batch 2 sections for Not done lines. |
| 8 | Homework Management | Done except AI evaluation | Set homework with due date and rubric (points scale), student hand-in (text, photo or PDF/text file up to about 300 KB stored in the database, photos are shrunk in the browser), late flag, teacher score and feedback (locks the hand-in), reminder to student and parents once when due today or tomorrow (runs on page load and on a daily cron), parent view of status. Not done: annotation on the file, AI auto evaluation (Needs key). Written feedback is plain text. |
| 8b | Learning Management System (LMS), PDF p.14-15 | Done except video hosting | Courses per class and subject (draft, publish, archive), lessons (reading, video link with YouTube embed, web resource), reorder, student progress (marks done), quizzes with auto marking and answers shown after each try, discussion forum with moderation and posting limits, certificates with a code (issued automatically when all lessons are done and all quizzes passed, printable, staff can verify the code), parent read-only view, learners table per course, admin statistics page (reach, activity, completion, quizzes, hardest questions, homework on time, forum, by class, learners to follow up, teachers, CSV). Limits: videos are links (YouTube or https), we do not host video files; progress counts when the student presses Mark as done, not seconds watched; no SCORM import. |
| 9 | Examinations | Done (Phase 2b) except proctoring | Exams and quizzes as weighted assessments, question bank (multiple choice, 2 to 6 options, points, difficulty), exam paper built from the bank, open and close, students sit once online, teachers can enter paper answers, auto marking, scores flow into report cards, item analysis. Not done: essay and short answer marking, timers, proctoring, randomised order. |
| 10 | Grades & Report Cards | Done | Weighted subject grades, letter scale, overall, class rank, per term report card for staff, parents and students. PDF print layout: Planned. |
| 11 | Parent Portal | Done except online payment | Children, attendance, invoices, grades, homework, alerts, messages with teachers, bus notices, substitution notices. Online payment: Needs key. |
| 12 | Teacher Portal | Done (batch 11) | My classes, attendance, marking, one "To mark" queue (homework and written quiz answers), weekly lesson plans with principal review, messages with parents. Not done: plan templates, attachments, link from plans to timetable periods. |
| 13 | Human Resources | Done (batches 3 and 7) | Staff records, leave, payroll runs, recruitment pipeline, performance reviews, training. See the batch sections below for the Not done lines. |
| 14 | Finance & Accounting | Partial | Phase 1: fee plans, invoices, discounts, atomic payments, summary, CSV. General ledger, VAT/ZATCA e-invoice: Planned (ZATCA submission Needs key/certificate). |
| 15 | Procurement | Done (requests, 2-level approval above 5,000.00, orders, receiving into stock, supplier on-time %). Not included: supplier portal, e-invoicing | Phase 3 |
| 16 | Inventory Management | Done (items, stock moves, low stock, assets with straight-line depreciation, CSV). Partial: tags are text only, so barcode/QR scanning hardware and printed QR labels are not included | Phase 3 |
| 17 | Library Management | Done (Phase 3a), RFID needs hardware | Catalogue and search, copies with barcodes, check out and return by barcode (a USB or phone barcode scanner works as a keyboard), 14 day loans, max 3 books, overdue blocks new loans, fine 1.00 per day late that must be paid before the next loan, reservations queue (ready when a copy is returned), digital resource links (https), student self service page, CSV. Needs hardware: RFID gates and readers. Not done: e-book hosting (links only). Library staff work is done by the branch admin until a librarian role exists. |
| 18 | Smart Cafeteria | Done (menu with allergens, wallet, desk top-up, atomic sale, parent daily limit, allergy block with staff override, refund once, sales analytics, CSV). Needs hardware: Smart ID card/RFID reader at the till. Needs key: online card top-up (payment gateway). Staff sell from the Cafeteria page | Phase 3 |
| 19 | School Clinic | Done (health profile, allergy/condition flags, vaccine schedule with overdue alerts by age, visit log with medication and dose, emergency contacts, parent notice when sent home or referred, parent view). Limit: there is no nurse role, so the clinic duty sits with branch admin and owner. Teachers cannot read medical data | Phase 3 |
| 20 | Transport Management | Partial (routes, stops with times, seat capacity, rosters, staff-entered boarding/drop-off log with parent notices, parent view, CSV). Needs hardware: live GPS tracking and ETA (a tracker per bus and a vendor feed). Limit: there is no driver role, so staff enter the log | Phase 3 Bus driver login (own sign-in, own route, batch 12) is Done. |
| 21 | Events Management | Done (events, capacity, parent registration for own children, QR ticket, check-in by ticket or Smart ID, printable certificate for attendees, attendance CSV). Partial: photo/video gallery holds https links only, file upload needs storage that is not connected. The ticket QR is shown for scanning by a staff phone or reader; the Scan box accepts the typed or scanned code | Phase 3 |
| 22 | Smart ID | Partial (random card code shown as QR for students and staff, issue replaces the old card, instant deactivation, gate scan marks attendance, works as event ticket, parent sees the digital card, CSV). Needs hardware: NFC cards, readers and cameras for scanning at gates. Needs paid account: Apple/Google Wallet passes. The QR encoder is our own code (verified with an OpenCV decoder, not yet with a phone camera) | Phase 3 |
| 23 | Communication Center | Partial (announcements to all/parents/staff/students/one class, emergency alert with acknowledgement count, in-app delivery, outbox for SMS/WhatsApp/email with manual mode and CSV, moderated parent-teacher chat with rule-based holding). Needs key: SMS, WhatsApp Business and email sending (the deliver() function is the adapter point). Needs service: push notifications to phones (done with the PWA step). Chat is not live: messages show on refresh | Phase 3 |

## AI Platform (PDF "Artificial Intelligence Platform")

All AI items that need a language model (OpenAI) Need a key. Free rule based versions are labelled "rule based" in the app and are not machine learning.

| PDF item | Status |
|---|---|
| AI Early Warning System | Done, rule based: flags students with 4+ absences in 30 days, average grade under 50%, fees over 60 days overdue, or 3+ missing homework. Shows the reasons. A person reviews every flag, nothing is automatic. Not machine learning. Behaviour/discipline signals Not possible (no discipline data in the PDF modules). |
| AI Analytics | Done as simple projections: next month collections (average of last 3 months), students in 12 months (straight line). Labelled in the app. |
| AI Recommendation, Behavioral Prediction, Career Advisor | Needs key (model). Rule based versions Planned only where honest. |
| AI Teacher, Student Tutor, Parent Assistant, Homework Assistant, Chatbot | Needs key (language model). Not faked. |
| AI Exam Generator, Auto Grading | Auto grading of multiple choice is Done and rule based (exact match on the right option). Item analysis is rule based (flags questions most students missed). Generating questions with a language model: Needs OpenAI key. Essay grading: Needs key. |
| Responsible AI | Done as policy: every AI label says rule based, no hidden automated decisions, humans decide admissions and grades. |

## Business Intelligence

| PDF item | Status |
|---|---|
| Executive, Principal, Teacher, Finance, HR dashboards | Done at #/bi: branch comparison, attendance by class, score by subject, teacher workload (periods per week), score distribution, billed vs collected, unpaid ageing, cash flow with payroll, headcount, leave, payroll trend. Not done: budget vs actual (no budget module), training completion, discipline (no data). |
| Operational KPIs | Done for attendance, fees, payroll, bus boarding, enrollment. |
| Predictive analytics | Not possible free as ML. Rule based only. |

## Architecture sections

| PDF section | Status | Notes |
|---|---|---|
| Microservices | Partial | One modular API (one deployable). Modules are separate files per domain as the code grows. Real microservices cost money and ops. |
| API gateway | Partial | Versioned `/api/v1`, auth and rate limit in one entry. No separate gateway product. |
| Load balancing, high availability, multi-region | Partial | Vercel and Turso provide this at platform level. Nothing custom. |
| Object storage | Needs key | Turso is not for files. Free options exist but need an account. Documents upload is not built. |
| Monitoring & observability | Partial | Audit log in app. External monitoring Needs account. |
| Disaster recovery | Partial | Turso point in time restore is a platform feature. CSV export of main tables. |
| Database architecture | Done | One database, multi branch rows with `branch_id`, constraints and indexes. See DESIGN.md. |
| REST API | Done | JSON, versioned, role checked. |
| GraphQL | Not done | Not needed for this size. |
| Auth, rate limiting, versioning, API security | Done | Signed tokens, revocable sessions, per user and per IP limits (per instance), input validation, branch scoping. |
| Security framework | Partial | Done: access control, hashing, lockout, audit, CSV formula safety. Done: optional TOTP two-factor. Done: two-factor secrets encrypted at rest (AES-GCM). Not done: encryption of other fields at rest, SSO, encryption of fields at rest, WAF, pen test. |
| Regulatory compliance (PDPL, etc.) | Partial | Audit trail and role limits support it. Legal compliance is not something code alone proves. |
| Technology stack (Redis, Elasticsearch, Kubernetes, etc.) | Not used | Replaced with Node, Turso (SQLite), Vercel. Redis, Elasticsearch, Kubernetes cost money. |
| UI/UX concept | Done | Mobile first, role based menus, checked at 390x844. Arabic and RTL: Partial. A language switch (login page and Account) flips the page to right to left and translates menus, buttons, headings and form labels (about 280 phrases). Not translated: data you type, API messages, some status words and longer help text, which stay in English. |
| User journeys and process flows | Partial | Student, teacher, finance, principal flows covered for Phase 1 modules. |
| Scalability, performance | Partial | Indexed queries, limits on lists. No load test yet. |
| DevOps, testing | Partial | GitHub plus Vercel deploy. Automated API tests run with `npm test`. No CI pipeline file yet. |
| Timeline, team, cost, ROI, risks | n/a | Business content, nothing to build. |

| HR: employees, leave, payroll | Done (Phase 2b): employee records, leave requests with overlap check and approval, monthly payroll drafts with unpaid leave deduction (base/30 per day), editable until finalized then locked, CSV export. Not included: tax, social insurance (GOSI) and bank transfer files, which need local rules and bank formats. |

## Mobile apps (PDF "Mobile Applications")

| PDF item | Status |
|---|---|
| Installable mobile app | Done as a PWA: manifest, icons, offline app shell, install button on the Account page. Private data is never cached offline. Install check done in phone-size Chrome. iOS Safari (Add to Home Screen) not tested. |
| Native iOS and Android store apps | Needs paid accounts: Apple Developer (99 USD per year) and Google Play (25 USD once). The PWA is the free installable version. |
| Push notifications to the phone | Needs a push service key and a paid-account setup for native apps. Messages are in-app and queued for SMS and WhatsApp (Needs key). |


## Batch 2: timetable (done, tested, not pushed)
- Rooms with type, seats, weekly usage; two classes cannot share a named room in one period.
- Periods per week per subject, automatic timetable generation (fills empty cells only, spreads days, no teacher double booking). Not an optimiser: a hard case can leave periods unplaced and it says which.
- Teacher absence by date, automatic substitute (prefers same subject, then fewest recent covers, never a busy teacher), manual change, notification to the substitute. Parents are NOT notified yet.
- Not done: room capacity vs class size check, teacher preferences, exam timetable.

## Batch 3: online exams (done, tested, not pushed)
- Quiz settings: time limit, tries allowed, shuffle questions and options per student, hide or show right answers.
- Server-side timer: the deadline is set when the student starts; a late submit scores zero; an expired unsent session still uses up a try. The page auto-sends at zero.
- Written answers: teacher grading queue per quiz, score and feedback, student notified, certificate rules re-checked after grading.
- Not done: random question banks, per-question timers, proctoring or lock-down browser (cannot be done in a web page), file-upload answers.

## Batch 4: report card and GPA (done, tested, not pushed)
- Grade scale per branch (letter, minimum percent, grade points), validated, editable by branch admin. Default A/B/C/D/F 4-0.
- Term GPA, cumulative GPA (plain average of subject grade points, stated on the card), class average per subject, class rank, attendance summary for the term.
- Class teacher and principal comments, written by the right roles only, shown to parent and student.
- Print layout (A4, signature lines) through the browser's Print / Save as PDF. Not a generated PDF file, no school logo or stamp.
- Not done: credit-hour weighted GPA, annual or multi-term report, comment banks, report publish/lock workflow.

## Batch 5: fees (done, tested, not pushed)
- Installment plans per invoice (2 to 12 parts, any first due date and gap), payments fill the parts oldest first, parents see the schedule, overdue is counted per part, daily reminders (3 days before, and when overdue) sent once each by cron.
- Scholarships and discounts: percent or fixed types per branch, granted only by an administrator (finance staff can view, not grant), applied automatically when invoices are generated and on grant.
- Not done: late fees, refunds and refund approval (planned in the users batch), online card payments (needs a paid gateway, adapter only), receipts as PDF, sibling discount rules.


## Batch 6: SIS (documents, custom fields, behaviour)
Done and tested (test/sis-plus.test.js):
- Document vault per student: PDF, JPG or PNG up to 700 KB stored in the database, type, title, optional expiry, expired flag, expiring list (60 days), upload and delete by administrator only, open by office staff, every open is audited.
- Custom fields: administrator defines text, number, date or choice fields per branch (required or optional, turn on or off), values saved per student with validation.
- Behaviour history: praise, concern, incident with points, action taken, hidden-from-parent option, parent notice, parent portal shows visible notes.
Not done: documents are not virus scanned and not larger than 700 KB (free database limit), no scanned-ID OCR, parents cannot upload documents, no discipline escalation rules.

## Batch 7: HR (recruitment, performance, training)
Done and tested (test/hr-plus.test.js):
- Recruitment: job openings, candidate pipeline (applied, screening, interview, offer, hired, rejected) with ratings and notes, hiring creates the employee record, opening closes when positions are filled.
- Performance reviews: one per employee per period (2026, 2026-Q4, 2026-H2), four scores 1 to 5, goals, comments, history and staff summary. Administrator writes, HR readers read.
- Training: sessions with hours and certificate validity, enrol staff, mark completed or absent, per-employee hours, list of certificates expired or expiring within 60 days.
Not done: no candidate CV upload or career page, no interview scheduling or email to candidates, no 360 or self reviews, no training budget or cost, no automatic renewal reminders to staff.

## Batch 8: live chat by polling and public admissions form
Done and tested (test/portal-plus.test.js):
- Chat: unread counts per conversation and in the menu ("Messages (2)"), messages open as read, an open conversation asks for new messages every 5 seconds (only while the page is visible), badge refresh every 20 seconds. Moderation and the held-message rules from before are unchanged.
- Public admissions form at #/apply (no login): picks the school and grade, child and parent details, honeypot field, 3 applications per phone per day, 200 per school per day, branch admins get a notice, a reference like APP-12, and a status check (#/apply/status) that needs the reference and the same phone number.
Not done: chat is polling, not websockets or push (free hosting has no long connections), no typing or "seen" marks, no file or voice in chat. The public form has no captcha (honeypot and caps only), no document upload, no email or SMS confirmation to the parent.

## Batch 9: parent notice for substitutions
Done and tested (test/sub-notice.test.js): when a teacher absence is recorded, parents of every student in the affected classes get one notice per class listing the periods and who covers them (or that cover is not arranged yet).
Not done: parents are not told again when an administrator later changes the cover teacher.

## Batch 10: users and office gaps
Done and tested (test/admin-plus.test.js):
- Visitors log: check in with name, phone or ID, purpose, person visited, student, badge; check out; today's list and who is inside. Office roles only.
- Alumni: graduated students with a profile (email, phone, employer, studies, note), search by name, employer or studies.
- CSV import of students: check first (row errors listed), then import; all or nothing; optional enrol into a class; national ID duplicates caught; up to 1000 rows.
- Approvals: a teacher asks to change a score, finance asks for a refund; a different administrator approves or rejects; the score or the invoice changes only on approval; requester is notified; audited.
Refunds are kept in their own table and lower the invoice paid amount; the finance summary and BI cash reports subtract them and show the refunded amount (fixed after batch 13). Not done: No visitor photo, badge printing or pre-registration. Alumni have no self service login or events list. CSV import is students only (no guardians). Grade change approval is only for scores already entered; direct editing by the teacher is still allowed as before.

## Batch 11: teacher portal
Done and tested (test/teacher-plus.test.js, phone check at 390x844): new "Teaching" page.
- Weekly lesson plans: a teacher writes one per class, subject and week (only for classes and subjects they teach), submits it, and the principal or an administrator approves it or returns it with a note. Submitted and approved plans are locked. Teachers see only their own; reviewers get a notice.
- One "To mark" queue: homework hand-ins not yet marked, and written quiz answers waiting for marks, for the teacher's own classes (admins see all). Each row opens the existing marking screen.
Not done: no lesson plan templates, no copy-last-week, no attachments on plans, no link between an approved plan and the timetable period.

## Batch 12: session refresh and bus driver login
Done and tested (test/session-refresh.test.js, test/driver-plus.test.js, phone check at 390x844):
- Session refresh: POST /session/refresh swaps the token for a new one and kills the old one. The app does this by itself when under 3 hours are left (every 10 minutes and when the tab comes back). The first sign-in date is kept, so every session still ends 7 days after sign-in. A revoked or expired session cannot be refreshed.
- Bus driver: the users table only allows 8 roles and cannot be changed safely on a live database, so drivers are a separate small account type, one login per bus route, created by an administrator on the route page ("Driver login"). Own sign-in page at #/driver (link on the login screen), own token (14 hours) that opens nothing else. The driver sees only their own route and students, taps Got on, Dropped off or Absent, and parents get the same notice as before. An administrator can switch the login off and it stops at once.
Not done: the driver has no GPS tracking (needs a tracker per bus), no offline mode, and no driver password reset by the driver (an administrator sets a new one). Drivers are not in the staff and pay module.

## Batch 13: refund accounting, certificate branch names, in-app notifications
Done and tested (test/refund-cash.test.js, flutter/test/notifications_test.dart):
- Refund accounting: the finance summary and the BI cash reports now subtract approved refunds from collected amounts and show the refunded amount per month. Approved refunds already lowered the invoice paid amount, but cash reports that summed payment rows counted them twice.
- Event certificates use the branch name of the student's school instead of one hardcoded school name, in both the staff and the portal certificate.
- In-app notifications: a bell in the app bar shows the number of unread notices and checks for new ones every minute. The notifications screen lists the latest 50 with an icon per type, marks everything read with one tap, and shows emergency alerts on top until the parent or staff member taps "I got it". Arabic included.
