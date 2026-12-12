'use strict';
// The classic menu and its buttons are built from the same permissions the API checks.
// These tests read the two source files, so a hand-written role list cannot creep back in.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const APP = fs.readFileSync(path.join(__dirname, '..', 'lib', 'app.js'), 'utf8');
const CLIENT = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const permsSource = APP.match(/const PERMS = (\{[\s\S]*?\n\});/)[1];
const PERMS = eval('(' + permsSource + ')');
const ALL_PERMS = new Set(Object.values(PERMS).flat().filter((p) => p !== '*'));
const ROLES = Object.keys(PERMS);

const navBlock = CLIENT.match(/const NAV = \[([\s\S]*?)\n  \];/)[1];
const navEntries = [...navBlock.matchAll(/\['([^']*)', '([^']+)', \[([^\]]*)\](?:, \[([^\]]*)\])?\]/g)].map((m) => ({
  key: m[1],
  label: m[2],
  perms: [...m[3].matchAll(/'([^']+)'/g)].map((x) => x[1]),
  only: m[4] ? [...m[4].matchAll(/'([^']+)'/g)].map((x) => x[1]) : null
}));

test('every permission the menu asks for exists in the server role matrix', () => {
  assert.equal(navEntries.length > 25, true, 'the menu was parsed');
  for (const e of navEntries) {
    for (const p of e.perms) assert.equal(ALL_PERMS.has(p), true, 'unknown permission ' + p + ' on the ' + e.label + ' entry');
  }
});

test('the menu holds permissions, not role names', () => {
  for (const e of navEntries) {
    for (const p of e.perms) assert.equal(ROLES.includes(p), false, 'the ' + e.label + ' entry lists the role ' + p + ' instead of a permission');
    for (const r of e.only || []) assert.equal(ROLES.includes(r), true, 'unknown role ' + r);
  }
});

test('every permission a button checks exists in the server role matrix', () => {
  const used = [...CLIENT.matchAll(/\bcan\('([^']+)'\)/g)].map((m) => m[1]);
  assert.equal(used.length > 10, true);
  for (const p of new Set(used)) assert.equal(ALL_PERMS.has(p), true, 'unknown permission in a can() check: ' + p);
});

test('every menu page has a handler in the router', () => {
  const mapBlock = CLIENT.match(/const map = \{([\s\S]*?)\};/)[1];
  for (const e of navEntries) {
    if (e.key === '') continue;
    assert.match(mapBlock, new RegExp('(^|[\\s,{])' + e.key + '(\\s*:|\\s*,|\\s*$)'), 'the menu links to #/' + e.key + ' but the router has no handler for it');
  }
});

test('every permission a menu page asks for is one an API route actually checks', () => {
  const files = ['app.js', ...fs.readdirSync(path.join(__dirname, '..', 'lib')).filter((f) => f.endsWith('.js') && f !== 'app.js')];
  const used = new Set();
  for (const f of files) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'lib', f), 'utf8');
    for (const m of src.matchAll(/route\('(?:GET|POST|PUT|DELETE)', '[^']+', '([^']+)'/g)) used.add(m[1]);
  }
  for (const e of navEntries) for (const p of e.perms) assert.equal(used.has(p), true, 'no route checks ' + p + ', so the ' + e.label + ' entry is meaningless');
});
