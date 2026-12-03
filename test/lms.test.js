'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

async function setup() {
  const db = createSqlite();
  const app = createApp(db, { secret: 'test-secret-test-secret', setupKey: '', cronSecret: 'cron-test-secret' });
  const call = (method, path, body, token, query) => app.handle({ method, path: '/api/v1' + path, body, query, headers: token ? { authorization: 'Bearer ' + token } : {} });
  const T = (await call('POST', '/setup', { name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'RYD', branch_name: 'Riyadh' })).json.token;
  const b = (await call('GET', '/branches', null, T)).json.branches[0].id;
  const y = (await call('POST', '/years', { name: '2026-27', starts_on: '2026-09-01', ends_on: '2027-06-30', branch_id: b }, T)).json.id;
  const term = (await call('POST', '/years/' + y + '/terms', { name: 'Term 1', starts_on: '2026-09-01', ends_on: '2026-12-31' }, T)).json.id;
  const g = (await call('POST', '/grades', { name: 'G5', branch_id: b }, T)).json.id;
  const mk = async (role, u) => { const r = await call('POST', '/users', { name: u, username: u, password: 'password-1', role, branch_id: b }, T); const tok = (await call('POST', '/login', { username: u, password: 'password-1' })).json.token; return { id: r.json.id, tok }; };
  const t1 = await mk('teacher', 'teach1'), t2 = await mk('teacher', 'teach2');
  const math = (await call('POST', '/subjects', { code: 'MATH', name: 'Math', branch_id: b }, T)).json.id;
  const sci = (await call('POST', '/subjects', { code: 'SCI', name: 'Science', branch_id: b }, T)).json.id;
  const mkc = async (n) => (await call('POST', '/classes', { name: n, year_id: y, grade_id: g, capacity: 10, branch_id: b }, T)).json.id;
  const cA = await mkc('A'), cB = await mkc('B');
  await call('PUT', '/classes/' + cA + '/subjects/' + math, { teacher_id: t1.id }, T);
  await call('PUT', '/classes/' + cA + '/subjects/' + sci, { teacher_id: t2.id }, T);
  await call('PUT', '/classes/' + cB + '/subjects/' + math, { teacher_id: t2.id }, T);
  const kids = [];
  for (const n of ['Ali', 'Bana', 'Cara']) kids.push((await call('POST', '/students', { full_name: n, dob: '2016-01-01', gender: 'male', class_id: cA, branch_id: b }, T)).json.id);
  return { db, call, T, b, y, term, math, sci, cA, cB, t1, t2, kids };
}


async function login(w, kid, name) { await w.call('POST', '/students/' + kid + '/login', { username: name, password: 'password-1' }, w.T); return (await w.call('POST', '/login', { username: name, password: 'password-1' })).json.token; }
const Qs = [{ text: '2+2?', options: ['3', '4'], correct_index: 1 }, { text: '3+3?', options: ['5', '6', '7'], correct_index: 1, points: 2 }];

