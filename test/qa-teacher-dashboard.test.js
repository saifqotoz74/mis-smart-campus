'use strict';
// A teacher's home said there was no attendance today while every student in their class was marked.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world, today } = require('./qa-helper');

test('a teacher dashboard counts the attendance of their own classes', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const s2 = await w.student('منى فؤاد');
  const r = await w.call('PUT', '/classes/' + w.cls + '/attendance', { day: today(), marks: [{ student_id: s1, status: 'present' }, { student_id: s2, status: 'absent' }] }, w.TE);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const d = (await w.call('GET', '/dashboard', null, w.TE)).json;
  assert.equal(d.students, 2, 'the denominator is the students their classes expect');
  assert.equal(d.attendance_today.present, 1);
  assert.equal(d.attendance_today.absent, 1);
  assert.equal(d.my_classes[0].marked_today, 2);
});
