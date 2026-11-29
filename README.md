# MIS Smart Campus

Multi-branch school management system (Node + Turso + plain JS web app), built from the "MIS Smart Campus Ecosystem" proposal. See `CHECKLIST.md` for what is done, partial or needs a key or device, and `DESIGN.md` for the schema.

## Run locally
    npm test
    SETUP_KEY=choose-one node server.js    # http://localhost:3000, SQLite file dev.db

## Deploy (Vercel + Turso)
Environment variables: `TURSO_URL`, `TURSO_TOKEN`, `SESSION_SECRET` (16+ chars), `SETUP_KEY`.
The first visit shows a setup form (needs `SETUP_KEY`). It creates the owner (super admin) and the first branch.

## Roles
super_admin, executive, branch_admin, principal, teacher, finance, parent, student.

## Phase 1 (this version)
Branches, users and roles, academic structure, students and guardians, admissions pipeline, attendance with parent alerts, fees and payments, role dashboards, parent and student portal, audit log, CSV export.
