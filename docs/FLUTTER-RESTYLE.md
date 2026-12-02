# Flutter restyle (v6 design system)

Reference: the approved web prototype (app-65a19ee5.html). Restyle only: same screens, routes and behavior.

## Fonts (needs a file commit)
The font files could not be pushed through the web editor (binary). The theme already asks for the families `Fraunces` and `PlexAr`; until the files are added, Flutter falls back to the system fonts.
To finish, commit these into `flutter/assets/fonts/` (names exact): `Fraunces.ttf`, `PlexAr-Regular.ttf`, `PlexAr-SemiBold.ttf`, `PlexAr-Bold.ttf`, and add this under `flutter:` in `flutter/pubspec.yaml` (after `assets:`):

```
  fonts:
    - family: Fraunces
      fonts:
        - asset: assets/fonts/Fraunces.ttf
    - family: PlexAr
      fonts:
        - asset: assets/fonts/PlexAr-Regular.ttf
        - asset: assets/fonts/PlexAr-SemiBold.ttf
          weight: 600
        - asset: assets/fonts/PlexAr-Bold.ttf
          weight: 700
```
Add the files and the block together. A pubspec with the block and no files fails the build.
Inter (Latin body) was not supplied as a TTF, so English body text uses the system font for now.

## Batch R1 (v3.0.0+21): foundation, login, shell, home
- lib/theme.dart: all tokens (colors, type scale, spacing, radii) and `buildTheme(ar)` with component themes (buttons 16, fields 16, cards 22, sheets 28, snackbar, dialog, tabs, inputs).
- lib/ui.dart restyled once, so every screen picks it up: Panel, Pill (dot or icon plus word), StatTile, SectionTitle, EmptyBox (optional one action), ErrorBox with retry, skeleton loader, OfflineBanner, HeroCard, Rise (600ms, 70ms stagger, reduced motion), showUndo.
- Login: logo, display heading, English and Arabic switch, show or hide password, error card with icon.
- Shell: drawer replaced by a floating bottom bar (four places plus More). More lists every other route, with language and sign out. Same routes per role.
- Home: greeting, hero figure, rows with icon tiles.
- Offline banner appears after a request fails to reach the server.
- Every other screen gets the new colors, cards, buttons, fields, sheets and loaders through the theme and shared widgets. Per screen layout work follows in the next batches: attendance, grades, fees, messages, timetable, homework, then the rest.

## R2 (3.1.0+22): attendance, grades, fees
- Fees: balance hero with a display figure, collected and overdue tiles, invoice rows with amount and a status pill (dot or icon plus word). Invoice page: name, hero balance, status pill, billed, discount and paid tiles. Amount box in the pay sheet uses the display font. Confirm before recording is unchanged.
- Attendance: 22 radius cards, 48 px mark buttons that show a check when chosen, skeleton loader, staggered rise.
- Grades: assessment cards and score rows restyled, display-font score box, skeleton loader, saffron-free brand action button.
- Behavior, routes and test hooks unchanged.

## R3 (3.2.0+23): messages, timetable, homework
- Messages: conversation cards with avatar, name, student, last line and an unread badge plus a brand border (not colour alone). Thread bubbles use the v6 radii mirrored for RTL, 1.6 line height, held notes carry an hourglass and words. Send icon flips in RTL.
- Timetable: day panels rise in turn, period badges in the display font, today has a filled badge and a Today pill.
- Homework: student cards with status pill, score in the display font, staff list cards, hand-in and grade sheets use the shared fields.
- Behavior, routes and test hooks unchanged.

## R4 (3.3.0+24): account, students, parent and student home
- Account: profile panel with display-font name, 52 px buttons, shared fields, device icon carries a label.
- Students: search field and cards with avatar, number and class, skeleton loader, mirrored chevron.
- Parent and student home (portal): name panel in the display font, invoice rows with amount line and status pill with icon, skeleton loaders.
- Every other screen keeps the v6 colors, cards, buttons, fields, sheets and loaders from the theme and shared widgets (R1). No behavior changes.