test('LMS: authoring rules, student progress, quiz, certificate, forum', async () => {
  const w = await setup();
  const ali = await login(w, w.kids[0], 'ali'), bana = await login(w, w.kids[1], 'bana');
  // a student in the other class sees nothing
  const other = (await w.call('POST', '/students', { full_name: 'Dee', dob: '2016-01-01', gender: 'female', class_id: w.cB, branch_id: w.b }, w.T)).json.id;
  const dee = await login(w, other, 'dee');
  // teacher 2 does not teach math in class A: cannot create
  assert.equal((await w.call('POST', '/lms/courses', { class_id: w.cA, subject_id: w.math, title: 'X' }, w.t2.tok)).status, 403);
  assert.equal((await w.call('POST', '/lms/courses', { class_id: w.cA, subject_id: w.math, title: 'Algebra' }, ali)).status, 403, 'student cannot author');
  const c = (await w.call('POST', '/lms/courses', { class_id: w.cA, subject_id: w.math, title: 'Algebra' }, w.t1.tok)).json.id;
  assert.equal((await w.call('PUT', '/lms/courses/' + c, { status: 'published' }, w.t1.tok)).status, 409, 'needs a lesson');
  assert.equal((await w.call('POST', '/lms/courses/' + c + '/lessons', { title: 'L', kind: 'video', url: 'http://x.com/v' }, w.t1.tok)).status, 400, 'https only');
  assert.equal((await w.call('POST', '/lms/courses/' + c + '/lessons', { title: 'L', kind: 'text' }, w.t1.tok)).status, 400, 'text needs content');
  const l1 = (await w.call('POST', '/lms/courses/' + c + '/lessons', { title: 'Numbers', kind: 'text', body: 'Hello', minutes: 4 }, w.t1.tok)).json.id;
  const l2 = (await w.call('POST', '/lms/courses/' + c + '/lessons', { title: 'Video', kind: 'video', url: 'https://www.youtube.com/watch?v=abc' }, w.t1.tok)).json.id;
  assert.equal((await w.call('GET', '/lms/courses/' + c, null, ali)).status, 404, 'draft hidden from students');
  assert.equal((await w.call('POST', '/lms/courses/' + c + '/quizzes', { title: 'Q', questions: [{ text: 'x', options: ['a', 'a'], correct_index: 0 }] }, w.t1.tok)).status, 400, 'equal options');
  const z = (await w.call('POST', '/lms/courses/' + c + '/quizzes', { title: 'Quiz 1', pass_pct: 60, questions: Qs }, w.t1.tok)).json.id;
  assert.equal((await w.call('PUT', '/lms/courses/' + c, { status: 'published' }, w.t1.tok)).status, 200);
  assert.equal((await w.call('GET', '/lms/courses/' + c, null, dee)).status, 404, 'other class');
  assert.equal((await w.call('GET', '/lms/courses', null, dee)).json.courses.length, 0);
  const list = (await w.call('GET', '/lms/courses', null, ali)).json.courses;
  assert.equal(list.length, 1); assert.equal(list[0].progress.percent, 0);
  // students never get answers
  const qz = (await w.call('GET', '/lms/quizzes/' + z, null, ali)).json;
  assert.equal(qz.questions[0].correct_index, undefined);
  assert.equal((await w.call('GET', '/lms/quizzes/' + z, null, w.t1.tok)).json.questions[0].correct_index, 1);
  // certificate not yet
  assert.equal((await w.call('GET', '/lms/courses/' + c + '/certificate', null, ali)).status, 409);
  await w.call('POST', '/lms/lessons/' + l1 + '/complete', {}, ali);
  const r2 = await w.call('POST', '/lms/lessons/' + l1 + '/complete', {}, ali);
  assert.equal(r2.json.progress.lessons_done, 1, 'idempotent');
  assert.equal((await w.call('POST', '/lms/lessons/' + l1 + '/complete', {}, w.t1.tok)).status, 403, 'teacher cannot complete');
  assert.equal((await w.call('POST', '/lms/lessons/' + l2 + '/complete', {}, dee)).status, 404);
  await w.call('POST', '/lms/lessons/' + l2 + '/complete', {}, ali);
  const fail = (await w.call('POST', '/lms/quizzes/' + z + '/attempt', { answers: { [qz.questions[0].id]: 0 } }, ali)).json;
  assert.equal(fail.passed, false); assert.equal(fail.pct, 0);
  assert.equal((await w.call('POST', '/lms/quizzes/' + z + '/attempt', { answers: {} }, ali)).status, 429, 'cool down');
  assert.equal((await w.call('DELETE', '/lms/lessons/' + l1, null, w.t1.tok)).status, 409, 'finished lessons cannot be deleted');
  // cool down uses real time; age the first attempt
  await w.db.query("UPDATE lms_attempts SET submitted_at = '2020-01-01T00:00:00.000Z'");
  const win = (await w.call('POST', '/lms/quizzes/' + z + '/attempt', { answers: { [qz.questions[0].id]: 1, [qz.questions[1].id]: 1 } }, ali)).json;
  assert.equal(win.passed, true); assert.equal(win.pct, 100); assert.equal(win.progress.complete, true);
  const cert = await w.call('GET', '/lms/courses/' + c + '/certificate', null, ali);
  assert.equal(cert.status, 200); assert.match(cert.json.code, /^MIS-[0-9A-F]{10}$/);
  assert.equal((await w.call('GET', '/lms/courses/' + c + '/certificate', null, ali)).json.code, cert.json.code, 'same code');
  assert.equal((await w.call('GET', '/lms/certificates/' + cert.json.code, null, w.t1.tok)).json.student, 'Ali');
  assert.equal((await w.call('GET', '/lms/certificates/' + cert.json.code, null, ali)).status, 403);
  assert.equal((await w.call('GET', '/lms/certificates/MIS-NOPE', null, w.t1.tok)).status, 404);
  // forum
  const p1 = (await w.call('POST', '/lms/courses/' + c + '/forum', { body: 'How do I solve x?' }, ali)).json.id;
  assert.equal((await w.call('POST', '/lms/courses/' + c + '/forum', { body: 'hi' }, dee)).status, 404);
  assert.equal((await w.call('POST', '/lms/courses/' + c + '/forum', { body: 'Move terms' , parent_id: p1 }, w.t1.tok)).status, 200);
  assert.equal((await w.call('POST', '/lms/courses/' + c + '/forum', { body: ' ' }, ali)).status, 400);
  await w.call('POST', '/lms/forum/' + p1 + '/hide', { reason: 'off topic' }, ali).then((r) => assert.equal(r.status, 403));
  const f = (await w.call('GET', '/lms/courses/' + c + '/forum', null, bana)).json;
  assert.equal(f.threads.length, 1); assert.equal(f.threads[0].replies.length, 1);
  await w.call('POST', '/lms/forum/' + p1 + '/hide', { reason: 'off topic' }, w.t1.tok);
  assert.equal((await w.call('GET', '/lms/courses/' + c + '/forum', null, bana)).json.threads[0].body, '', 'hidden text not shown to students');
  // parent read only
  const par = await (async () => { await w.call('POST', '/students/' + w.kids[0] + '/guardians', { full_name: 'P', phone: '1', username: 'par1', password: 'password-1' }, w.T); return (await w.call('POST', '/login', { username: 'par1', password: 'password-1' })).json.token; })();
  assert.equal((await w.call('GET', '/lms/courses', null, par)).json.courses[0].student_name, 'Ali');
  assert.equal((await w.call('POST', '/lms/courses/' + c + '/forum', { body: 'x' }, par)).status, 403);
  // learners list and quiz delete rules
  const lr = (await w.call('GET', '/lms/courses/' + c + '/learners', null, w.t1.tok)).json.learners;
  assert.equal(lr.length, 3); assert.equal(lr.find((x) => x.full_name === 'Ali').certificate, true);
  assert.equal((await w.call('GET', '/lms/courses/' + c + '/learners', null, ali)).status, 403);
  assert.equal((await w.call('DELETE', '/lms/quizzes/' + z, null, w.t1.tok)).status, 409);
});

