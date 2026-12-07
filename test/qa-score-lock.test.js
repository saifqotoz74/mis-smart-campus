'use strict';
// A term that has ended is a report card the school already handed out. A direct write used to
// change it silently; now it needs the two-person grade-change approval, which leaves a name.
const test = require('node:test');
const assert = require('node:assert/strict');
const { world } = require('./qa-helper');

async function closedTerm(w) {
  const past = (await w.call('POST', '/years/' + w.year + '/terms', { name: 'Term 0', starts_on: '2026-09-01', ends_on: '2026-11-30' }, w.A)).json.id;
  const s1 = await w.student('أحمد سيد');
  const asm = (await w.call('POST', '/classes/' + w.cls + '/assessments', { subject_id: w.subject, term_id: past, title: 'Final', kind: 'final', max_score: 20, weight: 100, held_on: '2026-11-20' }, w.TE)).json.id;
  await w.db.query('INSERT INTO scores(assessment_id, student_id, score, note, entered_by, entered_at) VALUES (?,?,?,?,?,?)', [asm, s1, 12, '', w.teacher, '2026-11-20T10:00:00Z']);
  return { past, s1, asm };
}

test('a direct score write is refused once the term has ended', async () => {
  const w = await world();
  const { asm, s1 } = await closedTerm(w);
  const r = await w.call('PUT', '/assessments/' + asm + '/scores', { scores: [{ student_id: s1, score: 20 }] }, w.TE);
  assert.equal(r.status, 409);
  assert.match(r.json.error, /ended on 2026-11-30/);
  assert.match(r.json.error, /second person/);
  const a = (await w.call('GET', '/assessments/' + asm, null, w.A)).json;
  assert.equal(a.roster.find((x) => x.student_id === s1).score, 12, 'nothing moved');
});

test('the same change goes through the approval flow and names who decided it', async () => {
  const w = await world();
  const { asm, s1 } = await closedTerm(w);
  const req = await w.call('POST', '/approvals', { kind: 'grade_change', assessment_id: asm, student_id: s1, new_score: 20, reason: 'إعادة تصحيح الورقة' }, w.TE);
  assert.equal(req.status, 200, JSON.stringify(req.json));
  const self = await w.call('POST', '/approvals/' + req.json.id + '/decide', { decision: 'approved' }, w.TE);
  assert.equal(self.status, 403, 'the requester cannot approve their own change');
  const ok = await w.call('POST', '/approvals/' + req.json.id + '/decide', { decision: 'approved', note: 'موافق' }, w.A);
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  const a = (await w.call('GET', '/assessments/' + asm, null, w.A)).json;
  assert.equal(a.roster.find((x) => x.student_id === s1).score, 20);
  const audit = (await w.call('GET', '/audit', null, w.A)).json.audit;
  assert.ok(audit.some((x) => x.action === 'decide_grade_change'), 'the decision is in the audit log');
});

test('a term that has not ended still takes a direct write', async () => {
  const w = await world();
  const s1 = await w.student('أحمد سيد');
  const asm = (await w.call('POST', '/classes/' + w.cls + '/assessments', { subject_id: w.subject, term_id: w.term, title: 'Quiz', kind: 'quiz', max_score: 10, weight: 10, held_on: '2026-10-01' }, w.TE)).json.id;
  const r = await w.call('PUT', '/assessments/' + asm + '/scores', { scores: [{ student_id: s1, score: 7 }] }, w.TE);
  assert.equal(r.status, 200, JSON.stringify(r.json));
});