## R5 (3.4.0+25): per-screen redesign of every remaining list screen
- New shared `RowCard`: icon tile, title, quiet second line, figure or status at the end, mirrored chevron when the row opens something, 22 radius, 68 px minimum height. All 60 Card plus ListTile rows in the remaining screens now use it, each with an icon for its area (HR, library, clinic, exams, events, inventory, procurement, cafeteria, office, admissions, courses, transport, academics, admin, smart ID, teaching, LMS stats, BI).
- Tab bars, search fields, forms and sheets lose the old outlined style, loaders are skeletons, action buttons are brand colored, titles use the display font.
- Done per screen so far: login, shell, home, attendance, grades, fees, messages, timetable, homework, account, students, parent and student home, and the list screens above. Next: detail pages, forms and sheets screen by screen.

## R6 (3.5.0+26): forms, results and detail pages
- New shared `InlineError` and `InlineOk`: icon plus words on a soft ground. 34 error lines across forms, sheets and lists use them instead of bare red text. Smart ID lookup result uses InlineOk.
- Student detail: avatar tint, display-font figures in the report card, progress bars on the token track, tabular numbers.
- Remaining spinners in screens are skeleton loaders.

## R7 (3.6.0+27): individual HR, library and clinic layouts
- HR staff: headcount hero, profile cards with avatar, role, department and salary on a separate footer. Leave: pending count hero, date/reason block and decision controls. Existing confirmation flow preserved.
- Library catalog: book-spine illustration, title and author hierarchy, availability below the title rather than squeezed into a trailing column. Book detail: tinted title block with book icon and ISBN.
- Clinic visits: patient identity header, date, complaint label, treatment details and separate outcome pill.
- Inspected 420x900 Flutter renders in English and Arabic for staff, leave, catalog, book detail and visits. Test fixtures are synthetic. English button fonts were explicitly supplied to avoid the widget-test Ahem font; this does not replace device verification.
- Other HR tabs, library desk/loans, clinic new-visit form and vaccine list still need individual layout work.
- Review corrections: unavailable catalog books now say Not available with a block icon and terracotta chip. The initial hard FAB outline and English staff heading were render-fixture issues; regenerated captures preserve the production theme/shadows and initialize language before headings.

## R8 (3.7.0+28): individual HR hiring, training and payroll layouts
- Hiring: open-roles hero, role cards with department, status, candidate and hired counts.
- Training: title and icon, date and hours chips, completion text with a progress bar.
- Payroll list: month and status, large net figure, payslip count. Payroll detail: net hero, status pill, full-width Finalise button (still asks first).
- Payslips show Base, Allowances and Deductions on separate labelled lines, so the amounts no longer reorder in right to left. Arabic entries added for Allowances and Deductions.
- Behavior, routes and test hooks unchanged.

## R9 (3.8.0+29): library loans and desk, clinic vaccines and visit form
- Loans: each loan is a card with a book tile (red calendar tile when late), title, reader and barcode, due date with icon, status pills with icons, and a full-width Mark as paid button. Confirmation is unchanged.
- Desk: one panel with a scanner tile, fields with icons, success shown in the shared success block, errors in the shared error block. Check out and Return behave as before.
- Vaccines due: card per student with a vaccine tile, number and a vaccine pill.
- Log a visit: student search and chosen student in one panel (chosen student shown in a tinted block), visit details in a second panel. Same fields, validation and confirmation.
- No new text, behavior, routes or test hooks changed.

## R10 (3.9.0+30): exams and events lists
- My exams: card per exam with a quiz tile (green check tile when done), title, subject and date, question count with icon, and a Start or Done pill with icon. Opens the same exam screen.
- Events: card per event with a calendar tile, title, date and place, status pill, registered (and capacity) and checked-in counts with icons. Opens the same event screen.
- No new text, behavior, routes or test hooks changed.

