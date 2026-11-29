'use strict';
// Grade scale, grade points and report card extras.
const DEFAULT_SCALE = [
  { letter: 'A', min_pct: 90, points: 4 }, { letter: 'B', min_pct: 80, points: 3 }, { letter: 'C', min_pct: 70, points: 2 }, { letter: 'D', min_pct: 60, points: 1 }, { letter: 'F', min_pct: 0, points: 0 }
];
function gradeOf(scale, pct) {
  const rows = [...scale].sort((a, b) => b.min_pct - a.min_pct);
  return rows.find((r) => pct >= r.min_pct) || rows[rows.length - 1];
}
const schema = [
  `CREATE TABLE IF NOT EXISTS grade_scale (
    branch_id INTEGER NOT NULL REFERENCES branches(id), letter TEXT NOT NULL, min_pct INTEGER NOT NULL CHECK (min_pct BETWEEN 0 AND 100), points REAL NOT NULL CHECK (points BETWEEN 0 AND 5), PRIMARY KEY (branch_id, letter))`,
  `CREATE TABLE IF NOT EXISTS report_comments (
    student_id INTEGER NOT NULL REFERENCES students(id), term_id INTEGER NOT NULL REFERENCES terms(id), kind TEXT NOT NULL CHECK (kind IN ('teacher','principal')),
    body TEXT NOT NULL, author_id INTEGER REFERENCES users(id), updated_at TEXT NOT NULL, PRIMARY KEY (student_id, term_id, kind))`
];
module.exports = { DEFAULT_SCALE, gradeOf, schema };
