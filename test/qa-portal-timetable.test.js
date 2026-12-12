'use strict';
// The two things a family opens the app for are the week and the marks. /my/timetable answered 403
// to both family roles, and the portal payload carried no class id, so no screen could ask for the
// class timetable either.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world } = require('./qa-helper');

async function withSlot(w, s1) {
  const room = (await w.call('POST', '/rooms', { name: 'R1', branch_id: w.b }, w.A)).json.id;
  const r = await w.call('PUT', '/classes/' + w.cls + '/timetable', { weekday: 1, period: 1, subject_id: w.subject, room_id: room }, w.A);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return s1;
}

test('a student gets their own week', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  await w.call('POST', '/students/' + s1 + '/login', { username: 'student1', password: 'password-1' }, w.A);
  const S = (await w.call('POST', '/login', { username: 'student1', password: 'password-1' })).json.token;
  await withSlot(w, s1);
  const r = await w.call('GET', '/my/timetable', null, S);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.children.length, 1);
  assert.equal(r.json.children[0].slots.length, 1);
  assert.equal(r.json.children[0].slots[0].subject_name, 'Science');
});

test('a parent gets the week of the child, and only their own child', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  await w.student('منى فتحي');
  await w.call('POST', '/students/' + s1 + '/guardians', { full_name: 'والد', phone: '0100', username: 'parent1', password: 'password-1' }, w.A);
  const P = (await w.call('POST', '/login', { username: 'parent1', password: 'password-1' })).json.token;
  await withSlot(w, s1);
  const r = await w.call('GET', '/my/timetable', null, P);
  assert.equal(r.status, 200);
  assert.equal(r.json.children.length, 1);
  assert.equal(r.json.children[0].id, s1);
  assert.equal(r.json.children[0].slots.length, 1);
});

test('a teacher still gets the lessons they teach, and finance is still refused', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  await withSlot(w, s1);
  const t = await w.call('GET', '/my/timetable', null, w.TE);
  assert.equal(t.status, 200);
  assert.equal(t.json.slots.length, 1);
  const f = await w.call('GET', '/my/timetable', null, w.F);
  assert.equal(f.status, 403);
});

test('the portal tells a screen which class the child is in', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  await w.call('POST', '/students/' + s1 + '/guardians', { full_name: 'والد', phone: '0100', username: 'parent1', password: 'password-1' }, w.A);
  const P = (await w.call('POST', '/login', { username: 'parent1', password: 'password-1' })).json.token;
  const kids = (await w.call('GET', '/portal', null, P)).json.children;
  assert.equal(kids[0].class_id, w.cls);
});
