# UX audit: MIS Smart Campus

Method: automated checks in headless Chrome at 390x844 on 18 screens as the owner (contrast computed from rendered colours, target sizes, labels, focus style, lang, overflow), a 200% zoom check, and a code review of destructive actions. Not tested with a screen reader or real users.

| Item | Result | Notes and fixes |
|---|---|---|
| Page language declared | Pass | html lang is set. Arabic mode sets dir and lang. |
| Text contrast 4.5:1 | Pass | 0 failing text nodes on 18 screens. |
| UI contrast 3:1 | Pass (not measured per control) | Brand green on white, borders on inputs are visible. |
| No colour-only meaning | Pass | Badges and bars carry text and numbers. Charts have a number beside every bar. |
| Touch targets | Fixed | Before: buttons, inputs, tabs 34 to 42px. Now 44px for buttons, small buttons, inputs, selects, tabs and list links. Left: a few "back" text links are 18px high (still above the 24px WCAG minimum). |
| Visible focus | Pass | 2px outline on buttons, links and fields. |
| Focus not hidden | Pass | No sticky header over content. |
| Skip link and main landmark | Fixed | Added "Skip to content". |
| Form labels | Pass | 0 unlabelled visible fields. |
| Status messages announced | Pass | Toasts use role status, errors role alert. Toast time raised from 3s to 6s. |
| 200% zoom and reflow | Pass | No horizontal scroll at 195px wide. |
| Keyboard operation | Partial | Everything is real buttons and links. Not tested end to end by keyboard on every screen. |
| Reduced motion | Fixed | Respects prefers-reduced-motion. |
| Confirm before irreversible actions | Fixed | Already: finalize payroll, open and close exam, submit exam, delete question, allergy override. Added: disable user, cancel event registration, refund purchase, close event registration. |
| Undo | Partial | Disable user, close registration and similar are reversible by the opposite button. Refund and payroll finalize are final by design and say so. No general undo stack. |
| Plain errors with a fix | Pass | Server errors say what to do. Not blame. Spot checked. |
| Real-world language | Pass | No codes in the UI. |
| Consistency | Pass | One set of buttons, tabs, cards, dialogs. |
| Accessible authentication | Pass | Password fields allow paste and password managers. TOTP is an optional extra step with a typed code. No puzzle. |
| No redundant entry | Partial | Class and student pickers remember choice within a page. The branch choice is remembered. Forms do not prefill across pages. |
| Programmatic name, role, state | Partial | Native elements used. Bar charts have aria-labels. Not checked with a screen reader. |
| HEART metrics | Not done | No analytics or user research exists. Needs real users. |
| Hall: usability rounds | Not done | Needs 5 real users. |
