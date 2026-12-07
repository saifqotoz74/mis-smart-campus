// @vitest-environment jsdom
// Mounts every route token in PAGES against a seeded in-process API and fails on any error
// thrown while rendering. A build does not catch an undefined identifier, and the app has no
// type checker, so this is the only thing that sees a screen that throws instead of drawing.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { createRequire } from 'node:module';
import { describe, it, expect, beforeAll } from 'vitest';
import { PAGES } from '../src/pages/index.jsx';
import { setSession, getSession } from '../src/lib/api.js';

const require = createRequire(import.meta.url);
const { createSqlite } = require('../../lib/db-sqlite');
const { createApp } = require('../../lib/app.js');

// --- the few browser pieces jsdom does not ship ---
if (!window.matchMedia) window.matchMedia = () => ({ matches: false, media: '', addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
if (!window.ResizeObserver) window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
if (!window.IntersectionObserver) window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
if (!Element.prototype.scrollTo) Element.prototype.scrollTo = () => {};

const notes = [];   // seed steps that did not take, printed so a gap is never silent
let app = null;
const ids = {};

async function call(method, path, body, token, query) {
  return app.handle({ method, path: '/api/v1' + path, body, query: query || {}, headers: token ? { authorization: 'Bearer ' + token } : {} });
}
async function post(path, body, token, what) {
  const r = await call('POST', path, body, token);
  if (r.status !== 200) {
    notes.push('seed: ' + what + ' -> ' + r.status + ' ' + JSON.stringify(r.json).slice(0, 120));
    return null;
  }
  return r.json;
}

async function seed() {
  app = createApp(createSqlite(), { secret: 'routes-test-secret-0123456789', setupKey: 'KEY' });
  const setup = await post('/setup', { setup_key: 'KEY', name: 'Owner', username: 'owner', password: 'owner-pass-1', branch_code: 'RYD', branch_name: 'Riyadh', city: 'Riyadh' }, null, 'setup');
  if (!setup) throw new Error('setup failed: ' + notes.join(' | '));
  const T = setup.token;
  ids.T = T;

  const branches = (await call('GET', '/branches', null, T)).json.branches;
  ids.b1 = branches[0].id;
  const b2 = await post('/branches', { code: 'JED', name: 'Jeddah', city: 'Jeddah' }, T, 'branch');
  ids.b2 = b2 && b2.id;

  // A year with terms: the Academics screen formats each year's range.
  const year = await post('/years', { name: '2026-27', starts_on: '2026-09-01', ends_on: '2027-06-30', branch_id: ids.b1 }, T, 'year');
  ids.year = year && year.id;
  if (ids.year) {
    await post('/years/' + ids.year + '/terms', { name: 'Term 1', starts_on: '2026-09-01', ends_on: '2026-12-31' }, T, 'term');
    await post('/years/' + ids.year + '/current', {}, T, 'year current');
  }

  const grade = await post('/grades', { name: 'Grade 4', branch_id: ids.b1 }, T, 'grade');
  ids.grade = grade && grade.id;
  const subject = await post('/subjects', { code: 'MATH', name: 'Mathematics', branch_id: ids.b1 }, T, 'subject');
  const teacher = await post('/users', { name: 'Teacher One', username: 'teach1', password: 'password-1', role: 'teacher', branch_id: ids.b1 }, T, 'teacher user');
  const cls = ids.year && ids.grade ? await post('/classes', { name: '4A', year_id: ids.year, grade_id: ids.grade, capacity: 30, branch_id: ids.b1 }, T, 'class') : null;
  ids.cls = cls && cls.id;
  if (ids.cls && subject && teacher) await call('PUT', '/classes/' + ids.cls + '/subjects/' + subject.id, { teacher_id: teacher.id }, T);

  // A few pupils, so every list that maps rows has rows to map.
  ids.students = [];
  for (const n of ['Pupil One', 'Pupil Two', 'Pupil Three']) {
    const s = await post('/students', { full_name: n, dob: '2016-01-01', gender: 'male', class_id: ids.cls, branch_id: ids.b1 }, T, 'student ' + n);
    if (s) ids.students.push(s.id);
  }
  ids.student = ids.students[0];

  const emp = await post('/employees', { full_name: 'Teacher One', job_title: 'Teacher', department: 'Primary', hired_on: '2024-09-01', base_salary: 9000, branch_id: ids.b1 }, T, 'employee');
  ids.emp = emp && emp.id;
  if (ids.emp) await post('/leave', { employee_id: ids.emp, kind: 'sick', from_on: '2026-12-01', to_on: '2026-12-03', reason: 'flu' }, T, 'leave');

  const ev = await post('/events', { title: 'Science fair', held_on: '2026-12-12', location: 'Hall', capacity: 100, branch_id: ids.b1 }, T, 'event');
  ids.event = ev && ev.id;

  // An accepted application, so the Enroll form on an application renders.
  if (ids.year && ids.grade) {
    const ap = await post('/applications', { year_id: ids.year, grade_id: ids.grade, applicant_name: 'Applicant One', dob: '2016-05-01', gender: 'male', guardian_name: 'Guardian One', guardian_phone: '01200000311', branch_id: ids.b1 }, T, 'application');
    if (ap) {
      ids.application = ap.id;
      await post('/applications/' + ap.id + '/status', { status: 'review' }, T, 'application review');
      await post('/applications/' + ap.id + '/status', { status: 'interview', interview_at: '2026-12-10T10:00', score: 88 }, T, 'application interview');
      await post('/applications/' + ap.id + '/status', { status: 'accepted' }, T, 'application accepted');
    }
  }

  // Best effort for the screens whose seed shape this test does not own.
  const plan = await post('/fee-plans', { name: 'Term 1', amount: 500, due_on: '2026-11-01', year_id: ids.year, grade_id: ids.grade, branch_id: ids.b1 }, T, 'fee plan');
  if (plan) await post('/fee-plans/' + plan.id + '/generate', { due_on: '2026-11-01' }, T, 'fee plan generate');
  if (ids.student) {
    await post('/books', { title: 'Story Book', author: 'A Writer', branch_id: ids.b1 }, T, 'library book');
    await post('/inventory/items', { name: 'Chalk', sku: 'CH-1', quantity: 10, unit: 'box', branch_id: ids.b1 }, T, 'inventory item');
    await post('/cafeteria/menu', { name: 'Juice', price: 500, category: 'drink', branch_id: ids.b1 }, T, 'cafeteria item');
  }
  await post('/transport/routes', { name: 'Route A', capacity: 20, branch_id: ids.b1 }, T, 'transport route');

  // Ids for the detail screens this seed can reach.
  const inv = await call('GET', '/invoices', null, T);
  ids.invoice = inv.json && inv.json.invoices && inv.json.invoices[0] ? inv.json.invoices[0].id : null;
  const tr = await call('GET', '/transport/routes', null, T);
  ids.route = tr.json && tr.json.routes && tr.json.routes[0] ? tr.json.routes[0].id : null;

  setSession({ token: T, user: setup.user });
}

// The app talks to fetch; route it straight into the same in-process API the node tests use.
function wireFetch() {
  global.fetch = async (url, opts = {}) => {
    const u = new URL(String(url), 'http://mis.test');
    const headers = {};
    for (const [k, v] of Object.entries(opts.headers || {})) headers[k.toLowerCase()] = v;
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    const res = await app.handle({ method: opts.method || 'GET', path: u.pathname, query: Object.fromEntries(u.searchParams.entries()), headers, body });
    const payload = res.json === undefined ? {} : res.json;
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      headers: { get: () => 'application/json' },
      json: async () => payload,
      text: async () => (typeof res.text === 'string' ? res.text : JSON.stringify(payload)),
    };
  };
}

class Boundary extends React.Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err) { this.props.onError(err); }
  render() { return this.state.failed ? null : this.props.children; }
}

