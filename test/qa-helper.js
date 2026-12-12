'use strict';
// Shared world for the functional-pass tests: one branch, one current year, a class and the
// staff a school needs to run a term.
const { createSqlite } = require('../lib/db-sqlite');
const { createApp } = require('../lib/app');

const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
const today = () => new Date().toISOString().slice(0, 10);

function mk() {
  const db = createSqlite();
  const app = createApp(db, { secret: 'test-secret-test-secret', setupKey: 'KEY' });
  const call = async (method, path, body, token, query) => {
    let q = query, p = path;
    const i = path.indexOf('?');
    if (i >= 0) { p = path.slice(0, i); q = Object.fromEntries(new URLSearchParams(path.slice(i + 1))); }
    return app.handle({ method, path: '/api/v1' + p, body, query: q, headers: token ? { authorization: 'Bearer ' + token } : {} });
  };
  return { app, call, db };
}

async function world() {
  const { call, db } = mk();
  const T = (await call('POST', '/setup', { setup_key: 'KEY', name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'CAI', branch_name: 'Cairo', city: 'Cairo' })).json.token;
  const b = (await call('GET', '/branches', null, T)).json.branches[0].id;
  const mkUser = async (role, username) => (await call('POST', '/users', { name: username, username, password: 'password-1', role, branch_id: b }, T)).json.id;
  const login = async (u) => (await call('POST', '/login', { username: u, password: 'password-1' })).json.token;
  const year = (await call('POST', '/years', { name: '2026-27', starts_on: '2026-09-01', ends_on: '2027-06-30', branch_id: b }, T)).json.id;
  await call('POST', '/years/' + year + '/current', {}, T);
  const term = (await call('POST', '/years/' + year + '/terms', { name: 'Term 1', starts_on: '2026-09-01', ends_on: '2026-12-31' }, T)).json.id;
  const grade = (await call('POST', '/grades', { name: 'Grade 5', branch_id: b }, T)).json.id;
  const subject = (await call('POST', '/subjects', { code: 'SCI', name: 'Science', branch_id: b }, T)).json.id;
  const teacher = await mkUser('teacher', 'teacher1');
  await mkUser('branch_admin', 'registrar');
  await mkUser('finance', 'finance1');
  const A = await login('registrar'), TE = await login('teacher1'), F = await login('finance1');
  const cls = (await call('POST', '/classes', { year_id: year, grade_id: grade, name: 'A', capacity: 30, homeroom_id: teacher, branch_id: b }, A)).json.id;
  await call('PUT', '/classes/' + cls + '/subjects/' + subject, { teacher_id: teacher }, A);
  const student = async (name, classId = cls, extra = {}) => (await call('POST', '/students', Object.assign({ full_name: name, dob: '2015-04-04', gender: 'male', class_id: classId }, extra), A)).json.id;
  return { call, db, T, b, year, term, grade, subject, teacher, A, TE, F, cls, student };
}

module.exports = { mk, world, addDays, today };
