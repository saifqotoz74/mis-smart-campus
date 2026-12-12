'use strict';
// Attendance belongs to the year the class belongs to. Marking a day outside that year wrote
// rows nothing reports on, and the roster for that day showed a class that did not exist yet.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, today } = require('./qa-helper');

test('attendance outside the academic year of the class is refused', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const before = await w.call('PUT', '/classes/' + w.cls + '/attendance', { day: '2026-02-10', marks: [{ student_id: s1, status: 'present' }] }, w.A);
  assert.equal(before.status, 400);
  assert.match(before.json.error, /academic year/);
  const after = await w.call('PUT', '/classes/' + w.cls + '/attendance', { day: '2027-09-10', marks: [{ student_id: s1, status: 'present' }] }, w.A);
  assert.equal(after.status, 400);
});

test('a day inside the year is still accepted', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const day = today() >= '2026-09-01' && today() <= '2027-06-30' ? today() : '2026-11-02';
  const r = await w.call('PUT', '/classes/' + w.cls + '/attendance', { day, marks: [{ student_id: s1, status: 'present' }] }, w.A);
  assert.equal(r.status, 200, JSON.stringify(r.json));
});
