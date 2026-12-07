'use strict';
// A parent opening the library page was told "Only students sit online exams", which is a
// different page. The student-only pages now say one thing.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world } = require('./qa-helper');

test('a student-only page tells a parent it is a student page', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  await w.call('POST', '/students/' + s1 + '/guardians', { full_name: 'والد', phone: '0100', username: 'parent1', password: 'password-1' }, w.A);
  const P = (await w.call('POST', '/login', { username: 'parent1', password: 'password-1' })).json.token;
  for (const p of ['/my/library', '/my/exams']) {
    const r = await w.call('GET', p, null, P);
    assert.equal(r.status, 403);
    assert.equal(r.json.error, 'This page is for students');
  }
});
