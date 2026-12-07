'use strict';
// The funnel has to account for every application: a stage the school is not shown is an application
// counted in the total and explained by nothing.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world } = require('./qa-helper');

test('the funnel stages add up to the total', async () => {
  const w = await world();
  const mk = (name, phone) => w.call('POST', '/applications', { applicant_name: name, guardian_name: 'ولي الأمر', guardian_phone: phone, dob: '2015-05-05', gender: 'male', grade_id: w.grade, year_id: w.year, branch_id: w.b }, w.A);
  const a1 = (await mk('زياد أشرف', '01001234567')).json.id;
  const a2 = (await mk('سلمى ماهر', '01001234568')).json.id;
  const a3 = (await mk('كريم فتحي', '01001234569')).json.id;
  assert.equal((await w.call('POST', '/applications/' + a2 + '/status', { status: 'review' }, w.A)).status, 200);
  assert.equal((await w.call('POST', '/applications/' + a3 + '/status', { status: 'review' }, w.A)).status, 200);
  assert.equal((await w.call('POST', '/applications/' + a3 + '/status', { status: 'accepted' }, w.A)).status, 200);
  const f = (await w.call('GET', '/admissions/funnel', null, w.A)).json;
  assert.equal(f.total, 3);
  assert.equal(f.funnel.submitted, 1, 'a submitted application has its own stage');
  assert.equal(f.funnel.review, 1);
  assert.equal(f.funnel.accepted, 1);
  const sum = Object.values(f.funnel).reduce((x, y) => x + y, 0);
  assert.equal(sum, f.total, 'the stages account for every application');
});