test('homework submission, grading, reminders and LMS stats', async () => {
  const w = await setup();
  const ali = await login(w, w.kids[0], 'ali'), bana = await login(w, w.kids[1], 'bana');
  const tomorrow = new Date(Date.now() + 86400e3).toISOString().slice(0, 10), yesterday = new Date(Date.now() - 86400e3).toISOString().slice(0, 10);
  const hw1 = (await w.call('POST', '/classes/' + w.cA + '/homework', { title: 'Sheet 1', subject_id: w.math, due_on: tomorrow }, w.t1.tok)).json.id;
  await w.db.query('UPDATE homework SET due_on = ? WHERE id = ?', [new Date().toISOString().slice(0, 10), hw1]);
  const hw2 = (await w.call('POST', '/classes/' + w.cA + '/homework', { title: 'Sheet 0', subject_id: w.math, due_on: tomorrow }, w.t1.tok)).json.id;
  await w.db.query('UPDATE homework SET due_on = ? WHERE id = ?', [yesterday, hw2]);
  assert.equal((await w.call('PUT', '/homework/' + hw1 + '/rubric', { rubric: '5 for method, 5 for answer', max_score: 10 }, w.t2.tok)).status, 403);
  assert.equal((await w.call('PUT', '/homework/' + hw1 + '/rubric', { rubric: '5 for method, 5 for answer', max_score: 10 }, w.t1.tok)).status, 200);
  const mine = (await w.call('GET', '/my/homework', null, ali)).json.homework;
  assert.equal(mine.length, 2); assert.equal(mine.find((x) => x.id === hw1).state, 'todo'); assert.equal(mine.find((x) => x.id === hw2).state, 'overdue');
  const notes = (await w.db.query("SELECT COUNT(*) AS n FROM notifications WHERE kind = 'homework' AND title = 'Homework reminder'")).rows[0].n;
  assert.ok(notes >= 1, 'reminder sent');
  await w.call('GET', '/my/homework', null, ali);
  assert.equal((await w.db.query("SELECT COUNT(*) AS n FROM notifications WHERE title = 'Homework reminder'")).rows[0].n, notes, 'reminders are sent once');
  assert.equal((await w.call('POST', '/my/homework/' + hw1 + '/submit', {}, ali)).status, 400, 'empty');
  assert.equal((await w.call('POST', '/my/homework/' + hw1 + '/submit', { body: 'x', file_data: 'AAAA', file_mime: 'application/zip', file_name: 'a.zip' }, ali)).status, 400, 'type');
  assert.equal((await w.call('POST', '/my/homework/' + hw1 + '/submit', { body: 'x', file_data: 'A'.repeat(500000), file_mime: 'application/pdf', file_name: 'a.pdf' }, ali)).status, 400, 'size');
  const ok1 = await w.call('POST', '/my/homework/' + hw1 + '/submit', { body: 'My answer', file_data: Buffer.from('hello').toString('base64'), file_mime: 'text/plain', file_name: 'a b?.txt' }, ali);
  assert.equal(ok1.status, 200); assert.equal(ok1.json.late, false);
  const late = await w.call('POST', '/my/homework/' + hw2 + '/submit', { body: 'Late answer' }, ali);
  assert.equal(late.json.late, true);
  assert.equal((await w.call('GET', '/my/homework', null, ali)).json.homework.find((x) => x.id === hw1).state, 'submitted');
  const sub = (await w.call('GET', '/homework/' + hw1 + '/submissions', null, w.t1.tok)).json;
  assert.equal(sub.submissions.length, 3); assert.equal(sub.submissions.filter((x) => x.submitted_at).length, 1);
  assert.equal(sub.submissions[0].file_data, undefined);
  assert.equal((await w.call('GET', '/homework/' + hw1 + '/submissions', null, ali)).status, 403);
  const file = await w.call('GET', '/homework/' + hw1 + '/submissions/' + w.kids[0] + '/file', null, w.t1.tok);
  assert.equal(Buffer.from(file.json.file_data, 'base64').toString(), 'hello'); assert.equal(file.json.file_name, 'a b_.txt');
  assert.equal((await w.call('GET', '/homework/' + hw1 + '/submissions/' + w.kids[0] + '/file', null, bana)).status, 404, 'classmates cannot read it');
  assert.equal((await w.call('PUT', '/homework/' + hw1 + '/submissions/' + w.kids[0], { score: 11 }, w.t1.tok)).status, 400, 'over max');
  assert.equal((await w.call('PUT', '/homework/' + hw1 + '/submissions/' + w.kids[1], { score: 5 }, w.t1.tok)).status, 404, 'not handed in');
  assert.equal((await w.call('PUT', '/homework/' + hw1 + '/submissions/' + w.kids[0], { score: 8, feedback: 'Good' }, w.t2.tok)).status, 403);
  assert.equal((await w.call('PUT', '/homework/' + hw1 + '/submissions/' + w.kids[0], { score: 8, feedback: 'Good' }, w.t1.tok)).status, 200);
  assert.equal((await w.call('POST', '/my/homework/' + hw1 + '/submit', { body: 'again' }, ali)).status, 409, 'graded is locked');
  const g = (await w.call('GET', '/my/homework', null, ali)).json.homework.find((x) => x.id === hw1);
  assert.equal(g.score, 8); assert.equal(g.state, 'graded');
  await w.call('POST', '/students', { full_name: 'Dee', dob: '2016-01-01', gender: 'female', class_id: w.cB, branch_id: w.b }, w.T);
  // course for stats
  const c = (await w.call('POST', '/lms/courses', { class_id: w.cA, subject_id: w.math, title: 'Algebra' }, w.t1.tok)).json.id;
  await w.call('POST', '/lms/courses/' + c + '/lessons', { title: 'One', kind: 'text', body: 'x' }, w.t1.tok);
  await w.call('PUT', '/lms/courses/' + c, { status: 'published' }, w.t1.tok);
  const st = (await w.call('GET', '/lms/stats', null, w.T)).json;
  assert.equal(st.content.courses_published, 1); assert.equal(st.learners.eligible, 3);
  assert.equal(st.homework.expected, 6); assert.equal(st.homework.on_time, 1); assert.equal(st.homework.late, 1); assert.equal(st.homework.missing, 4);
  assert.equal(st.homework.ungraded, 1);
  assert.equal(st.completion.completion_rate, 0);
  assert.equal(st.classes_without_course.length, 1);
  assert.equal(st.daily.length, 14);
  assert.equal((await w.call('GET', '/lms/stats', null, ali)).status, 403);
  assert.equal((await w.call('GET', '/lms/stats', null, w.t2.tok)).status, 200);
  assert.equal((await w.call('GET', '/lms/stats.csv', null, w.t1.tok)).status, 403);
  assert.equal((await w.call('GET', '/lms/stats.csv', null, w.T)).status, 200);
  assert.equal((await w.call('GET', '/cron/reminders', null, 'cron-test-secret')).status, 200);
});
