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

const adm = async (w) => { await w.call('POST', '/users', { name: 'adm', username: 'adm', password: 'password-1', role: 'branch_admin', branch_id: w.b }, w.T); return (await w.call('POST', '/login', { username: 'adm', password: 'password-1' })).json.token; };

const mkuser = async (w, role, u, branch) => { await w.call('POST', '/users', { name: u, username: u, password: 'password-1', role, branch_id: branch === undefined ? w.b : branch }, w.T); return (await w.call('POST', '/login', { username: u, password: 'password-1' })).json.token; };

test('inventory: stock never goes negative, ledger, low stock, branch isolation', async () => {
  const w = await setup(); const A = await mkuser(w, 'branch_admin', 'adm');
  const it = await w.call('POST', '/inventory/items', { sku: 'PEN-1', name: 'Pens', qty: 10, reorder_level: 5, unit: 'box' }, A);
  assert.equal(it.status, 200, JSON.stringify(it.json));
  assert.equal((await w.call('POST', '/inventory/items', { sku: 'PEN-1', name: 'Dup' }, A)).status, 409);
  assert.equal((await w.call('POST', '/inventory/items/' + it.json.id + '/move', { delta: -11, reason: 'use' }, A)).status, 409, 'not enough');
  assert.equal((await w.call('POST', '/inventory/items/' + it.json.id + '/move', { delta: 0, reason: 'x' }, A)).status, 400);
  assert.equal((await w.call('POST', '/inventory/items/' + it.json.id + '/move', { delta: -6, reason: 'classroom use' }, A)).json.qty, 4);
  assert.equal((await w.call('GET', '/inventory/low', null, A)).json.items.length, 1);
  const mv = (await w.call('GET', '/inventory/items/' + it.json.id + '/moves', null, A)).json.moves;
  assert.equal(mv.length, 2); assert.equal(mv.reduce((t, m) => t + m.delta, 0), 4);
  const t1 = w.t1.tok;
  assert.equal((await w.call('GET', '/inventory/items', null, t1)).status, 403);
  const b2 = (await w.call('POST', '/branches', { code: 'JED', name: 'Jeddah' }, w.T)).json.id;
  const A2 = await mkuser(w, 'branch_admin', 'admb', b2);
  assert.equal((await w.call('GET', '/inventory/items', null, A2)).json.items.length, 0);
  assert.equal((await w.call('POST', '/inventory/items/' + it.json.id + '/move', { delta: 1, reason: 'x' }, A2)).status, 404);
});

test('assets: tag, straight line depreciation, disposal is final', async () => {
  const w = await setup(); const A = await mkuser(w, 'branch_admin', 'adm');
  const y = new Date(Date.now() - 365.25 * 86400e3).toISOString().slice(0, 10);
  const a = await w.call('POST', '/assets', { name: 'Laptop', cost: 4000, purchased_on: y, life_years: 4 }, A);
  assert.equal(a.status, 200, JSON.stringify(a.json)); assert.match(a.json.tag, /^RYD-A\d{5}$/);
  const row = (await w.call('GET', '/assets', null, A)).json.assets[0];
  assert.ok(Math.abs(row.book_value_cents - 300000) < 2000, 'about 3000 after one of four years: ' + row.book_value_cents);
  await w.call('POST', '/assets/' + a.json.id + '/status', { status: 'disposed' }, A);
  assert.equal((await w.call('POST', '/assets/' + a.json.id + '/status', { status: 'in_use' }, A)).status, 409);
  assert.equal((await w.call('POST', '/assets', { name: 'x', cost: 1, purchased_on: y, life_years: 0 }, A)).status, 400);
});

