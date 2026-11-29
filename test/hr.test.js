'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

async function setup() {
  const app = createApp(createSqlite(), { secret: 'test-secret-test-secret', setupKey: '' });
  const call = (method, path, body, token, query) => app.handle({ method, path: '/api/v1' + path, body, query, headers: token ? { authorization: 'Bearer ' + token } : {} });
  const T = (await call('POST', '/setup', { name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'RYD', branch_name: 'Riyadh' })).json.token;
  const b1 = (await call('GET', '/branches', null, T)).json.branches[0].id;
  const b2 = (await call('POST', '/branches', { code: 'JED', name: 'Jeddah' }, T)).json.id;
  const mk = async (role, u, b) => { await call('POST', '/users', { name: u, username: u, password: 'password-1', role, branch_id: b }, T); return (await call('POST', '/login', { username: u, password: 'password-1' })).json.token; };
  return { call, T, b1, b2, adm1: await mk('branch_admin', 'adm1', b1), adm2: await mk('branch_admin', 'adm2', b2), teacher: await mk('teacher', 'tch', b1), fin: await mk('finance', 'fin', b1) };
}

test('HR is branch scoped and hidden from teachers and finance', async () => {
  const w = await setup();
  const e = await w.call('POST', '/employees', { full_name: 'Sara Ahmed', job_title: 'Teacher', hired_on: '2025-09-01', base_salary: 9000 }, w.adm1);
  assert.equal(e.status, 200, JSON.stringify(e.json));
  assert.equal((await w.call('GET', '/employees', null, w.adm2)).json.employees.length, 0);
  assert.equal((await w.call('PATCH', '/employees/' + e.json.id, { base_salary: 1 }, w.adm2)).status, 404);
  assert.equal((await w.call('GET', '/employees', null, w.teacher)).status, 403);
  assert.equal((await w.call('GET', '/employees', null, w.fin)).status, 403);
  assert.equal((await w.call('POST', '/employees', { full_name: 'X', job_title: 'Y', hired_on: '2025-09-01', base_salary: 0 }, w.adm1)).status, 400);
  assert.equal((await w.call('GET', '/export/payroll', null, w.teacher)).status, 403);
});

test('leave overlaps are refused and decisions are final', async () => {
  const w = await setup();
  const id = (await w.call('POST', '/employees', { full_name: 'Sara', job_title: 'T', hired_on: '2025-09-01', base_salary: 9000 }, w.adm1)).json.id;
  const l = (await w.call('POST', '/leave', { employee_id: id, kind: 'unpaid', from_on: '2026-10-05', to_on: '2026-10-07' }, w.adm1)).json.id;
  assert.equal((await w.call('POST', '/leave', { employee_id: id, kind: 'sick', from_on: '2026-10-07', to_on: '2026-10-09' }, w.adm1)).status, 409);
  assert.equal((await w.call('POST', '/leave', { employee_id: id, kind: 'sick', from_on: '2026-10-09', to_on: '2026-10-08' }, w.adm1)).status, 400);
  assert.equal((await w.call('POST', '/leave/' + l + '/decide', { status: 'approved' }, w.adm2)).status, 404);
  assert.equal((await w.call('POST', '/leave/' + l + '/decide', { status: 'approved' }, w.adm1)).status, 200);
  assert.equal((await w.call('POST', '/leave/' + l + '/decide', { status: 'rejected' }, w.adm1)).status, 409);
});

test('payroll: unpaid leave deduction, one run per month, edits until final, then locked', async () => {
  const w = await setup();
  const id = (await w.call('POST', '/employees', { full_name: 'Sara', job_title: 'T', hired_on: '2025-09-01', base_salary: 9000 }, w.adm1)).json.id;
  await w.call('POST', '/employees', { full_name: 'Late Hire', job_title: 'T', hired_on: '2026-12-01', base_salary: 5000 }, w.adm1);
  const l = (await w.call('POST', '/leave', { employee_id: id, kind: 'unpaid', from_on: '2026-10-05', to_on: '2026-10-07' }, w.adm1)).json.id;
  await w.call('POST', '/leave/' + l + '/decide', { status: 'approved' }, w.adm1);
  const run = await w.call('POST', '/payroll', { month: '2026-10' }, w.adm1);
  assert.equal(run.json.payslips, 1, 'employee hired later is not paid');
  assert.equal((await w.call('POST', '/payroll', { month: '2026-10' }, w.adm1)).status, 409);
  assert.equal((await w.call('POST', '/payroll', { month: '2026-13' }, w.adm1)).status, 400);
  const d = (await w.call('GET', '/payroll/' + run.json.id, null, w.adm1)).json;
  assert.equal(d.payslips[0].unpaid_days, 3); assert.equal(d.payslips[0].deductions_cents, 90000); assert.equal(d.payslips[0].net_cents, 810000);
  const pid = d.payslips[0].id;
  assert.equal((await w.call('PUT', '/payroll/' + run.json.id + '/payslips/' + pid, { allowances: 500 }, w.adm1)).json.net_cents, 860000);
  assert.equal((await w.call('PUT', '/payroll/' + run.json.id + '/payslips/' + pid, { deductions: 99999 }, w.adm1)).status, 409);
  assert.equal((await w.call('GET', '/payroll/' + run.json.id, null, w.adm2)).status, 404);
  assert.equal((await w.call('POST', '/payroll/' + run.json.id + '/finalize', {}, w.adm1)).status, 200);
  assert.equal((await w.call('PUT', '/payroll/' + run.json.id + '/payslips/' + pid, { allowances: 0 }, w.adm1)).status, 409);
  assert.equal((await w.call('POST', '/payroll/' + run.json.id + '/finalize', {}, w.adm1)).status, 409);
  const csv = await w.call('GET', '/export/payroll', null, w.adm1);
  assert.equal(csv.status, 200); assert.match(csv.text, /Sara/);
});
