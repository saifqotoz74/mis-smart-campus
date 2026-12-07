'use strict';
// A nurse sending a child back to class needs to know which class, and a visit list is read by time.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world } = require('./qa-helper');

test('a clinic visit carries the class and grade next to the student', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const r = await w.call('POST', '/clinic/visits', { student_id: s1, complaint: 'صداع', action: 'راحة', medication: 'باراسيتامول', dose: '5 مل', outcome: 'returned_to_class' }, w.A);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const v = (await w.call('GET', '/clinic/visits', null, w.A)).json.visits[0];
  assert.equal(v.class_name, 'A');
  assert.equal(v.grade_name, 'Grade 5');
  assert.ok(v.ts, 'the visit carries its time');
});