test('procurement: two level approval, no self approval, order once, receive adds stock once, supplier on time rate', async () => {
  const w = await setup(); const A = await mkuser(w, 'branch_admin', 'adm'), A3 = await mkuser(w, 'branch_admin', 'adm3'), F = await mkuser(w, 'finance', 'fin');
  const item = (await w.call('POST', '/inventory/items', { sku: 'PAP', name: 'Paper', qty: 0, reorder_level: 10 }, A)).json.id;
  const sup = (await w.call('POST', '/suppliers', { name: 'Office Co' }, A)).json.id;
  const small = (await w.call('POST', '/requests', { title: 'Paper', lines: [{ item_id: item, description: 'A4 paper', qty: 20, unit_cost: 10 }] }, w.t1.tok)).json;
  assert.equal(small.total_cents, 20000);
  assert.equal((await w.call('POST', '/requests/' + small.id + '/decide', { decision: 'approved' }, w.t1.tok)).status, 403, 'teacher cannot approve');
  assert.equal((await w.call('POST', '/requests/' + small.id + '/order', { supplier_id: sup, expected_on: '2030-01-01' }, A)).status, 409, 'not approved yet');
  assert.equal((await w.call('POST', '/requests/' + small.id + '/decide', { decision: 'approved' }, A)).json.status, 'approved');
  assert.equal((await w.call('POST', '/requests/' + small.id + '/decide', { decision: 'approved' }, A3)).status, 409, 'already decided');
  const po = await w.call('POST', '/requests/' + small.id + '/order', { supplier_id: sup, expected_on: '2030-01-01' }, A);
  assert.equal(po.status, 200, JSON.stringify(po.json));
  assert.equal((await w.call('POST', '/requests/' + small.id + '/order', { supplier_id: sup, expected_on: '2030-01-01' }, A)).status, 409);
  assert.equal((await w.call('POST', '/orders/' + po.json.order_id + '/receive', {}, F)).status, 403, 'finance cannot receive');
  assert.equal((await w.call('POST', '/orders/' + po.json.order_id + '/receive', {}, A)).json.units_stocked, 20);
  assert.equal((await w.call('POST', '/orders/' + po.json.order_id + '/receive', {}, A)).status, 409);
  assert.equal((await w.call('GET', '/inventory/items', null, A)).json.items[0].qty, 20, 'stocked once');
  assert.equal((await w.call('GET', '/suppliers', null, A)).json.suppliers[0].on_time_percent, 100);
  // large request: branch admin level 1 only moves it to level 2, only a super admin finishes it, requester cannot approve own
  const big = (await w.call('POST', '/requests', { title: 'Projectors', lines: [{ description: 'Projector', qty: 10, unit_cost: 800 }] }, A)).json;
  assert.equal((await w.call('POST', '/requests/' + big.id + '/decide', { decision: 'approved' }, A)).status, 403, 'own request');
  assert.equal((await w.call('POST', '/requests/' + big.id + '/decide', { decision: 'approved' }, A3)).json.status, 'pending_l2');
  assert.equal((await w.call('POST', '/requests/' + big.id + '/decide', { decision: 'approved' }, A3)).status, 403, 'needs super admin');
  assert.equal((await w.call('POST', '/requests/' + big.id + '/decide', { decision: 'approved' }, w.T)).json.status, 'approved');
  const d = (await w.call('GET', '/requests/' + big.id, null, A)).json;
  assert.deepEqual(d.approvals.map((x) => x.level), [1, 2]);
  // rejection ends it; teacher only sees own requests
  const r = (await w.call('POST', '/requests', { title: 'Sofa', lines: [{ description: 'Sofa', qty: 1, unit_cost: 50 }] }, w.t1.tok)).json;
  assert.equal((await w.call('POST', '/requests/' + r.id + '/decide', { decision: 'rejected', note: 'no budget' }, A)).json.status, 'rejected');
  assert.equal((await w.call('GET', '/requests', null, w.t1.tok)).json.requests.length, 2);
  assert.equal((await w.call('GET', '/requests/' + big.id, null, w.t1.tok)).status, 404);
  assert.equal((await w.call('POST', '/requests', { title: 'x', lines: [{ description: 'y', qty: 0, unit_cost: 1 }] }, w.t1.tok)).status, 400);
});
