'use strict';
// Only super_admin may omit a branch for staff and early warning. Grade scales always identify a branch.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

function mk() {
  const db = createSqlite();
  const app = createApp(db, { secret: 'test-secret-test-secret', setupKey: 'KEY' });
  const call = async (method, path, body, token, query) => app.handle({ method, path: '/api/v1' + path, body, query, headers: token ? { authorization: 'Bearer ' + token } : {} });
  return { call, db };
}

async function world() {
  const { call, db } = mk();
  const T = (await call('POST', '/setup', { setup_key: 'KEY', name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'RYD', branch_name: 'Riyadh' })).json.token;
  const b1 = (await call('GET', '/branches', null, T)).json.branches[0].id;
  const b2 = (await call('POST', '/branches', { code: 'JED', name: 'Jeddah' }, T)).json.id;
  const mkUser = async (role, username, branch) => (await call('POST', '/users', { name: username, username, password: 'password-1', role, branch_id: branch }, T)).json.id;
  await mkUser('teacher', 'teach1', b1);
  await mkUser('teacher', 'teach2', b2);
  await mkUser('branch_admin', 'admin1', b1);
  const login = async (u) => (await call('POST', '/login', { username: u, password: 'password-1' })).json.token;
  // one student per branch, one class per branch, so early warning has something to scan
  for (const [b, tag] of [[b1, 'a'], [b2, 'b']]) {
    const y = (await call('POST', '/years', { name: '2026-27', starts_on: '2026-09-01', ends_on: '2027-06-30', branch_id: b }, T)).json.id;
    const g = (await call('POST', '/grades', { name: 'Grade 1', branch_id: b }, T)).json.id;
    const c = (await call('POST', '/classes', { name: 'A', year_id: y, grade_id: g, capacity: 20, branch_id: b }, T)).json.id;
    const student = (await call('POST', '/students', { full_name: 'Pupil ' + tag, dob: '2016-01-01', gender: 'male', class_id: c, branch_id: b }, T)).json.id;
    for (let d = 0; d < 4; d++) {
      const day = new Date(Date.now() - d * 86400e3).toISOString().slice(0, 10);
      await db.query("INSERT INTO attendance(branch_id,class_id,student_id,day,status,marked_at) VALUES (?,?,?,?,'absent',?)", [b,c,student,day,new Date().toISOString()]);
    }
  }
  await mkUser('executive', 'exec');
  await call('PUT', '/grade-scale', { branch_id: b1, scale: [{letter:'A',min_pct:60,points:4},{letter:'F',min_pct:0,points:0}] }, T);
  return { call, T, b1, b2, login };
}


for (const route of ['/staff', '/insights/early-warning', '/grade-scale']) {
  test(route + ': owner/global/branch scope matrix', async () => {
    const w = await world();
    const executive = await w.login('exec'), branchAdmin = await w.login('admin1');
    const get = (token, branch) => w.call('GET', route, null, token, branch ? { branch_id: branch } : undefined);
    const ownerAll = await get(w.T);
    assert.equal(ownerAll.status, route === '/grade-scale' ? 400 : 200);
    const execAll = await get(executive);
    assert.equal(execAll.status, 400, 'executive must choose a branch');
    assert.match(execAll.json.error, /Choose a branch/);
    for (const token of [w.T, executive, branchAdmin]) {
      const own = await get(token, w.b1);
      assert.equal(own.status, 200, JSON.stringify(own.json));
      if (route === '/staff') assert.deepEqual(own.json.staff.map(s => s.name).sort(), ['admin1','teach1']);
      if (route === '/insights/early-warning') assert.deepEqual(own.json.students.map(s => s.full_name), ['Pupil a']);
      if (route === '/grade-scale') assert.equal(own.json.custom, true);
    }
    const branchImplicit = await get(branchAdmin);
    assert.equal(branchImplicit.status, 200, 'branch role is locked to its own branch even without a filter');
    assert.deepEqual(branchImplicit.json, (await get(branchAdmin, w.b1)).json);
    assert.equal((await get(branchAdmin, w.b2)).status, 403, 'another branch must be rejected');
    if (route === '/staff') assert.deepEqual(ownerAll.json.staff.map(s => s.name).sort(), ['admin1','teach1','teach2']);
    if (route === '/insights/early-warning') assert.deepEqual(ownerAll.json.students.map(s => s.full_name).sort(), ['Pupil a','Pupil b']);
    if (route === '/grade-scale') {
      const other = await get(w.T, w.b2);
      assert.equal(other.json.custom, false, 'default fallback belongs only to the identified branch');
      assert.notDeepEqual(other.json.scale, (await get(w.T, w.b1)).json.scale);
    }
  });
}
