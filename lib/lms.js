'use strict';
// LMS module: courses, lessons with progress, quizzes, discussion, certificates, homework submissions, admin statistics.
const crypto = require('node:crypto');

module.exports = function mountLms(c) {
  const { db, route, one, all, count, ID, str, int, oneOf, bad, HttpError, nowIso, notify, audit, classFor, sameBranch, branchOf, mayTeach, myStudent, guardianChildIds, teacherClassIds, GLOBAL } = c;
  const STAFF_READ = ['super_admin', 'executive', 'branch_admin', 'principal'];
  const AUTHOR = ['super_admin', 'branch_admin', 'teacher'];
  const MAX_FILE_B64 = 420000; // about 300 KB of file
  const ok = (v) => (v === null || v === undefined ? 0 : v);
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
  const q = (ids) => ids.map(() => '?').join(',');
  const httpsUrl = (v, name, required) => {
    v = str(v, name, { max: 500, required });
    if (v && !/^https:\/\/[^\s]+$/i.test(v)) throw bad(name + ' must start with https://');
    return v;
  };

  async function log(user, studentId, kind, ref, branchId) {
    try { await db.query('INSERT INTO lms_events(branch_id,user_id,student_id,kind,ref_id,ts) VALUES (?,?,?,?,?,?)', [branchId, user.id, studentId || null, kind, ref || null, nowIso()]); } catch { /* never block */ }
  }
  async function enrolledIds(classId) {
    return (await all("SELECT student_id AS s FROM enrollments WHERE class_id = ? AND status = 'active'", [classId])).map((r) => r.s);
  }
  // Who may see this course, and may they change it.
  async function courseFor(user, id, { write = false } = {}) {
    const co = await one('SELECT co.*, s.name AS subject_name, cl.name AS class_name, g.name AS grade_name FROM courses co JOIN subjects s ON s.id = co.subject_id JOIN classes cl ON cl.id = co.class_id JOIN grade_levels g ON g.id = cl.grade_id WHERE co.id = ?', [id]);
    if (!co) throw new HttpError(404, 'Course not found');
    sameBranch(user, co.branch_id);
    const r = user.role;
    co.can_edit = false;
    if (r === 'student') {
      const s = await one('SELECT id FROM students WHERE user_id = ?', [user.id]);
      const e = s && await one("SELECT 1 AS ok FROM enrollments WHERE student_id = ? AND class_id = ? AND status = 'active'", [s.id, co.class_id]);
      if (!e || co.status !== 'published') throw new HttpError(404, 'Course not found');
      co.student_id = s.id;
    } else if (r === 'parent') {
      const kids = await guardianChildIds(user);
      const e = kids.length && await one(`SELECT student_id FROM enrollments WHERE class_id = ? AND status = 'active' AND student_id IN (${q(kids)})`, [co.class_id, ...kids]);
      if (!e || co.status !== 'published') throw new HttpError(404, 'Course not found');
      co.student_id = e.student_id;
    } else if (r === 'teacher') {
      const may = await mayTeach(user, co.class_id, co.subject_id);
      if (!may && !(await teacherClassIds(user)).includes(co.class_id)) throw new HttpError(404, 'Course not found');
      co.can_edit = may;
    } else if (AUTHOR.includes(r)) co.can_edit = true;
    else if (!STAFF_READ.includes(r)) throw new HttpError(403, 'Your role cannot open courses');
    if (write && !co.can_edit) throw new HttpError(403, 'You do not teach this subject in this class');
    return co;
  }
  const PROG = `(SELECT COUNT(*) FROM lessons l WHERE l.course_id = co.id) AS lessons,
    (SELECT COUNT(*) FROM lms_quizzes z WHERE z.course_id = co.id) AS quizzes`;
  async function progressOf(courseId, studentId) {
    const lessons = await count('SELECT COUNT(*) AS n FROM lessons WHERE course_id = ?', [courseId]);
    const done = await count('SELECT COUNT(*) AS n FROM lesson_progress p JOIN lessons l ON l.id = p.lesson_id WHERE l.course_id = ? AND p.student_id = ?', [courseId, studentId]);
    const quizzes = await count('SELECT COUNT(*) AS n FROM lms_quizzes WHERE course_id = ?', [courseId]);
    const passed = await count('SELECT COUNT(*) AS n FROM lms_quizzes z WHERE z.course_id = ? AND EXISTS (SELECT 1 FROM lms_attempts a WHERE a.quiz_id = z.id AND a.student_id = ? AND a.passed = 1)', [courseId, studentId]);
    const parts = lessons + quizzes;
    return { lessons, lessons_done: done, quizzes, quizzes_passed: passed, percent: parts ? Math.round(((done + passed) / parts) * 100) : 0, complete: lessons > 0 && done === lessons && passed === quizzes };
  }
  async function ensureCert(user, co, prog) {
    let cert = await one('SELECT * FROM lms_certificates WHERE course_id = ? AND student_id = ?', [co.id, co.student_id]);
    if (cert || !prog.complete) return cert;
    const code = 'MIS-' + crypto.randomBytes(5).toString('hex').toUpperCase();
    await db.query('INSERT INTO lms_certificates(branch_id,course_id,student_id,code,issued_at) VALUES (?,?,?,?,?) ON CONFLICT(course_id,student_id) DO NOTHING', [co.branch_id, co.id, co.student_id, code, nowIso()]);
    cert = await one('SELECT * FROM lms_certificates WHERE course_id = ? AND student_id = ?', [co.id, co.student_id]);
    const su = await one('SELECT user_id FROM students WHERE id = ?', [co.student_id]);
    if (su && su.user_id) await notify(su.user_id, co.branch_id, 'lms', 'Certificate earned: ' + co.title, cert.code);
    await audit(user, 'issue', 'certificate', cert.id, co.title, co.branch_id);
    return cert;
  }

  // ----- courses -----
  route('GET', '/lms/courses', 'auth', async ({ user, query }) => {
    const r = user.role;
    let rows;
    if (r === 'student') {
      const s = await myStudent(user);
      rows = await all(`SELECT co.id, co.title, co.description, co.status, sub.name AS subject_name, cl.name AS class_name, ${PROG} FROM courses co JOIN subjects sub ON sub.id = co.subject_id JOIN classes cl ON cl.id = co.class_id
        JOIN enrollments en ON en.class_id = co.class_id AND en.student_id = ? AND en.status = 'active' WHERE co.status = 'published' ORDER BY co.id DESC`, [s.id]);
      for (const x of rows) { x.progress = await progressOf(x.id, s.id); x.certificate = !!(await one('SELECT 1 AS ok FROM lms_certificates WHERE course_id = ? AND student_id = ?', [x.id, s.id])); }
    } else if (r === 'parent') {
      const kids = await guardianChildIds(user);
      rows = [];
      for (const sid of kids) {
        const st = await one('SELECT full_name FROM students WHERE id = ?', [sid]);
        const cs = await all(`SELECT co.id, co.title, sub.name AS subject_name, cl.name AS class_name, ${PROG} FROM courses co JOIN subjects sub ON sub.id = co.subject_id JOIN classes cl ON cl.id = co.class_id
          JOIN enrollments en ON en.class_id = co.class_id AND en.student_id = ? AND en.status = 'active' WHERE co.status = 'published' ORDER BY co.id DESC`, [sid]);
        for (const x of cs) { x.student_id = sid; x.student_name = st.full_name; x.progress = await progressOf(x.id, sid); rows.push(x); }
      }
    } else {
      const b = branchOf(user, query);
      let where = '(? IS NULL OR co.branch_id = ?)', args = [b, b];
      if (r === 'teacher') {
        const cls = await teacherClassIds(user);
        if (!cls.length) return { courses: [] };
        where += ` AND co.class_id IN (${q(cls)})`; args.push(...cls);
      }
      rows = await all(`SELECT co.id, co.title, co.description, co.status, co.branch_id, sub.name AS subject_name, cl.name AS class_name, gl.name AS grade_name, ${PROG} FROM courses co JOIN subjects sub ON sub.id = co.subject_id
        JOIN classes cl ON cl.id = co.class_id JOIN grade_levels gl ON gl.id = cl.grade_id WHERE ${where} AND co.status <> 'archived' ORDER BY co.id DESC LIMIT 200`, args);
      for (const x of rows) {
        const learners = await count("SELECT COUNT(*) AS n FROM enrollments e JOIN courses co ON co.class_id = e.class_id WHERE co.id = ? AND e.status = 'active'", [x.id]);
        x.learners = learners;
        const pr = [];
        if (x.status === 'published' && learners) for (const sid of await enrolledIds((await one('SELECT class_id FROM courses WHERE id = ?', [x.id])).class_id)) pr.push(await progressOf(x.id, sid));
        x.avg_progress = pr.length ? Math.round(pr.reduce((t, p) => t + p.percent, 0) / pr.length) : null;
        x.completed = pr.filter((p) => p.complete).length;
      }
    }
    return { courses: rows };
  });
  route('POST', '/lms/courses', 'homework:write', async ({ user, body }) => {
    const cl = await classFor(user, ID(body.class_id, 'class'));
    const sid = ID(body.subject_id, 'subject');
    if (!(await one('SELECT 1 AS ok FROM class_subjects WHERE class_id = ? AND subject_id = ?', [cl.id, sid]))) throw bad('That subject is not taught in this class');
    if (!(await mayTeach(user, cl.id, sid))) throw new HttpError(403, 'You do not teach this subject in this class');
    const r = await db.query('INSERT INTO courses(branch_id,class_id,subject_id,title,description,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)', [cl.branch_id, cl.id, sid, str(body.title, 'title', { required: true, max: 120 }), str(body.description, 'description', { max: 1000 }), 'draft', user.id, nowIso()]);
    await audit(user, 'create', 'course', r.lastId, body.title, cl.branch_id);
    return { id: r.lastId };
  });
  route('PUT', '/lms/courses/:id', 'homework:write', async ({ user, params, body }) => {
    const co = await courseFor(user, ID(params.id), { write: true });
    const title = body.title === undefined ? co.title : str(body.title, 'title', { required: true, max: 120 });
    const desc = body.description === undefined ? co.description : str(body.description, 'description', { max: 1000 });
    const status = body.status === undefined ? co.status : oneOf(body.status, ['draft', 'published', 'archived'], 'status');
    if (status === 'published' && co.status !== 'published') {
      if (!(await count('SELECT COUNT(*) AS n FROM lessons WHERE course_id = ?', [co.id]))) throw new HttpError(409, 'Add at least one lesson before you publish');
    }
    await db.query('UPDATE courses SET title = ?, description = ?, status = ?, published_at = ? WHERE id = ?', [title, desc, status, status === 'published' && co.status !== 'published' ? nowIso() : co.published_at, co.id]);
    if (status === 'published' && co.status !== 'published') {
      for (const sid of await enrolledIds(co.class_id)) {
        const u = await one('SELECT user_id FROM students WHERE id = ?', [sid]);
        if (u && u.user_id) await notify(u.user_id, co.branch_id, 'lms', 'New course: ' + title, co.subject_name);
      }
    }
    await audit(user, 'update', 'course', co.id, status, co.branch_id);
    return { ok: true, status };
  });
  route('GET', '/lms/courses/:id', 'auth', async ({ user, params }) => {
    const co = await courseFor(user, ID(params.id));
    const lessons = await all('SELECT id, position, title, kind, body, url, minutes FROM lessons WHERE course_id = ? ORDER BY position', [co.id]);
    const quizzes = await all('SELECT id, title, pass_pct, (SELECT COUNT(*) FROM lms_questions WHERE quiz_id = lms_quizzes.id) AS questions FROM lms_quizzes WHERE course_id = ? ORDER BY id', [co.id]);
    const out = { course: { id: co.id, title: co.title, description: co.description, status: co.status, subject_name: co.subject_name, class_name: co.class_name, grade_name: co.grade_name, can_edit: co.can_edit }, lessons, quizzes };
    if (co.student_id) {
      const done = new Set((await all('SELECT p.lesson_id FROM lesson_progress p JOIN lessons l ON l.id = p.lesson_id WHERE l.course_id = ? AND p.student_id = ?', [co.id, co.student_id])).map((r) => r.lesson_id));
      for (const l of lessons) l.done = done.has(l.id);
      for (const z of quizzes) {
        const a = await one('SELECT COUNT(*) AS n, MAX(pct) AS best, MAX(passed) AS passed FROM lms_attempts WHERE quiz_id = ? AND student_id = ?', [z.id, co.student_id]);
        z.attempts = a.n; z.best = a.best; z.passed = !!a.passed;
      }
      out.progress = await progressOf(co.id, co.student_id);
      out.student_id = co.student_id;
      const ce = await ensureCert(user, co, out.progress);
      out.certificate = ce ? { code: ce.code, issued_at: ce.issued_at } : null;
      if (user.role === 'student') await log(user, co.student_id, 'view', co.id, co.branch_id);
    }
    if (co.can_edit) for (const z of quizzes) { z.attempts = await count('SELECT COUNT(*) AS n FROM lms_attempts WHERE quiz_id = ?', [z.id]); z.pending = await count('SELECT COUNT(*) AS n FROM lms_written w JOIN lms_attempts a ON a.id = w.attempt_id WHERE a.quiz_id = ? AND w.score IS NULL', [z.id]); }
    out.forum_posts = await count('SELECT COUNT(*) AS n FROM forum_posts WHERE course_id = ? AND hidden = 0', [co.id]);
    return out;
  });
  route('GET', '/lms/courses/:id/learners', 'auth', async ({ user, params }) => {
    const co = await courseFor(user, ID(params.id));
    if (['student', 'parent'].includes(user.role)) throw new HttpError(403, 'Your role cannot do this');
    const ids = await enrolledIds(co.class_id);
    const rows = [];
    for (const sid of ids) {
      const s = await one('SELECT full_name FROM students WHERE id = ?', [sid]);
      const p = await progressOf(co.id, sid);
      const last = await one('SELECT MAX(ts) AS t FROM lms_events WHERE student_id = ? AND ref_id IS NOT NULL AND kind IN (?,?,?)', [sid, 'lesson', 'quiz', 'view']);
      const best = await one('SELECT AVG(b) AS avg FROM (SELECT MAX(a.pct) AS b FROM lms_attempts a JOIN lms_quizzes z ON z.id = a.quiz_id WHERE z.course_id = ? AND a.student_id = ? GROUP BY a.quiz_id)', [co.id, sid]);
      rows.push({ student_id: sid, full_name: s.full_name, percent: p.percent, lessons_done: p.lessons_done, lessons: p.lessons, quizzes_passed: p.quizzes_passed, quizzes: p.quizzes, quiz_avg: best.avg === null ? null : Math.round(best.avg), last_activity: last ? last.t : null, certificate: !!(await one('SELECT 1 AS ok FROM lms_certificates WHERE course_id = ? AND student_id = ?', [co.id, sid])) });
    }
    rows.sort((a, b) => a.percent - b.percent || a.full_name.localeCompare(b.full_name));
    return { learners: rows };
  });

  // ----- lessons -----
  function lessonFields(body, base) {
    const kind = oneOf(body.kind === undefined ? (base ? base.kind : 'text') : body.kind, ['text', 'video', 'link'], 'kind');
    const title = body.title === undefined && base ? base.title : str(body.title, 'title', { required: true, max: 120 });
    const text = body.body === undefined && base ? base.body : str(body.body, 'content', { max: 6000 });
    const url = body.url === undefined && base ? base.url : httpsUrl(body.url, 'link', kind !== 'text');
    if (kind === 'text' && !text) throw bad('A text lesson needs some content');
    const minutes = body.minutes === undefined && base ? base.minutes : int(body.minutes === undefined || body.minutes === '' ? 5 : body.minutes, 'minutes', { min: 1, max: 600 });
    return { kind, title, text, url: kind === 'text' ? '' : url, minutes };
  }
  route('POST', '/lms/courses/:id/lessons', 'homework:write', async ({ user, params, body }) => {
    const co = await courseFor(user, ID(params.id), { write: true });
    const f = lessonFields(body);
    const pos = (await one('SELECT COALESCE(MAX(position),0) + 1 AS p FROM lessons WHERE course_id = ?', [co.id])).p;
    if (pos > 200) throw bad('A course can hold 200 lessons');
    const r = await db.query('INSERT INTO lessons(course_id,position,title,kind,body,url,minutes,created_at) VALUES (?,?,?,?,?,?,?,?)', [co.id, pos, f.title, f.kind, f.text, f.url, f.minutes, nowIso()]);
    await audit(user, 'create', 'lesson', r.lastId, f.title, co.branch_id);
    return { id: r.lastId };
  });
  async function lessonFor(user, id, write) {
    const l = await one('SELECT * FROM lessons WHERE id = ?', [id]);
    if (!l) throw new HttpError(404, 'Lesson not found');
    return { l, co: await courseFor(user, l.course_id, { write }) };
  }
  route('PUT', '/lms/lessons/:id', 'homework:write', async ({ user, params, body }) => {
    const { l, co } = await lessonFor(user, ID(params.id), true);
    const f = lessonFields(body, l);
    await db.query('UPDATE lessons SET title = ?, kind = ?, body = ?, url = ?, minutes = ? WHERE id = ?', [f.title, f.kind, f.text, f.url, f.minutes, l.id]);
    await audit(user, 'update', 'lesson', l.id, f.title, co.branch_id);
    return { ok: true };
  });
  route('DELETE', '/lms/lessons/:id', 'homework:write', async ({ user, params }) => {
    const { l, co } = await lessonFor(user, ID(params.id), true);
    if (await count('SELECT COUNT(*) AS n FROM lesson_progress WHERE lesson_id = ?', [l.id])) throw new HttpError(409, 'Students already finished this lesson. Archive the course instead of deleting it.');
    await db.query('DELETE FROM lessons WHERE id = ?', [l.id]);
    await db.query('UPDATE lessons SET position = position - 1 WHERE course_id = ? AND position > ?', [l.course_id, l.position]);
    await audit(user, 'delete', 'lesson', l.id, l.title, co.branch_id);
    return { ok: true };
  });
  route('POST', '/lms/lessons/:id/move', 'homework:write', async ({ user, params, body }) => {
    const { l } = await lessonFor(user, ID(params.id), true);
    const dir = oneOf(body.dir, ['up', 'down'], 'dir');
    const other = await one('SELECT id, position FROM lessons WHERE course_id = ? AND position = ?', [l.course_id, l.position + (dir === 'up' ? -1 : 1)]);
    if (!other) return { ok: true };
    await db.query('UPDATE lessons SET position = ? WHERE id = ?', [other.position, l.id]);
    await db.query('UPDATE lessons SET position = ? WHERE id = ?', [l.position, other.id]);
    return { ok: true };
  });
  route('POST', '/lms/lessons/:id/complete', 'portal', async ({ user, params }) => {
    if (user.role !== 'student') throw new HttpError(403, 'Only the student can mark a lesson done');
    const { l, co } = await lessonFor(user, ID(params.id), false);
    const r = await db.query('INSERT INTO lesson_progress(lesson_id,student_id,completed_at) VALUES (?,?,?) ON CONFLICT(lesson_id,student_id) DO NOTHING', [l.id, co.student_id, nowIso()]);
    if (r.changes) await log(user, co.student_id, 'lesson', l.id, co.branch_id);
    const progress = await progressOf(co.id, co.student_id);
    await ensureCert(user, co, progress);
    return { progress };
  });

  // ----- quizzes -----
  function questionsFrom(body) {
    if (!Array.isArray(body.questions) || !body.questions.length || body.questions.length > 30) throw bad('A quiz needs 1 to 30 questions');
    return body.questions.map((x, i) => {
      if (!x || typeof x !== 'object') throw bad('Question ' + (i + 1) + ' is invalid');
      const kind = x.kind === 'written' ? 'written' : 'mc';
      const points = int(x.points === undefined ? 1 : x.points, 'points', { min: 1, max: 10 });
      if (kind === 'written') return { kind, text: str(x.text, 'question', { required: true, max: 400 }), options: [], correct_index: 0, points, model_answer: str(x.model_answer, 'model answer', { max: 500 }) };
      const options = (Array.isArray(x.options) ? x.options : []).map((o) => str(o, 'option', { max: 200 })).filter(Boolean);
      if (options.length < 2 || options.length > 6) throw bad('Question ' + (i + 1) + ' needs 2 to 6 options');
      if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) throw bad('Question ' + (i + 1) + ' has two equal options');
      const ci = int(x.correct_index, 'correct answer', { min: 0, max: options.length - 1 });
      return { kind, text: str(x.text, 'question', { required: true, max: 400 }), options, correct_index: ci, points, model_answer: '' };
    });
  }
  function settingsFrom(b) {
    const g = (v, d) => (v === undefined || v === null || v === '' ? d : v);
    return { time_limit_min: int(g(b.time_limit_min, 0), 'time limit', { min: 0, max: 240 }), shuffle: b.shuffle ? 1 : 0, max_attempts: int(g(b.max_attempts, 0), 'attempts', { min: 0, max: 20 }), show_answers: b.show_answers === false || b.show_answers === 0 ? 0 : 1 };
  }
  async function extOf(quizId) { return (await one('SELECT * FROM lms_quiz_ext WHERE quiz_id = ?', [quizId])) || { time_limit_min: 0, shuffle: 0, max_attempts: 0, show_answers: 1 }; }
  route('POST', '/lms/courses/:id/quizzes', 'homework:write', async ({ user, params, body }) => {
    const co = await courseFor(user, ID(params.id), { write: true });
    const qs = questionsFrom(body);
    const pass = int(body.pass_pct === undefined || body.pass_pct === '' ? 60 : body.pass_pct, 'pass mark', { min: 1, max: 100 });
    const r = await db.query('INSERT INTO lms_quizzes(course_id,title,pass_pct,created_by,created_at) VALUES (?,?,?,?,?)', [co.id, str(body.title, 'title', { required: true, max: 120 }), pass, user.id, nowIso()]);
    let pos = 1;
    const st = settingsFrom(body);
    await db.query('INSERT INTO lms_quiz_ext(quiz_id,time_limit_min,shuffle,max_attempts,show_answers) VALUES (?,?,?,?,?)', [r.lastId, st.time_limit_min, st.shuffle, st.max_attempts, st.show_answers]);
    for (const x of qs) {
      const q = await db.query('INSERT INTO lms_questions(quiz_id,position,text,options,correct_index,points) VALUES (?,?,?,?,?,?)', [r.lastId, pos++, x.text, JSON.stringify(x.options), x.correct_index, x.points]);
      if (x.kind === 'written') await db.query('INSERT INTO lms_question_ext(question_id,kind,model_answer) VALUES (?,?,?)', [q.lastId, 'written', x.model_answer]);
    }
    await audit(user, 'create', 'lms_quiz', r.lastId, body.title, co.branch_id);
    return { id: r.lastId };
  });
  async function quizFor(user, id, write) {
    const z = await one('SELECT * FROM lms_quizzes WHERE id = ?', [id]);
    if (!z) throw new HttpError(404, 'Quiz not found');
    return { z, co: await courseFor(user, z.course_id, { write }) };
  }
  route('GET', '/lms/quizzes/:id', 'auth', async ({ user, params }) => {
    const { z, co } = await quizFor(user, ID(params.id), false);
    const qs = await all("SELECT q.id, q.text, q.options, q.points, q.correct_index, COALESCE(e.kind, 'mc') AS kind, COALESCE(e.model_answer, '') AS model_answer FROM lms_questions q LEFT JOIN lms_question_ext e ON e.question_id = q.id WHERE q.quiz_id = ? ORDER BY q.position", [z.id]);
    const ext = await extOf(z.id);
    const out = qs.map((x) => ({ id: x.id, text: x.text, kind: x.kind, options: JSON.parse(x.options), points: x.points }));
    if (co.can_edit) qs.forEach((x, i) => { out[i].correct_index = x.correct_index; out[i].model_answer = x.model_answer; });
    const quiz = { id: z.id, title: z.title, pass_pct: z.pass_pct, course_id: co.id, time_limit_min: ext.time_limit_min, shuffle: !!ext.shuffle, max_attempts: ext.max_attempts, show_answers: !!ext.show_answers, has_written: qs.some((x) => x.kind === 'written') };
    const res = { quiz, questions: out };
    if (user.role === 'student') {
      res.questions = needsRun(ext, quiz.has_written) ? [] : out; // timed, shuffled or limited quizzes hand out questions only through /start
      res.attempts = await all('SELECT a.id, a.pct, a.points, a.total, a.passed, a.submitted_at, COALESCE(x.pending, 0) AS pending FROM lms_attempts a LEFT JOIN lms_attempt_ext x ON x.attempt_id = a.id WHERE a.quiz_id = ? AND a.student_id = ? ORDER BY a.id DESC LIMIT 20', [z.id, co.student_id]);
      res.runs_used = await count('SELECT COUNT(*) AS n FROM lms_runs WHERE quiz_id = ? AND student_id = ?', [z.id, co.student_id]);
      res.question_count = qs.length;
    }
    return res;
  });
  route('PUT', '/lms/quizzes/:id/settings', 'homework:write', async ({ user, params, body }) => {
    const { z, co } = await quizFor(user, ID(params.id), true);
    const st = settingsFrom(body);
    await db.query('INSERT INTO lms_quiz_ext(quiz_id,time_limit_min,shuffle,max_attempts,show_answers) VALUES (?,?,?,?,?) ON CONFLICT(quiz_id) DO UPDATE SET time_limit_min = excluded.time_limit_min, shuffle = excluded.shuffle, max_attempts = excluded.max_attempts, show_answers = excluded.show_answers', [z.id, st.time_limit_min, st.shuffle, st.max_attempts, st.show_answers]);
    await audit(user, 'update', 'lms_quiz', z.id, 'settings', co.branch_id);
    return { ok: true };
  });
  route('DELETE', '/lms/quizzes/:id', 'homework:write', async ({ user, params }) => {
    const { z, co } = await quizFor(user, ID(params.id), true);
    if (await count('SELECT COUNT(*) AS n FROM lms_attempts WHERE quiz_id = ?', [z.id])) throw new HttpError(409, 'Students already took this quiz, so it cannot be deleted');
    await db.query('DELETE FROM lms_runs WHERE quiz_id = ?', [z.id]);
    await db.query('DELETE FROM lms_question_ext WHERE question_id IN (SELECT id FROM lms_questions WHERE quiz_id = ?)', [z.id]);
    await db.query('DELETE FROM lms_quiz_ext WHERE quiz_id = ?', [z.id]);
    await db.query('DELETE FROM lms_questions WHERE quiz_id = ?', [z.id]);
    await db.query('DELETE FROM lms_quizzes WHERE id = ?', [z.id]);
    await audit(user, 'delete', 'lms_quiz', z.id, z.title, co.branch_id);
    return { ok: true };
  });
  const shuffled = (n) => { const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const needsRun = (ext, hasWritten) => !!(ext.time_limit_min || ext.shuffle || ext.max_attempts || hasWritten);
  async function quizQuestions(quizId) {
    return all("SELECT q.*, COALESCE(e.kind, 'mc') AS kind, COALESCE(e.model_answer, '') AS model_answer FROM lms_questions q LEFT JOIN lms_question_ext e ON e.question_id = q.id WHERE q.quiz_id = ? ORDER BY q.position", [quizId]);
  }
  function runView(run, qs) {
    const lay = JSON.parse(run.layout), byId = new Map(qs.map((q) => [q.id, q]));
    return { run_id: run.id, started_at: run.started_at, deadline: run.deadline, server_time: nowIso(), questions: lay.map((l) => { const q = byId.get(l.id), o = JSON.parse(q.options); return { id: q.id, text: q.text, kind: q.kind, points: q.points, options: l.perm.map((i) => o[i]) }; }) };
  }
  route('POST', '/lms/quizzes/:id/start', 'portal', async ({ user, params }) => {
    if (user.role !== 'student') throw new HttpError(403, 'Only the student can take a quiz');
    const { z, co } = await quizFor(user, ID(params.id), false);
    const ext = await extOf(z.id), qs = await quizQuestions(z.id);
    if (!qs.length) throw bad('This quiz has no questions');
    const open = await one('SELECT * FROM lms_runs WHERE quiz_id = ? AND student_id = ? AND done = 0 ORDER BY id DESC LIMIT 1', [z.id, co.student_id]);
    if (open && (!open.deadline || Date.parse(open.deadline) + 30000 > Date.now())) return runView(open, qs);
    if (open) await db.query('UPDATE lms_runs SET done = 1 WHERE id = ?', [open.id]);
    if (ext.max_attempts && (await count('SELECT COUNT(*) AS n FROM lms_runs WHERE quiz_id = ? AND student_id = ?', [z.id, co.student_id])) >= ext.max_attempts) throw new HttpError(409, 'You have used all ' + ext.max_attempts + ' tries for this quiz.');
    const qorder = ext.shuffle ? shuffled(qs.length) : qs.map((_, i) => i);
    const layout = qorder.map((qi) => { const q = qs[qi], n = JSON.parse(q.options).length; return { id: q.id, perm: ext.shuffle ? shuffled(n) : [...Array(n).keys()] }; });
    const started = new Date(), deadline = ext.time_limit_min ? new Date(started.getTime() + ext.time_limit_min * 60000).toISOString() : null;
    const r = await db.query('INSERT INTO lms_runs(quiz_id,student_id,started_at,deadline,layout) VALUES (?,?,?,?,?)', [z.id, co.student_id, started.toISOString(), deadline, JSON.stringify(layout)]);
    await log(user, co.student_id, 'quiz_start', z.id, co.branch_id);
    return runView({ id: r.lastId, started_at: started.toISOString(), deadline, layout: JSON.stringify(layout) }, qs);
  });
  async function recompute(attemptId) {
    const a = await one('SELECT * FROM lms_attempts WHERE id = ?', [attemptId]);
    const z = await one('SELECT * FROM lms_quizzes WHERE id = ?', [a.quiz_id]);
    const qs = await quizQuestions(z.id), given = JSON.parse(a.answers);
    let mc = 0, total = 0;
    for (const q of qs) { total += q.points; if (q.kind === 'mc' && given[q.id] === q.correct_index) mc += q.points; }
    const w = await all('SELECT score FROM lms_written WHERE attempt_id = ?', [attemptId]);
    const pending = w.some((x) => x.score === null);
    const points = mc + w.reduce((s, x) => s + (x.score || 0), 0), p = pct(points, total), passed = !pending && p >= z.pass_pct ? 1 : 0;
    await db.query('UPDATE lms_attempts SET points = ?, total = ?, pct = ?, passed = ? WHERE id = ?', [points, total, p, passed, attemptId]);
    await db.query('INSERT INTO lms_attempt_ext(attempt_id,pending) VALUES (?,?) ON CONFLICT(attempt_id) DO UPDATE SET pending = excluded.pending', [attemptId, pending ? 1 : 0]);
    return { points, total, pct: p, passed: !!passed, pending, quiz: z, student_id: a.student_id };
  }
  route('POST', '/lms/quizzes/:id/attempt', 'portal', async ({ user, params, body }) => {
    if (user.role !== 'student') throw new HttpError(403, 'Only the student can take a quiz');
    const { z, co } = await quizFor(user, ID(params.id), false);
    if (!body.answers || typeof body.answers !== 'object' || Array.isArray(body.answers)) throw bad('answers must map question id to option number');
    const ext = await extOf(z.id), qs = await quizQuestions(z.id), hasWritten = qs.some((q) => q.kind === 'written');
    let run = null, late = 0, seconds = null, perms = null;
    if (body.run_id !== undefined && body.run_id !== null) {
      run = await one('SELECT * FROM lms_runs WHERE id = ? AND quiz_id = ? AND student_id = ?', [ID(body.run_id, 'run'), z.id, co.student_id]);
      if (!run) throw new HttpError(404, 'Quiz session not found');
      if (run.done) throw new HttpError(409, 'This quiz session was already submitted');
      perms = new Map(JSON.parse(run.layout).map((l) => [l.id, l.perm]));
      seconds = Math.max(0, Math.round((Date.now() - Date.parse(run.started_at)) / 1000));
      if (run.deadline && Date.now() > Date.parse(run.deadline) + 30000) late = 1;
    } else if (needsRun(ext, hasWritten)) throw bad('Start the quiz first');
    if (!run && await count("SELECT COUNT(*) AS n FROM lms_attempts WHERE quiz_id = ? AND student_id = ? AND submitted_at > ?", [z.id, co.student_id, new Date(Date.now() - 60000).toISOString()])) throw new HttpError(429, 'Wait a minute before you try again');
    let mc = 0, total = 0; const review = [], given = {}, writtenRows = [];
    for (const x of qs) {
      total += x.points;
      const a = late ? undefined : body.answers[x.id];
      if (x.kind === 'written') { const t = typeof a === 'string' ? a.trim().slice(0, 2000) : ''; writtenRows.push({ q: x, t }); continue; }
      const n = a === undefined || a === null || a === '' ? null : Number(a);
      const opts = JSON.parse(x.options);
      const valid = n !== null && Number.isInteger(n) && n >= 0 && n < opts.length;
      const orig = valid ? (perms ? perms.get(x.id)[n] : n) : null;
      if (valid) given[x.id] = orig;
      const right = valid && orig === x.correct_index;
      if (right) mc += x.points;
      review.push({ id: x.id, kind: 'mc', text: x.text, options: opts, chosen: valid ? orig : null, correct_index: ext.show_answers ? x.correct_index : null, right });
    }
    const r = await db.query('INSERT INTO lms_attempts(quiz_id,student_id,points,total,pct,passed,answers,submitted_at) VALUES (?,?,?,?,?,?,?,?)', [z.id, co.student_id, mc, total, 0, 0, JSON.stringify(given), nowIso()]);
    for (const w of writtenRows) await db.query('INSERT INTO lms_written(attempt_id,question_id,answer,score) VALUES (?,?,?,?)', [r.lastId, w.q.id, w.t, w.t ? null : 0]);
    await db.query('INSERT INTO lms_attempt_ext(attempt_id,pending,late,seconds) VALUES (?,?,?,?)', [r.lastId, 0, late, seconds]);
    if (run) await db.query('UPDATE lms_runs SET done = 1 WHERE id = ?', [run.id]);
    const f = await recompute(r.lastId);
    for (const w of writtenRows) review.push({ id: w.q.id, kind: 'written', text: w.q.text, points: w.q.points, answer: w.t, score: w.t ? null : 0, model_answer: ext.show_answers && !f.pending ? w.q.model_answer : '' });
    await log(user, co.student_id, 'quiz', z.id, co.branch_id);
    if (f.pending) { const owner = await one('SELECT created_by FROM courses WHERE id = ?', [co.id]); if (owner && owner.created_by) await notify(owner.created_by, co.branch_id, 'lms', 'Written answers to grade', z.title); }
    const progress = await progressOf(co.id, co.student_id);
    await ensureCert(user, co, progress);
    return { attempt_id: r.lastId, points: f.points, total, pct: f.pct, passed: f.passed, pending: f.pending, late: !!late, pass_pct: z.pass_pct, review, progress, note: late ? 'Time was up. The answers were not counted.' : f.pending ? 'Written answers wait for your teacher. The score so far counts only the automatic questions.' : '' };
  });
  route('GET', '/lms/quizzes/:id/grading', 'homework:write', async ({ user, params }) => {
    const { z } = await quizFor(user, ID(params.id), true);
    const rows = await all(`SELECT w.attempt_id, w.question_id, w.answer, w.score, w.feedback, q.text, q.points, e.model_answer, s.full_name, a.submitted_at FROM lms_written w JOIN lms_attempts a ON a.id = w.attempt_id JOIN lms_questions q ON q.id = w.question_id LEFT JOIN lms_question_ext e ON e.question_id = q.id JOIN students s ON s.id = a.student_id WHERE a.quiz_id = ? ORDER BY (w.score IS NULL) DESC, a.id DESC LIMIT 300`, [z.id]);
    return { quiz: { id: z.id, title: z.title }, pending: rows.filter((r) => r.score === null).length, answers: rows };
  });
  route('PUT', '/lms/attempts/:aid/written/:qid', 'homework:write', async ({ user, params, body }) => {
    const w = await one('SELECT w.*, q.points, a.quiz_id, a.student_id FROM lms_written w JOIN lms_questions q ON q.id = w.question_id JOIN lms_attempts a ON a.id = w.attempt_id WHERE w.attempt_id = ? AND w.question_id = ?', [ID(params.aid), ID(params.qid)]);
    if (!w) throw new HttpError(404, 'Answer not found');
    const { z, co } = await quizFor(user, w.quiz_id, true);
    const score = int(body.score, 'score', { min: 0, max: w.points });
    await db.query('UPDATE lms_written SET score = ?, feedback = ?, graded_by = ? WHERE attempt_id = ? AND question_id = ?', [score, str(body.feedback, 'feedback', { max: 500 }), user.id, w.attempt_id, w.question_id]);
    const was = await one('SELECT pending FROM lms_attempt_ext WHERE attempt_id = ?', [w.attempt_id]);
    const f = await recompute(w.attempt_id);
    if (was && was.pending && !f.pending) {
      const su = await one('SELECT user_id FROM students WHERE id = ?', [w.student_id]);
      if (su && su.user_id) await notify(su.user_id, co.branch_id, 'lms', 'Quiz graded: ' + z.title, f.pct + '%');
      const course = await one('SELECT * FROM courses WHERE id = ?', [co.id]);
      const sc = { ...course, student_id: w.student_id };
      await ensureCert(user, sc, await progressOf(co.id, w.student_id));
    }
    await audit(user, 'grade', 'lms_written', w.attempt_id, 'q' + w.question_id, co.branch_id);
    return { ok: true, pending: f.pending, pct: f.pct };
  });

  // ----- discussion -----
  route('GET', '/lms/courses/:id/forum', 'auth', async ({ user, params }) => {
    const co = await courseFor(user, ID(params.id));
    const rows = await all(`SELECT f.id, f.parent_id, f.body, f.hidden, f.hidden_reason, f.created_at, f.author_id, u.name AS author, u.role AS author_role FROM forum_posts f JOIN users u ON u.id = f.author_id WHERE f.course_id = ? ORDER BY f.id LIMIT 500`, [co.id]);
    const staff = co.can_edit || STAFF_READ.includes(user.role);
    const view = (r) => ({ id: r.id, parent_id: r.parent_id, author: r.author, author_role: r.author_role, mine: r.author_id === user.id, created_at: r.created_at, hidden: !!r.hidden, body: r.hidden && !staff ? '' : r.body, hidden_reason: r.hidden ? r.hidden_reason : '' });
    const threads = rows.filter((r) => !r.parent_id).map(view).reverse();
    for (const t of threads) t.replies = rows.filter((r) => r.parent_id === t.id).map(view);
    return { threads, can_post: user.role !== 'parent' && user.role !== 'executive', can_moderate: staff && AUTHOR.concat(['principal']).includes(user.role) };
  });
  route('POST', '/lms/courses/:id/forum', 'auth', async ({ user, params, body }) => {
    if (['parent', 'executive', 'principal', 'finance'].includes(user.role)) throw new HttpError(403, 'Your role can read the discussion but not post');
    const co = await courseFor(user, ID(params.id));
    const text = str(body.body, 'message', { required: true, max: 1000 });
    let parent = null;
    if (body.parent_id) {
      parent = await one('SELECT id, parent_id, course_id, author_id FROM forum_posts WHERE id = ?', [ID(body.parent_id, 'parent')]);
      if (!parent || parent.course_id !== co.id || parent.parent_id) throw bad('You can reply to a main post only');
    }
    if (await count('SELECT COUNT(*) AS n FROM forum_posts WHERE author_id = ? AND created_at > ?', [user.id, new Date(Date.now() - 3600e3).toISOString()]) >= 20) throw new HttpError(429, 'You posted a lot in the last hour. Try again later.');
    const r = await db.query('INSERT INTO forum_posts(branch_id,course_id,parent_id,author_id,body,created_at) VALUES (?,?,?,?,?,?)', [co.branch_id, co.id, parent ? parent.id : null, user.id, text, nowIso()]);
    await log(user, co.student_id || null, 'post', r.lastId, co.branch_id);
    if (parent && parent.author_id !== user.id) await notify(parent.author_id, co.branch_id, 'lms', 'New reply in ' + co.title, text.slice(0, 80));
    return { id: r.lastId };
  });
  route('POST', '/lms/forum/:id/hide', 'homework:write', async ({ user, params, body }) => {
    const p = await one('SELECT * FROM forum_posts WHERE id = ?', [ID(params.id)]);
    if (!p) throw new HttpError(404, 'Post not found');
    const co = await courseFor(user, p.course_id, { write: true });
    const hide = body.hidden === false ? 0 : 1;
    await db.query('UPDATE forum_posts SET hidden = ?, hidden_by = ?, hidden_reason = ? WHERE id = ?', [hide, hide ? user.id : null, hide ? str(body.reason, 'reason', { max: 200 }) : '', p.id]);
    await audit(user, hide ? 'hide' : 'unhide', 'forum_post', p.id, '', co.branch_id);
    return { ok: true };
  });

  // ----- certificates -----
  route('GET', '/lms/courses/:id/certificate', 'portal', async ({ user, params, query }) => {
    const co = await courseFor(user, ID(params.id));
    if (!co.student_id) throw new HttpError(403, 'Only students and parents can open a certificate');
    const sid = co.student_id;
    if (user.role === 'parent' && query.student_id) { if (!(await guardianChildIds(user)).includes(ID(query.student_id, 'student'))) throw new HttpError(404, 'Student not found'); }
    const prog = await progressOf(co.id, sid);
    const cert = await ensureCert(user, co, prog);
    if (!cert) throw new HttpError(409, 'Finish every lesson and pass every quiz to earn the certificate (' + prog.percent + '% so far)');
    const st = await one('SELECT full_name FROM students WHERE id = ?', [sid]);
    const br = await one('SELECT name FROM branches WHERE id = ?', [co.branch_id]);
    return { code: cert.code, issued_at: cert.issued_at, student: st.full_name, course: co.title, subject: co.subject_name, branch: br.name, school: 'Al Moktashef International School' };
  });
  route('GET', '/lms/certificates/:code', 'auth', async ({ user, params }) => {
    const c2 = await one('SELECT ce.*, s.full_name, co.title, b.name AS branch_name FROM lms_certificates ce JOIN students s ON s.id = ce.student_id JOIN courses co ON co.id = ce.course_id JOIN branches b ON b.id = ce.branch_id WHERE ce.code = ?', [String(params.code).toUpperCase()]);
    if (!c2) throw new HttpError(404, 'No certificate with that code');
    sameBranch(user, c2.branch_id);
    if (['student', 'parent'].includes(user.role)) throw new HttpError(403, 'Your role cannot verify certificates');
    return { valid: true, student: c2.full_name, course: c2.title, branch: c2.branch_name, issued_at: c2.issued_at };
  });

  // ----- homework: rubric, student submissions, grading, reminders -----
  async function hwFor(user, id) {
    const h = await one('SELECT h.*, s.name AS subject_name, x.rubric, COALESCE(x.max_score, 10) AS max_score FROM homework h JOIN subjects s ON s.id = h.subject_id LEFT JOIN homework_ext x ON x.homework_id = h.id WHERE h.id = ?', [id]);
    if (!h) throw new HttpError(404, 'Homework not found');
    sameBranch(user, h.branch_id);
    return h;
  }
  route('PUT', '/homework/:id/rubric', 'homework:write', async ({ user, params, body }) => {
    const h = await hwFor(user, ID(params.id));
    if (!(await mayTeach(user, h.class_id, h.subject_id))) throw new HttpError(403, 'You do not teach this subject in this class');
    await db.query('INSERT INTO homework_ext(homework_id,rubric,max_score) VALUES (?,?,?) ON CONFLICT(homework_id) DO UPDATE SET rubric = excluded.rubric, max_score = excluded.max_score', [h.id, str(body.rubric, 'rubric', { max: 1000 }), int(body.max_score === undefined || body.max_score === '' ? 10 : body.max_score, 'max score', { min: 1, max: 1000 })]);
    return { ok: true };
  });
  const dueLate = (h, at) => (at.slice(0, 10) > h.due_on ? 1 : 0);
  async function remind(whereSql, args) {
    // Once per student and homework: due today or tomorrow, not yet submitted.
    const today = new Date().toISOString().slice(0, 10), tomorrow = new Date(Date.now() + 86400e3).toISOString().slice(0, 10);
    const rows = await all(`SELECT h.id, h.title, h.due_on, h.branch_id, e.student_id, s.user_id FROM homework h JOIN enrollments e ON e.class_id = h.class_id AND e.status = 'active' JOIN students s ON s.id = e.student_id
      WHERE h.due_on IN (?,?) ${whereSql} AND NOT EXISTS (SELECT 1 FROM hw_submissions u WHERE u.homework_id = h.id AND u.student_id = e.student_id)
      AND NOT EXISTS (SELECT 1 FROM hw_reminders r WHERE r.homework_id = h.id AND r.student_id = e.student_id) LIMIT 500`, [today, tomorrow, ...args]);
    for (const r of rows) {
      const ins = await db.query('INSERT INTO hw_reminders(homework_id,student_id,sent_at) VALUES (?,?,?) ON CONFLICT DO NOTHING', [r.id, r.student_id, nowIso()]);
      if (!ins.changes) continue;
      const msg = r.title + ' is due ' + (r.due_on === today ? 'today' : 'tomorrow');
      if (r.user_id) await notify(r.user_id, r.branch_id, 'homework', 'Homework reminder', msg);
      for (const g of await all('SELECT g.user_id FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? AND g.user_id IS NOT NULL', [r.student_id])) await notify(g.user_id, r.branch_id, 'homework', 'Homework reminder', msg);
    }
    return rows.length;
  }
  route('GET', '/cron/reminders', null, async () => ({ reminded: await remind('', []) }));
  route('GET', '/my/homework', 'portal', async ({ user }) => {
    if (user.role !== 'student') throw new HttpError(403, 'This page is for students');
    const s = await myStudent(user);
    await remind('AND e.student_id = ?', [s.id]);
    const rows = await all(`SELECT h.id, h.title, h.details, h.due_on, sub.name AS subject_name, x.rubric, COALESCE(x.max_score, 10) AS max_score, u.submitted_at, u.late, u.score, u.feedback, u.graded_at, u.file_name, u.body,
      (SELECT status FROM homework_status hs WHERE hs.homework_id = h.id AND hs.student_id = ?) AS status
      FROM homework h JOIN subjects sub ON sub.id = h.subject_id JOIN enrollments e ON e.class_id = h.class_id AND e.student_id = ? AND e.status = 'active'
      LEFT JOIN homework_ext x ON x.homework_id = h.id LEFT JOIN hw_submissions u ON u.homework_id = h.id AND u.student_id = ? ORDER BY h.due_on DESC, h.id DESC LIMIT 100`, [s.id, s.id, s.id]);
    const today = new Date().toISOString().slice(0, 10);
    for (const r of rows) r.state = r.graded_at ? 'graded' : r.submitted_at ? 'submitted' : r.due_on < today ? 'overdue' : 'todo';
    return { homework: rows };
  });
  route('POST', '/my/homework/:id/submit', 'portal', async ({ user, params, body }) => {
    if (user.role !== 'student') throw new HttpError(403, 'Only the student can submit');
    const s = await myStudent(user);
    const h = await hwFor(user, ID(params.id));
    if (!(await one("SELECT 1 AS ok FROM enrollments WHERE student_id = ? AND class_id = ? AND status = 'active'", [s.id, h.class_id]))) throw new HttpError(404, 'Homework not found');
    const prior = await one('SELECT graded_at FROM hw_submissions WHERE homework_id = ? AND student_id = ?', [h.id, s.id]);
    if (prior && prior.graded_at) throw new HttpError(409, 'This was already graded, so it cannot be changed');
    const text = str(body.body, 'answer', { max: 3000 });
    let fname = '', fmime = '', fdata = '';
    if (body.file_data) {
      fdata = String(body.file_data);
      if (fdata.length > MAX_FILE_B64) throw bad('The file is too big. Keep it under 300 KB (photos are shrunk for you).');
      if (!/^[A-Za-z0-9+/]+=*$/.test(fdata)) throw bad('The file could not be read');
      fmime = oneOf(String(body.file_mime || ''), ['image/jpeg', 'image/png', 'application/pdf', 'text/plain'], 'file type');
      fname = str(body.file_name, 'file name', { max: 100 }).replace(/[^\w.\- ]/g, '_') || 'file';
    }
    if (!text && !fdata) throw bad('Write an answer or attach a file');
    const now = nowIso(), late = dueLate(h, now);
    await db.query(`INSERT INTO hw_submissions(homework_id,student_id,body,file_name,file_mime,file_data,submitted_at,late) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(homework_id,student_id) DO UPDATE SET body = excluded.body, file_name = excluded.file_name, file_mime = excluded.file_mime, file_data = excluded.file_data, submitted_at = excluded.submitted_at, late = excluded.late`, [h.id, s.id, text, fname, fmime, fdata, now, late]);
    await db.query(`INSERT INTO homework_status(homework_id,student_id,status,feedback,marked_at) VALUES (?,?,?,?,?) ON CONFLICT(homework_id,student_id) DO UPDATE SET status = excluded.status, marked_at = excluded.marked_at`, [h.id, s.id, late ? 'late' : 'done', '', now]);
    await log(user, s.id, 'hw', h.id, h.branch_id);
    const cl = await one('SELECT homeroom_id FROM classes WHERE id = ?', [h.class_id]);
    const ct = await one('SELECT teacher_id FROM class_subjects WHERE class_id = ? AND subject_id = ?', [h.class_id, h.subject_id]);
    if (ct && ct.teacher_id) await notify(ct.teacher_id, h.branch_id, 'homework', 'Homework handed in', s.full_name + ': ' + h.title);
    return { late: !!late, submitted_at: now };
  });
  async function teacherHw(user, id) {
    const h = await hwFor(user, id);
    if (user.role === 'student' || user.role === 'parent' || user.role === 'finance') throw new HttpError(403, 'Your role cannot do this');
    if (user.role === 'teacher' && !(await mayTeach(user, h.class_id, h.subject_id)) && !(await teacherClassIds(user)).includes(h.class_id)) throw new HttpError(404, 'Homework not found');
    return h;
  }
  route('GET', '/homework/:id/submissions', 'auth', async ({ user, params }) => {
    const h = await teacherHw(user, ID(params.id));
    const rows = await all(`SELECT e.student_id, s.full_name, u.submitted_at, u.late, u.score, u.feedback, u.graded_at, u.file_name, u.body, (SELECT status FROM homework_status hs WHERE hs.homework_id = ? AND hs.student_id = e.student_id) AS status
      FROM enrollments e JOIN students s ON s.id = e.student_id LEFT JOIN hw_submissions u ON u.homework_id = ? AND u.student_id = e.student_id WHERE e.class_id = ? AND e.status = 'active' ORDER BY s.full_name`, [h.id, h.id, h.class_id]);
    return { homework: { id: h.id, title: h.title, due_on: h.due_on, rubric: h.rubric || '', max_score: h.max_score, can_grade: user.role === 'teacher' ? await mayTeach(user, h.class_id, h.subject_id) : ['super_admin', 'branch_admin'].includes(user.role) }, submissions: rows };
  });
  route('GET', '/homework/:id/submissions/:sid/file', 'auth', async ({ user, params }) => {
    const h = await hwFor(user, ID(params.id));
    const sid = ID(params.sid, 'student');
    if (user.role === 'student') { const s = await myStudent(user); if (s.id !== sid) throw new HttpError(404, 'Not found'); }
    else if (user.role === 'parent') { if (!(await guardianChildIds(user)).includes(sid)) throw new HttpError(404, 'Not found'); }
    else await teacherHw(user, h.id);
    const f = await one('SELECT file_name, file_mime, file_data FROM hw_submissions WHERE homework_id = ? AND student_id = ? AND file_data <> ?', [h.id, sid, '']);
    if (!f) throw new HttpError(404, 'No file');
    return f;
  });
  route('PUT', '/homework/:id/submissions/:sid', 'homework:write', async ({ user, params, body }) => {
    const h = await teacherHw(user, ID(params.id));
    if (!(await mayTeach(user, h.class_id, h.subject_id))) throw new HttpError(403, 'You do not teach this subject in this class');
    const sid = ID(params.sid, 'student');
    const u = await one('SELECT * FROM hw_submissions WHERE homework_id = ? AND student_id = ?', [h.id, sid]);
    if (!u) throw new HttpError(404, 'This student has not handed in');
    const raw = Number(body.score);
    if (body.score === '' || body.score === undefined || !Number.isFinite(raw) || raw < 0 || raw > h.max_score) throw bad('Score must be between 0 and ' + h.max_score);
    const fb = str(body.feedback, 'feedback', { max: 500 });
    await db.query('UPDATE hw_submissions SET score = ?, feedback = ?, graded_by = ?, graded_at = ? WHERE homework_id = ? AND student_id = ?', [raw, fb, user.id, nowIso(), h.id, sid]);
    await db.query(`INSERT INTO homework_status(homework_id,student_id,status,feedback,marked_at) VALUES (?,?,?,?,?) ON CONFLICT(homework_id,student_id) DO UPDATE SET status = excluded.status, feedback = excluded.feedback, marked_at = excluded.marked_at`, [h.id, sid, u.late ? 'late' : 'done', fb, nowIso()]);
    const st = await one('SELECT user_id, full_name FROM students WHERE id = ?', [sid]);
    const msg = h.title + ': ' + raw + '/' + h.max_score;
    if (st.user_id) await notify(st.user_id, h.branch_id, 'homework', 'Homework graded', msg);
    for (const g of await all('SELECT g.user_id FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? AND g.user_id IS NOT NULL', [sid])) await notify(g.user_id, h.branch_id, 'homework', 'Homework graded for ' + st.full_name, msg);
    await audit(user, 'grade', 'homework', h.id, st.full_name, h.branch_id);
    return { ok: true };
  });

  // ----- admin statistics -----
  route('GET', '/lms/stats', 'auth', async ({ user, query }) => {
    if (!['super_admin', 'executive', 'branch_admin', 'principal', 'teacher'].includes(user.role)) throw new HttpError(403, 'Your role cannot open LMS statistics');
    const b = branchOf(user, query);
    let cls = null;
    if (user.role === 'teacher') { cls = await teacherClassIds(user); if (!cls.length) cls = [-1]; }
    const cf = cls ? ` AND cl.id IN (${q(cls)})` : '';
    const ca = cls ? cls : [];
    const now = Date.now(), day = (n) => new Date(now - n * 86400e3).toISOString();
    const today = new Date(now).toISOString().slice(0, 10);
    const B = [b, b];
    const courseRows = await all(`SELECT co.id, co.status, co.class_id, co.created_by FROM courses co JOIN classes cl ON cl.id = co.class_id WHERE (? IS NULL OR co.branch_id = ?)${cf}`, [...B, ...ca]);
    const published = courseRows.filter((x) => x.status === 'published');
    const classesWith = new Set(published.map((x) => x.class_id));
    const allClasses = await all(`SELECT cl.id, cl.name, g.name AS grade_name FROM classes cl JOIN grade_levels g ON g.id = cl.grade_id WHERE EXISTS (SELECT 1 FROM enrollments e WHERE e.class_id = cl.id AND e.status = 'active') AND (? IS NULL OR cl.branch_id = ?)${cf}`, [...B, ...ca]);
    const lessonsN = published.length ? await count(`SELECT COUNT(*) AS n FROM lessons WHERE course_id IN (${q(published.map((x) => x.id))})`, published.map((x) => x.id)) : 0;
    const quizzesN = published.length ? await count(`SELECT COUNT(*) AS n FROM lms_quizzes WHERE course_id IN (${q(published.map((x) => x.id))})`, published.map((x) => x.id)) : 0;
    const noQuiz = [];
    // learner pairs: each active student in each published course class
    const pairs = [];
    for (const co of published) for (const sid of await enrolledIds(co.class_id)) pairs.push({ course: co.id, class_id: co.class_id, student: sid });
    const students = [...new Set(pairs.map((p) => p.student))];
    let completeN = 0, progSum = 0;
    const byClass = new Map(), perStudent = new Map();
    for (const p of pairs) {
      const pr = await progressOf(p.course, p.student);
      progSum += pr.percent; if (pr.complete) completeN++;
      const k = byClass.get(p.class_id) || { sum: 0, n: 0, done: 0 }; k.sum += pr.percent; k.n++; if (pr.complete) k.done++; byClass.set(p.class_id, k);
      const ps = perStudent.get(p.student) || { sum: 0, n: 0 }; ps.sum += pr.percent; ps.n++; perStudent.set(p.student, ps);
    }
    for (const co of published) if (!(await count('SELECT COUNT(*) AS n FROM lms_quizzes WHERE course_id = ?', [co.id]))) noQuiz.push(co.id);
    // activity
    const stuIn = students.length ? `AND e.student_id IN (${q(students)})` : 'AND 1 = 0';
    const evRows = students.length ? await all(`SELECT e.student_id, e.kind, e.ts FROM lms_events e WHERE e.ts >= ? AND e.student_id IN (${q(students)}) AND e.branch_id IN (SELECT id FROM branches WHERE (? IS NULL OR id = ?))`, [day(30), ...students, b, b]) : [];
    const active7 = new Set(evRows.filter((r) => r.ts >= day(7)).map((r) => r.student_id)), active30 = new Set(evRows.map((r) => r.student_id));
    const daily = [];
    for (let i = 13; i >= 0; i--) { const d = new Date(now - i * 86400e3).toISOString().slice(0, 10); daily.push({ day: d, events: evRows.filter((r) => r.ts.slice(0, 10) === d).length, learners: new Set(evRows.filter((r) => r.ts.slice(0, 10) === d).map((r) => r.student_id)).size }); }
    const everStarted = students.length ? await count(`SELECT COUNT(DISTINCT student_id) AS n FROM lms_events WHERE student_id IN (${q(students)})`, students) : 0;
    // quizzes
    const qa = published.length ? await all(`SELECT a.quiz_id, a.student_id, MAX(a.pct) AS best, MAX(a.passed) AS passed, COUNT(*) AS tries FROM lms_attempts a JOIN lms_quizzes z ON z.id = a.quiz_id WHERE z.course_id IN (${q(published.map((x) => x.id))}) GROUP BY a.quiz_id, a.student_id`, published.map((x) => x.id)) : [];
    const attemptsN = published.length ? await count(`SELECT COUNT(*) AS n FROM lms_attempts a JOIN lms_quizzes z ON z.id = a.quiz_id WHERE z.course_id IN (${q(published.map((x) => x.id))})`, published.map((x) => x.id)) : 0;
    const hard = published.length ? await all(`SELECT x.id, x.text, z.title AS quiz_title, COUNT(*) AS answered FROM lms_questions x JOIN lms_quizzes z ON z.id = x.quiz_id JOIN lms_attempts a ON a.quiz_id = z.id WHERE z.course_id IN (${q(published.map((x) => x.id))}) GROUP BY x.id, x.text, z.title HAVING COUNT(*) >= 3`, published.map((x) => x.id)) : [];
    for (const x of hard) {
      let right = 0;
      const atts = await all('SELECT answers FROM lms_attempts WHERE quiz_id = (SELECT quiz_id FROM lms_questions WHERE id = ?)', [x.id]);
      const cq = await one('SELECT correct_index FROM lms_questions WHERE id = ?', [x.id]);
      for (const a of atts) { try { if (JSON.parse(a.answers)[x.id] === cq.correct_index) right++; } catch { /* skip */ } }
      x.correct_rate = pct(right, atts.length);
    }
    hard.sort((a, c2) => ok(a.correct_rate) - ok(c2.correct_rate));
    // homework
    const hwRows = await all(`SELECT h.id, h.due_on, h.created_by, (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = h.class_id AND e.status = 'active') AS roster FROM homework h JOIN classes cl ON cl.id = h.class_id WHERE (? IS NULL OR h.branch_id = ?) AND h.due_on <= ? AND h.due_on >= ?${cf}`, [...B, today, day(60).slice(0, 10), ...ca]);
    let expected = 0, onTime = 0, lateN = 0;
    for (const h of hwRows) {
      expected += h.roster;
      const s = await one('SELECT COUNT(*) AS n, SUM(late) AS late FROM hw_submissions WHERE homework_id = ?', [h.id]);
      onTime += s.n - ok(s.late); lateN += ok(s.late);
    }
    const hwIds = hwRows.map((h) => h.id);
    const backlog = hwIds.length ? await count(`SELECT COUNT(*) AS n FROM hw_submissions WHERE graded_at = '' AND homework_id IN (${q(hwIds)})`, hwIds) : 0;
    const turn = hwIds.length ? await one(`SELECT AVG(julianday(graded_at) - julianday(submitted_at)) AS d FROM hw_submissions WHERE graded_at <> '' AND homework_id IN (${q(hwIds)})`, hwIds) : { d: null };
    // forum
    const fp = published.length ? await all(`SELECT f.id, f.parent_id, f.created_at, f.hidden FROM forum_posts f WHERE f.course_id IN (${q(published.map((x) => x.id))})`, published.map((x) => x.id)) : [];
    const threads = fp.filter((r) => !r.parent_id);
    const replied = new Set(fp.filter((r) => r.parent_id).map((r) => r.parent_id));
    const unanswered = threads.filter((t) => !replied.has(t.id) && !t.hidden && t.created_at < day(2)).length;
    const certs = published.length ? await count(`SELECT COUNT(*) AS n FROM lms_certificates WHERE course_id IN (${q(published.map((x) => x.id))})`, published.map((x) => x.id)) : 0;
    // at risk: no activity in 14 days, or quiz average under 50, among learners with progress under 100
    const recent = new Set(evRows.filter((r) => r.ts >= day(14)).map((r) => r.student_id));
    const risk = [];
    for (const sid of students) {
      const ps = perStudent.get(sid), avg = Math.round(ps.sum / ps.n);
      const mine = qa.filter((r) => r.student_id === sid);
      const qavg = mine.length ? Math.round(mine.reduce((t, r) => t + r.best, 0) / mine.length) : null;
      const reasons = [];
      if (avg < 100 && !recent.has(sid)) reasons.push('no activity in 14 days');
      if (qavg !== null && qavg < 50) reasons.push('quiz average ' + qavg + '%');
      if (reasons.length) { const st = await one('SELECT s.full_name, (SELECT cl.name FROM enrollments e JOIN classes cl ON cl.id = e.class_id WHERE e.student_id = s.id AND e.status = ? LIMIT 1) AS class_name FROM students s WHERE s.id = ?', ['active', sid]); risk.push({ student_id: sid, full_name: st.full_name, class_name: st.class_name, progress: avg, reasons }); }
    }
    risk.sort((a, c2) => c2.reasons.length - a.reasons.length || a.progress - c2.progress);
    // teachers
    const tmap = new Map();
    const tget = async (id) => { if (!tmap.has(id)) { const u = id ? await one('SELECT name FROM users WHERE id = ?', [id]) : null; tmap.set(id, { teacher: u ? u.name : 'Unknown', courses: 0, published: 0, hw_set: 0, graded: 0, backlog: 0 }); } return tmap.get(id); };
    for (const co of courseRows) { const t = await tget(co.created_by); t.courses++; if (co.status === 'published') t.published++; }
    for (const h of hwRows) { const t = await tget(h.created_by); t.hw_set++; const s = await one(`SELECT COUNT(*) AS n, SUM(CASE WHEN graded_at <> '' THEN 1 ELSE 0 END) AS g FROM hw_submissions WHERE homework_id = ?`, [h.id]); t.graded += ok(s.g); t.backlog += s.n - ok(s.g); }
    return {
      as_of: nowIso(), window: 'Homework: last 60 days. Activity: last 30 days.',
      content: { courses_published: published.length, courses_draft: courseRows.filter((x) => x.status === 'draft').length, lessons: lessonsN, quizzes: quizzesN, classes_with_course: [...classesWith].length, classes_total: allClasses.length, courses_without_quiz: noQuiz.length },
      learners: { eligible: students.length, ever_started: everStarted, never_started: students.length - everStarted, active_7d: active7.size, active_30d: active30.size, active_7d_rate: pct(active7.size, students.length) },
      completion: { avg_progress: pct(progSum, pairs.length * 100) === null ? null : Math.round(progSum / pairs.length), completed_pairs: completeN, pairs: pairs.length, completion_rate: pct(completeN, pairs.length), certificates: certs },
      quizzes_stats: { attempts: attemptsN, takers: new Set(qa.map((r) => r.student_id)).size, avg_best_score: qa.length ? Math.round(qa.reduce((t, r) => t + r.best, 0) / qa.length) : null, pass_rate: pct(qa.filter((r) => r.passed).length, qa.length), tries_per_pair: qa.length ? Math.round((qa.reduce((t, r) => t + r.tries, 0) / qa.length) * 10) / 10 : null, hardest: hard.slice(0, 5) },
      homework: { expected: expected, on_time: onTime, late: lateN, missing: Math.max(0, expected - onTime - lateN), on_time_rate: pct(onTime, expected), submit_rate: pct(onTime + lateN, expected), ungraded: backlog, avg_days_to_grade: turn.d === null || turn.d === undefined ? null : Math.round(turn.d * 10) / 10 },
      forum: { threads: threads.length, replies: fp.length - threads.length, unanswered_2d: unanswered },
      daily,
      by_class: allClasses.filter((x) => byClass.has(x.id)).map((x) => { const k = byClass.get(x.id); return { class_name: x.grade_name + ' ' + x.name, learners: k.n, avg_progress: Math.round(k.sum / k.n), completed: k.done }; }).sort((a, c2) => a.avg_progress - c2.avg_progress),
      classes_without_course: allClasses.filter((x) => !classesWith.has(x.id)).map((x) => x.grade_name + ' ' + x.name),
      at_risk: risk.slice(0, 15), at_risk_total: risk.length,
      teachers: user.role === 'teacher' ? [] : [...tmap.values()].sort((a, c2) => c2.backlog - a.backlog)
    };
  });
  route('GET', '/lms/stats.csv', 'export', async ({ user, query }) => {
    const b = branchOf(user, query);
    const rows = await all(`SELECT s.full_name AS student, cl.name AS class, co.title AS course, (SELECT COUNT(*) FROM lessons l WHERE l.course_id = co.id) AS lessons,
      (SELECT COUNT(*) FROM lesson_progress p JOIN lessons l ON l.id = p.lesson_id WHERE l.course_id = co.id AND p.student_id = s.id) AS lessons_done,
      (SELECT MAX(pct) FROM lms_attempts a JOIN lms_quizzes z ON z.id = a.quiz_id WHERE z.course_id = co.id AND a.student_id = s.id) AS best_quiz_pct,
      (SELECT 1 FROM lms_certificates ce WHERE ce.course_id = co.id AND ce.student_id = s.id) AS certificate
      FROM courses co JOIN classes cl ON cl.id = co.class_id JOIN enrollments e ON e.class_id = co.class_id AND e.status = 'active' JOIN students s ON s.id = e.student_id
      WHERE co.status = 'published' AND (? IS NULL OR co.branch_id = ?) ORDER BY co.id, s.full_name LIMIT 5000`, [b, b]);
    return { csv: c.toCsv(['student', 'class', 'course', 'lessons', 'lessons_done', 'best_quiz_pct', 'certificate'], rows), filename: 'lms-progress.csv' };
  });
};
