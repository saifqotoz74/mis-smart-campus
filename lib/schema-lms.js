'use strict';
// LMS tables: courses, lessons, progress, quizzes, forum, certificates, activity log, homework submissions.
module.exports = [
  `CREATE TABLE IF NOT EXISTS courses (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), class_id INTEGER NOT NULL REFERENCES classes(id),
    subject_id INTEGER NOT NULL REFERENCES subjects(id), title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')), created_by INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL, published_at TEXT NOT NULL DEFAULT '')`,
  `CREATE INDEX IF NOT EXISTS course_class ON courses(class_id, status)`,
  `CREATE INDEX IF NOT EXISTS course_branch ON courses(branch_id, status)`,
  `CREATE TABLE IF NOT EXISTS lessons (
    id INTEGER PRIMARY KEY AUTOINCREMENT, course_id INTEGER NOT NULL REFERENCES courses(id), position INTEGER NOT NULL,
    title TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('text','video','link')), body TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '',
    minutes INTEGER NOT NULL DEFAULT 5 CHECK (minutes BETWEEN 1 AND 600), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS lesson_course ON lessons(course_id, position)`,
  `CREATE TABLE IF NOT EXISTS lesson_progress (
    lesson_id INTEGER NOT NULL REFERENCES lessons(id), student_id INTEGER NOT NULL REFERENCES students(id), completed_at TEXT NOT NULL,
    PRIMARY KEY (lesson_id, student_id))`,
  `CREATE INDEX IF NOT EXISTS lprog_student ON lesson_progress(student_id)`,
  `CREATE TABLE IF NOT EXISTS lms_quizzes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, course_id INTEGER NOT NULL REFERENCES courses(id), title TEXT NOT NULL,
    pass_pct INTEGER NOT NULL DEFAULT 60 CHECK (pass_pct BETWEEN 1 AND 100), created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS lquiz_course ON lms_quizzes(course_id)`,
  `CREATE TABLE IF NOT EXISTS lms_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, quiz_id INTEGER NOT NULL REFERENCES lms_quizzes(id), position INTEGER NOT NULL, text TEXT NOT NULL,
    options TEXT NOT NULL, correct_index INTEGER NOT NULL CHECK (correct_index BETWEEN 0 AND 5), points INTEGER NOT NULL DEFAULT 1 CHECK (points BETWEEN 1 AND 10))`,
  `CREATE INDEX IF NOT EXISTS lq_quiz ON lms_questions(quiz_id, position)`,
  `CREATE TABLE IF NOT EXISTS lms_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, quiz_id INTEGER NOT NULL REFERENCES lms_quizzes(id), student_id INTEGER NOT NULL REFERENCES students(id),
    points INTEGER NOT NULL, total INTEGER NOT NULL, pct INTEGER NOT NULL, passed INTEGER NOT NULL CHECK (passed IN (0,1)), answers TEXT NOT NULL, submitted_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS lat_quiz ON lms_attempts(quiz_id, student_id)`,
  `CREATE TABLE IF NOT EXISTS lms_quiz_ext (
    quiz_id INTEGER PRIMARY KEY REFERENCES lms_quizzes(id), time_limit_min INTEGER NOT NULL DEFAULT 0 CHECK (time_limit_min BETWEEN 0 AND 240), shuffle INTEGER NOT NULL DEFAULT 0 CHECK (shuffle IN (0,1)),
    max_attempts INTEGER NOT NULL DEFAULT 0 CHECK (max_attempts BETWEEN 0 AND 20), show_answers INTEGER NOT NULL DEFAULT 1 CHECK (show_answers IN (0,1)))`,
  `CREATE TABLE IF NOT EXISTS lms_question_ext (
    question_id INTEGER PRIMARY KEY REFERENCES lms_questions(id), kind TEXT NOT NULL DEFAULT 'mc' CHECK (kind IN ('mc','written')), model_answer TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS lms_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, quiz_id INTEGER NOT NULL REFERENCES lms_quizzes(id), student_id INTEGER NOT NULL REFERENCES students(id),
    started_at TEXT NOT NULL, deadline TEXT, layout TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0,1)))`,
  `CREATE INDEX IF NOT EXISTS lruns_q ON lms_runs(quiz_id, student_id)`,
  `CREATE TABLE IF NOT EXISTS lms_attempt_ext (
    attempt_id INTEGER PRIMARY KEY REFERENCES lms_attempts(id), pending INTEGER NOT NULL DEFAULT 0 CHECK (pending IN (0,1)), late INTEGER NOT NULL DEFAULT 0 CHECK (late IN (0,1)), seconds INTEGER)`,
  `CREATE TABLE IF NOT EXISTS lms_written (
    attempt_id INTEGER NOT NULL REFERENCES lms_attempts(id), question_id INTEGER NOT NULL REFERENCES lms_questions(id), answer TEXT NOT NULL, score INTEGER, feedback TEXT NOT NULL DEFAULT '',
    graded_by INTEGER REFERENCES users(id), PRIMARY KEY (attempt_id, question_id))`,
  `CREATE TABLE IF NOT EXISTS forum_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), course_id INTEGER NOT NULL REFERENCES courses(id),
    parent_id INTEGER REFERENCES forum_posts(id), author_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL,
    hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0,1)), hidden_by INTEGER REFERENCES users(id), hidden_reason TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS forum_course ON forum_posts(course_id, parent_id)`,
  `CREATE TABLE IF NOT EXISTS lms_certificates (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL REFERENCES branches(id), course_id INTEGER NOT NULL REFERENCES courses(id),
    student_id INTEGER NOT NULL REFERENCES students(id), code TEXT NOT NULL UNIQUE, issued_at TEXT NOT NULL, UNIQUE (course_id, student_id))`,
  `CREATE TABLE IF NOT EXISTS lms_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL, user_id INTEGER NOT NULL, student_id INTEGER, kind TEXT NOT NULL, ref_id INTEGER, ts TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS lev_branch ON lms_events(branch_id, ts)`,
  `CREATE INDEX IF NOT EXISTS lev_student ON lms_events(student_id, ts)`,
  `CREATE TABLE IF NOT EXISTS homework_ext (
    homework_id INTEGER PRIMARY KEY REFERENCES homework(id), rubric TEXT NOT NULL DEFAULT '', max_score INTEGER NOT NULL DEFAULT 10 CHECK (max_score BETWEEN 1 AND 1000))`,
  `CREATE TABLE IF NOT EXISTS hw_submissions (
    homework_id INTEGER NOT NULL REFERENCES homework(id), student_id INTEGER NOT NULL REFERENCES students(id), body TEXT NOT NULL DEFAULT '',
    file_name TEXT NOT NULL DEFAULT '', file_mime TEXT NOT NULL DEFAULT '', file_data TEXT NOT NULL DEFAULT '', submitted_at TEXT NOT NULL, late INTEGER NOT NULL DEFAULT 0 CHECK (late IN (0,1)),
    score REAL, feedback TEXT NOT NULL DEFAULT '', graded_by INTEGER REFERENCES users(id), graded_at TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (homework_id, student_id))`,
  `CREATE TABLE IF NOT EXISTS hw_reminders (
    homework_id INTEGER NOT NULL REFERENCES homework(id), student_id INTEGER NOT NULL REFERENCES students(id), sent_at TEXT NOT NULL, PRIMARY KEY (homework_id, student_id))`
];
