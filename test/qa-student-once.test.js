'use strict';
// One child, one row. A student with an active enrollment in two years (a backfilled year, or a
// transfer that was never closed) used to appear twice in the list, the export and the portal.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world } = require('./qa-helper');

test('a student enrolled in two years is listed once, with the current year class', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const oldYear = (await w.call('POST', '/years', { name: '2025-26', starts_on: '2025-09-01', ends_on: '2026-06-30', branch_id: w.b }, w.A)).json.id;
  const oldCls = (await w.call('POST', '/classes', { year_id: oldYear, grade_id: w.grade, name: 'A', capacity: 30, branch_id: w.b }, w.A)).json.id;
  const enr = await w.call('POST', '/students/' + s1 + '/enroll', { class_id: oldCls }, w.A);
  assert.equal(enr.status, 200, JSON.stringify(enr.json));

  const list = (await w.call('GET', '/students', null, w.A)).json.students;
  const rows = list.filter((s) => s.id === s1);
  assert.equal(rows.length, 1, 'one student, one row');
  assert.equal(rows[0].class_name, 'A');
  assert.equal((await w.call('GET', '/dashboard', null, w.A)).json.students, list.length);
});

test('the CSV export has one row per student too', async () => {
  const w = await world();
  const s1 = await w.student('منى فتحي');
  const oldYear = (await w.call('POST', '/years', { name: '2025-26', starts_on: '2025-09-01', ends_on: '2026-06-30', branch_id: w.b }, w.A)).json.id;
  const oldCls = (await w.call('POST', '/classes', { year_id: oldYear, grade_id: w.grade, name: 'B', capacity: 30, branch_id: w.b }, w.A)).json.id;
  await w.call('POST', '/students/' + s1 + '/enroll', { class_id: oldCls }, w.A);
  const res = await w.call('GET', '/export/students', null, w.A);
  assert.equal(res.status, 200);
  const lines = res.text.replace(/^\uFEFF/, '').trim().split('\n');
  assert.equal(lines.length, 2, 'header plus one row');
});

test('the portal shows the child once', async () => {
  const w = await world();
  const s1 = await w.student('كريم عبد الله');
  await w.call('POST', '/students/' + s1 + '/guardians', { full_name: 'والد كريم', phone: '0100', username: 'parent1', password: 'password-1' }, w.A);
  const P = (await w.call('POST', '/login', { username: 'parent1', password: 'password-1' })).json.token;
  const oldYear = (await w.call('POST', '/years', { name: '2025-26', starts_on: '2025-09-01', ends_on: '2026-06-30', branch_id: w.b }, w.A)).json.id;
  const oldCls = (await w.call('POST', '/classes', { year_id: oldYear, grade_id: w.grade, name: 'C', capacity: 30, branch_id: w.b }, w.A)).json.id;
  await w.call('POST', '/students/' + s1 + '/enroll', { class_id: oldCls }, w.A);
  const kids = (await w.call('GET', '/portal', null, P)).json.children;
  assert.equal(kids.length, 1);
});