async function mountRoute(parts) {
  const errors = [];
  const onWindowError = (e) => errors.push('window error: ' + (e.message || (e.error && e.error.message) || 'unknown'));
  window.addEventListener('error', onWindowError);
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const Page = PAGES[parts[0] || ''] || PAGES.__classic;
  const user = getSession().user;
  try {
    root.render(
      <Boundary onError={(e) => errors.push(String((e && e.message) || e))}>
        <Page parts={parts} query={new URLSearchParams('')} user={user} />
      </Boundary>,
    );
    // let useLoad's promises settle and the re-render happen
    for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 25));
  } catch (e) {
    errors.push(String((e && e.message) || e));
  }
  root.unmount();
  host.remove();
  window.removeEventListener('error', onWindowError);
  return errors;
}

describe('every route renders', () => {
  beforeAll(async () => {
    await seed();
    wireFetch();
  });

  it('mounts every route token in PAGES with the seeded data and throws nowhere', async () => {
    const top = Object.keys(PAGES).filter((k) => k !== '__classic');
    const targets = [{ name: 'home', parts: [] }].concat(top.map((k) => ({ name: k, parts: [k] })));

    // Detail screens need an id; without one there is nothing to mount, so the skip is named.
    const detail = [
      ['student/:id', ['student', ids.student]],
      ['students/new', ['students', 'new']],
      ['students/:id/edit', ids.student ? ['students', ids.student, 'edit'] : null],
      ['fees/:id', ids.invoice ? ['fees', ids.invoice] : null],
      ['grades/:id', null],
      ['lms/:id', null],
      ['lms/quiz/:id', null],
      ['myexams/:id', null],
      ['events/:id', ids.event ? ['events', ids.event] : null],
      ['transport/:id', ids.route ? ['transport', ids.route] : null],
      ['chat/:id', null],
      ['admissions/:id', ids.application ? ['admissions', ids.application] : null],
      ['hr/emp/:id', ids.emp ? ['hr', 'emp', ids.emp] : null],
    ];
    for (const [name, parts] of detail) {
      if (!parts || parts.some((p) => p === undefined || p === null)) { targets.push({ name, skip: true }); continue; }
      targets.push({ name, parts });
    }

    const failures = [];
    const skips = [];
    for (const t of targets) {
      if (t.skip) { skips.push(t.name); continue; }
      const errors = await mountRoute(t.parts);
      if (errors.length) failures.push(t.name + ' -> ' + errors[0]);
    }
    console.log('routes mounted: ' + (targets.length - skips.length) + ' of ' + targets.length);
    console.log('skipped (no fixture for it): ' + (skips.join(', ') || 'none'));
    for (const n of notes) console.log(n);
    for (const f of failures) console.log('THREW ' + f);
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60000);
});
