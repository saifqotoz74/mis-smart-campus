# React and Flutter conversion

Rule: the classic site at / keeps working until React has every screen and the tests pass. React lives at /next/ and uses the same /api/v1 and the same login (same session key, so signing in on one signs in on the other).

## P0 API contract: done
docs/API.md lists every route with its permission (generated from lib/*.js).

## P1 React foundation: done
web/ (Vite + React 18). Login with MFA code step, role menus (same list as classic), branch picker, Arabic and RTL (same dictionary), session refresh, error and loading handling. Ported screens: Home, Students list. Every other screen shows a button that opens it in the classic version, so /next/ is usable already.
Build: cd web && npm install && npm run build (writes public/next). Test: npm test (web), node --test test/*.test.js (API).

## P2 Screen parity: in progress
Screens ported: 27 of about 35 plus the Add student form, Edit student and Change class, Invoice detail with Record payment, Chat thread with posting, Admissions detail with status steps and enroll, My homework with text hand-in, Course detail with lessons and mark done, Sit an online exam, Question bank with add and delete, Purchasing requests approve/reject, new request, order and receive, Send announcement, Inventory add item and change stock, Library desk and loans, Clinic record visit, LMS quiz taking, HR staff add, detail, reviews, training and leave, Homework set and grade hand-ins, LMS statistics, My library (student), Admin (branches, users, audit), Events create, register, check-in, links and status, Transport routes stops riders and bus log, Cafeteria wallet top-up, sale, refund and menu (Dashboards for executives (other roles open classic), Account with change password and sign out, Academics lists, Staff list, Suppliers, Smart ID cards, Transport routes, Cafeteria menu, Announcements, Messages list, Admissions list, Library search, Clinic visits, Home, Students list, Student detail, Attendance, Grades and score entry, Timetable, Courses list, My homework list, My exams list, Fees list, My family, Inventory, Events list, Teaching queue). Detail, forms and editing for most of these still open in the classic version. Next: admissions, student add and edit, HR, purchasing, library, clinic, transport, cafeteria, Smart ID, comms and chat, dashboards, admin, account.

## P3 Switch over: not started (only when every classic screen has a React twin and tests pass; classic stays at /classic for rollback)
## P4 Flutter app: in progress (another agent writes flutter/; Releases flutter-v2.0.0 to v2.3.0 on GitHub)
flutter/ (source in this repo; built with Flutter 3.50.1). Same API, same menus, session refresh. Screens: Login (with MFA code), Home, Students, menu drawer. Everything else says it is not in the app yet. Signed release APK builds (same key and package com.moktashef.mis as the first APK, version 2.0.0, so it upgrades it). Tests: flutter test (3 pass).
Build notes: the sandbox has 2 GB of memory, so android/gradle.properties limits Gradle memory and minify is off.
iOS: needs a paid Apple account (99 USD a year). Not possible free. iPhone users install the web app from Safari (Add to Home Screen).
## P5 Link web and app: not started
