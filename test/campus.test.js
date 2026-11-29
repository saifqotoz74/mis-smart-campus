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


const parentFor = async (w, kid, name) => { await w.call('POST', '/students/' + kid + '/guardians', { full_name: name, phone: '050' + name.length, username: name, password: 'password-1' }, w.T); return (await w.call('POST', '/login', { username: name, password: 'password-1' })).json.token; };

test('clinic: only branch admin reads medical data, vaccine compliance, visits notify parents', async () => {
  const w = await setup(); const A = await mkuser(w, 'branch_admin', 'adm'); const kid = w.kids[0];
  const P = await parentFor(w, kid, 'parentone'), P2 = await parentFor(w, w.kids[1], 'parenttwo');
  assert.equal((await w.call('GET', '/clinic/students/' + kid, null, w.t1.tok)).status, 403, 'teacher');
  assert.equal((await w.call('GET', '/clinic/students/' + kid, null, P)).status, 403, 'parent via staff route');
  assert.equal((await w.call('PUT', '/clinic/students/' + kid + '/profile', { blood_type: 'O+', allergies: 'peanut, egg', conditions: 'asthma' }, A)).status, 200);
  const v = await w.call('POST', '/clinic/vaccines', { name: 'MMR', due_age_months: 12 }, A);
  await w.call('POST', '/clinic/vaccines', { name: 'Teen booster', due_age_months: 600 }, A);
  assert.equal((await w.call('POST', '/clinic/vaccines', { name: 'MMR', due_age_months: 12 }, A)).status, 409);
  let od = (await w.call('GET', '/clinic/overdue', null, A)).json.overdue;
  assert.equal(od.length, 3, 'three kids owe MMR, nobody owes the booster');
  assert.equal((await w.call('POST', '/clinic/students/' + kid + '/vaccinate', { vaccine_id: v.json.id, given_on: '2999-01-01' }, A)).status, 400, 'future');
  assert.equal((await w.call('POST', '/clinic/students/' + kid + '/vaccinate', { vaccine_id: v.json.id, given_on: '2017-02-01' }, A)).status, 200);
  assert.equal((await w.call('POST', '/clinic/students/' + kid + '/vaccinate', { vaccine_id: v.json.id }, A)).status, 409, 'twice');
  od = (await w.call('GET', '/clinic/overdue', null, A)).json.overdue; assert.equal(od.length, 2);
  const view = (await w.call('GET', '/clinic/students/' + kid, null, A)).json;
  assert.equal(view.profile.allergies, 'peanut, egg'); assert.equal(view.emergency_contacts.length, 1);
  assert.equal((await w.call('POST', '/clinic/visits', { student_id: kid, complaint: 'Headache', medication: 'Paracetamol', dose: '250mg', outcome: 'sent_home' }, A)).status, 200);
  assert.equal((await w.call('POST', '/clinic/visits', { student_id: kid, complaint: 'x', outcome: 'bogus' }, A)).status, 400);
  assert.equal((await w.call('GET', '/notifications', null, P)).json.notifications.filter((n) => n.kind === 'clinic').length, 1);
  assert.equal((await w.call('GET', '/notifications', null, P2)).json.notifications.filter((n) => n.kind === 'clinic').length, 0);
  const mine = (await w.call('GET', '/my/health', null, P2)).json.children;
  assert.equal(mine.length, 1); assert.equal(mine[0].student.id, w.kids[1]); assert.equal(mine[0].visits.length, 0); assert.equal(mine[0].emergency_contacts, undefined);
  const csv = await w.call('GET', '/export/clinic_visits', null, A); assert.equal(csv.status, 200);
});

