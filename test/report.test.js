'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

async function setup() {
  const db = createSqlite();
  const app = createApp(db, { secret: 'test-secret-test-secret', setupKey: '' });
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

test('Report card: custom scale, GPA, class average, attendance, comments', async () => {
  const w = await setup();
  const mkAs = async (sid, title, max, weight, scores) => {
    const a = (await w.call('POST', '/classes/' + w.cA + '/assessments', { subject_id: sid, term_id: w.term, title, kind: 'final', max_score: max, weight, held_on: '2026-10-10' }, w.T));
    assert.equal(a.status, 200);
    const r = await w.call('PUT', '/assessments/' + a.json.id + '/scores', { scores: scores.map((v, i) => ({ student_id: w.kids[i], score: v })) }, w.T);
    assert.equal(r.status, 200);
  };
  await mkAs(w.math, 'Final', 100, 100, [95, 75, 50]);
  await mkAs(w.sci, 'Final', 100, 100, [85, 65, 40]);
  let r = await w.call('GET', '/students/' + w.kids[0] + '/report', null, w.T);
  assert.equal(r.json.report.overall, 90); assert.equal(r.json.report.letter, 'A'); assert.equal(r.json.report.gpa, 3.5);
  const math = r.json.report.subjects.find((x) => x.subject_name === 'Math');
  assert.equal(math.class_average, 73.3); assert.equal(r.json.report.cumulative_gpa, 3.5);
  // invalid scales
  const put = (scale) => w.call('PUT', '/grade-scale', { scale, branch_id: w.b }, w.T);
  assert.equal((await put([{ letter: 'P', min_pct: 50, points: 1 }, { letter: 'F', min_pct: 10, points: 0 }])).status, 400, 'must start at 0');
  assert.equal((await put([{ letter: 'A', min_pct: 80, points: 1 }, { letter: 'B', min_pct: 0, points: 3 }])).status, 400, 'points must fall as grades fall');
  assert.equal((await put([{ letter: 'A', min_pct: 80, points: 4 }, { letter: 'A', min_pct: 0, points: 0 }])).status, 400, 'same letter');
  // custom scale changes letters and points
  assert.equal((await put([{ letter: 'Excellent', min_pct: 85, points: 4 }, { letter: 'Pass', min_pct: 50, points: 2 }, { letter: 'Fail', min_pct: 0, points: 0 }])).status, 400, 'letter longer than 3');
  assert.equal((await put([{ letter: 'A', min_pct: 85, points: 4 }, { letter: 'P', min_pct: 50, points: 2 }, { letter: 'F', min_pct: 0, points: 0 }])).status, 200);
  r = await w.call('GET', '/students/' + w.kids[0] + '/report', null, w.T);
  assert.deepEqual(r.json.report.subjects.map((x) => x.letter + x.points), ['A4', 'A4']); assert.equal(r.json.report.gpa, 4);
  r = await w.call('GET', '/students/' + w.kids[2] + '/report', null, w.T);
  assert.deepEqual(r.json.report.subjects.map((x) => x.letter), ['P', 'F']);
  // attendance in the report
  const day = '2026-10-05';
  await w.call('PUT', '/classes/' + w.cA + '/attendance', { day, marks: [{ student_id: w.kids[0], status: 'absent' }] }, w.T);
  r = await w.call('GET', '/students/' + w.kids[0] + '/report', null, w.T);
  assert.equal(r.json.report.attendance.absent, 1); assert.equal(r.json.report.attendance.rate, 0);
  // comments: teacher of the class yes, other teacher no, student no; principal comment needs a principal
  const tid = w.term;
  const cm = (tok, kind, body = 'Good work') => w.call('PUT', '/students/' + w.kids[0] + '/report/comment', { term_id: tid, kind, body }, tok);
  assert.equal((await cm(w.t1.tok, 'teacher')).status, 200);
  assert.equal((await cm(w.t1.tok, 'principal')).status, 403);
  const ali = await login(w, w.kids[0], 'ali');
  assert.equal((await cm(ali, 'teacher')).status, 403);
  assert.equal((await cm(w.T, 'principal', 'Well done')).status, 200);
  r = await w.call('GET', '/students/' + w.kids[0] + '/report', null, ali);
  assert.equal(r.json.report.comments.teacher.body, 'Good work'); assert.equal(r.json.report.comments.principal.author, 'Owner');
  assert.equal((await cm(w.T, 'teacher', '')).status, 200);
  r = await w.call('GET', '/students/' + w.kids[0] + '/report', null, ali); assert.equal(r.json.report.comments.teacher, undefined);
  // a student never sees another student's report
  assert.equal((await w.call('GET', '/students/' + w.kids[1] + '/report', null, ali)).status >= 400, true);
});
