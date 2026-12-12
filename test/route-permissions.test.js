'use strict';
// Every page a role can reach must open for that role.
//
// The menu, the list-page mapping and the gate itself are read out of public/app.js and run here,
// so this fails when a role is linked to a page the gate then refuses. That is how the parent and
// student report card broke: the portal links to it, but the gate only knew grades:read.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const APP = fs.readFileSync(path.join(__dirname, '..', 'lib', 'app.js'), 'utf8');
const CLIENT = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const PERMS = eval('(' + APP.match(/const PERMS = (\{[\s\S]*?\n\});/)[1] + ')');
const ROLES = Object.keys(PERMS);

function grab(re, what) {
  const m = CLIENT.match(re);
  assert.ok(m, 'could not read ' + what + ' out of public/app.js');
  return m[0];
}

const GATE_SRC = [
  grab(/const isGlobal = [^\n]+/, 'isGlobal'),
  grab(/const role = [^\n]+/, 'role'),
  grab(/const has = [^\n]+/, 'has'),
  grab(/const can = [^\n]+/, 'can'),
  grab(/const canAny = [^\n]+/, 'canAny'),
  grab(/const NAV = \[[\s\S]*?\n  \];/, 'NAV'),
  grab(/const PARENT_PAGE = [^\n]+/, 'PARENT_PAGE'),
  grab(/const PAGE_EXTRA = [^\n]+/, 'PAGE_EXTRA'),
  grab(/const pageAllowed = \(page, key\) => \{[\s\S]*?\n  \};/, 'pageAllowed')
].join('\n');

function gateFor(role, perms) {
  const ctx = { session: { user: { role } }, perms: perms || PERMS[role], JSON };
  return vm.runInNewContext(GATE_SRC + '\n({ NAV, PARENT_PAGE, PAGE_EXTRA, pageAllowed })', ctx);
}

// Router handlers, straight out of the render function.
const MAP_BLOCK = grab(/const map = \{[\s\S]*?\};/, 'the router map');
// A handler is either `key: () => ...` or a bare `key` that names a page function.
const hasHandler = (key) => new RegExp('(^|[{,])\\s*(?:\'' + key + '\'|' + key + ')\\s*[:,}]').test(MAP_BLOCK);

// Links that belong to the signed-out screens, not to the app shell.
const SIGNED_OUT = new Set(['apply', 'driver']);
const HREFS = new Set([...CLIENT.matchAll(/'#\/([A-Za-z0-9_]*)/g)].map((m) => m[1]).filter((h) => !SIGNED_OUT.has(h)));

const sample = gateFor('super_admin');

test('the gate was read out of the client, not copied here', () => {
  assert.equal(sample.NAV.length > 25, true, 'the menu was parsed');
  assert.equal(sample.PARENT_PAGE.report, 'grades', 'the report card belongs to the grades entry');
  assert.deepEqual(Object.keys(sample.PAGE_EXTRA), ['report'], 'the report card names its own permissions');
  assert.equal(sample.PAGE_EXTRA.report.includes('portal'), true, 'the family portal opens the report card');
  assert.equal(hasHandler('admissions') && hasHandler('portal') && hasHandler('students'), true, 'the router handlers were parsed');
});

for (const role of ROLES) {
  const g = gateFor(role);

  test(role + ': every page the menu shows opens', () => {
    const shown = g.NAV.filter((n) => g.pageAllowed(n[0], n[0])).map((n) => n[0]);
    assert.equal(shown.length > 0, true, role + ' sees an empty menu');
    for (const key of shown) assert.equal(hasHandler(key), true, role + ' is shown #/' + key + ' but the router has no handler for it');
  });

  test(role + ': every internal link points at a page the menu or the list mapping knows', () => {
    const known = new Set([...g.NAV.map((n) => n[0]), ...Object.keys(g.PARENT_PAGE)]);
    for (const href of HREFS) assert.equal(known.has(href), true, 'the app links to #/' + href + ', which is neither a menu entry nor a page reached from one');
  });

  test(role + ': the report card opens wherever it is linked from', () => {
    const portal = g.pageAllowed('portal', 'portal'), students = g.pageAllowed('students', 'students');
    if (portal) assert.equal(g.pageAllowed('report', 'grades'), true, role + ' is linked to the report card from My family but cannot open it');
    if (students) assert.equal(g.pageAllowed('report', 'grades'), true, role + ' is linked to the report card from a student page but cannot open it');
    // The same rule for the other list pages the app links to.
    if (students) assert.equal(g.pageAllowed('student', 'students'), true, role + ' is linked to a student page but cannot open it');
    if (g.pageAllowed('timetable', 'timetable')) assert.equal(g.pageAllowed('ttplan', 'timetable'), true, role + ' is linked to the timetable planner but cannot open it');
  });

  test(role + ': a page the menu does not know stays closed', () => {
    assert.equal(g.pageAllowed('nothing', 'nothing'), false, role + ' can open an unknown page');
    assert.equal(g.pageAllowed('apply', 'apply'), false, role + ' can open the signed-out application screen inside the app');
  });
}

test('the family roles open the report card, and a role with neither permission does not', () => {
  for (const role of ['parent', 'student']) {
    const g = gateFor(role);
    assert.equal(g.pageAllowed('portal', 'portal'), true, role + ' cannot open My family');
    assert.equal(g.pageAllowed('report', 'grades'), true, role + ' cannot open the report card');
  }
  for (const role of ['teacher', 'principal', 'branch_admin', 'executive', 'super_admin']) {
    assert.equal(gateFor(role).pageAllowed('report', 'grades'), true, role + ' should still open the report card');
  }
  // finance reaches it through students:read, and the report endpoint lets same-branch staff read a record.
  assert.equal(gateFor('finance').pageAllowed('report', 'grades'), true, 'finance can open a student page, so it must open the report card');
  assert.equal(gateFor('finance', ['events:read']).pageAllowed('report', 'grades'), false, 'a role with no family, student or grades permission can open the report card');
});

test('a role cannot open a page whose menu entry it does not hold', () => {
  const parent = gateFor('parent');
  for (const key of ['hr', 'fees', 'academics', 'admin', 'inventory', 'transport']) {
    assert.equal(parent.pageAllowed(key, key), false, 'a parent can open #/' + key);
  }
  const teacher = gateFor('teacher');
  for (const key of ['hr', 'admin', 'fees']) assert.equal(teacher.pageAllowed(key, key), false, 'a teacher can open #/' + key);
});