test('cafeteria wallet: atomic balance, daily limit, allergy block, refund once, parent limit', async () => {
  const w = await setup(); const A = await mkuser(w, 'branch_admin', 'adm'); const kid = w.kids[0];
  const P = await parentFor(w, kid, 'parentone'), P2 = await parentFor(w, w.kids[1], 'parenttwo');
  const nut = (await w.call('POST', '/cafeteria/menu', { name: 'Peanut bar', price: 5, allergens: 'peanut' }, A)).json.id;
  const juice = (await w.call('POST', '/cafeteria/menu', { name: 'Juice', price: 3.5 }, A)).json.id;
  assert.equal((await w.call('POST', '/cafeteria/menu', { name: 'Juice', price: 3 }, A)).status, 409);
  assert.equal((await w.call('POST', '/cafeteria/menu', { name: 'Free', price: 0 }, A)).status, 400);
  assert.equal((await w.call('POST', '/cafeteria/sale', { student_id: kid, items: [{ menu_id: juice, qty: 1 }] }, A)).status, 409, 'empty wallet');
  assert.equal((await w.call('POST', '/cafeteria/topup', { student_id: kid, amount: -5 }, A)).status, 400);
  assert.equal((await w.call('POST', '/cafeteria/topup', { student_id: kid, amount: 20 }, A)).json.balance_cents, 2000);
  assert.equal((await w.call('POST', '/cafeteria/sale', { student_id: kid, items: [{ menu_id: juice, qty: 2 }] }, A)).json.balance_cents, 1300);
  await w.call('PUT', '/clinic/students/' + kid + '/profile', { allergies: 'Peanut' }, A);
  const blocked = await w.call('POST', '/cafeteria/sale', { student_id: kid, items: [{ menu_id: nut, qty: 1 }] }, A);
  assert.equal(blocked.status, 409); assert.match(blocked.json.error, /Allergy/);
  const okk = await w.call('POST', '/cafeteria/sale', { student_id: kid, items: [{ menu_id: nut, qty: 1 }], override_allergy: true }, A);
  assert.equal(okk.json.balance_cents, 800); assert.equal(okk.json.allergy_override, true);
  assert.equal((await w.call('POST', '/my/wallet/limit', { student_id: kid, daily_limit: 15 }, P)).status, 200);
  assert.equal((await w.call('POST', '/my/wallet/limit', { student_id: kid, daily_limit: 1 }, P2)).status, 404, 'not their child');
  assert.equal((await w.call('POST', '/cafeteria/sale', { student_id: kid, items: [{ menu_id: juice, qty: 1 }] }, A)).status, 409, 'spent 12, +3.5 > 15');
  const rf = await w.call('POST', '/cafeteria/refund', { tx_id: okk.json.tx_id }, A);
  assert.equal(rf.json.balance_cents, 1300);
  assert.equal((await w.call('POST', '/cafeteria/refund', { tx_id: okk.json.tx_id }, A)).status, 409, 'once');
  assert.equal((await w.call('POST', '/cafeteria/sale', { student_id: kid, items: [{ menu_id: juice, qty: 1 }] }, A)).json.balance_cents, 950);
  const mine = (await w.call('GET', '/my/wallet', null, P)).json.children[0];
  assert.equal(mine.wallet.balance_cents, 950); assert.equal(mine.wallet.daily_limit_cents, 1500);
  assert.equal((await w.call('GET', '/my/wallet', null, P2)).json.children[0].wallet.balance_cents, 0);
  const an = (await w.call('GET', '/cafeteria/analytics', null, A)).json;
  assert.equal(an.wallet_liability_cents, 950); assert.equal(an.top_items[0].name, 'Juice');
  assert.equal((await w.call('GET', '/cafeteria/menu', null, w.t1.tok)).status, 403);
  assert.equal((await w.call('POST', '/cafeteria/topup', { student_id: kid, amount: 5 }, P)).status, 403);
});

test('transport: capacity, stops, one log per kind per day, parent notice, isolation', async () => {
  const w = await setup(); const A = await mkuser(w, 'branch_admin', 'adm'); const [k1, k2, k3] = w.kids;
  const P = await parentFor(w, k1, 'parentone'), P2 = await parentFor(w, k2, 'parenttwo');
  const r = (await w.call('POST', '/transport/routes', { name: 'North', plate: 'ABC 123', driver_name: 'Omar', driver_phone: '055', capacity: 2 }, A)).json.id;
  assert.equal((await w.call('POST', '/transport/routes', { name: 'North', capacity: 2 }, A)).status, 409);
  const s1 = (await w.call('POST', '/transport/routes/' + r + '/stops', { name: 'Mall', seq: 1, pickup_time: '06:45' }, A)).json.id;
  assert.equal((await w.call('POST', '/transport/routes/' + r + '/stops', { name: 'Park', seq: 1, pickup_time: '06:50' }, A)).status, 409);
  assert.equal((await w.call('POST', '/transport/routes/' + r + '/stops', { name: 'Park', seq: 2, pickup_time: '25:00' }, A)).status, 400);
  const s2 = (await w.call('POST', '/transport/routes/' + r + '/stops', { name: 'Park', seq: 2, pickup_time: '06:55' }, A)).json.id;
  const asg = (k, s) => w.call('POST', '/transport/riders', { student_id: k, route_id: r, stop_id: s }, A);
  assert.equal((await asg(k1, s1)).status, 200); assert.equal((await asg(k2, s2)).status, 200);
  assert.equal((await asg(k3, s1)).status, 409, 'full');
  assert.equal((await asg(k1, s2)).status, 200, 'moving stop is not a new seat');
  assert.equal((await w.call('POST', '/transport/log', { student_id: k3, kind: 'boarded' }, A)).status, 409, 'no route');
  assert.equal((await w.call('POST', '/transport/log', { student_id: k1, kind: 'boarded' }, A)).status, 200);
  assert.equal((await w.call('POST', '/transport/log', { student_id: k1, kind: 'boarded' }, A)).status, 409);
  assert.equal((await w.call('POST', '/transport/log', { student_id: k1, kind: 'nope' }, A)).status, 400);
  assert.equal((await w.call('GET', '/notifications', null, P)).json.notifications.filter((n) => n.kind === 'transport').length, 1);
  assert.equal((await w.call('GET', '/notifications', null, P2)).json.notifications.filter((n) => n.kind === 'transport').length, 0);
  const d = (await w.call('GET', '/transport/routes/' + r, null, A)).json;
  assert.equal(d.riders.length, 2); assert.equal(d.riders.find((x) => x.id === k1).today, 'boarded');
  const my = (await w.call('GET', '/my/transport', null, P)).json.children[0];
  assert.equal(my.route.name, 'North'); assert.equal(my.route.stop, 'Park'); assert.equal(my.today.length, 1);
  assert.equal((await w.call('GET', '/transport/routes', null, w.t1.tok)).status, 403);
  const other = (await w.call('POST', '/branches', { code: 'JED', name: 'Jeddah' }, w.T)).json.id;
  const B = await mkuser(w, 'branch_admin', 'admjed', other);
  assert.equal((await w.call('GET', '/transport/routes/' + r, null, B)).status, 404);
  assert.equal((await w.call('POST', '/cafeteria/topup', { student_id: k1, amount: 5 }, B)).status, 404);
  assert.equal((await w.call('GET', '/clinic/students/' + k1, null, B)).status, 404);
});