## R11 (3.10.0+31): inventory stock, assets and cafeteria menu
- Stock: card per item with a box tile (red warning tile when low), name, SKU and place, quantity in the display font, and a Low pill with an arrow icon. Opens the same item screen.
- Assets: card per asset with a device tile, tag and place, book value in the display font, and a purchase line with the cost.
- Cafeteria menu: card per item with a tile, category, price in the display font, a Hidden pill with an eye icon, and the allergen line with a warning icon.
- No new text, behavior, routes or test hooks changed.

## R12 (3.11.0+32): transport, admissions, academics, visitors, procurement, admin, smart ID, teaching and insights lists
- Shared InfoCard (tinted icon tile, title, quiet lines, status pill, optional footer) used by every list below. Empty lines are skipped.
- Transport routes: bus tile, plate and driver, riders pill. Admissions: applicant card with grade, year, status pill and guardian footer.
- Academics: calendar tile for years (Current pill with check), class cards with enrolment and homeroom. Visitors: badge tile with inside or left pill.
- Procurement: request cards with status and total in the footer; order cards with Receive or status pill; supplier cards with an on-time pill.
- Admin users, Smart ID cards (Deactivated pill with a block icon and red tile), teacher homework hand-ins, and students-to-check-on in Insights.
- Lists with a floating button now leave room under the last card.
- No new text, behavior, routes or test hooks changed.

## R13 (3.12.0+33): courses, LMS statistics, library, cafeteria sales, academics grades and subjects
- Course lessons: card per lesson with a done tile (check) or an empty-circle tile, type and minutes. Quizzes: quiz tile, counts, a Passed pill with icon or a chevron. Same taps as before.
- LMS statistics: per-class progress as a card with a figure and a bar; students to check on and teacher workload as cards.
- My library: loan cards with Overdue (red tile and icon), On loan and Returned pills; catalogue cards with Available or Reserve.
- Cafeteria Best sellers: card with quantity pill. Academics Grade levels and Subjects: cards with curriculum and code pills.
- Kept as list rows on purpose: the cafeteria sale menu (quantity steppers), the student search results and the per-day sales rows, since they are pickers or compact tables.
- No new text, behavior, routes or test hooks changed.

## R14 (3.13.0+34): the remaining display lists
- InfoCard can show a number in its tile (route stops). Rows with no second line center vertically.
- Admin: Export CSV and branches (Active pill with check, Closed pill with block). Export screen: one card per list.
- Dashboards teacher workload. Event registrations (Checked in pill or Check in button). Homework submissions (check, pencil or hourglass tile). 
- HR employee reviews (star tile, average) and trainings (Expired, Completed or Enrolled pill with icon). Payroll payslips (base, allowances and deductions on their own lines, net as the figure).
- Inventory history (red or green tile, +/- figure always left-to-right in Arabic). Office alumni. Procurement request items. Quiz review (tile shows right, wrong or written). Smart ID issue picker. Teaching written answers.
- Transport stops (numbered tile, time pill) and riders. Library reservations (ready or waiting pill with icon). Import errors (red tile).
- Left as list rows by decision: cafeteria sale menu (steppers), student search results in clinic and cafeteria, per-day sales rows, library desk copies.
- No new text, behavior, routes or test hooks changed.

## R18 (3.18.0+39): the last raw card lists - grading, hiring candidates, training attendees, office approvals
- Marking written answers: each answer is an InfoCard with a review tile (saffron while waiting, brand once marked), the To mark or score pill, the question, answer, model answer and feedback as quiet lines, and a full-width Mark or Change mark button. Same marking form and flow.
- Hiring candidates: person tile (red when rejected, green check tint when hired), stage pill, contact line and note, with the stage-move and Hire buttons in the card footer. Empty list uses the shared empty box.
- Training attendees: person tile with the same status logic, Enrolled, Completed or Absent pill, and the attendance buttons in the footer. Empty list uses the shared empty box.
- Office approvals: icon per kind (payment or edit), the amount line as the title, status pill, reason and requester line, Approve and Reject in the footer. The dual-approval explainer and ask buttons are unchanged.
- No new text, behavior, routes or test hooks changed. Button types kept so existing test finders match.
