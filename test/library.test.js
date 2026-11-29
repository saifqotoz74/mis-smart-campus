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
const lib = (w) => w.call('POST', '/books', { title: 'Charlotte\'s Web', author: 'E. B. White', isbn: '111', category: 'Fiction', copies: 2 }, w.A);

test('library: catalogue, barcode checkout, one open loan per copy, limits', async () => {
  const w = await setup(); w.A = await adm(w);
  const b = await lib(w); assert.equal(b.status, 200, JSON.stringify(b.json));
  const d = (await w.call('GET', '/books/' + b.json.id, null, w.A)).json;
  assert.equal(d.copies.length, 2); assert.match(d.copies[0].barcode, /-B\d+-01$/);
  const code = d.copies[0].barcode;
  assert.equal((await w.call('GET', '/books', null, w.T, { q: 'charl' })).json.books.length, 1);
  assert.equal((await w.call('POST', '/loans/checkout', { barcode: code, student_id: w.kids[0] }, w.t1.tok)).status, 403, 'teachers cannot check out');
  const c1 = await w.call('POST', '/loans/checkout', { barcode: code, student_id: w.kids[0] }, w.A);
  assert.equal(c1.status, 200, JSON.stringify(c1.json));
  assert.equal((await w.call('POST', '/loans/checkout', { barcode: code, student_id: w.kids[1] }, w.A)).status, 409, 'copy already out');
  assert.equal((await w.call('POST', '/loans/checkout', { barcode: 'NOPE', student_id: w.kids[1] }, w.A)).status, 404);
  assert.equal((await w.call('GET', '/books/' + b.json.id, null, w.A)).json.book.available, 1);
  // limit of 3 books
  for (let i = 0; i < 2; i++) { const x = await w.call('POST', '/books', { title: 'B' + i, copies: 1 }, w.A); const cc = (await w.call('GET', '/books/' + x.json.id, null, w.A)).json.copies[0].barcode; assert.equal((await w.call('POST', '/loans/checkout', { barcode: cc, student_id: w.kids[0] }, w.A)).status, 200); }
  const y = await w.call('POST', '/books', { title: 'Extra', copies: 1 }, w.A);
  assert.equal((await w.call('POST', '/loans/checkout', { barcode: (await w.call('GET', '/books/' + y.json.id, null, w.A)).json.copies[0].barcode, student_id: w.kids[0] }, w.A)).status, 409, 'max 3');
  assert.equal((await w.call('POST', '/books', { title: 'x', digital_url: 'http://bad' }, w.A)).status, 400);
});

test('library: overdue blocks, late return fines, fine must be paid, return twice refused', async () => {
  const w = await setup(); w.A = await adm(w);
  const b = await lib(w); const copies = (await w.call('GET', '/books/' + b.json.id, null, w.A)).json.copies;
  const ck = await w.call('POST', '/loans/checkout', { barcode: copies[0].barcode, student_no: (await w.call('GET', '/students/' + w.kids[0], null, w.A)).json.student.student_no }, w.A);
  assert.equal(ck.status, 200, JSON.stringify(ck.json));
  await w.db.query("UPDATE loans SET due_on = date('now','-5 days'), loaned_on = date('now','-19 days')");
  assert.equal((await w.call('GET', '/loans', null, w.T, { status: 'overdue' })).json.loans[0].overdue_days, 5);
  assert.equal((await w.call('POST', '/loans/checkout', { barcode: copies[1].barcode, student_id: w.kids[0] }, w.A)).status, 409, 'overdue blocks new loans');
  const r = await w.call('POST', '/loans/return', { barcode: copies[0].barcode }, w.A);
  assert.equal(r.json.fine_cents, 500);
  assert.equal((await w.call('POST', '/loans/return', { barcode: copies[0].barcode }, w.A)).status, 409);
  assert.equal((await w.call('POST', '/loans/checkout', { barcode: copies[1].barcode, student_id: w.kids[0] }, w.A)).status, 409, 'unpaid fine blocks');
  const loan = (await w.call('GET', '/loans', null, w.T, { status: 'fines' })).json.loans[0];
  assert.equal((await w.call('POST', '/loans/' + loan.id + '/fine-paid', {}, w.A)).status, 200);
  assert.equal((await w.call('POST', '/loans/' + loan.id + '/fine-paid', {}, w.A)).status, 409);
  assert.equal((await w.call('POST', '/loans/checkout', { barcode: copies[1].barcode, student_id: w.kids[0] }, w.A)).status, 200);
  assert.equal((await w.call('GET', '/export/loans', null, w.A)).status, 200);
});

test('library: reservations queue, student self service, branch isolation', async () => {
  const w = await setup(); w.A = await adm(w);
  const b = await w.call('POST', '/books', { title: 'One copy', copies: 1 }, w.A);
  const code = (await w.call('GET', '/books/' + b.json.id, null, w.A)).json.copies[0].barcode;
  assert.equal((await w.call('POST', '/books/' + b.json.id + '/reserve', { student_id: w.kids[1] }, w.A)).status, 409, 'available now');
  await w.call('POST', '/loans/checkout', { barcode: code, student_id: w.kids[0] }, w.A);
  await w.call('POST', '/students/' + w.kids[1] + '/login', { username: 'bana', password: 'password-1' }, w.T);
  const bana = (await w.call('POST', '/login', { username: 'bana', password: 'password-1' })).json.token;
  assert.equal((await w.call('POST', '/my/reserve', { book_id: b.json.id }, bana)).status, 200);
  assert.equal((await w.call('POST', '/my/reserve', { book_id: b.json.id }, bana)).status, 409, 'once');
  const rt = await w.call('POST', '/loans/return', { barcode: code }, w.A);
  assert.equal(rt.json.reservation_ready, true);
  assert.equal((await w.call('GET', '/my/library', null, bana)).json.reservations[0].status, 'ready');
  // another branch cannot see or touch it
  const b2 = (await w.call('POST', '/branches', { code: 'JED', name: 'Jeddah' }, w.T)).json.id;
  await w.call('POST', '/users', { name: 'admb', username: 'admb', password: 'password-1', role: 'branch_admin', branch_id: b2 }, w.T);
  const a2 = (await w.call('POST', '/login', { username: 'admb', password: 'password-1' })).json.token;
  const gb = await w.call('GET', '/books', null, a2); assert.equal(gb.status, 200, JSON.stringify(gb.json)); assert.equal(gb.json.books.length, 0);
  assert.equal((await w.call('GET', '/books/' + b.json.id, null, a2)).status, 404);
  assert.equal((await w.call('POST', '/loans/checkout', { barcode: code, student_id: w.kids[0] }, a2)).status, 404);
});
