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
  const pr = await call('POST', '/users', { name: 'Prin', username: 'prin1', password: 'password-1', role: 'executive', branch_id: b }, T);
  const P = (await call('POST', '/login', { username: 'prin1', password: 'password-1' })).json.token;
  const emp = (await call('POST', '/employees', { full_name: 'Mona', job_title: 'Teacher', hired_on: '2026-01-01', base_salary: 5000, branch_id: b }, T)).json.id;
  return { call, T, P, b, emp };
}

test('recruitment: opening, candidate pipeline, hire creates employee', async () => {
  const { call, T, b } = await setup();
  const o = await call('POST', '/openings', { title: 'Math teacher', department: 'Academic', positions: 1, branch_id: b }, T); assert.equal(o.status, 200);
  const list = (await call('GET', '/openings', null, T, { branch_id: b })).json.openings; const oid = list[0].id;
  assert.equal((await call('POST', '/openings/' + oid + '/candidates', { full_name: 'Sara' }, T)).status, 400);
  assert.equal((await call('POST', '/openings/' + oid + '/candidates', { full_name: 'Sara', phone: '0100' }, T)).status, 200);
  assert.equal((await call('POST', '/openings/' + oid + '/candidates', { full_name: 'Sara', phone: '0100' }, T)).status, 409);
  const cid = (await call('GET', '/openings/' + oid + '/candidates', null, T)).json.candidates[0].id;
  assert.equal((await call('POST', '/candidates/' + cid + '/stage', { stage: 'offer' }, T)).status, 409);
  for (const st of ['screening', 'interview', 'offer']) assert.equal((await call('POST', '/candidates/' + cid + '/stage', { stage: st, rating: 4 }, T)).status, 200);
  assert.equal((await call('POST', '/candidates/' + cid + '/hire', { base_salary: 0 }, T)).status, 400);
  const h = await call('POST', '/candidates/' + cid + '/hire', { base_salary: 4500, hired_on: '2026-12-01' }, T); assert.equal(h.status, 200);
  const emps = (await call('GET', '/employees', null, T, { branch_id: b })).json.employees;
  assert.ok(emps.some((e) => e.full_name === 'Sara' && e.job_title === 'Math teacher'));
  assert.equal((await call('GET', '/openings', null, T, { branch_id: b })).json.openings[0].status, 'closed');
  assert.equal((await call('POST', '/openings/' + oid + '/candidates', { full_name: 'Late', phone: '1' }, T)).status, 409);
});

test('performance reviews: scores, one per period, average, admin only', async () => {
  const { call, T, P, emp } = await setup();
  const r = { period: '2026-Q4', quality: 5, teamwork: 4, punctuality: 3, initiative: 4, goals: 'Lead a club' };
  assert.equal((await call('POST', '/employees/' + emp + '/reviews', { ...r, quality: 6 }, T)).status, 400);
  assert.equal((await call('POST', '/employees/' + emp + '/reviews', { ...r, period: 'last year' }, T)).status, 400);
  assert.equal((await call('POST', '/employees/' + emp + '/reviews', r, P)).status, 403);
  assert.equal((await call('POST', '/employees/' + emp + '/reviews', r, T)).status, 200);
  assert.equal((await call('POST', '/employees/' + emp + '/reviews', r, T)).status, 409);
  const l = (await call('GET', '/employees/' + emp + '/reviews', null, P)).json.reviews;
  assert.equal(l.length, 1); assert.equal(l[0].average, 4);
  assert.equal((await call('GET', '/hr/reviews-summary', null, T)).json.employees[0].average, 4);
});

test('training: enrol, complete, hours, certificate expiry', async () => {
  const { call, T, b, emp } = await setup();
  assert.equal((await call('POST', '/trainings', { title: 'First aid', held_on: '2024-01-10', hours: 8, valid_months: 24, branch_id: b }, T)).status, 200);
  assert.equal((await call('POST', '/trainings', { title: 'Safeguarding', held_on: '2026-11-01', hours: 4, valid_months: 24, branch_id: b }, T)).status, 200);
  const ts = (await call('GET', '/trainings', null, T, { branch_id: b })).json.trainings;
  const fa = ts.find((t) => t.title === 'First aid').id, sg = ts.find((t) => t.title === 'Safeguarding').id;
  for (const t of [fa, sg]) assert.equal((await call('POST', '/trainings/' + t + '/attendees', { employee_ids: [emp] }, T)).json.added, 1);
  assert.equal((await call('POST', '/trainings/' + fa + '/attendees', { employee_ids: [emp] }, T)).json.added, 0);
  for (const t of [fa, sg]) assert.equal((await call('POST', '/trainings/' + t + '/attendees/' + emp, { status: 'completed' }, T)).status, 200);
  const e = (await call('GET', '/employees/' + emp + '/trainings', null, T)).json;
  assert.equal(e.total_hours, 12); assert.equal(e.trainings.find((x) => x.title === 'First aid').expired, true); assert.equal(e.trainings.find((x) => x.title === 'Safeguarding').expired, false);
  const x = (await call('GET', '/hr/training-expiry', null, T)).json.expiring;
  assert.equal(x.length, 1); assert.equal(x[0].title, 'First aid');
});
