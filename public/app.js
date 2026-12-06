'use strict';
(function () {
  const $app = document.getElementById('app');
  const T = (x) => (window.MIS_I18N ? window.MIS_I18N.tr(x) : x);
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v === false || v === null || v === undefined) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : (k === 'aria-label' || k === 'placeholder' || k === 'title') ? T(v) : v);
    }
    for (const kid of kids.flat(Infinity)) { if (kid === null || kid === undefined || kid === false) continue; el.append(kid.nodeType ? kid : document.createTextNode(T(String(kid)))); }
    return el;
  }
  const money = (c) => (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const todayStr = () => new Date().toLocaleDateString('en-CA');
  let session = null, branches = [], branchSel = '';
  // What the server says this person may do (GET /me). The menu and every write button follow this, not a role list.
  // Cleared on every sign-in and sign-out, so a second person in the same tab never inherits the first person's permissions.
  let perms = [];
  try { session = JSON.parse(sessionStorage.getItem('mis-session') || 'null'); } catch { session = null; }
  const save = (s) => { session = s; perms = []; if (s) sessionStorage.setItem('mis-session', JSON.stringify(s)); else sessionStorage.removeItem('mis-session'); };
  const isGlobal = () => session && ['super_admin', 'executive'].includes(session.user.role);
  const role = () => session.user.role;
  const has = (...r) => r.includes(role());
  const can = (p) => perms.includes('*') || perms.includes(p);
  const canAny = (...ps) => ps.some(can);

  async function api(method, path, body, raw) {
    const qs = (isGlobal() && branchSel && method === 'GET' && !path.includes('branch_id=')) ? (path.includes('?') ? '&' : '?') + 'branch_id=' + branchSel : '';
    if (isGlobal() && branchSel && body && typeof body === 'object' && !body.branch_id) body = Object.assign({ branch_id: Number(branchSel) }, body);
    const res = await fetch('/api/v1' + path + qs, { method, headers: Object.assign({ 'content-type': 'application/json' }, session ? { authorization: 'Bearer ' + session.token } : {}), body: body === undefined ? undefined : JSON.stringify(body) });
    if (raw && res.ok) return res;
    let j = {};
    try { j = await res.json(); } catch { /* not json */ }
    if (res.status === 401 && session) { save(null); render(); throw new Error('Session ended. Please sign in again.'); }
    if (!res.ok) throw new Error(j.error || 'Request failed (' + res.status + ')');
    return j;
  }
  // Keep a signed-in person signed in: when under 3 hours are left, swap the token for a fresh one (server caps this at 7 days from sign-in).
  let refreshing = false;
  async function refreshSession() {
    if (!session || refreshing) return;
    let exp = 0; try { exp = JSON.parse(atob(session.token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))).exp; } catch { return; }
    if (exp - Date.now() > 3 * 3600e3) return;
    refreshing = true;
    try { const r = await fetch('/api/v1/session/refresh', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + session.token }, body: '{}' }); if (r.ok) { const j = await r.json(); save({ ...session, token: j.token, user: j.user }); } } catch { /* try again later */ } finally { refreshing = false; }
  }
  setInterval(refreshSession, 10 * 60e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshSession(); });
  const toast = (msg) => { const t = h('div', { class: 'toast', role: 'status' }, msg); document.body.append(t); setTimeout(() => t.remove(), 6000); };
  function modal(title, body) { const dlg = h('dialog', {}, h('h1', {}, title), body); dlg.addEventListener('close', () => dlg.remove()); document.body.append(dlg); dlg.showModal(); return dlg; }
  const errBox = () => h('div', { class: 'err', role: 'alert', hidden: true });
  const pageError = (e) => h('div', { class: 'card' }, h('h2', {}, 'This page did not load'), h('p', { class: 'err' }, String((e && e.message) || e)), h('button', { class: 'btn alt', onclick: () => render() }, 'Try again'));
  function form(fields, onSubmit, label, extra) {
    const err = errBox(), btn = h('button', { class: 'btn', type: 'submit' }, label);
    const f = h('form', { novalidate: true, onsubmit: async (e) => { e.preventDefault(); err.hidden = true; btn.disabled = true; try { await onSubmit(Object.fromEntries(new FormData(f).entries())); } catch (x) { err.textContent = x.message; err.hidden = false; } finally { btn.disabled = false; } } }, err, fields, h('div', { class: 'row' }, btn, extra));
    return f;
  }
  const field = (label, name, o = {}) => {
    const id = 'f-' + name + Math.random().toString(36).slice(2, 6); let input;
    if (o.options) input = h('select', { id, name }, o.options.map(([v, t]) => h('option', { value: v, selected: String(o.value) === String(v) }, t)));
    else if (o.area) input = h('textarea', { id, name, maxlength: o.max }, o.value || '');
    else input = h('input', { id, name, type: o.type || 'text', value: o.value, autocomplete: o.auto || 'off', inputmode: o.mode, min: o.min, step: o.step, maxlength: o.max, required: o.required });
    return h('div', { class: 'field' }, h('label', { for: id }, label), input);
  };
  const closeBtn = (d) => h('button', { class: 'btn alt', type: 'button', onclick: () => d().close() }, 'Cancel');
  function dialogForm(title, fields, onSubmit, label) { let dlg; const f = form(fields, async (v) => { await onSubmit(v); dlg.close(); render(); }, label, closeBtn(() => dlg)); dlg = modal(title, f); }
  async function act(fn, msg) { try { const r = await fn(); if (msg) toast(typeof msg === 'function' ? msg(r) : msg); render(); } catch (e) { toast(e.message); } }
  const badge = (t, c) => h('span', { class: 'badge ' + (c || '') }, t);
  const stat = (n, label, cls) => h('div', { class: 'stat' }, h('b', { class: cls || '' }, n), h('span', {}, label));
  const ST = { submitted: '', review: '', interview: 'warn', accepted: 'ok', waitlisted: 'warn', rejected: 'bad', enrolled: 'ok', active: 'ok', paid: 'ok', overdue: 'bad', partial: 'warn', open: '' };
  const opt = (rows, label, empty) => (empty ? [['', empty]] : []).concat(rows.map((r) => [r.id, label(r)]));

  // ---------- PWA: install button, offline notice ----------
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (session !== undefined) render(); });
  window.addEventListener('appinstalled', () => { installEvt = null; render(); });
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
  function installCard() {
    if (standalone()) return h('p', { class: 'muted small' }, 'Installed on this device.');
    if (installEvt) return h('button', { class: 'btn', type: 'button', onclick: async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; render(); } }, 'Install the app');
    if (isIos()) return h('p', { class: 'muted small' }, 'To install: tap Share, then Add to Home Screen.');
    return h('p', { class: 'muted small' }, 'To install: open the browser menu and choose Install app or Add to Home screen.');
  }
  function offlineBar() { let b = document.getElementById('offline'); if (navigator.onLine) { if (b) b.remove(); return; } if (!b) { b = h('div', { id: 'offline', class: 'offline', role: 'status' }, 'You are offline. Data needs a connection.'); document.body.prepend(b); } }
  window.addEventListener('online', offlineBar); window.addEventListener('offline', offlineBar); offlineBar();
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));

  // ---------- auth ----------
  async function authScreen() {
    let needs = false, needsKey = false;
    try { const st = await api('GET', '/setup-status'); needs = st.needs_setup; needsKey = st.needs_key; } catch (e) { $app.replaceChildren(h('div', { class: 'auth' }, h('div', { class: 'err' }, e.message))); return; }
    const f = needs
      ? form([field('Your name', 'name', { required: true, auto: 'name' }), field('Username', 'username', { required: true, auto: 'username' }), field('Password (8+ characters)', 'password', { type: 'password', auto: 'new-password' }),
        field('First branch code (e.g. RYD)', 'branch_code', { required: true, max: 10 }), field('First branch name', 'branch_name', { required: true }), field('City', 'city'),
        needsKey ? field('Setup key', 'setup_key', { type: 'password', required: true }) : null], async (v) => { save(await api('POST', '/setup', v)); render(); }, 'Create owner account')
      : form([field('Username', 'username', { required: true, auto: 'username' }), field('Password', 'password', { type: 'password', auto: 'current-password' }), field('Authentication code (only if two-factor is on)', 'code', { auto: 'one-time-code', max: 8 })], async (v) => { save(await api('POST', '/login', v)); location.hash = '#/'; render(); }, 'Sign in');
    $app.replaceChildren(h('div', { class: 'auth' }, h('h1', {}, 'MIS Smart Campus'), h('p', {}, h('button', { class: 'btn sm alt', type: 'button', onclick: () => { window.MIS_I18N.set(window.MIS_I18N.lang() === 'ar' ? 'en' : 'ar'); render(); } }, window.MIS_I18N.lang() === 'ar' ? 'English' : 'العربية')), h('div', { class: 'card' }, needs ? h('p', { class: 'note' }, 'First run. This account becomes the owner (super admin) and can add branches and staff.') : null, f), needs ? null : h('p', {}, h('a', { href: '#/apply' }, 'Applying for a place? Apply here'), ' · ', h('a', { href: '#/driver' }, 'Bus driver'))));
  }

  // ---------- shell ----------
  // [key, label, permissions (any one opens the page), family-only roles].
  // Built from the same permissions the API checks, so the menu cannot offer a page the API will refuse.
  const NAV = [
    ['', 'Home', ['attendance:read', 'finance:read']],
    ['portal', 'My family', ['portal'], ['parent', 'student']],
    ['bi', 'Dashboards', ['bi:executive', 'bi:branch', 'bi:teacher', 'finance:read', 'insights']],
    ['students', 'Students', ['students:read']],
    ['admissions', 'Admissions', ['admissions:read']],
    ['attendance', 'Attendance', ['attendance:read']],
    ['grades', 'Grades', ['grades:read']],
    ['library', 'Library', ['library:read']],
    ['mylib', 'Library', ['portal'], ['student']],
    ['events', 'Events', ['events:read']],
    ['smartid', 'Smart ID', ['smartid:read']],
    ['comms', 'Announcements', ['comms:read']],
    ['chat', 'Messages', ['chat']],
    ['clinic', 'Clinic', ['health:read']],
    ['cafeteria', 'Cafeteria', ['cafeteria:read']],
    ['transport', 'Transport', ['transport:read']],
    ['inventory', 'Inventory', ['inventory:read']],
    ['procure', 'Purchasing', ['procure:read', 'procure:request']],
    ['questions', 'Question bank', ['grades:read']],
    ['myexams', 'My exams', ['portal'], ['student']],
    ['lms', 'Courses', ['grades:read', 'portal']],
    ['lmsstats', 'LMS statistics', ['insights']],
    ['myhw', 'My homework', ['portal'], ['student']],
    ['homework', 'Homework', ['grades:read']],
    ['teacher', 'Teaching', ['homework:write', 'grades:read']],
    ['timetable', 'Timetable', ['timetable:read']],
    ['hr', 'Staff & pay', ['hr:read']],
    ['office', 'Office', ['students:read']],
    ['fees', 'Fees', ['finance:read']],
    ['academics', 'Academics', ['academics:read']],
    // Admin holds two jobs: managing users, and the audit log. Either permission opens it.
    ['admin', 'Admin', ['users:manage', 'audit:read']],
    ['account', 'Account', []]
  ];
  // Pages reached from a list, not from the menu, belong to the menu entry that links them.
  const PARENT_PAGE = { student: 'students', report: 'grades', ttplan: 'timetable' };
  // A page opened from a list belongs to a menu entry, and may name permissions of its own. The report card is
  // linked from My family and from a student page, so portal (family) or students:read opens it, and the API
  // still decides per student whether this person may see the record.
  const PAGE_EXTRA = { report: ['portal', 'students:read'] };
  // A page is open when the person holds one of the permissions it needs; family pages stay family pages.
  // A page the menu does not know is closed, so a new route cannot open for everyone by accident.
  const pageAllowed = (page, key) => {
    const extra = PAGE_EXTRA[page];
    if (extra && canAny(...extra)) return true;
    const n = NAV.find((x) => x[0] === key);
    if (!n) return false;
    if (n[3] && !n[3].includes(role())) return false;
    return !n[2].length || canAny(...n[2]);
  };
  function shell(active, content) {
    const u = session.user;
    const branchSelect = (id) => h('select', { id, 'aria-label': 'Branch', onchange: (e) => { branchSel = e.target.value; sessionStorage.setItem('mis-branch', branchSel); render(); } }, h('option', { value: '' }, 'All branches'), branches.map((b) => h('option', { value: b.id, selected: String(b.id) === branchSel }, b.code + ' ' + b.name)));
    const sel = isGlobal() ? branchSelect('branchpick') : null;
    const nav = h('nav', { class: 'nav', 'aria-label': 'Main' }, h('div', { class: 'brand' }, 'MIS Smart Campus'), sel,
      NAV.filter((n) => pageAllowed(n[0], n[0])).map((n) => h('a', { href: '#/' + n[0], class: active === n[0] ? 'on' : '', 'aria-current': active === n[0] ? 'page' : false }, n[1])),
      h('div', { class: 'who' }, u.name, h('br'), u.role.replace('_', ' ')));
    // On a phone the sidebar becomes a bottom bar and the picker has no room there, so global users get the same picker in a bar above the page.
    const branchBar = isGlobal() ? h('div', { class: 'branchbar' }, h('label', { for: 'branchpickm' }, 'Branch'), branchSelect('branchpickm')) : null;
    const mainEl = h('main', { id: 'main', tabindex: '-1' }, branchBar, content);
    $app.replaceChildren(h('a', { class: 'skip', href: '#', onclick: (e) => { e.preventDefault(); mainEl.focus(); } }, 'Skip to content'), h('div', { class: 'shell' }, nav, mainEl));
  }
  const needBranch = () => isGlobal() && !branchSel ? h('p', { class: 'note' }, 'Pick one branch first to add or change records.') : null;
  const kv = (rows) => h('div', {}, rows.map(([k, v]) => h('div', { class: 'item' }, h('div', { class: 'muted', style: 'width:120px' }, k), h('div', { class: 'main' }, v || '-'))));

  // ---------- pages ----------
  async function home() {
    const d = await api('GET', '/dashboard');
    const a = d.attendance_today || {};
    const c = h('div', {}, h('h1', {}, 'Today'),
      h('div', { class: 'stats' }, stat(d.students, 'Active students'), d.branches !== undefined ? stat(d.branches, 'Branches') : null,
        d.attendance_today ? stat((a.present || 0) + (a.late || 0) + ' / ' + Object.values(a).reduce((x, y) => x + y, 0), 'Present today (marked)') : null,
        d.open_applications !== undefined ? stat(d.open_applications, 'Open applications') : null,
        d.fees_outstanding_cents !== undefined ? stat(money(d.fees_outstanding_cents), 'Fees outstanding') : null,
        d.fees_overdue_cents ? stat(money(d.fees_overdue_cents), 'Overdue', 'neg') : null),
      d.my_classes ? h('div', { class: 'card' }, h('h2', {}, 'My classes'), d.my_classes.length ? d.my_classes.map((k) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, k.grade_name + ' ' + k.name), h('div', { class: 'muted small' }, k.students + ' students')), k.marked_today ? badge('Marked today', 'ok') : badge('Not marked', 'warn'), h('a', { class: 'btn sm', href: '#/attendance/' + k.id }, 'Take attendance'))) : h('p', { class: 'muted' }, 'No classes assigned to you yet.')) : null,
      d.by_branch ? h('div', { class: 'card scroll' }, h('h2', {}, 'Branches'), h('table', { class: 'tbl' }, h('tr', {}, ['Branch', 'Students', 'Present today'].map((x) => h('th', {}, x))), d.by_branch.map((b) => h('tr', {}, h('td', {}, b.code + ' ' + b.name), h('td', { class: 'num' }, b.students), h('td', { class: 'num' }, b.present_today + '/' + b.marked_today))))) : null);
    if (has('super_admin', 'executive', 'branch_admin', 'principal', 'teacher')) {
      const r = await api('GET', '/insights/attendance-risk');
      c.append(h('div', { class: 'card' }, h('h2', {}, 'Attendance watch (rule based)'), h('p', { class: 'muted small' }, r.rules),
        r.students.length ? r.students.slice(0, 8).map((s) => h('div', { class: 'item' }, h('a', { class: 't main', href: '#/student/' + s.id }, s.full_name, h('div', { class: 'muted small' }, s.class_name + ' · ' + s.absent_14d + ' absent in 14 days · ' + s.rate + '% in 30 days')))) : h('p', { class: 'muted' }, 'No students flagged.')));
    }
    return ['', c];
  }

  // ----- dashboards and insights -----
  const bar = (label, value, max, text) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('div', { class: 'row sp' }, h('span', {}, label), h('b', {}, text)),
    h('div', { style: 'height:10px;background:#e6e9ef;border-radius:5px;margin-top:6px', role: 'img', 'aria-label': label + ': ' + text }, h('div', { style: 'height:10px;border-radius:5px;background:#1d4f91;width:' + Math.max(0, Math.min(100, max ? (value / max) * 100 : 0)) + '%' }))));
  const pctText = (v) => (v === null || v === undefined ? 'no data' : v + '%');
  async function bi(sub) {
    const items = [];
    if (has('super_admin', 'executive')) items.push(['', 'Executive']);
    if (has('super_admin', 'executive', 'branch_admin', 'principal')) items.push(['principal', 'Academic']);
    if (has('teacher')) items.push(['teacher', 'My classes']);
    if (has('super_admin', 'executive', 'branch_admin', 'finance')) items.push(['finance', 'Finance']);
    if (has('super_admin', 'executive', 'branch_admin')) items.push(['hr', 'HR']);
    if (has('super_admin', 'executive', 'branch_admin', 'principal', 'teacher')) items.push(['warning', 'Early warning']);
    // A tab someone asks for but cannot open falls back to their first tab instead of a 403.
    const cur = items.some(([k]) => k === sub) ? sub : items[0][0];
    // Academic is branch-specific for global roles; Early warning aggregates only for the owner.
    const branchRequired = isGlobal() && !branchSel && (cur === 'principal' || (cur === 'warning' && !has('super_admin')));
    const branchPrompt = branchRequired ? h('p', { class: 'note' }, 'Pick one branch first to view this dashboard.') : needBranch();
    const out = h('div', {}, h('h1', {}, 'Dashboards'), branchPrompt, tabs('bi', cur === items[0][0] ? '' : cur, items));
    if (branchRequired) return ['bi', out];
    const note = (t) => h('p', { class: 'muted small' }, t);
    if (cur === '') {
      const d = await api('GET', '/bi/executive');
      out.append(h('div', { class: 'stats' }, stat(pctText(d.today.attendance_rate), 'Attendance today'), stat(money(d.today.collections_7d_cents), 'Collected, 7 days'), stat(d.today.bus_boarded_today + ' / ' + d.today.bus_riders, 'Bus boarded today')),
        h('div', { class: 'card' }, h('h2', {}, 'By branch (last 30 days)'), h('div', { class: 'scroll' }, h('table', { class: 'tbl' }, h('tr', {}, ['Branch', 'Students', 'Staff', 'Attendance', 'Billed', 'Collected'].map((x) => h('th', { scope: 'col' }, x))),
          d.by_branch.map((r) => h('tr', {}, h('td', {}, r.name), h('td', {}, r.students), h('td', {}, r.staff), h('td', {}, pctText(r.attendance_rate)), h('td', {}, money(r.billed)), h('td', {}, money(r.collected))))))),
        h('div', { class: 'card' }, h('h2', {}, 'Collections by month'), d.collections_by_month.map((m) => bar(m.month, m.cents, Math.max(...d.collections_by_month.map((x) => x.cents)), money(m.cents)))),
        h('div', { class: 'card' }, h('h2', {}, 'Forecast (simple projection)'), h('p', {}, 'Students in 12 months: ', h('b', {}, d.forecast.enrollment_next_year)), note(d.forecast.method), h('p', {}, 'Collections next month: ', h('b', {}, money(d.forecast.collections_next_month_cents))), note(d.forecast.collections_method)),
        h('p', {}, h('a', { class: 'btn alt sm', href: '#/bi/warning' }, 'Open early warning')));
    } else if (cur === 'principal') {
      const d = await api('GET', '/bi/principal');
      out.append(h('div', { class: 'card' }, h('h2', {}, 'Attendance by class (30 days)'), d.classes.length ? d.classes.map((c) => bar(c.grade_name + ' ' + c.name + ' (' + c.students + ' students)', c.attendance_rate || 0, 100, pctText(c.attendance_rate))) : h('p', { class: 'muted' }, 'No classes yet.')),
        h('div', { class: 'card' }, h('h2', {}, 'Average score by subject'), d.subjects.length ? d.subjects.map((x) => bar(x.subject + ' (' + x.scores + ' scores)', x.avg_percent, 100, x.avg_percent + '%')) : h('p', { class: 'muted' }, 'No scores yet.')),
        h('div', { class: 'card' }, h('h2', {}, 'Teacher workload (periods per week)'), d.teacher_workload.length ? d.teacher_workload.map((x) => bar(x.name + ' (' + x.classes + ' classes)', x.periods_per_week, Math.max(...d.teacher_workload.map((y) => y.periods_per_week)), String(x.periods_per_week))) : h('p', { class: 'muted' }, 'No timetable yet.')),
        note(d.discipline));
    } else if (cur === 'teacher') {
      const d = await api('GET', '/bi/teacher');
      out.append(h('div', { class: 'card' }, h('h2', {}, 'My classes'), d.classes.length ? d.classes.map((c) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, c.grade_name + ' ' + c.name), h('div', { class: 'muted small' }, 'Attendance ' + pctText(c.attendance_rate) + ' · Homework done ' + pctText(c.homework_completion))))) : h('p', { class: 'muted' }, 'No classes assigned.')),
        h('div', { class: 'card' }, h('h2', {}, 'Score distribution'), d.grade_distribution.map((x) => bar(x.band, x.students, Math.max(1, ...d.grade_distribution.map((y) => y.students)), String(x.students)))));
    } else if (cur === 'finance') {
      const d = await api('GET', '/bi/finance');
      const mx = Math.max(1, ...d.months.map((m) => Math.max(m.billed_cents, m.collected_cents)));
      out.append(h('div', { class: 'card' }, h('h2', {}, 'Billed and collected'), d.months.map((m) => h('div', {}, bar(m.month + ' billed', m.billed_cents, mx, money(m.billed_cents)), bar(m.month + ' collected', m.collected_cents, mx, money(m.collected_cents))))),
        h('div', { class: 'card' }, h('h2', {}, 'Unpaid by age'), d.aging_cents.map((a) => bar(a.bucket, a.cents, Math.max(1, ...d.aging_cents.map((x) => x.cents)), money(a.cents)))),
        h('div', { class: 'card' }, h('h2', {}, 'Cash flow'), h('div', { class: 'scroll' }, h('table', { class: 'tbl' }, h('tr', {}, ['Month', 'Collected', 'Payroll', 'Net'].map((x) => h('th', { scope: 'col' }, x))), d.months.map((m) => h('tr', {}, h('td', {}, m.month), h('td', {}, money(m.collected_cents)), h('td', {}, money(m.payroll_cents)), h('td', { class: m.net_cents < 0 ? 'neg' : '' }, money(m.net_cents))))))),
        note('Next month collections (' + d.forecast.method + '): ' + money(d.forecast.next_month_collections_cents) + '. ' + d.budget));
    } else if (cur === 'hr') {
      const d = await api('GET', '/bi/hr');
      out.append(h('div', { class: 'stats' }, stat(d.headcount, 'Active staff'), stat(d.left, 'Left'), stat(pctText(d.attrition_percent), 'Left share')),
        h('div', { class: 'card' }, h('h2', {}, 'Staff by department'), d.by_department.length ? d.by_department.map((x) => bar(x.department, x.n, Math.max(...d.by_department.map((y) => y.n)), String(x.n))) : h('p', { class: 'muted' }, 'No staff yet.')),
        h('div', { class: 'card' }, h('h2', {}, 'Approved leave this year'), d.leave_days_this_year.length ? d.leave_days_this_year.map((x) => h('div', { class: 'item' }, h('b', {}, x.kind), h('span', { class: 'muted small' }, ' ' + x.days + ' days in ' + x.n + ' requests'))) : h('p', { class: 'muted' }, 'No approved leave.')),
        h('div', { class: 'card' }, h('h2', {}, 'Net payroll by month'), d.payroll_by_month.map((m) => bar(m.month, m.net_cents, Math.max(1, ...d.payroll_by_month.map((x) => x.net_cents)), money(m.net_cents)))),
        note(d.attrition_note + ' ' + d.training));
    } else {
      const d = await api('GET', '/insights/early-warning');
      out.append(h('div', { class: 'card' }, h('h2', {}, 'Students to look at (rule based)'), note(d.rules),
        d.students.length ? d.students.slice(0, 50).map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('a', { class: 't', href: '#/student/' + x.id }, x.full_name), h('div', { class: 'muted small' }, (x.class_name || '') + ' · ' + x.reasons.join(', '))), h('span', { class: 'badge' }, x.level + ' (' + x.signals + ' signals)'))) : h('p', { class: 'muted' }, 'No students flagged.')));
    }
    return ['bi', out];
  }

  async function students() {
    const q = new URLSearchParams((location.hash.split('?')[1] || '')).get('q') || '';
    const d = await api('GET', '/students?q=' + encodeURIComponent(q));
    const add = can('students:write') ? h('button', { class: 'btn', onclick: addStudent }, 'Add student') : null;
    return ['students', h('div', {}, h('div', { class: 'row sp' }, h('h1', {}, 'Students'), h('div', { class: 'actions' }, can('students:write') ? h('button', { class: 'btn alt', onclick: customFieldsDlg }, 'Extra fields') : null, add)), needBranch(),
      h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); location.hash = '#/students?q=' + encodeURIComponent(e.target.q.value); } }, h('input', { name: 'q', value: q, placeholder: 'Search name, number or national ID', class: 'grow', 'aria-label': 'Search' }), h('button', { class: 'btn alt' }, 'Search')),
      h('div', { class: 'card' }, d.students.length ? d.students.map((s) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('a', { class: 't', href: '#/student/' + s.id }, s.full_name), h('div', { class: 'muted small' }, s.student_no + ' · ' + (s.grade_name ? s.grade_name + ' ' + s.class_name : 'no class')))))
        : h('p', { class: 'muted' }, 'No students found.')))];
  }
  async function addStudent() {
    const cls = (await api('GET', '/classes')).classes;
    dialogForm('Add student', [field('Full name', 'full_name', { required: true }), field('Date of birth', 'dob', { type: 'date', required: true }), field('Gender', 'gender', { options: [['male', 'Male'], ['female', 'Female']] }), field('National ID (optional)', 'national_id'), field('Class (optional)', 'class_id', { options: opt(cls, (c) => c.grade_name + ' ' + c.name + ' (' + c.enrolled + '/' + c.capacity + ')', 'No class yet') }), field('Medical notes', 'medical_notes', { area: true, max: 500 })],
      (v) => api('POST', '/students', v), 'Save');
  }
  async function student(id) {
    const d = await api('GET', '/students/' + id), s = d.student, w = can('students:write');
    const cls = w ? (await api('GET', '/classes?branch_id=' + s.branch_id)).classes : [];
    const myS = has('super_admin', 'branch_admin', 'finance') ? (await api('GET', '/students/' + id + '/scholarships')).scholarships : null, allS = w ? (await api('GET', '/scholarships?branch_id=' + s.branch_id)).scholarships.filter((x) => x.active) : [];
    return ['students', h('div', {}, h('a', { href: '#/students' }, 'All students'), h('div', { class: 'row sp' }, h('h1', {}, s.full_name), badge(s.status, ST[s.status])),
      h('div', { class: 'card' }, h('h2', {}, 'Profile'), kv([['Student no', s.student_no], ['Class', s.grade_name ? s.grade_name + ' ' + s.class_name : null], ['Date of birth', s.dob], ['Gender', s.gender], ['National ID', s.national_id], ['Medical notes', s.medical_notes]]),
        w ? h('div', { class: 'actions', style: 'margin-top:10px' },
          h('button', { class: 'btn sm', onclick: () => dialogForm(s.class_id ? 'Move to another class' : 'Enrol in a class', [field('Class', 'class_id', { options: opt(cls, (c) => c.grade_name + ' ' + c.name + ' (' + c.enrolled + '/' + c.capacity + ')') })], (v) => api('POST', '/students/' + id + '/enroll', v), 'Save') }, s.class_id ? 'Transfer class' : 'Enrol'),
          h('button', { class: 'btn sm alt', onclick: () => dialogForm('Change status', [field('Status', 'status', { options: [['active', 'Active'], ['graduated', 'Graduated'], ['transferred', 'Transferred out'], ['withdrawn', 'Withdrawn']], value: s.status })], (v) => api('POST', '/students/' + id + '/status', v), 'Save') }, 'Status'),
          h('button', { class: 'btn sm alt', onclick: () => dialogForm('Edit profile', [field('Full name', 'full_name', { value: s.full_name, required: true }), field('Date of birth', 'dob', { type: 'date', value: s.dob }), field('Gender', 'gender', { options: [['male', 'Male'], ['female', 'Female']], value: s.gender }), field('National ID', 'national_id', { value: s.national_id }), field('Nationality', 'nationality', { value: s.nationality }), field('Medical notes', 'medical_notes', { area: true, value: s.medical_notes })], (v) => api('PATCH', '/students/' + id, v), 'Save') }, 'Edit'),
          !s.user_id ? h('button', { class: 'btn sm alt', onclick: () => dialogForm('Student login', [field('Username', 'username', { required: true }), field('Password (8+)', 'password', { type: 'password' })], (v) => api('POST', '/students/' + id + '/login', v), 'Create login') }, 'Give login') : null) : null),
      h('div', { class: 'card' }, h('div', { class: 'row sp', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, 'Guardians'), w ? h('button', { class: 'btn sm', onclick: () => dialogForm('Add guardian', [field('Full name', 'full_name', { required: true }), field('Phone', 'phone', { required: true }), field('Email', 'email'), field('Relation', 'relation', { value: 'parent' }), field('Portal username (optional)', 'username'), field('Portal password (8+)', 'password', { type: 'password' }), field('Primary contact', 'is_primary', { options: [['', 'No'], ['1', 'Yes']] })], (v) => api('POST', '/students/' + id + '/guardians', v), 'Save') }, 'Add') : null),
        d.guardians.length ? d.guardians.map((g) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, g.full_name), h('div', { class: 'muted small' }, g.relation + ' · ' + g.phone)), g.is_primary ? badge('Primary', 'ok') : null, g.user_id ? badge('Portal') : null)) : h('p', { class: 'muted' }, 'None yet.')),
      myS ? h('div', { class: 'card' }, h('div', { class: 'row sp', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, 'Scholarships'), w && allS.length ? h('button', { class: 'btn sm', onclick: () => dialogForm('Grant scholarship', [field('Scholarship', 'scholarship_id', { options: allS.map((x) => [x.id, x.name + ' (' + (x.kind === 'percent' ? x.value + '%' : money(x.value)) + ')']) }), field('Note', 'note', { max: 200 })], (v) => api('POST', '/students/' + id + '/scholarships', { scholarship_id: Number(v.scholarship_id), note: v.note }), 'Grant') }, 'Grant') : null), myS.length ? myS.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.name), h('div', { class: 'muted small' }, x.note || '')), w ? h('button', { class: 'btn sm alt', onclick: async () => { await api('DELETE', '/students/' + id + '/scholarships/' + x.id); render(); } }, 'Remove') : null)) : h('p', { class: 'muted' }, 'None.')) : null,
      ...(await sisCards(id, s)),
      h('div', { class: 'card' }, h('h2', {}, 'Last 30 days attendance'), h('div', { class: 'stats' }, ['present', 'late', 'absent', 'excused'].map((k) => stat(d.attendance_30d[k] || 0, k)))),
      d.fees.billed !== null ? h('div', { class: 'card' }, h('h2', {}, 'Fees'), kv([['Billed', money(d.fees.billed)], ['Paid', money(d.fees.paid)], ['Balance', money(d.fees.billed - d.fees.paid)]])) : null,
      h('p', {}, h('a', { class: 'btn sm alt', href: '#/report/' + id }, 'Report card')), h('div', { class: 'card' }, h('h2', {}, 'Class history'), d.enrollments.map((e) => h('div', { class: 'item' }, h('div', { class: 'main' }, e.year_name + ' · ' + e.class_name), badge(e.status, ST[e.status])))))];
  }

  async function customFieldsDlg() {
    const d = await api('GET', '/custom-fields');
    const body = h('div', {}, d.fields.length ? d.fields.map((f) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, f.label), h('div', { class: 'muted small' }, f.kind + (f.choices.length ? ': ' + f.choices.join(', ') : '') + (f.required ? ' · required' : ''))), h('button', { class: 'btn sm alt', onclick: async () => { await api('PUT', '/custom-fields/' + f.id, { active: !f.active }); dlg.close(); render(); } }, f.active ? 'Turn off' : 'Turn on'))) : h('p', { class: 'muted' }, 'No extra fields yet.'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { dlg.close(); dialogForm('New field', [field('Label', 'label', { required: true, max: 60 }), field('Type', 'kind', { options: [['text', 'Text'], ['number', 'Number'], ['date', 'Date'], ['choice', 'Choice']] }), field('Choices (for Choice, comma separated)', 'choices', { max: 400 }), field('Required', 'required', { options: [['0', 'No'], ['1', 'Yes']] })], (v) => api('POST', '/custom-fields', { label: v.label, kind: v.kind, choices: v.choices, required: v.required === '1' }), 'Add'); } }, 'New field'), closeBtn(() => dlg)));
    let dlg = modal('Extra student fields', body);
  }
  async function sisCards(id, s) {
    const out = [], adm = can('students:write'), office = has('super_admin', 'branch_admin', 'principal', 'executive');
    const kindName = (k) => k.replace(/_/g, ' ');
    if (office) {
      const d = await api('GET', '/students/' + id + '/documents');
      const open = async (x) => { try { const r = await api('GET', '/students/' + id + '/documents/' + x.id); const bin = atob(r.data), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const url = URL.createObjectURL(new Blob([u], { type: r.mime })); window.open(url, '_blank'); } catch (e) { toast(e.message); } };
      const upload = () => {
        let dlg; const fi = h('input', { type: 'file', accept: 'application/pdf,image/jpeg,image/png', required: true, id: 'doc-file' });
        const f = form([field('Type', 'kind', { options: d.kinds.map((k) => [k, kindName(k)]) }), field('Title', 'title', { required: true, max: 120 }), h('div', { class: 'field' }, h('label', { for: 'doc-file' }, 'File (PDF, JPG or PNG, up to 700 KB)'), fi), field('Expires on (optional)', 'expires_on', { type: 'date' })], async (v) => {
          const file = fi.files[0]; if (!file) throw new Error('Choose a file');
          if (file.size > 700000) throw new Error('File is too large. The limit is 700 KB.');
          const buf = new Uint8Array(await file.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 8192));
          await api('POST', '/students/' + id + '/documents', { kind: v.kind, title: v.title, filename: file.name, mime: file.type, data: btoa(bin), expires_on: v.expires_on }); dlg.close(); render();
        }, 'Upload', closeBtn(() => dlg));
        dlg = modal('Upload document', f);
      };
      out.push(h('div', { class: 'card' }, h('div', { class: 'row sp', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, 'Documents'), adm ? h('button', { class: 'btn sm', onclick: upload }, 'Upload') : null),
        d.documents.length ? d.documents.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.title), h('div', { class: 'muted small' }, kindName(x.kind) + ' · ' + Math.ceil(x.size / 1000) + ' KB' + (x.expires_on ? ' · expires ' + x.expires_on : ''))), x.expired ? badge('expired', 'bad') : null, h('button', { class: 'btn sm alt', onclick: () => open(x) }, 'Open'), adm ? h('button', { class: 'btn sm alt', onclick: async () => { if (confirm('Delete this document?')) { await api('DELETE', '/students/' + id + '/documents/' + x.id); render(); } } }, 'Delete') : null)) : h('p', { class: 'muted' }, 'No documents yet.')));
    }
    if (office || has('teacher')) {
      const fl = (await api('GET', '/students/' + id + '/fields')).fields;
      if (fl.length) {
        const edit = () => dialogForm('Extra details', fl.map((x) => x.kind === 'choice' ? field(x.label, 'f' + x.field_id, { options: [['', '-']].concat(x.choices.map((c) => [c, c])), value: x.value }) : field(x.label, 'f' + x.field_id, { type: x.kind === 'number' ? 'number' : x.kind === 'date' ? 'date' : 'text', value: x.value, max: 300, required: !!x.required })), (v) => api('PUT', '/students/' + id + '/fields', { values: Object.fromEntries(fl.map((x) => [x.field_id, v['f' + x.field_id]])) }), 'Save');
        out.push(h('div', { class: 'card' }, h('div', { class: 'row sp', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, 'Extra details'), adm ? h('button', { class: 'btn sm', onclick: edit }, 'Edit') : null), kv(fl.map((x) => [x.label, x.value || '-']))));
      }
    }
    if (!has('finance')) {
      const b = await api('GET', '/students/' + id + '/behaviour'), canW = has('super_admin', 'branch_admin', 'teacher');
      const add = () => dialogForm('Behaviour note', [field('Type', 'kind', { options: [['praise', 'Praise'], ['concern', 'Concern'], ['incident', 'Incident']] }), field('Title', 'title', { required: true, max: 120 }), field('Details', 'details', { area: true, max: 1000 }), field('Action taken', 'action_taken', { max: 300 }), field('Points (optional, praise +, others -)', 'points', { type: 'number', min: -20 }), field('Date', 'happened_on', { type: 'date', value: new Date().toISOString().slice(0, 10) }), field('Visible to parent', 'visible', { options: [['1', 'Yes'], ['0', 'No']] })], (v) => api('POST', '/students/' + id + '/behaviour', { kind: v.kind, title: v.title, details: v.details, action_taken: v.action_taken, points: v.points === '' ? undefined : Number(v.points), happened_on: v.happened_on, visible_to_parent: v.visible === '1' }), 'Save');
      out.push(h('div', { class: 'card' }, h('div', { class: 'row sp', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, 'Behaviour'), canW ? h('button', { class: 'btn sm', onclick: add }, 'Add note') : null),
        h('div', { class: 'muted small' }, 'Points ' + b.total_points + ' · ' + b.counts.praise + ' praise · ' + b.counts.concern + ' concerns · ' + b.counts.incident + ' incidents'),
        b.notes.length ? b.notes.map((n) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, n.title), h('div', { class: 'muted small' }, n.happened_on + (n.by_name ? ' · ' + n.by_name : '') + (n.details ? ' · ' + n.details : '') + (n.action_taken ? ' · Action: ' + n.action_taken : '') + (!n.visible_to_parent ? ' · hidden from parent' : ''))), badge((n.points > 0 ? '+' : '') + n.points, n.kind === 'praise' ? 'ok' : 'bad'), adm ? h('button', { class: 'btn sm alt', onclick: async () => { await api('DELETE', '/behaviour/' + n.id); render(); } }, 'Delete') : null)) : h('p', { class: 'muted' }, 'No notes.')));
    }
    return out;
  }

  const FLOW = { submitted: ['review', 'rejected'], review: ['interview', 'accepted', 'waitlisted', 'rejected'], interview: ['accepted', 'waitlisted', 'rejected'], waitlisted: ['accepted', 'rejected'], rejected: ['review'], accepted: [], enrolled: [] };
  async function admissions() {
    const status = new URLSearchParams((location.hash.split('?')[1] || '')).get('status') || '';
    const [d, f] = await Promise.all([api('GET', '/applications' + (status ? '?status=' + status : '')), api('GET', '/admissions/funnel')]);
    const canW = can('admissions:write'), canD = can('admissions:decide');
    const c = h('div', {}, h('div', { class: 'row sp' }, h('h1', {}, 'Admissions'), canW ? h('button', { class: 'btn', onclick: addApp }, 'New application') : null), needBranch(),
      h('div', { class: 'funnel', style: 'margin-bottom:14px' }, Object.entries(f.funnel).map(([k, n]) => h('a', { class: 'fstage', href: '#/admissions?status=' + k }, h('b', {}, n), h('span', {}, k)))),
      f.conversion !== null ? h('p', { class: 'muted small' }, 'Conversion of decided applications: ' + f.conversion + '%') : null,
      status ? h('p', {}, 'Showing ' + status + '. ', h('a', { href: '#/admissions' }, 'Show all')) : null,
      h('div', { class: 'card' }, d.applications.length ? d.applications.map((a) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, a.applicant_name), h('div', { class: 'muted small' }, a.grade_name + ' · ' + a.year_name + ' · ' + a.guardian_name + ' ' + a.guardian_phone + (a.score !== null ? ' · score ' + a.score : '') + (a.interview_at ? ' · interview ' + a.interview_at.replace('T', ' ') : '')),
        h('div', { class: 'actions', style: 'margin-top:8px' }, FLOW[a.status].filter((to) => canW || (canD && ['accepted', 'rejected', 'waitlisted'].includes(to))).map((to) => h('button', { class: 'btn sm alt', onclick: () => moveApp(a, to) }, to)),
          a.status === 'accepted' && canW ? h('button', { class: 'btn sm', onclick: () => enrolApp(a) }, 'Enrol') : null)), badge(a.status, ST[a.status]))) : h('p', { class: 'muted' }, 'No applications.')));
    return ['admissions', c];
  }
  async function addApp() {
    const [y, g] = await Promise.all([api('GET', '/years'), api('GET', '/grades')]);
    dialogForm('New application', [field('Applicant name', 'applicant_name', { required: true }), field('Date of birth', 'dob', { type: 'date' }), field('Gender', 'gender', { options: [['male', 'Male'], ['female', 'Female']] }), field('Academic year', 'year_id', { options: opt(y.years, (x) => x.name) }), field('Grade', 'grade_id', { options: opt(g.grades, (x) => x.name) }), field('Guardian name', 'guardian_name', { required: true }), field('Guardian phone', 'guardian_phone', { required: true }), field('Guardian email', 'guardian_email'), field('Notes', 'notes', { area: true })], (v) => api('POST', '/applications', v), 'Save');
  }
  function moveApp(a, to) {
    const fields = [];
    if (to === 'interview') fields.push(field('Interview date and time', 'interview_at', { type: 'datetime-local' }));
    if (['interview', 'accepted', 'waitlisted', 'rejected'].includes(to)) fields.push(field('Score 0-100 (optional)', 'score', { type: 'number', min: 0 }));
    fields.push(field('Notes', 'notes', { area: true, value: a.notes }));
    dialogForm('Move to ' + to, fields, (v) => { if (v.score === '') delete v.score; return api('POST', '/applications/' + a.id + '/status', Object.assign(v, { status: to })); }, 'Confirm');
  }
  async function enrolApp(a) {
    const cls = (await api('GET', '/classes?branch_id=' + a.branch_id)).classes.filter((c) => c.grade_id === a.grade_id && c.year_id === a.year_id);
    if (!cls.length) return toast('Create a class for this grade and year first (Academics).');
    dialogForm('Enrol ' + a.applicant_name, [field('Class', 'class_id', { options: opt(cls, (c) => c.name + ' (' + c.enrolled + '/' + c.capacity + ')') })], (v) => api('POST', '/applications/' + a.id + '/enroll', v), 'Enrol');
  }

  async function attendance(classId) {
    const cls = (await api('GET', '/classes')).classes;
    const parts = (location.hash.split('?')[1] || ''), day = new URLSearchParams(parts).get('day') || todayStr();
    const picker = h('div', { class: 'row' }, h('select', { 'aria-label': 'Class', class: 'grow', onchange: (e) => { location.hash = '#/attendance/' + e.target.value + '?day=' + day; } }, h('option', { value: '' }, 'Choose a class'), cls.map((c) => h('option', { value: c.id, selected: String(c.id) === String(classId) }, c.grade_name + ' ' + c.name))),
      h('input', { type: 'date', value: day, max: todayStr(), 'aria-label': 'Day', style: 'width:auto', onchange: (e) => { location.hash = '#/attendance/' + (classId || '') + '?day=' + e.target.value; } }));
    const out = h('div', {}, h('h1', {}, 'Attendance'), picker);
    if (classId) {
      const d = await api('GET', '/classes/' + classId + '/attendance?day=' + day);
      const marks = {}; d.roster.forEach((r) => { marks[r.student_id] = r.status || 'present'; });
      const w = can('attendance:write');
      const rows = d.roster.map((r) => {
        const seg = h('div', { class: 'seg' }); const draw = () => seg.replaceChildren(...[['present', 'P', 'ok'], ['late', 'L', 'warn'], ['absent', 'A', 'bad'], ['excused', 'E', '']].map(([k, t, c]) => h('button', { type: 'button', class: 'segbtn ' + c + (marks[r.student_id] === k ? ' on' : ''), disabled: !w, 'aria-label': k, 'aria-pressed': marks[r.student_id] === k, onclick: () => { marks[r.student_id] = k; draw(); } }, t)));
        draw(); return h('div', { class: 'item' }, h('div', { class: 'main' }, h('a', { class: 't', href: '#/student/' + r.student_id }, r.full_name), h('div', { class: 'muted small' }, r.status ? 'Saved: ' + r.status : 'Not marked yet')), seg);
      });
      out.append(h('div', { class: 'card' }, rows.length ? rows : h('p', { class: 'muted' }, 'No students in this class.')),
        w && rows.length ? h('button', { class: 'btn', onclick: () => act(() => api('PUT', '/classes/' + classId + '/attendance', { day, marks: d.roster.map((r) => ({ student_id: r.student_id, status: marks[r.student_id] })) }), (r) => 'Saved ' + r.saved + (r.alerts ? ', ' + r.alerts + ' parent alert(s)' : '')) }, 'Save attendance') : null);
    }
    return ['attendance', out];
  }

  async function fees() {
    const state = new URLSearchParams((location.hash.split('?')[1] || '')).get('state') || '';
    const [sum, plans, inv] = await Promise.all([api('GET', '/finance/summary'), api('GET', '/fee-plans'), api('GET', '/invoices' + (state ? '?state=' + state : ''))]);
    const w = can('finance:write');
    return ['fees', h('div', {}, h('div', { class: 'row sp' }, h('h1', {}, 'Fees'), w ? h('button', { class: 'btn', onclick: addPlan }, 'New fee plan') : null), needBranch(),
      h('div', { class: 'stats' }, stat(money(sum.billed_cents), 'Billed'), stat(money(sum.collected_cents), 'Collected'), stat(money(sum.outstanding_cents), 'Outstanding'), stat(money(sum.overdue_cents), 'Overdue', sum.overdue_cents ? 'neg' : '')),
      h('div', { class: 'card' }, h('h2', {}, 'Fee plans'), plans.plans.length ? plans.plans.map((p) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, p.name + ' · ' + p.grade_name), h('div', { class: 'muted small' }, p.year_name + ' · ' + money(p.amount_cents) + ' · due ' + p.due_on + ' · ' + p.invoices + ' invoices')), w ? h('button', { class: 'btn sm', onclick: () => act(() => api('POST', '/fee-plans/' + p.id + '/generate', {}), (r) => r.created + ' invoice(s) created') }, 'Generate invoices') : null)) : h('p', { class: 'muted' }, 'No plans yet.')),
      can('finance:read') ? await scholarshipsCard(can('finance:write')) : null,
      h('div', { class: 'tabs' }, [['', 'All'], ['open', 'Open'], ['partial', 'Partial'], ['overdue', 'Overdue'], ['paid', 'Paid']].map(([k, t]) => h('a', { href: '#/fees' + (k ? '?state=' + k : ''), class: state === k ? 'on' : '' }, t))),
      h('div', { class: 'card' }, inv.invoices.length ? inv.invoices.map((i) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, i.student_name), h('div', { class: 'muted small' }, i.description + ' · due ' + i.due_on + ' · balance ' + money(i.balance_cents) + ' of ' + money(i.amount_cents - i.discount_cents)),
        w && i.balance_cents > 0 ? h('div', { class: 'actions', style: 'margin-top:8px' }, h('button', { class: 'btn sm', onclick: () => payDlg(i) }, 'Take payment'), h('button', { class: 'btn sm alt', onclick: () => installDlg(i) }, 'Installments'), can('finance:write') ? h('button', { class: 'btn sm alt', onclick: () => dialogForm('Discount', [field('Total discount', 'amount', { type: 'number', step: '0.01', value: i.discount_cents / 100 }), field('Reason', 'reason')], (v) => api('POST', '/invoices/' + i.id + '/discount', v), 'Save') }, 'Discount') : null) : null), badge(i.state, ST[i.state]))) : h('p', { class: 'muted' }, 'No invoices.')))];
  }
  async function installDlg(i) {
    const d = await api('GET', '/invoices/' + i.id + '/installments');
    if (d.installments.length) {
      let dlg; const body = h('div', {}, d.installments.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, 'Part ' + x.seq + ' · ' + money(x.amount_cents), h('div', { class: 'muted small' }, 'Due ' + x.due_on + ' · balance ' + money(x.balance_cents))), badge(x.state, ST[x.state] || ''))),
        h('div', { class: 'row' }, h('button', { class: 'btn alt', onclick: async () => { try { await api('DELETE', '/invoices/' + i.id + '/installments'); dlg.close(); render(); } catch (e) { toast(e.message); } } }, 'Remove plan'), closeBtn(() => dlg)));
      dlg = modal('Installments: ' + i.student_name, body); return;
    }
    dialogForm('Split into installments: ' + i.student_name, [field('Number of parts (2 to 12)', 'count', { type: 'number', min: 2, max: 12, value: 4 }), field('First due date', 'first_due', { type: 'date', value: todayStr() }), field('Days between parts', 'interval_days', { type: 'number', min: 7, max: 120, value: 30 })], (v) => api('POST', '/invoices/' + i.id + '/installments', { count: Number(v.count), first_due: v.first_due, interval_days: Number(v.interval_days) }), 'Create plan');
  }
  async function scholarshipsCard(canAdmin) {
    const d = await api('GET', '/scholarships');
    return h('div', { class: 'card' }, h('div', { class: 'row sp' }, h('h2', {}, 'Scholarships and discounts'), canAdmin ? h('button', { class: 'btn sm', onclick: () => dialogForm('New scholarship', [field('Name', 'name', { required: true, max: 60 }), field('Type', 'kind', { options: [['percent', 'Percent of the fee'], ['fixed', 'Fixed amount per invoice']] }), field('Value (percent, or amount)', 'value', { type: 'number', step: '0.01', min: '0.01', required: true })], (v) => api('POST', '/scholarships', { name: v.name, kind: v.kind, value: Number(v.value) }), 'Save') }, 'New') : null),
      d.scholarships.length ? d.scholarships.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.name), h('div', { class: 'muted small' }, (x.kind === 'percent' ? x.value + '% off' : money(x.value) + ' off') + ' · ' + x.holders + ' student(s)' + (x.active ? '' : ' · stopped'))), canAdmin && x.active ? h('button', { class: 'btn sm alt', onclick: async () => { await api('PUT', '/scholarships/' + x.id, { active: false }); render(); } }, 'Stop') : null)) : h('p', { class: 'muted' }, 'None yet. Percent discounts apply first, fixed amounts after, never above the fee. Only an administrator can grant one, on the student page.'));
  }
  function payDlg(i) { dialogForm('Take payment: ' + i.student_name, [field('Amount', 'amount', { type: 'number', step: '0.01', min: '0.01', value: i.balance_cents / 100 }), field('Method', 'method', { options: [['cash', 'Cash'], ['card', 'Card'], ['transfer', 'Bank transfer']] })], (v) => api('POST', '/invoices/' + i.id + '/payments', v), 'Save payment'); }
  async function addPlan() {
    const [y, g] = await Promise.all([api('GET', '/years'), api('GET', '/grades')]);
    dialogForm('New fee plan', [field('Name', 'name', { required: true, value: 'Term 1 tuition' }), field('Academic year', 'year_id', { options: opt(y.years, (x) => x.name) }), field('Grade', 'grade_id', { options: opt(g.grades, (x) => x.name) }), field('Amount', 'amount', { type: 'number', step: '0.01', min: '0.01' }), field('Due date', 'due_on', { type: 'date' })], (v) => api('POST', '/fee-plans', v), 'Save');
  }

  async function academics() {
    const [y, g, s, c] = await Promise.all([api('GET', '/years'), api('GET', '/grades'), api('GET', '/subjects'), api('GET', '/classes')]);
    const w = can('academics:write');
    const sec = (title, addLabel, onAdd, rows) => h('div', { class: 'card' }, h('div', { class: 'row sp', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, title), w && addLabel ? h('button', { class: 'btn sm', onclick: onAdd }, addLabel) : null), rows.length ? rows : h('p', { class: 'muted' }, 'None yet.'));
    return ['academics', h('div', {}, h('h1', {}, 'Academics'), needBranch(),
      sec('Academic years', 'Add year', () => dialogForm('Academic year', [field('Name', 'name', { value: '2026-27', required: true }), field('Starts', 'starts_on', { type: 'date' }), field('Ends', 'ends_on', { type: 'date' })], (v) => api('POST', '/years', v), 'Save'),
        y.years.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.name), h('div', { class: 'muted small' }, x.starts_on + ' to ' + x.ends_on + (x.terms.length ? ' · ' + x.terms.map((t) => t.name).join(', ') : ''))), x.current ? badge('Current', 'ok') : (w ? h('button', { class: 'btn sm alt', onclick: () => act(() => api('POST', '/years/' + x.id + '/current', {}), 'Set as current') }, 'Make current') : null), w ? h('button', { class: 'btn sm alt', onclick: () => dialogForm('Add term to ' + x.name, [field('Name', 'name', { value: 'Term 1' }), field('Starts', 'starts_on', { type: 'date' }), field('Ends', 'ends_on', { type: 'date' })], (v) => api('POST', '/years/' + x.id + '/terms', v), 'Save') }, 'Add term') : null))),
      sec('Grade levels', 'Add grade', () => dialogForm('Grade level', [field('Name', 'name', { required: true }), field('Curriculum', 'curriculum', { options: [['national', 'National'], ['ib', 'IB'], ['american', 'American'], ['british', 'British']] }), field('Order', 'ordinal', { type: 'number', value: 0 })], (v) => api('POST', '/grades', v), 'Save'), g.grades.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.name)), badge(x.curriculum)))),
      sec('Subjects', 'Add subject', () => dialogForm('Subject', [field('Code', 'code', { required: true, max: 12 }), field('Name', 'name', { required: true })], (v) => api('POST', '/subjects', v), 'Save'), s.subjects.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.name)), badge(x.code)))),
      sec('Classes', 'Add class', async () => { const [st, yy, gg] = [(await api('GET', '/staff')).staff, y.years, g.grades]; dialogForm('Class', [field('Name (e.g. A)', 'name', { required: true }), field('Academic year', 'year_id', { options: opt(yy, (x) => x.name) }), field('Grade', 'grade_id', { options: opt(gg, (x) => x.name) }), field('Capacity', 'capacity', { type: 'number', value: 25 }), field('Homeroom teacher', 'homeroom_id', { options: opt(st.filter((x) => x.role === 'teacher'), (x) => x.name, 'None') })], (v) => { if (!v.homeroom_id) delete v.homeroom_id; return api('POST', '/classes', v); }, 'Save'); },
        c.classes.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.grade_name + ' ' + x.name), h('div', { class: 'muted small' }, x.year_name + ' · ' + x.enrolled + '/' + x.capacity + (x.homeroom_name ? ' · ' + x.homeroom_name : ''))), h('a', { class: 'btn sm alt', href: '#/attendance/' + x.id }, 'Attendance')))))];
  }

  async function admin() {
    const out = h('div', {}, h('h1', {}, 'Admin'));
    if (has('super_admin', 'executive')) {
      const b = (await api('GET', '/branches')).branches;
      out.append(h('div', { class: 'card' }, h('div', { class: 'row sp', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, 'Branches'), has('super_admin') ? h('button', { class: 'btn sm', onclick: () => dialogForm('New branch', [field('Code', 'code', { required: true, max: 10 }), field('Name', 'name', { required: true }), field('City', 'city')], (v) => api('POST', '/branches', v), 'Save') }, 'Add branch') : null),
        b.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.code + ' ' + x.name), h('div', { class: 'muted small' }, x.city)), badge(x.active ? 'Active' : 'Closed', x.active ? 'ok' : 'bad')))));
    }
    if (has('super_admin', 'branch_admin')) {
      const u = (await api('GET', '/users')).users;
      const roles = has('super_admin') ? ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher', 'finance', 'parent', 'student'] : ['principal', 'teacher', 'finance', 'parent', 'student'];
      out.append(h('div', { class: 'card' }, h('div', { class: 'row sp', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, 'Users'), h('button', { class: 'btn sm', onclick: () => dialogForm('New user', [field('Name', 'name', { required: true }), field('Username', 'username', { required: true }), field('Password (8+)', 'password', { type: 'password' }), field('Role', 'role', { options: roles.map((r) => [r, r.replace('_', ' ')]) })].concat(isGlobal() ? [field('Branch (needed for branch roles)', 'branch_id', { options: [['', 'Choose a branch']].concat(branches.map((b) => [b.id, b.code + ' ' + b.name])), value: branchSel || '' })] : []), (v) => api('POST', '/users', v), 'Create') }, 'Add user')),
        needBranch(), u.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.name), h('div', { class: 'muted small' }, x.username + ' · ' + x.role.replace('_', ' ') + (x.branch_code ? ' · ' + x.branch_code : ''))),
          x.id !== session.user.id ? h('button', { class: 'btn sm alt', onclick: () => { if (x.active && !confirm('Disable ' + x.name + '? They will be signed out and cannot sign in until you enable them again.')) return; act(() => api('PATCH', '/users/' + x.id, { active: x.active ? 0 : 1 }), x.active ? 'Disabled' : 'Enabled'); } }, x.active ? 'Disable' : 'Enable') : null, has('super_admin') ? h('button', { class: 'btn sm alt', onclick: () => act(() => api('POST', '/push/test-user', { user_id: x.id }), (r) => 'Test push to ' + x.name + ': ' + r.tokens + ' device(s), ' + r.accepted + ' accepted') }, 'Test push') : null, badge(x.active ? 'Active' : 'Disabled', x.active ? 'ok' : 'bad')))));
    }
    const ex = h('div', { class: 'card' }, h('h2', {}, 'CSV export'), h('div', { class: 'actions' }, ['students', 'applications', 'attendance', 'invoices'].map((k) => h('button', { class: 'btn sm alt', onclick: () => download(k) }, k))));
    out.append(ex);
    return ['admin', out];
  }
  async function download(k) {
    try { const res = await api('GET', '/export/' + k, undefined, true); const a = h('a', { href: URL.createObjectURL(await res.blob()), download: k + '.csv' }); document.body.append(a); a.click(); a.remove(); } catch (e) { toast(e.message); }
  }
  async function auditPage() {
    const d = await api('GET', '/audit');
    return ['admin', h('div', {}, h('h1', {}, 'Audit log'), h('div', { class: 'card scroll' }, h('table', { class: 'tbl' }, h('tr', {}, ['When', 'Who', 'Action', 'Detail'].map((x) => h('th', {}, x))), d.audit.map((a) => h('tr', {}, h('td', {}, a.ts.slice(0, 16).replace('T', ' ')), h('td', {}, a.user_name || '-'), h('td', {}, a.action + ' ' + a.entity), h('td', {}, a.detail))))))];
  }

  function portalExtras(k, w, hl, tr, ev, card) {
    const out = [];
    if (card && card.card) out.push(h('h2', { style: 'margin-top:12px' }, 'Smart ID'), qrBox(card.card.code, k.full_name + ' · show this at the gate'));
    if (ev && ev.events.length) out.push(h('h2', { style: 'margin-top:12px' }, 'School events'), ev.events.map((e) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, e.title), h('div', { class: 'muted small' }, e.held_on + (e.location ? ' · ' + e.location : '')), e.registered && !e.attended ? qrBox(e.token, 'Ticket for ' + k.full_name) : null),
      e.attended ? h('button', { class: 'btn sm alt', onclick: async () => { try { certificateWindow((await api('GET', '/my/events/' + e.id + '/certificate/' + k.id)).certificate); } catch (x) { toast(x.message); } } }, 'Certificate')
        : e.registered ? h('button', { class: 'btn sm alt', onclick: () => { if (confirm('Cancel this registration? Your place may be taken by someone else.')) act(() => api('DELETE', '/my/events/' + e.id + '/register/' + k.id), 'Cancelled'); } }, 'Cancel')
        : e.status === 'open' && has('parent') ? h('button', { class: 'btn sm', onclick: () => act(() => api('POST', '/my/events/' + e.id + '/register', { student_id: k.id }), 'Registered') }, 'Register') : null)));
    if (w) out.push(h('h2', { style: 'margin-top:12px' }, 'Cafeteria wallet'), h('div', { class: 'stats' }, stat(money(w.wallet.balance_cents), 'Balance'), stat(money(w.wallet.spent_today_cents), 'Spent today'), stat(w.wallet.daily_limit_cents ? money(w.wallet.daily_limit_cents) : 'none', 'Daily limit')),
      has('parent') ? h('p', {}, h('button', { class: 'btn sm alt', onclick: () => dialogForm('Daily spending limit (0 = none)', [field('Limit', 'daily_limit', { type: 'number', step: '0.01', min: '0', value: w.wallet.daily_limit_cents / 100 })], (v) => api('POST', '/my/wallet/limit', { student_id: k.id, daily_limit: v.daily_limit }), 'Save') }, 'Set daily limit')) : null,
      w.transactions.slice(0, 5).map((t) => h('div', { class: 'item' }, h('div', { class: 'main' }, t.note, h('div', { class: 'muted small' }, t.day + ' · ' + t.kind)), h('b', { class: t.amount_cents < 0 ? 'neg' : '' }, money(t.amount_cents)))), h('p', { class: 'muted small' }, 'Online top-up is not connected. Top up at the school desk.'));
    if (tr && tr.route) out.push(h('h2', { style: 'margin-top:12px' }, 'School bus'), h('p', { class: 'muted small' }, tr.route.name + ' · stop ' + tr.route.stop + ' at ' + tr.route.pickup_time + (tr.route.driver_name ? ' · driver ' + tr.route.driver_name : '')), tr.today.length ? tr.today.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, x.kind.replace('_', ' ')), h('span', { class: 'muted small' }, x.ts.slice(11, 16) + ' UTC'))) : h('p', { class: 'muted small' }, 'Nothing logged today.'));
    if (hl) out.push(h('h2', { style: 'margin-top:12px' }, 'Health'), hl.profile.allergies ? h('p', { class: 'note' }, 'Allergies: ' + hl.profile.allergies) : null, hl.overdue ? h('p', { class: 'note' }, hl.overdue + ' vaccine(s) overdue. Please see the school clinic.') : h('p', { class: 'muted small' }, 'Vaccinations are up to date.'), hl.visits.slice(0, 3).map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, x.complaint, h('div', { class: 'muted small' }, x.ts.slice(0, 10) + ' · ' + x.outcome.replace(/_/g, ' '))))));
    return h('div', {}, out);
  }

  async function portal() {
    const d = await api('GET', '/portal');
    const [wal, hl, tr, evs, cards] = await Promise.all([api('GET', '/my/wallet'), api('GET', '/my/health'), api('GET', '/my/transport'), api('GET', '/my/events'), api('GET', '/my/card')].map((p) => p.catch(() => ({ children: [] }))));
    const by = (x, id) => (x.children.find((c) => c.student.id === id) || null);
    const beh = {}; await Promise.all(d.children.map(async (k) => { beh[k.id] = await api('GET', '/students/' + k.id + '/behaviour').catch(() => ({ notes: [], total_points: 0 })); }));
    return ['portal', h('div', {}, h('h1', {}, 'My family'), d.children.length ? d.children.map((k) => h('div', { class: 'card' }, h('h2', {}, k.full_name), h('p', { class: 'muted small' }, (k.grade_name ? k.grade_name + ' ' + k.class_name + ' · ' : '') + k.student_no),
      h('div', { class: 'stats' }, ['present', 'late', 'absent', 'excused'].map((s) => stat(k.attendance_30d[s] || 0, s + ' (30 days)')), stat(money(k.balance_cents), 'Fees due', k.balance_cents ? 'neg' : '')),
      h('h2', {}, 'Recent attendance'), k.recent_attendance.length ? k.recent_attendance.map((a) => h('div', { class: 'item' }, h('div', { class: 'main' }, a.day), badge(a.status, a.status === 'absent' ? 'bad' : a.status === 'present' ? 'ok' : 'warn'))) : h('p', { class: 'muted' }, 'Nothing yet.'),
      h('h2', { style: 'margin-top:12px' }, 'Invoices'), k.invoices.length ? k.invoices.map((i) => h('div', { class: 'item' }, h('div', { class: 'main' }, i.description, h('div', { class: 'muted small' }, 'Due ' + i.due_on + ' · balance ' + money(i.balance_cents)), (i.installments || []).map((x) => h('div', { class: 'small' }, 'Part ' + x.seq + ': ' + money(x.amount_cents) + ' due ' + x.due_on + ' · ' + x.state))), badge(i.state, ST[i.state]))) : h('p', { class: 'muted' }, 'No invoices.'),
      h('h2', { style: 'margin-top:12px' }, 'Behaviour (' + beh[k.id].total_points + ' points)'), beh[k.id].notes.length ? beh[k.id].notes.slice(0, 5).map((n) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, n.title), h('div', { class: 'muted small' }, n.happened_on + (n.action_taken ? ' · ' + n.action_taken : ''))), badge((n.points > 0 ? '+' : '') + n.points, n.points > 0 ? 'ok' : 'bad'))) : h('p', { class: 'muted' }, 'No notes.'),
      portalExtras(k, by(wal, k.id), by(hl, k.id), by(tr, k.id), by(evs, k.id), by(cards, k.id)),
      h('p', {}, h('a', { class: 'btn sm alt', href: '#/report/' + k.id }, 'Report card')), h('p', { class: 'muted small' }, 'Online payment is not connected. Pay at the school office.'))) : h('p', { class: 'note' }, 'No student is linked to your account yet. Ask the school office.'))];
  }
  async function account() {
    const n = await api('GET', '/notifications'), ss = (await api('GET', '/sessions')).sessions, mfa = await api('GET', '/mfa');
    return ['account', h('div', {}, h('h1', {}, 'Account'), h('div', { class: 'card' }, h('h2', {}, 'Notifications (' + n.unread + ' unread)'), n.notifications.length ? n.notifications.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.title), h('div', { class: 'muted small' }, x.body + ' · ' + x.created_at.slice(0, 10))), x.read_at ? null : badge('New'))) : h('p', { class: 'muted' }, 'Nothing yet.'),
      n.unread ? h('button', { class: 'btn sm alt', onclick: () => act(() => api('POST', '/notifications/read', {}), 'Marked read') }, 'Mark all read') : null),
    h('div', { class: 'card' }, h('h2', {}, 'Two-factor sign-in'), mfa.enabled
      ? h('div', {}, h('p', { class: 'muted small' }, 'On. You need a code from your authenticator app to sign in.'), form([field('Password', 'password', { type: 'password' }), field('Current code', 'code', { max: 8 })], async (v) => { await api('POST', '/mfa/disable', v); toast('Two-factor turned off'); render(); }, 'Turn off'))
      : h('div', {}, h('p', { class: 'muted small' }, 'Adds a 6 digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy).'), h('button', { class: 'btn alt', onclick: async () => { try { const r = await api('POST', '/mfa/setup', {}); dialogForm('Scan or type this key', [field('Key (type it in your app)', 'key', { value: r.secret }), field('Code from the app', 'code', { required: true, max: 8 })], (v) => api('POST', '/mfa/enable', { code: v.code }), 'Turn on'); } catch (e) { toast(e.message); } } }, 'Set up'))),
    h('div', { class: 'card' }, h('h2', {}, 'Install the app'), installCard()),
    h('div', { class: 'card' }, h('h2', {}, 'Language'), h('button', { class: 'btn sm alt', type: 'button', onclick: () => { window.MIS_I18N.set(window.MIS_I18N.lang() === 'ar' ? 'en' : 'ar'); render(); } }, window.MIS_I18N.lang() === 'ar' ? 'English' : 'العربية')),
    h('div', { class: 'card' }, h('h2', {}, 'Change password'), form([field('Current password', 'current_password', { type: 'password', auto: 'current-password' }), field('New password (8+)', 'new_password', { type: 'password', auto: 'new-password' })], async (v) => { await api('POST', '/password', v); toast('Password changed. Other devices were signed out.'); }, 'Change password')),
    h('div', { class: 'card' }, h('h2', {}, 'Signed-in devices (' + ss.length + ')'), h('button', { class: 'btn sm alt', onclick: () => act(() => api('POST', '/sessions/revoke-others', {}), 'Other devices signed out') }, 'Sign out other devices')),
    h('button', { class: 'btn danger', onclick: async () => { try { await api('POST', '/logout', {}); } catch { /* ignore */ } save(null); render(); } }, 'Sign out'))];
  }


  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const classPicker = (cls, id, base) => h('select', { 'aria-label': 'Class', onchange: (e) => { location.hash = '#/' + base + (e.target.value ? '/' + e.target.value : ''); } }, h('option', { value: '' }, 'Choose a class'), cls.map((c) => h('option', { value: c.id, selected: String(c.id) === String(id) }, c.grade_name + ' ' + c.name)));
  const canTeach = () => can('grades:write');

  async function grades(classId, assessId) {
    const cls = (await api('GET', '/classes')).classes;
    const out = h('div', {}, h('h1', {}, 'Grades and exams'), needBranch(), classPicker(cls, classId, 'grades'));
    if (assessId) {
      const d = await api('GET', '/assessments/' + assessId), a = d.assessment, vals = {};
      d.roster.forEach((r) => { vals[r.student_id] = r.score === null ? '' : r.score; });
      out.append(h('p', {}, h('a', { href: '#/grades/' + classId }, 'Back to class')), h('div', { class: 'card' }, h('h2', {}, a.title), h('p', { class: 'muted small' }, a.subject_name + ' · ' + a.kind + ' · out of ' + a.max_score + ' · weight ' + a.weight + '% · ' + a.term_name),
        d.roster.map((r) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('a', { class: 't', href: '#/student/' + r.student_id }, r.full_name)), h('input', { type: 'number', step: '0.5', min: 0, max: a.max_score, value: r.score === null ? '' : r.score, style: 'width:90px', 'aria-label': 'Score for ' + r.full_name, disabled: !canTeach(), oninput: (e) => { vals[r.student_id] = e.target.value; } }))),
        canTeach() ? h('button', { class: 'btn', onclick: () => act(() => api('PUT', '/assessments/' + assessId + '/scores', { scores: Object.entries(vals).filter(([, v]) => v !== '').map(([k, v]) => ({ student_id: Number(k), score: Number(v) })) }), (r) => 'Saved ' + r.saved + ' scores') }, 'Save scores') : null));
      out.append(await examCard(assessId, d));
    } else if (classId) {
      const [d, c] = await Promise.all([api('GET', '/classes/' + classId + '/assessments'), api('GET', '/classes/' + classId)]);
      const terms = (await api('GET', '/years')).years.flatMap((y) => y.terms.map((t) => ({ id: t.id, name: y.name + ' ' + t.name, year_id: y.id }))).filter((t) => t.year_id === c.class.year_id);
      out.append(h('div', { class: 'row sp' }, h('h2', {}, c.class.grade_name + ' ' + c.class.name), canTeach() ? h('button', { class: 'btn sm', onclick: () => dialogForm('New assessment', [field('Title', 'title', { required: true }), field('Subject', 'subject_id', { options: opt(c.subjects.map((x) => ({ id: x.subject_id, name: x.name })), (x) => x.name) }), field('Term', 'term_id', { options: opt(terms, (x) => x.name) }), field('Type', 'kind', { options: ['quiz', 'assignment', 'midterm', 'final', 'project'].map((k) => [k, k]) }), field('Max score', 'max_score', { type: 'number', value: 100 }), field('Weight % of the subject grade', 'weight', { type: 'number', value: 20 }), field('Date', 'held_on', { type: 'date', value: todayStr() })], (v) => api('POST', '/classes/' + classId + '/assessments', v), 'Save') }, 'New assessment') : null),
        h('div', { class: 'card' }, d.assessments.length ? d.assessments.map((a) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('a', { class: 't', href: '#/grades/' + classId + '/' + a.id }, a.title), h('div', { class: 'muted small' }, a.subject_name + ' · ' + a.kind + ' · ' + a.held_on + ' · ' + a.scored + ' scored')), badge(a.weight + '%'))) : h('p', { class: 'muted' }, 'No assessments yet. Assign subjects and teachers to the class in Academics first.')));
    }
    return ['grades', out];
  }
  async function homework(classId) {
    const cls = (await api('GET', '/classes')).classes;
    const out = h('div', {}, h('h1', {}, 'Homework'), needBranch(), classPicker(cls, classId, 'homework'));
    if (classId) {
      const [d, c] = await Promise.all([api('GET', '/classes/' + classId + '/homework'), api('GET', '/classes/' + classId)]);
      out.append(canTeach() ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('Set homework', [field('Title', 'title', { required: true }), field('Subject', 'subject_id', { options: opt(c.subjects.map((x) => ({ id: x.subject_id, name: x.name })), (x) => x.name) }), field('Due', 'due_on', { type: 'date', value: todayStr() }), field('Details', 'details', { area: true, max: 1000 })], (v) => api('POST', '/classes/' + classId + '/homework', v), 'Save') }, 'Set homework')) : null,
        h('div', { class: 'card' }, d.homework.length ? d.homework.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.title), h('div', { class: 'muted small' }, x.subject_name + ' · due ' + x.due_on), x.details ? h('div', { class: 'small' }, x.details) : null,
          h('a', { class: 'btn sm', style: 'margin:8px 6px 0 0', href: '#/homework/sub/' + x.id }, 'Hand-ins'), canTeach() ? h('button', { class: 'btn sm alt', style: 'margin-top:8px', onclick: () => dialogForm('Mark ' + x.title, [field('Student', 'student_id', { options: opt(c.students.map((s) => ({ id: s.id, name: s.full_name })), (s) => s.name) }), field('Status', 'status', { options: [['done', 'Done'], ['late', 'Late'], ['missing', 'Missing']] }), field('Feedback', 'feedback')], (v) => api('PUT', '/homework/' + x.id + '/status', v), 'Save') }, 'Mark a student') : null))) : h('p', { class: 'muted' }, 'No homework.')));
    }
    return ['homework', out];
  }
  async function timetable(classId) {
    const out = h('div', {}, h('h1', {}, 'Timetable'), needBranch(), can('timetable:write') ? h('p', {}, h('a', { class: 'btn alt sm', href: '#/ttplan' }, 'Rooms, cover and automatic timetable')) : null);
    if (role() === 'teacher') {
      const d = await api('GET', '/my/timetable');
      const cv = (await api('GET', '/timetable/substitutions')).substitutions;
      if (cv.length) out.append(h('div', { class: 'card' }, h('h2', {}, 'Cover today'), cv.map((s) => h('div', { class: 'item' }, h('div', { class: 'time' }, 'P' + s.period), h('div', { class: 'main' }, h('b', {}, s.subject_name + ' · ' + s.grade_name + ' ' + s.class_name), h('div', { class: 'muted small' }, s.substitute_id === session.user.id ? 'You are covering ' + s.absent_name : 'You are absent. Cover: ' + (s.substitute_name || 'not found yet')))))));
      out.append(h('div', { class: 'card' }, h('h2', {}, 'My week'), d.slots.length ? d.slots.map((x) => h('div', { class: 'item' }, h('div', { class: 'time' }, DAYS[x.weekday] + ' P' + x.period), h('div', { class: 'main' }, h('b', {}, x.subject_name), h('div', { class: 'muted small' }, x.grade_name + ' ' + x.class_name + (x.room ? ' · room ' + x.room : ''))))) : h('p', { class: 'muted' }, 'No periods yet.')));
      return ['timetable', out];
    }
    const cls = (await api('GET', '/classes')).classes;
    out.append(classPicker(cls, classId, 'timetable'));
    if (classId) {
      const [d, c] = await Promise.all([api('GET', '/classes/' + classId + '/timetable'), api('GET', '/classes/' + classId)]);
      const w = can('timetable:write');
      const rows = [1, 2, 3, 4, 5, 6, 7, 8].map((p) => h('tr', {}, h('th', {}, 'P' + p), [0, 1, 2, 3, 4].map((day) => { const x = d.slots.find((s) => s.weekday === day && s.period === p); return h('td', {}, w ? h('button', { class: 'btn sm ' + (x ? '' : 'alt'), style: 'min-width:60px', onclick: () => dialogForm(DAYS[day] + ' period ' + p, [field('Subject', 'subject_id', { options: opt(c.subjects.map((s) => ({ id: s.subject_id, name: s.name })), (s) => s.name), value: x && x.subject_id }), field('Room', 'room', { value: x ? x.room : '' }), field('Remove this period', 'clear', { options: [['', 'No'], ['1', 'Yes']] })], (v) => api('PUT', '/classes/' + classId + '/timetable', { weekday: day, period: p, subject_id: v.subject_id, room: v.room, clear: !!v.clear }), 'Save') }, x ? x.subject_name : '+') : (x ? x.subject_name : '')); })));
      out.append(h('div', { class: 'card scroll' }, h('table', { class: 'tbl' }, h('tr', {}, h('th', {}, ''), [0, 1, 2, 3, 4].map((x) => h('th', {}, DAYS[x]))), rows), c.subjects.length ? null : h('p', { class: 'muted' }, 'Assign subjects and teachers to this class first (Academics).')));
    }
    return ['timetable', out];
  }
  async function ttPlan(classId, dateArg) {
    const today = new Date().toISOString().slice(0, 10);
    const on = /^\d{4}-\d{2}-\d{2}$/.test(dateArg || '') ? dateArg : today;
    const [rooms, subs, abs, cls, teachers] = await Promise.all([api('GET', '/rooms'), api('GET', '/timetable/substitutions?date=' + on), api('GET', '/timetable/absences?from=' + on), api('GET', '/classes'), api('GET', '/users?role=teacher').catch(() => ({ users: [] }))]);
    const out = h('div', {}, h('p', {}, h('a', { href: '#/timetable' }, 'Timetable')), h('h1', {}, 'Timetable planning'), needBranch());
    const tlist = (teachers.users || []).filter((u) => u.role === 'teacher' && u.active !== 0);
    out.append(h('div', { class: 'card' }, h('h2', {}, 'Absent teachers and cover'),
      h('div', { class: 'field' }, h('label', { for: 'ttd' }, 'Date'), h('input', { id: 'ttd', type: 'date', value: on, onchange: (e) => { location.hash = '#/ttplan/date/' + e.target.value; } })),
      h('button', { class: 'btn', onclick: () => dialogForm('Teacher absent on ' + on, [field('Teacher', 'teacher_id', { options: tlist.map((u) => [u.id, u.name]) }), field('Reason', 'reason', { max: 200 })], (v) => api('POST', '/timetable/absences', { teacher_id: Number(v.teacher_id), reason: v.reason, on_date: on }), 'Record absence and assign cover') }, 'Teacher is absent'),
      subs.substitutions.length ? subs.substitutions.map((s) => h('div', { class: 'item' }, h('div', { class: 'time' }, 'P' + s.period), h('div', { class: 'main' }, h('b', {}, s.subject_name + ' · ' + s.grade_name + ' ' + s.class_name), h('div', { class: 'muted small' }, s.absent_name + ' is out. Cover: ' + (s.substitute_name || 'NOBODY FREE'))),
        h('button', { class: 'btn sm alt', onclick: async () => { const o = (await api('GET', '/timetable/substitutions/' + s.id + '/options')).options; dialogForm('Cover for period ' + s.period, [field('Teacher', 'substitute_id', { options: [['', 'Nobody'], ...o.map((x) => [x.id, x.name + (x.same_subject ? ' (teaches this subject)' : '')])], value: s.substitute_id || '' })], (v) => api('PUT', '/timetable/substitutions/' + s.id, { substitute_id: v.substitute_id ? Number(v.substitute_id) : null })); } }, 'Change'))) : h('p', { class: 'muted' }, 'No cover needed on ' + on + '.'),
      abs.absences.length ? h('p', { class: 'muted small' }, 'Absences from ' + on + ': ' + abs.absences.map((a) => a.teacher_name + ' ' + a.on_date + (a.unfilled ? ' (' + a.unfilled + ' unfilled)' : '')).join(', ')) : null));
    out.append(h('div', { class: 'card' }, h('h2', {}, 'Rooms'),
      rooms.rooms.length ? rooms.rooms.map((r) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, r.name), h('div', { class: 'muted small' }, r.kind + ' · seats ' + r.capacity + ' · used ' + r.usage_pct + '% of the week')), h('button', { class: 'btn sm alt', onclick: async () => { try { await api('DELETE', '/rooms/' + r.id); render(); } catch (e) { toast(e.message); } } }, 'Remove'))) : h('p', { class: 'muted' }, 'No rooms yet. Two classes cannot share a named room in the same period.'),
      h('button', { class: 'btn', onclick: () => dialogForm('New room', [field('Name', 'name', { required: true, max: 20 }), field('Type', 'kind', { options: [['classroom', 'Classroom'], ['lab', 'Lab'], ['hall', 'Hall'], ['gym', 'Gym'], ['other', 'Other']] }), field('Seats', 'capacity', { type: 'number', min: 1, value: 30 })], (v) => api('POST', '/rooms', { name: v.name, kind: v.kind, capacity: Number(v.capacity) })) }, 'Add room')));
    const pick = classPicker(cls.classes, classId, 'ttplan');
    out.append(h('div', { class: 'card' }, h('h2', {}, 'Periods per week and automatic timetable'), pick));
    if (classId) {
      const ld = await api('GET', '/classes/' + classId + '/load');
      const inputs = ld.subjects.map((s) => h('div', { class: 'field' }, h('label', {}, s.name + (s.teacher_name ? ' (' + s.teacher_name + ')' : ' (no teacher)')), h('input', { type: 'number', min: 0, max: 10, value: s.periods, 'data-sid': s.subject_id, inputmode: 'numeric' })));
      out.lastChild.append(inputs, h('p', { class: 'muted small' }, 'A week has 40 periods. Generate fills empty cells only, spreads each subject over the week and never puts a teacher in two classes at once.'),
        h('button', { class: 'btn', onclick: async () => { try { await api('PUT', '/classes/' + classId + '/load', { loads: [...out.querySelectorAll('input[data-sid]')].map((i) => ({ subject_id: Number(i.dataset.sid), periods: Number(i.value || 0) })) }); const r = await api('POST', '/classes/' + classId + '/timetable/generate', {}); toast('Placed ' + r.placed + ' periods.' + (r.unplaced.length ? ' Could not place: ' + r.unplaced.map((u) => u.subject + ' x' + u.missing).join(', ') : '')); render(); } catch (e) { toast(e.message); } } }, 'Save and generate'));
    }
    return ['timetable', out];
  }
  async function reportCard(id) {
    const q = new URLSearchParams((location.hash.split('?')[1] || '')).get('term');
    const d = await api('GET', '/students/' + id + '/report' + (q ? '?term_id=' + q : ''));
    if (!d.report) return ['students', h('div', {}, h('a', { href: '#/student/' + id }, 'Back'), h('p', { class: 'note' }, 'No terms set up for this student yet.'))];
    const r = d.report, st = d.student, a = r.attendance;
    const commentBlock = (kind, label) => { const c = r.comments[kind]; return h('div', { class: 'rc-comment' }, h('b', {}, label), c ? h('p', {}, c.body, h('span', { class: 'muted small' }, ' ' + (c.author || ''))) : h('p', { class: 'muted' }, 'No comment yet.'),
      r.can_comment[kind] ? h('button', { class: 'btn sm alt noprint', onclick: () => dialogForm(label, [field('Comment (empty removes it)', 'body', { area: true, max: 600, value: c ? c.body : '' })], (v) => api('PUT', '/students/' + id + '/report/comment', { term_id: d.term.id, kind, body: v.body }), 'Save') }, c ? 'Edit' : 'Write') : null); };
    const scaleBtn = has('super_admin', 'branch_admin') ? h('button', { class: 'btn sm alt noprint', onclick: async () => { if (isGlobal() && !branchSel) return toast('Pick a branch first: the grade scale is set for each branch.'); const sc = (await api('GET', '/grade-scale' + (isGlobal() && branchSel ? '?branch_id=' + branchSel : ''))).scale; dialogForm('Grade scale', [field('One row per line: letter, minimum percent, grade points', 'scale', { area: true, max: 400, value: sc.map((x) => x.letter + ', ' + x.min_pct + ', ' + x.points).join('\n') })], (v) => api('PUT', '/grade-scale', { branch_id: isGlobal() && branchSel ? Number(branchSel) : undefined, scale: v.scale.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const p = l.split(',').map((x) => x.trim()); return { letter: p[0], min_pct: Number(p[1]), points: Number(p[2]) }; }) }), 'Save scale'); } }, 'Grade scale') : null;
    return [has('parent', 'student') ? 'portal' : 'students', h('div', { class: 'rc' }, h('a', { class: 'noprint', href: has('parent', 'student') ? '#/portal' : '#/student/' + id }, 'Back'),
      h('div', { class: 'rc-head' }, h('div', { class: 'muted small' }, st.branch || ''), h('h1', {}, 'Report card'), h('div', {}, h('b', {}, st.full_name), ' · ' + (st.student_no || '') + (st.class_name ? ' · ' + st.class_name : '')), h('div', { class: 'muted small' }, d.term.name + ' (' + d.term.starts_on + ' to ' + d.term.ends_on + ')')),
      h('div', { class: 'tabs noprint' }, d.terms.map((t) => h('a', { href: '#/report/' + id + '?term=' + t.id, class: t.id === d.term.id ? 'on' : '' }, t.name))),
      h('div', { class: 'stats' }, stat(r.overall === null ? '-' : r.overall + '% ' + r.letter, 'Overall'), stat(r.gpa === null ? '-' : r.gpa.toFixed(2), 'Term GPA'), stat(r.cumulative_gpa === null ? '-' : r.cumulative_gpa.toFixed(2), 'Cumulative GPA'), stat(r.class_rank ? r.class_rank + ' of ' + r.ranked_of : '-', 'Class rank'), stat(a.rate === null ? '-' : a.rate + '%', 'Attendance')),
      h('div', { class: 'card' }, r.subjects.length ? r.subjects.map((s) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, s.subject_name), h('div', { class: 'muted small' }, s.items.map((i) => i.title + ' ' + i.score + '/' + i.max).join(' · ')), s.class_average !== null ? h('div', { class: 'muted small' }, 'Class average ' + s.class_average + '%') : null), badge(s.percent + '% ' + s.letter + ' · ' + s.points.toFixed(1), s.percent >= 60 ? 'ok' : 'bad'))) : h('p', { class: 'muted' }, 'No scores yet.')),
      h('div', { class: 'card' }, h('h2', {}, 'Attendance'), h('p', {}, a.days ? a.present + ' present, ' + a.late + ' late, ' + a.excused + ' excused, ' + a.absent + ' absent, out of ' + a.days + ' marked days.' : 'No attendance marked in this term.')),
      h('div', { class: 'card' }, h('h2', {}, 'Comments'), commentBlock('teacher', 'Class teacher'), commentBlock('principal', 'Principal')),
      h('div', { class: 'rc-sign' }, h('div', {}, 'Class teacher signature'), h('div', {}, 'Principal signature'), h('div', {}, 'Parent signature')),
      h('p', { class: 'muted small' }, 'Grades: ' + r.scale + '. Subject grade is the weighted average of scored assessments. GPA is the plain average of subject grade points. Rank is computed from overall percent.'),
      h('div', { class: 'row noprint' }, h('button', { class: 'btn', onclick: () => window.print() }, 'Print or save as PDF'), scaleBtn))];
  }

  async function hr(sub, id) {
    const w = can('hr:write');
    const tabs = h('div', { class: 'tabs' }, [['', 'Staff'], ['leave', 'Leave'], ['payroll', 'Payroll'], ['recruit', 'Hiring'], ['reviews', 'Reviews'], ['training', 'Training']].map(([k, t]) => h('a', { href: '#/hr' + (k ? '/' + k : ''), class: (sub || '') === k ? 'on' : '' }, t)));
    const out = h('div', {}, h('h1', {}, 'Staff and pay'), needBranch(), tabs);
    if (sub === 'payroll' && id) {
      const d = await api('GET', '/payroll/' + id), draft = d.run.status === 'draft';
      out.append(h('p', {}, h('a', { href: '#/hr/payroll' }, 'All runs')), h('div', { class: 'card' }, h('div', { class: 'row sp', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, d.run.month), badge(d.run.status, draft ? 'warn' : 'ok')),
        d.payslips.map((p) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, p.full_name), h('div', { class: 'muted small' }, 'Base ' + money(p.base_cents) + ' + ' + money(p.allowances_cents) + ' - ' + money(p.deductions_cents) + (p.unpaid_days ? ' (' + p.unpaid_days + ' unpaid days)' : ''))), h('b', {}, money(p.net_cents)),
          w && draft ? h('button', { class: 'btn sm alt', onclick: () => dialogForm('Edit ' + p.full_name, [field('Allowances', 'allowances', { type: 'number', step: '0.01', value: p.allowances_cents / 100 }), field('Deductions', 'deductions', { type: 'number', step: '0.01', value: p.deductions_cents / 100 })], (v) => api('PUT', '/payroll/' + id + '/payslips/' + p.id, v), 'Save') }, 'Edit') : null)),
        w && draft ? h('button', { class: 'btn', onclick: () => { if (confirm('Finalize this payroll? It cannot be changed after.')) act(() => api('POST', '/payroll/' + id + '/finalize', {}), 'Payroll finalized'); } }, 'Finalize') : h('p', { class: 'muted small' }, 'Final payrolls are locked.')));
    } else if (sub === 'payroll') {
      const d = await api('GET', '/payroll');
      out.append(w ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('New payroll run', [field('Month', 'month', { type: 'month', value: todayStr().slice(0, 7) })], (v) => api('POST', '/payroll', v), 'Create draft') }, 'New payroll run'), ' ', h('button', { class: 'btn alt', onclick: () => download('payroll') }, 'CSV')) : null,
        h('div', { class: 'card' }, d.runs.length ? d.runs.map((r) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('a', { class: 't', href: '#/hr/payroll/' + r.id }, r.month), h('div', { class: 'muted small' }, r.slips + ' payslips · net ' + money(r.total_net_cents))), badge(r.status, r.status === 'final' ? 'ok' : 'warn'))) : h('p', { class: 'muted' }, 'No payroll runs yet.')));
    } else if (sub === 'recruit' && id) {
      const d = await api('GET', '/openings/' + id + '/candidates'), o = d.opening, NEXT = { applied: ['screening', 'rejected'], screening: ['interview', 'rejected'], interview: ['offer', 'rejected'], offer: ['rejected'], hired: [], rejected: ['applied'] };
      out.append(h('p', {}, h('a', { href: '#/hr/recruit' }, 'All openings')), h('div', { class: 'card' }, h('div', { class: 'row sp', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, o.title), badge(o.status, o.status === 'open' ? 'ok' : '')), h('p', { class: 'muted small' }, (o.department || '') + ' · ' + o.positions + ' position(s)' + (o.description ? ' · ' + o.description : '')),
        w ? h('div', { class: 'actions' }, o.status === 'open' ? h('button', { class: 'btn sm', onclick: () => dialogForm('Add candidate', [field('Full name', 'full_name', { required: true, max: 100 }), field('Phone', 'phone', { max: 30 }), field('Email', 'email', { max: 120 }), field('Note', 'note', { max: 500 })], (v) => api('POST', '/openings/' + id + '/candidates', v), 'Add') }, 'Add candidate') : null, h('button', { class: 'btn sm alt', onclick: () => act(() => api('POST', '/openings/' + id + '/status', { status: o.status === 'open' ? 'closed' : 'open' }), 'Updated') }, o.status === 'open' ? 'Close opening' : 'Reopen')) : null),
        h('div', { class: 'card' }, d.candidates.length ? d.candidates.map((x) => h('div', { class: 'item', style: 'flex-wrap:wrap' }, h('div', { class: 'main' }, h('b', {}, x.full_name), h('div', { class: 'muted small' }, [x.phone, x.email, x.rating ? x.rating + '/5' : '', x.note].filter(Boolean).join(' · '))), badge(x.stage, x.stage === 'hired' ? 'ok' : x.stage === 'rejected' ? 'bad' : 'warn'),
          w ? h('div', { class: 'actions', style: 'width:100%;margin-top:6px' }, NEXT[x.stage].filter((n) => n !== 'offer' || true).map((n) => h('button', { class: 'btn sm ' + (n === 'rejected' ? 'alt' : ''), onclick: () => dialogForm('Move to ' + n, [field('Rating (0 to 5)', 'rating', { type: 'number', min: 0, step: '1', value: x.rating }), field('Note', 'note', { value: x.note, max: 500 })], (v) => api('POST', '/candidates/' + x.id + '/stage', { stage: n, rating: v.rating, note: v.note }), 'Move') }, n)),
            x.stage === 'offer' ? h('button', { class: 'btn sm', onclick: () => dialogForm('Hire ' + x.full_name, [field('Monthly salary', 'base_salary', { type: 'number', min: 1, step: '0.01', required: true }), field('Start date', 'hired_on', { type: 'date', value: todayStr() })], (v) => api('POST', '/candidates/' + x.id + '/hire', v), 'Hire and create employee') }, 'Hire') : null) : null)) : h('p', { class: 'muted' }, 'No candidates yet.')));
    } else if (sub === 'recruit') {
      const d = await api('GET', '/openings');
      out.append(w ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('New opening', [field('Job title', 'title', { required: true, max: 100 }), field('Department', 'department', { max: 60 }), field('Positions', 'positions', { type: 'number', min: 1, value: 1 }), field('Description', 'description', { area: true, max: 2000 })], (v) => api('POST', '/openings', { ...v, positions: Number(v.positions) }), 'Create') }, 'New opening')) : null,
        h('div', { class: 'card' }, d.openings.length ? d.openings.map((o) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('a', { class: 't', href: '#/hr/recruit/' + o.id }, o.title), h('div', { class: 'muted small' }, (o.department || '-') + ' · ' + o.candidates + ' candidates · ' + o.hired + '/' + o.positions + ' hired')), badge(o.status, o.status === 'open' ? 'ok' : ''))) : h('p', { class: 'muted' }, 'No openings yet.')));
    } else if (sub === 'reviews') {
      const d = await api('GET', '/hr/reviews-summary');
      const hist = async (x) => { const r = (await api('GET', '/employees/' + x.id + '/reviews')).reviews; modal('Reviews: ' + x.full_name, h('div', {}, r.length ? r.map((v) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, v.period + ' · ' + v.average + '/5'), h('div', { class: 'muted small' }, 'Quality ' + v.quality + ', teamwork ' + v.teamwork + ', punctuality ' + v.punctuality + ', initiative ' + v.initiative + (v.goals ? ' · Goals: ' + v.goals : '') + (v.comments ? ' · ' + v.comments : '') + (v.reviewer ? ' · by ' + v.reviewer : ''))))) : h('p', { class: 'muted' }, 'No reviews yet.'))); };
      const sc = (l, n) => field(l + ' (1 to 5)', n, { type: 'number', min: 1, step: '1', required: true });
      out.append(h('div', { class: 'card' }, d.employees.length ? d.employees.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.full_name), h('div', { class: 'muted small' }, x.job_title + ' · ' + (x.reviews ? x.reviews + ' review(s), average ' + x.average + ' · latest ' + x.latest : 'no reviews yet'))), h('button', { class: 'btn sm alt', onclick: () => hist(x) }, 'History'), w ? h('button', { class: 'btn sm', onclick: () => dialogForm('Review ' + x.full_name, [field('Period (2026-Q4, 2026-H2 or 2026)', 'period', { required: true, max: 20 }), sc('Quality of work', 'quality'), sc('Teamwork', 'teamwork'), sc('Punctuality', 'punctuality'), sc('Initiative', 'initiative'), field('Goals for next period', 'goals', { area: true, max: 1000 }), field('Comments', 'comments', { area: true, max: 1000 })], (v) => api('POST', '/employees/' + x.id + '/reviews', { ...v, quality: Number(v.quality), teamwork: Number(v.teamwork), punctuality: Number(v.punctuality), initiative: Number(v.initiative) }), 'Save review') }, 'Review') : null)) : h('p', { class: 'muted' }, 'No staff.')));
    } else if (sub === 'training' && id) {
      const [d, e] = await Promise.all([api('GET', '/trainings/' + id), w ? api('GET', '/employees') : { employees: [] }]), t = d.training, on = new Set(d.attendees.map((a) => a.employee_id));
      out.append(h('p', {}, h('a', { href: '#/hr/training' }, 'All trainings')), h('div', { class: 'card' }, h('h2', { style: 'margin:0 0 6px' }, t.title), h('p', { class: 'muted small' }, t.held_on + ' · ' + t.hours + ' hours' + (t.provider ? ' · ' + t.provider : '') + (t.valid_months ? ' · valid ' + t.valid_months + ' months' : '')),
        w ? h('button', { class: 'btn sm', onclick: () => dialogForm('Add staff', [field('Employee', 'employee_id', { options: e.employees.filter((x) => x.status === 'active' && !on.has(x.id)).map((x) => [x.id, x.full_name]) })], (v) => api('POST', '/trainings/' + id + '/attendees', { employee_id: Number(v.employee_id) }), 'Add') }, 'Add staff') : null),
        h('div', { class: 'card' }, d.attendees.length ? d.attendees.map((a) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, a.full_name), h('div', { class: 'muted small' }, a.job_title + (a.completed_on ? ' · completed ' + a.completed_on : ''))), badge(a.status, a.status === 'completed' ? 'ok' : a.status === 'absent' ? 'bad' : 'warn'),
          w ? h('div', { class: 'actions' }, ['completed', 'absent'].filter((st) => st !== a.status).map((st) => h('button', { class: 'btn sm alt', onclick: () => act(() => api('POST', '/trainings/' + id + '/attendees/' + a.employee_id, { status: st }), 'Saved') }, 'Mark ' + st))) : null)) : h('p', { class: 'muted' }, 'Nobody added yet.')));
    } else if (sub === 'training') {
      const [d, x] = await Promise.all([api('GET', '/trainings'), api('GET', '/hr/training-expiry')]);
      out.append(w ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('New training', [field('Title', 'title', { required: true, max: 120 }), field('Provider', 'provider', { max: 100 }), field('Date', 'held_on', { type: 'date', required: true, value: todayStr() }), field('Hours', 'hours', { type: 'number', min: 1, required: true }), field('Certificate valid for (months, 0 = never expires)', 'valid_months', { type: 'number', min: 0, value: 0 })], (v) => api('POST', '/trainings', { ...v, hours: Number(v.hours), valid_months: Number(v.valid_months || 0) }), 'Create') }, 'New training')) : null,
        x.expiring.length ? h('div', { class: 'card' }, h('h2', {}, 'Certificates to renew'), x.expiring.map((r) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, r.full_name), h('div', { class: 'muted small' }, r.title + ' · ' + (r.expired ? 'expired ' : 'expires ') + r.expires_on)), badge(r.expired ? 'expired' : 'soon', r.expired ? 'bad' : 'warn')))) : null,
        h('div', { class: 'card' }, d.trainings.length ? d.trainings.map((t) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('a', { class: 't', href: '#/hr/training/' + t.id }, t.title), h('div', { class: 'muted small' }, t.held_on + ' · ' + t.hours + ' h · ' + t.completed + '/' + t.attendees + ' completed')))) : h('p', { class: 'muted' }, 'No trainings yet.')));
    } else if (sub === 'leave') {
      const [d, e] = await Promise.all([api('GET', '/leave'), api('GET', '/employees')]);
      out.append(w ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('Leave request', [field('Employee', 'employee_id', { options: opt(e.employees.map((x) => ({ id: x.id, name: x.full_name })), (x) => x.name) }), field('Type', 'kind', { options: [['annual', 'Annual'], ['sick', 'Sick'], ['unpaid', 'Unpaid']] }), field('From', 'from_on', { type: 'date' }), field('To', 'to_on', { type: 'date' }), field('Reason', 'reason')], (v) => api('POST', '/leave', v), 'Save') }, 'New request')) : null,
        h('div', { class: 'card' }, d.leave.length ? d.leave.map((l) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, l.full_name), h('div', { class: 'muted small' }, l.kind + ' · ' + l.from_on + ' to ' + l.to_on),
          w && l.status === 'pending' ? h('div', { class: 'actions', style: 'margin-top:8px' }, ['approved', 'rejected'].map((st) => h('button', { class: 'btn sm ' + (st === 'approved' ? '' : 'alt'), onclick: () => act(() => api('POST', '/leave/' + l.id + '/decide', { status: st }), st) }, st === 'approved' ? 'Approve' : 'Reject'))) : null), badge(l.status, l.status === 'approved' ? 'ok' : l.status === 'rejected' ? 'bad' : 'warn'))) : h('p', { class: 'muted' }, 'No leave requests.')));
    } else {
      const d = await api('GET', '/employees');
      out.append(w ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('Add employee', [field('Full name', 'full_name', { required: true }), field('Job title', 'job_title', { required: true }), field('Department', 'department'), field('Hired on', 'hired_on', { type: 'date', value: todayStr() }), field('Monthly salary', 'base_salary', { type: 'number', step: '0.01', min: '0.01' }), field('National ID (optional)', 'national_id')], (v) => api('POST', '/employees', v), 'Save') }, 'Add employee')) : null,
        h('div', { class: 'card' }, d.employees.length ? d.employees.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.full_name), h('div', { class: 'muted small' }, x.job_title + (x.department ? ' · ' + x.department : '') + ' · hired ' + x.hired_on)), h('b', {}, money(x.base_salary_cents)),
          w ? h('button', { class: 'btn sm alt', onclick: () => dialogForm('Edit ' + x.full_name, [field('Job title', 'job_title', { value: x.job_title }), field('Department', 'department', { value: x.department }), field('Monthly salary', 'base_salary', { type: 'number', step: '0.01', value: x.base_salary_cents / 100 }), field('Status', 'status', { options: [['active', 'Active'], ['left', 'Left'] ], value: x.status })], (v) => api('PATCH', '/employees/' + x.id, v), 'Save') }, 'Edit') : null)) : h('p', { class: 'muted' }, 'No employees yet.')));
    }
    return ['hr', out];
  }

  async function examCard(assessId, d) {
    const ex = await api('GET', '/assessments/' + assessId + '/exam'), w = canTeach();
    const card = h('div', { class: 'card' }, h('div', { class: 'row sp', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, 'Exam paper'), ex.status === 'none' ? null : badge(ex.status, ex.status === 'open' ? 'ok' : 'warn')));
    if (ex.status === 'none' || ex.status === 'draft') {
      if (!w) return h('div', { class: 'card' }, h('h2', {}, 'Exam paper'), h('p', { class: 'muted' }, 'No paper yet.'));
      const bank = (await api('GET', '/questions?subject_id=' + d.assessment.subject_id)).questions, picked = new Set(ex.questions.map((q) => q.id));
      card.append(h('p', { class: 'muted small' }, 'Multiple choice questions are marked automatically (full points for the right option, nothing otherwise). Pick questions from the bank.'),
        h('div', {}, bank.length ? bank.map((q) => h('label', { class: 'item', style: 'cursor:pointer' }, h('input', { type: 'checkbox', checked: picked.has(q.id), onchange: (e) => (e.target.checked ? picked.add(q.id) : picked.delete(q.id)) }), h('div', { class: 'main' }, q.text, h('div', { class: 'muted small' }, q.options.length + ' options · ' + q.points + ' pt · ' + q.difficulty)))) : h('p', { class: 'muted' }, 'The bank has no questions for this subject yet. Add some under Question bank.')),
        h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => act(() => api('PUT', '/assessments/' + assessId + '/exam', { question_ids: [...picked] }), 'Paper saved') }, 'Save paper'),
          ex.status === 'draft' ? h('button', { class: 'btn alt', onclick: () => { if (confirm('Open the exam to students? The paper is locked after this.')) act(() => api('POST', '/assessments/' + assessId + '/exam/status', { status: 'open' }), 'Exam is open'); } }, 'Open to students') : null));
    } else {
      const an = (await api('GET', '/assessments/' + assessId + '/exam/analysis'));
      card.append(h('p', { class: 'muted small' }, ex.questions.length + ' questions · ' + ex.total_points + ' points · ' + an.attempts + ' papers marked (rule based)'),
        h('div', {}, an.questions.map((q) => h('div', { class: 'item' }, h('div', { class: 'main' }, q.text, q.flag ? h('div', { class: 'small', style: 'color:var(--bad,#b3261e)' }, q.flag) : null), h('b', {}, q.correct_percent === null ? '-' : q.correct_percent + '%')))),
        w ? h('div', { class: 'actions' }, h('button', { class: 'btn alt', onclick: () => dialogForm('Enter a paper', [field('Student', 'student_id', { options: opt(d.roster.map((r) => ({ id: r.student_id, name: r.full_name })), (r) => r.name) })].concat(ex.questions.map((q) => field(q.text.slice(0, 60), 'q' + q.id, { options: [['', 'No answer']].concat(q.options.map((o, i) => [i, o])) }))), (v) => api('POST', '/assessments/' + assessId + '/exam/answers', { entries: [{ student_id: Number(v.student_id), answers: Object.fromEntries(ex.questions.filter((q) => v['q' + q.id] !== '' && v['q' + q.id] !== undefined).map((q) => [q.id, Number(v['q' + q.id])])) }] }), 'Mark') }, 'Enter a paper'),
          ex.status === 'open' ? h('button', { class: 'btn alt', onclick: () => { if (confirm('Close the exam?')) act(() => api('POST', '/assessments/' + assessId + '/exam/status', { status: 'closed' }), 'Exam closed'); } }, 'Close exam') : null) : null);
    }
    return card;
  }
  async function questionBank() {
    const w = canTeach(), subs = (await api('GET', '/subjects')).subjects, d = await api('GET', '/questions');
    const out = h('div', {}, h('h1', {}, 'Question bank'), needBranch());
    out.append(w ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('New question', [field('Subject', 'subject_id', { options: opt(subs, (x) => x.name) }), field('Question', 'text', { required: true, max: 500 }), field('Option A', 'o0', { required: true }), field('Option B', 'o1', { required: true }), field('Option C (optional)', 'o2'), field('Option D (optional)', 'o3'), field('Correct option', 'correct_index', { options: [[0, 'A'], [1, 'B'], [2, 'C'], [3, 'D']] }), field('Points', 'points', { type: 'number', value: 1, step: '0.5', min: '0.5' }), field('Difficulty', 'difficulty', { options: [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']], value: 'medium' })], (v) => api('POST', '/questions', { subject_id: Number(v.subject_id), text: v.text, options: [v.o0, v.o1, v.o2, v.o3].filter((x) => x), correct_index: Number(v.correct_index), points: Number(v.points), difficulty: v.difficulty }), 'Save') }, 'New question')) : null,
      h('div', { class: 'card' }, d.questions.length ? d.questions.map((q) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, q.text), h('div', { class: 'muted small' }, q.options.map((o, i) => 'ABCDEF'[i] + ') ' + o + (i === q.correct_index ? ' (correct)' : '')).join(' · ')), h('div', { class: 'muted small' }, (subs.find((x) => x.id === q.subject_id) || {}).name + ' · ' + q.points + ' pt · ' + q.difficulty)),
        w ? h('button', { class: 'btn sm alt', onclick: () => { if (confirm('Delete this question? If an exam uses it, it is archived instead.')) act(() => api('DELETE', '/questions/' + q.id), (r) => (r.archived ? 'Archived (used in an exam)' : 'Deleted')); } }, 'Delete') : null)) : h('p', { class: 'muted' }, 'No questions yet.')));
    return ['questions', out];
  }
  async function myExams(id) {
    const out = h('div', {}, h('h1', {}, 'My exams'));
    if (id) {
      const p = await api('GET', '/my/exams/' + id);
      out.append(h('p', {}, h('a', { href: '#/myexams' }, 'Back')), p.submitted ? h('div', { class: 'card' }, h('h2', {}, p.title), h('p', {}, 'Submitted. You scored ' + p.result.points + ' out of ' + p.result.total + ' points.')) : (() => {
        const ans = {};
        return h('div', { class: 'card' }, h('h2', {}, p.title), h('p', { class: 'muted small' }, 'You can submit once. Unanswered questions score zero.'),
          p.questions.map((q, n) => h('fieldset', { style: 'border:0;padding:0;margin:0 0 14px' }, h('legend', { style: 'font-weight:600;margin-bottom:6px' }, (n + 1) + '. ' + q.text), q.options.map((o, i) => h('label', { class: 'item', style: 'cursor:pointer' }, h('input', { type: 'radio', name: 'q' + q.id, onchange: () => { ans[q.id] = i; } }), h('div', { class: 'main' }, o))))),
          h('button', { class: 'btn', onclick: () => { if (confirm('Submit now? You cannot change answers after.')) act(async () => { const r = await api('POST', '/my/exams/' + id + '/submit', { answers: ans }); location.hash = '#/myexams/' + id; return r; }, (r) => 'Marked: ' + r.points + '/' + r.total); } }, 'Submit'));
      })());
    } else {
      const d = await api('GET', '/my/exams');
      out.append(h('div', { class: 'card' }, d.exams.length ? d.exams.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('a', { class: 't', href: '#/myexams/' + x.id }, x.title), h('div', { class: 'muted small' }, x.subject_name + ' · ' + x.questions + ' questions')), x.points === null ? badge('to do', 'warn') : badge('done', 'ok'))) : h('p', { class: 'muted' }, 'No open exams.')));
    }
    return ['myexams', out];
  }

  async function library(sub, id) {
    const w = can('library:write');
    const tabs = h('div', { class: 'tabs' }, [['', 'Catalogue'], ['desk', 'Desk'], ['loans', 'Loans']].filter((t) => w || t[0] !== 'desk').map(([k, t]) => h('a', { href: '#/library' + (k ? '/' + k : ''), class: (sub || '') === k ? 'on' : '' }, t)));
    const out = h('div', {}, h('h1', {}, 'Library'), needBranch(), tabs);
    if (sub === 'desk' && w) {
      const msg = h('div', { class: 'note', role: 'status' }, 'Scan or type a barcode. A barcode scanner works as a keyboard.');
      const bc = (label) => field(label, 'barcode', { required: true });
      out.append(h('div', { class: 'card' }, h('h2', {}, 'Check out'), form([bc('Book barcode'), field('Student number or ID', 'student_no', { required: true })], async (v) => { const r = await api('POST', '/loans/checkout', { barcode: v.barcode.trim(), student_no: v.student_no.trim() }); msg.textContent = 'Checked out. Due ' + r.due_on + '.'; }, 'Check out')),
        h('div', { class: 'card' }, h('h2', {}, 'Return'), form([bc('Book barcode')], async (v) => { const r = await api('POST', '/loans/return', { barcode: v.barcode.trim() }); msg.textContent = r.days_late ? 'Returned ' + r.days_late + ' days late. Fine ' + money(r.fine_cents) + '.' : 'Returned.' + (r.reservation_ready ? ' A reservation is now ready.' : ''); }, 'Return')), msg);
    } else if (sub === 'loans') {
      const st = ['open', 'overdue', 'fines'].includes(id) ? id : 'open', d = await api('GET', '/loans?status=' + st);
      out.append(h('div', { class: 'tabs' }, ['open', 'overdue', 'fines'].map((k) => h('a', { href: '#/library/loans/' + k, class: st === k ? 'on' : '' }, { open: 'On loan', overdue: 'Overdue', fines: 'Unpaid fines' }[k]))), w ? h('p', {}, h('button', { class: 'btn alt', onclick: () => download('loans') }, 'CSV')) : null,
        h('div', { class: 'card' }, d.loans.length ? d.loans.map((l) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, l.title), h('div', { class: 'muted small' }, l.full_name + ' · ' + l.barcode + ' · due ' + l.due_on + (l.overdue_days ? ' · ' + l.overdue_days + ' days late' : ''))),
          l.fine_cents && !l.fine_paid ? h('b', {}, money(l.fine_cents)) : null, l.fine_cents && !l.fine_paid && w ? h('button', { class: 'btn sm alt', onclick: () => act(() => api('POST', '/loans/' + l.id + '/fine-paid', {}), 'Fine marked paid') }, 'Fine paid') : null)) : h('p', { class: 'muted' }, 'Nothing here.')), h('p', { class: 'muted small' }, d.rule));
    } else if (sub === 'book' && id) {
      const d = await api('GET', '/books/' + id);
      out.append(h('p', {}, h('a', { href: '#/library' }, 'Back')), h('div', { class: 'card' }, h('h2', {}, d.book.title), h('p', { class: 'muted small' }, [d.book.author, d.book.category, d.book.isbn].filter(Boolean).join(' · ')), d.book.digital_url ? h('p', {}, h('a', { href: d.book.digital_url, target: '_blank', rel: 'noopener noreferrer' }, 'Open digital copy')) : null,
        d.copies.map((c) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, c.barcode), c.borrower ? h('div', { class: 'muted small' }, c.borrower + ' · due ' + c.due_on) : null), badge(c.status, c.status === 'available' ? 'ok' : 'warn'))),
        d.reservations.length ? h('p', { class: 'muted small' }, 'Reservations: ' + d.reservations.map((r) => r.full_name + ' (' + r.status + ')').join(', ')) : null,
        w ? h('button', { class: 'btn alt', onclick: () => dialogForm('Add copies', [field('How many', 'count', { type: 'number', value: 1, min: 1 })], (v) => api('POST', '/books/' + id + '/copies', { count: Number(v.count) }), 'Add') }, 'Add copies') : null));
    } else {
      const q = new URLSearchParams(location.hash.split('?')[1] || '').get('q') || '', d = await api('GET', '/books' + (q ? '?q=' + encodeURIComponent(q) : ''));
      out.append(h('div', { class: 'row' }, h('input', { type: 'search', placeholder: 'Search title, author or ISBN', value: q, 'aria-label': 'Search', onkeydown: (e) => { if (e.key === 'Enter') location.hash = '#/library?q=' + encodeURIComponent(e.target.value.trim()); } })),
        w ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('Add book', [field('Title', 'title', { required: true }), field('Author', 'author'), field('ISBN', 'isbn'), field('Category', 'category'), field('Copies', 'copies', { type: 'number', value: 1, min: 0 }), field('Digital link (https)', 'digital_url')], (v) => api('POST', '/books', Object.assign({}, v, { copies: Number(v.copies) })), 'Save') }, 'Add book')) : null,
        h('div', { class: 'card' }, d.books.length ? d.books.map((b) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('a', { class: 't', href: '#/library/book/' + b.id }, b.title), h('div', { class: 'muted small' }, [b.author, b.category].filter(Boolean).join(' · '))), badge(b.available + '/' + b.copies, b.available ? 'ok' : 'warn'))) : h('p', { class: 'muted' }, 'No books yet.')));
    }
    return ['library', out];
  }
  async function myLibrary() {
    const d = await api('GET', '/my/library'), out = h('div', {}, h('h1', {}, 'Library'));
    out.append(h('div', { class: 'card' }, h('h2', {}, 'My books'), d.loans.filter((l) => !l.returned_on).length ? d.loans.filter((l) => !l.returned_on).map((l) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, l.title), h('div', { class: 'muted small' }, 'Due ' + l.due_on)), l.due_on < todayStr() ? badge('overdue', 'bad') : null)) : h('p', { class: 'muted' }, 'No books on loan.'),
      d.loans.some((l) => l.fine_cents && !l.fine_paid) ? h('p', { class: 'err' }, 'You have an unpaid library fine. Pay at the library desk.') : null,
      d.reservations.length ? h('p', { class: 'muted small' }, 'Reserved: ' + d.reservations.map((r) => r.title + ' (' + r.status + ')').join(', ')) : null),
      h('div', { class: 'card' }, h('h2', {}, 'Catalogue'), d.catalogue.map((b) => h('div', { class: 'item' }, h('div', { class: 'main' }, b.title, h('div', { class: 'muted small' }, b.author), b.digital_url ? h('a', { class: 'small', href: b.digital_url, target: '_blank', rel: 'noopener noreferrer' }, 'Digital copy') : null),
        b.available ? badge('available', 'ok') : h('button', { class: 'btn sm alt', onclick: () => act(() => api('POST', '/my/reserve', { book_id: b.id }), 'Reserved') }, 'Reserve')))));
    return ['mylib', out];
  }

  async function inventory(sub, id) {
    const w = can('inventory:write');
    const out = h('div', {}, h('h1', {}, 'Inventory'), needBranch(), h('div', { class: 'tabs' }, [['', 'Stock'], ['low', 'Low stock'], ['assets', 'Assets']].map(([k, t]) => h('a', { href: '#/inventory' + (k ? '/' + k : ''), class: (sub || '') === k ? 'on' : '' }, t))));
    if (sub === 'assets') {
      const d = await api('GET', '/assets');
      out.append(w ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('Add asset', [field('Name', 'name', { required: true }), field('Category', 'category'), field('Location', 'location'), field('Cost', 'cost', { type: 'number', step: '0.01', min: '0' }), field('Purchased on', 'purchased_on', { type: 'date', value: todayStr() }), field('Useful life (years)', 'life_years', { type: 'number', value: 4, min: 1 })], (v) => api('POST', '/assets', v), 'Save') }, 'Add asset')) : '',
        h('div', { class: 'card' }, d.assets.length ? d.assets.map((a) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, a.name), h('div', { class: 'muted small' }, a.tag + ' · ' + (a.location || 'no location') + ' · ' + a.status.replace('_', ' ')), h('div', { class: 'muted small' }, 'Cost ' + money(a.cost_cents) + ' · book value ' + money(a.book_value_cents) + ' (straight line, ' + a.life_years + ' yrs)')),
          w && a.status !== 'disposed' ? h('button', { class: 'btn sm alt', onclick: () => dialogForm('Change status', [field('Status', 'status', { options: [['in_use', 'In use'], ['stored', 'Stored'], ['repair', 'Repair'], ['disposed', 'Disposed (final)']], value: a.status }), field('Location', 'location', { value: a.location })], (v) => api('POST', '/assets/' + a.id + '/status', v), 'Save') }, 'Status') : null)) : h('p', { class: 'muted' }, 'No assets yet.')));
    } else {
      const d = await api('GET', sub === 'low' ? '/inventory/low' : '/inventory/items');
      out.append(h('p', {}, w ? h('button', { class: 'btn', onclick: () => dialogForm('Add item', [field('SKU', 'sku', { required: true }), field('Name', 'name', { required: true }), field('Category', 'category'), field('Unit', 'unit', { value: 'pcs' }), field('Opening quantity', 'qty', { type: 'number', value: 0, min: 0 }), field('Reorder at', 'reorder_level', { type: 'number', value: 0, min: 0 }), field('Location', 'location')], (v) => api('POST', '/inventory/items', v), 'Save') }, 'Add item') : null, ' ', h('button', { class: 'btn alt', onclick: () => download('inventory') }, 'CSV')),
        h('div', { class: 'card' }, d.items.length ? d.items.map((i) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, i.name), h('div', { class: 'muted small' }, i.sku + (i.location ? ' · ' + i.location : '') + ' · reorder at ' + i.reorder_level)), h('b', {}, i.qty + ' ' + i.unit), i.qty <= i.reorder_level ? badge('low', 'warn') : null,
          w ? h('button', { class: 'btn sm alt', onclick: () => dialogForm('Stock change: ' + i.name, [field('Change (+ in, - out)', 'delta', { type: 'number', step: '1' }), field('Reason', 'reason', { required: true })], (v) => api('POST', '/inventory/items/' + i.id + '/move', { delta: Number(v.delta), reason: v.reason }), 'Save') }, 'Adjust') : null)) : h('p', { class: 'muted' }, sub === 'low' ? 'Nothing is low.' : 'No items yet.')));
    }
    return ['inventory', out];
  }
  async function procure(sub, id) {
    const adm = can('procure:approve'), req = can('procure:request'), read = can('procure:read');
    // Orders and suppliers need procure:read. Someone who can only raise requests gets the requests tab alone.
    const tabs = [['', 'Requests']].concat(read ? [['orders', 'Orders'], ['suppliers', 'Suppliers']] : []);
    const tab = read && (sub === 'orders' || sub === 'suppliers') ? sub : '';
    const out = h('div', {}, h('h1', {}, 'Purchasing'), needBranch(), h('div', { class: 'tabs' }, tabs.map(([k, t]) => h('a', { href: '#/procure' + (k ? '/' + k : ''), class: tab === k ? 'on' : '' }, t))));
    const st = (x) => badge(x.replace('_', ' '), x === 'approved' || x === 'received' ? 'ok' : x === 'rejected' ? 'bad' : 'warn');
    if (sub === 'view' && id) {
      const d = await api('GET', '/requests/' + id), p = d.request;
      const sup = adm && p.status === 'approved' ? (await api('GET', '/suppliers')).suppliers : [];
      out.append(h('p', {}, h('a', { href: '#/procure' }, 'Back')), h('div', { class: 'card' }, h('div', { class: 'row sp', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, p.title), st(p.status)), h('p', { class: 'muted small' }, 'By ' + p.requester + ' · total ' + money(p.total_cents) + (p.reason ? ' · ' + p.reason : '')),
        d.lines.map((l) => h('div', { class: 'item' }, h('div', { class: 'main' }, l.description, h('div', { class: 'muted small' }, l.qty + ' x ' + money(l.unit_cost_cents))), h('b', {}, money(l.qty * l.unit_cost_cents)))),
        d.approvals.map((a) => h('p', { class: 'muted small' }, 'Level ' + a.level + ': ' + a.decision + ' by ' + a.by + (a.note ? ' (' + a.note + ')' : ''))),
        d.order ? h('p', { class: 'muted small' }, 'Order to ' + d.order.supplier + ', expected ' + d.order.expected_on + ', ' + d.order.status) : null,
        adm && (p.status === 'pending' || p.status === 'pending_l2') ? h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => act(() => api('POST', '/requests/' + id + '/decide', { decision: 'approved' }), (r) => 'Now ' + r.status.replace('_', ' ')) }, 'Approve'), h('button', { class: 'btn alt', onclick: () => dialogForm('Reject', [field('Reason', 'note')], (v) => api('POST', '/requests/' + id + '/decide', { decision: 'rejected', note: v.note }), 'Reject') }, 'Reject')) : null,
        adm && p.status === 'approved' ? h('button', { class: 'btn', onclick: () => dialogForm('Place order', [field('Supplier', 'supplier_id', { options: opt(sup, (x) => x.name) }), field('Expected on', 'expected_on', { type: 'date' })], (v) => api('POST', '/requests/' + id + '/order', { supplier_id: Number(v.supplier_id), expected_on: v.expected_on }), 'Order') }, 'Create order') : null));
    } else if (tab === 'orders') {
      const d = await api('GET', '/orders');
      out.append(h('div', { class: 'card' }, d.orders.length ? d.orders.map((o) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, o.title), h('div', { class: 'muted small' }, o.supplier + ' · ' + money(o.total_cents) + ' · expected ' + o.expected_on)), st(o.status), adm && o.status === 'ordered' ? h('button', { class: 'btn sm', onclick: () => act(() => api('POST', '/orders/' + o.id + '/receive', {}), (r) => 'Received, ' + r.units_stocked + ' units stocked') }, 'Receive') : null)) : h('p', { class: 'muted' }, 'No orders yet.')));
    } else if (tab === 'suppliers') {
      const d = await api('GET', '/suppliers');
      out.append(adm ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('Add supplier', [field('Name', 'name', { required: true }), field('Contact', 'contact'), field('Phone', 'phone'), field('Email', 'email', { type: 'email' })], (v) => api('POST', '/suppliers', v), 'Save') }, 'Add supplier')) : '',
        h('div', { class: 'card' }, d.suppliers.length ? d.suppliers.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.name), h('div', { class: 'muted small' }, [x.contact, x.phone, x.email].filter(Boolean).join(' · ') + ' · ' + x.orders + ' orders')), x.on_time_percent === null ? h('span', { class: 'muted small' }, 'no deliveries yet') : badge(x.on_time_percent + '% on time', x.on_time_percent >= 80 ? 'ok' : 'warn'))) : h('p', { class: 'muted' }, 'No suppliers yet.')));
    } else {
      const d = await api('GET', '/requests');
      out.append(req ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('New purchase request', [field('Title', 'title', { required: true }), field('What', 'description', { required: true }), field('Quantity', 'qty', { type: 'number', value: 1, min: 1 }), field('Unit cost', 'unit_cost', { type: 'number', step: '0.01', min: '0' }), field('Reason', 'reason')], (v) => api('POST', '/requests', { title: v.title, reason: v.reason, lines: [{ description: v.description, qty: Number(v.qty), unit_cost: Number(v.unit_cost) }] }), 'Submit') }, 'New request')) : '',
        h('p', { class: 'muted small' }, 'Requests above ' + d.level2_over + ' need a second approval from a super admin. Nobody approves their own request.'),
        h('div', { class: 'card' }, d.requests.length ? d.requests.map((p) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('a', { class: 't', href: '#/procure/view/' + p.id }, p.title), h('div', { class: 'muted small' }, p.requester + ' · ' + money(p.total_cents))), st(p.status))) : h('p', { class: 'muted' }, 'No requests yet.')));
    }
    return ['procure', out];
  }

  // Search box that lists matching students and links each to #/<base>/s/<id>.
  function studentFinder(base) {
    const list = h('div', { class: 'card' }, h('p', { class: 'muted' }, 'Type a name or student number.'));
    const box = h('input', { type: 'search', placeholder: 'Search students', 'aria-label': 'Search students', autocomplete: 'off' });
    let t; box.addEventListener('input', () => { clearTimeout(t); t = setTimeout(async () => {
      const q = box.value.trim(); if (!q) { list.replaceChildren(h('p', { class: 'muted' }, 'Type a name or student number.')); return; }
      try { const d = await api('GET', '/students?q=' + encodeURIComponent(q)); list.replaceChildren(...(d.students.length ? d.students.slice(0, 20).map((x) => h('a', { class: 'item', href: '#/' + base + '/s/' + x.id }, h('div', { class: 'main' }, h('b', {}, x.full_name), h('div', { class: 'muted small' }, x.student_no + (x.class_name ? ' · ' + x.grade_name + ' ' + x.class_name : ''))))) : [h('p', { class: 'muted' }, 'No match.')])); } catch (e) { toast(e.message); }
    }, 250); });
    return h('div', {}, h('div', { class: 'field' }, box), list);
  }
  const tabs = (base, cur, items) => h('div', { class: 'tabs' }, items.map(([k, t]) => h('a', { href: '#/' + base + (k ? '/' + k : ''), class: (cur || '') === k ? 'on' : '' }, t)));
  const VST = { given: 'ok', overdue: 'bad', not_due: '' };

  async function clinic(sub, id) {
    const out = h('div', {}, h('h1', {}, 'Clinic'), needBranch(), tabs('clinic', sub === 's' ? '' : sub, [['', 'Students'], ['overdue', 'Vaccines overdue'], ['visits', 'Visits'], ['vaccines', 'Schedule']]));
    if (sub === 's' && id) {
      const d = await api('GET', '/clinic/students/' + id), p = d.profile;
      out.append(h('p', {}, h('a', { href: '#/clinic' }, 'Back')),
        h('div', { class: 'card' }, h('h2', {}, d.student.full_name), h('p', { class: 'muted small' }, d.student.student_no + ' · born ' + d.student.dob),
          p.allergies ? h('p', { class: 'note' }, 'Allergies: ' + p.allergies) : null, p.conditions ? h('p', { class: 'note' }, 'Conditions: ' + p.conditions) : null,
          h('p', { class: 'muted small' }, 'Blood type: ' + (p.blood_type || 'not recorded') + (p.emergency_note ? ' · ' + p.emergency_note : '')),
          h('button', { class: 'btn sm alt', onclick: () => dialogForm('Health profile', [field('Blood type', 'blood_type', { value: p.blood_type, max: 5 }), field('Allergies', 'allergies', { value: p.allergies, max: 300 }), field('Conditions', 'conditions', { value: p.conditions, max: 300 }), field('Emergency note', 'emergency_note', { value: p.emergency_note, max: 500 })], (v) => api('PUT', '/clinic/students/' + id + '/profile', v), 'Save') }, 'Edit profile')),
        h('div', { class: 'card' }, h('h2', {}, 'Emergency contacts'), d.emergency_contacts.length ? d.emergency_contacts.map((g) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, g.full_name), h('div', { class: 'muted small' }, g.relation + (g.is_primary ? ' · primary' : ''))), h('a', { class: 'btn sm', href: 'tel:' + g.phone }, g.phone))) : h('p', { class: 'muted' }, 'No guardian on file.')),
        h('div', { class: 'card' }, h('h2', {}, 'Vaccinations'), d.vaccinations.length ? d.vaccinations.map((v) => h('div', { class: 'item' }, h('div', { class: 'main' }, v.name, h('div', { class: 'muted small' }, v.given_on ? 'Given ' + v.given_on : 'Due from ' + v.due_age_months + ' months')), badge(v.status.replace('_', ' '), VST[v.status]),
          v.given_on ? null : h('button', { class: 'btn sm', onclick: () => dialogForm('Record ' + v.name, [field('Date given', 'given_on', { type: 'date', value: todayStr() })], (x) => api('POST', '/clinic/students/' + id + '/vaccinate', { vaccine_id: v.id, given_on: x.given_on }), 'Save') }, 'Record'))) : h('p', { class: 'muted' }, 'No vaccine schedule set up yet.')),
        h('div', { class: 'card' }, h('div', { class: 'row sp', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, 'Visits'), h('button', { class: 'btn sm', onclick: () => dialogForm('Log a clinic visit', [field('Complaint', 'complaint', { required: true, max: 300 }), field('Action taken', 'action', { max: 300 }), field('Medication', 'medication', { max: 100 }), field('Dose', 'dose', { max: 60 }), field('Outcome', 'outcome', { options: [['returned_to_class', 'Back to class'], ['sent_home', 'Sent home (parent is told)'], ['referred', 'Referred (parent is told)']] })], (v) => api('POST', '/clinic/visits', Object.assign({ student_id: Number(id) }, v)), 'Save') }, 'Log visit')),
          d.visits.length ? d.visits.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.complaint), h('div', { class: 'muted small' }, x.ts.slice(0, 16).replace('T', ' ') + ' · ' + x.outcome.replace(/_/g, ' ') + (x.medication ? ' · ' + x.medication + ' ' + x.dose : '') + ' · ' + (x.by || ''))))) : h('p', { class: 'muted' }, 'No visits.')));
    } else if (sub === 'overdue') {
      const d = await api('GET', '/clinic/overdue');
      out.append(h('div', { class: 'card' }, h('p', { class: 'muted small' }, 'Rule based: a vaccine is overdue when the student is past its due age and no dose is recorded.'), d.overdue.length ? d.overdue.map((x) => h('a', { class: 'item', href: '#/clinic/s/' + x.id }, h('div', { class: 'main' }, h('b', {}, x.full_name), h('div', { class: 'muted small' }, x.student_no)), badge(x.vaccine, 'bad'))) : h('p', { class: 'muted' }, 'Everyone is up to date.')));
    } else if (sub === 'visits') {
      const d = await api('GET', '/clinic/visits');
      out.append(h('p', {}, h('button', { class: 'btn alt', onclick: () => download('clinic_visits') }, 'CSV')), h('div', { class: 'card' }, d.visits.length ? d.visits.map((x) => h('a', { class: 'item', href: '#/clinic/s/' + x.student_id }, h('div', { class: 'main' }, h('b', {}, x.full_name), h('div', { class: 'muted small' }, x.complaint + ' · ' + x.ts.slice(0, 16).replace('T', ' '))), badge(x.outcome.replace(/_/g, ' '), x.outcome === 'returned_to_class' ? 'ok' : 'warn'))) : h('p', { class: 'muted' }, 'No visits yet.')));
    } else if (sub === 'vaccines') {
      const d = await api('GET', '/clinic/vaccines');
      out.append(h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('Add vaccine', [field('Name', 'name', { required: true, max: 80 }), field('Due from age (months)', 'due_age_months', { type: 'number', min: 0, value: 12 })], (v) => api('POST', '/clinic/vaccines', v), 'Save') }, 'Add vaccine')), h('div', { class: 'card' }, d.vaccines.length ? d.vaccines.map((v) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, v.name), h('div', { class: 'muted small' }, 'Due from ' + v.due_age_months + ' months')))) : h('p', { class: 'muted' }, 'No vaccines yet.')));
    } else out.append(studentFinder('clinic'));
    return ['clinic', out];
  }

  async function cafeteria(sub, id) {
    const w = can('cafeteria:write');
    const out = h('div', {}, h('h1', {}, 'Cafeteria'), needBranch(), tabs('cafeteria', sub === 's' ? '' : sub, [['', 'Wallets'], ['menu', 'Menu'], ['sales', 'Sales']]));
    if (sub === 's' && id) {
      const [d, m] = await Promise.all([api('GET', '/cafeteria/students/' + id), api('GET', '/cafeteria/menu')]), wl = d.wallet, cart = {};
      const total = h('b', {}, money(0));
      const upd = () => { total.textContent = money(m.items.reduce((t, x) => t + (cart[x.id] || 0) * x.price_cents, 0)); };
      const pos = async (override) => { try { await sale(override); } catch (e) { if (/^Allergy/.test(e.message) && confirm(e.message + '?')) return sale(true).catch((x) => toast(x.message)); toast(e.message); } };
      const sale = async (override) => { const r = await api('POST', '/cafeteria/sale', { student_id: Number(id), items: Object.entries(cart).filter(([, q]) => q > 0).map(([k, q]) => ({ menu_id: Number(k), qty: q })), override_allergy: override }); toast('Sold. Balance ' + money(r.balance_cents)); render(); };
      out.append(h('p', {}, h('a', { href: '#/cafeteria' }, 'Back')), h('div', { class: 'card' }, h('h2', {}, d.student.full_name), h('div', { class: 'stats' }, stat(money(wl.balance_cents), 'Balance'), stat(money(wl.spent_today_cents), 'Spent today'), stat(wl.daily_limit_cents ? money(wl.daily_limit_cents) : 'none', 'Daily limit')),
        w ? h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => dialogForm('Top up (cash or card at the desk)', [field('Amount', 'amount', { type: 'number', step: '0.01', min: '0.01', required: true })], (v) => api('POST', '/cafeteria/topup', { student_id: Number(id), amount: v.amount }), 'Add money') }, 'Top up'), h('button', { class: 'btn alt', onclick: () => dialogForm('Daily limit (0 = none)', [field('Limit', 'daily_limit', { type: 'number', step: '0.01', min: '0', value: wl.daily_limit_cents / 100 })], (v) => api('POST', '/cafeteria/students/' + id + '/limit', v), 'Save') }, 'Set limit')) : null),
        w ? h('div', { class: 'card' }, h('h2', {}, 'Sale'), m.items.filter((x) => x.active).map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, x.name, h('div', { class: 'muted small' }, money(x.price_cents) + (x.allergens ? ' · contains ' + x.allergens : ''))), h('input', { type: 'number', min: 0, max: 20, value: 0, 'aria-label': 'Quantity ' + x.name, style: 'width:70px', oninput: (e) => { cart[x.id] = Number(e.target.value) || 0; upd(); } }))),
          h('div', { class: 'row sp' }, h('span', {}, 'Total ', total), h('button', { class: 'btn', onclick: async () => { try { await pos(false); } catch (e) { toast(e.message); } } }, 'Charge'))) : null,
        h('div', { class: 'card' }, h('h2', {}, 'History'), d.transactions.length ? d.transactions.map((t) => h('div', { class: 'item' }, h('div', { class: 'main' }, t.note, h('div', { class: 'muted small' }, t.ts.slice(0, 16).replace('T', ' ') + ' · ' + t.kind)), h('b', { class: t.amount_cents < 0 ? 'neg' : '' }, money(t.amount_cents)),
          w && t.kind === 'purchase' ? h('button', { class: 'btn sm alt', onclick: () => { if (confirm('Refund this purchase to the wallet? This can only be done once.')) act(() => api('POST', '/cafeteria/refund', { tx_id: t.id }), 'Refunded'); } }, 'Refund') : null)) : h('p', { class: 'muted' }, 'No activity.')));
    } else if (sub === 'menu') {
      const d = await api('GET', '/cafeteria/menu');
      out.append(w ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('Add menu item', [field('Name', 'name', { required: true, max: 80 }), field('Category', 'category', { max: 40 }), field('Price', 'price', { type: 'number', step: '0.01', min: '0.01', required: true }), field('Allergens (comma separated)', 'allergens', { max: 120 })], (v) => api('POST', '/cafeteria/menu', v), 'Save') }, 'Add item')) : '',
        h('div', { class: 'card' }, d.items.length ? d.items.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.name), h('div', { class: 'muted small' }, money(x.price_cents) + (x.category ? ' · ' + x.category : '') + (x.allergens ? ' · contains ' + x.allergens : ''))), x.active ? null : badge('off', 'warn'),
          w ? h('button', { class: 'btn sm alt', onclick: () => act(() => api('POST', '/cafeteria/menu/' + x.id + '/active', { active: !x.active }), 'Saved') }, x.active ? 'Hide' : 'Show') : null)) : h('p', { class: 'muted' }, 'No items yet.')));
    } else if (sub === 'sales') {
      const d = await api('GET', '/cafeteria/analytics');
      out.append(h('p', {}, h('button', { class: 'btn alt', onclick: () => download('cafeteria') }, 'CSV')), h('div', { class: 'card' }, h('div', { class: 'stats' }, stat(money(d.wallet_liability_cents), 'Held in wallets')), h('h2', {}, 'Last 30 days'), d.daily.length ? d.daily.slice(-14).reverse().map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, x.day, h('div', { class: 'muted small' }, x.tx + ' sales')), h('b', {}, money(x.sales_cents)))) : h('p', { class: 'muted' }, 'No sales yet.'),
        h('h2', { style: 'margin-top:12px' }, 'Best sellers'), d.top_items.length ? d.top_items.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, x.name), h('span', { class: 'muted small' }, x.qty + ' sold'), h('b', {}, money(x.revenue_cents)))) : h('p', { class: 'muted' }, 'Nothing yet.')));
    } else out.append(studentFinder('cafeteria'));
    return ['cafeteria', out];
  }

  async function transport(sub, id) {
    const w = can('transport:write');
    const out = h('div', {}, h('h1', {}, 'Transport'), needBranch());
    if (sub === 'r' && id) {
      const d = await api('GET', '/transport/routes/' + id), r = d.route;
      out.append(h('p', {}, h('a', { href: '#/transport' }, 'Back')), h('div', { class: 'card' }, h('h2', {}, r.name), h('p', { class: 'muted small' }, [r.plate, r.driver_name, r.driver_phone].filter(Boolean).join(' · ') + ' · ' + d.riders.length + ' of ' + r.capacity + ' seats'),
        h('div', { class: 'actions' }, w ? h('button', { class: 'btn sm', onclick: () => dialogForm('Add stop', [field('Name', 'name', { required: true, max: 80 }), field('Stop number', 'seq', { type: 'number', min: 1, value: d.stops.length + 1 }), field('Pickup time', 'pickup_time', { type: 'time', value: '06:45' })], (v) => api('POST', '/transport/routes/' + id + '/stops', v), 'Save') }, 'Add stop') : null,
          w ? h('button', { class: 'btn sm alt', onclick: async () => { const cur = (await api('GET', '/transport/routes/' + id + '/driver')).driver; dialogForm('Driver login' + (cur && cur.active ? ' (now: ' + cur.username + ')' : ''), [field('Driver name', 'name', { required: true, max: 80, value: cur ? cur.name : '' }), field('Username', 'username', { required: true, max: 40, value: cur ? cur.username : '' }), field('Password (8 or more)', 'password', { type: 'password', required: true, max: 200, auto: 'new-password' })], (v) => api('POST', '/transport/routes/' + id + '/driver', v), 'Save login'); } }, 'Driver login') : null,
          w && d.stops.length ? h('button', { class: 'btn sm alt', onclick: async () => { const sd = await api('GET', '/students'); dialogForm('Assign a student', [field('Student', 'student_id', { options: opt(sd.students, (x) => x.full_name + ' (' + x.student_no + ')') }), field('Stop', 'stop_id', { options: opt(d.stops, (x) => x.seq + '. ' + x.name + ' ' + x.pickup_time) })], (v) => api('POST', '/transport/riders', { student_id: Number(v.student_id), route_id: Number(id), stop_id: Number(v.stop_id) }), 'Assign'); } }, 'Assign student') : null,
          h('button', { class: 'btn sm alt', onclick: () => download('transport') }, 'CSV'))),
        h('div', { class: 'card' }, h('h2', {}, 'Stops'), d.stops.length ? d.stops.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, x.seq + '. ' + x.name), h('b', {}, x.pickup_time))) : h('p', { class: 'muted' }, 'No stops yet.')),
        h('div', { class: 'card' }, h('h2', {}, 'Riders today'), d.riders.length ? d.riders.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.full_name), h('div', { class: 'muted small' }, x.seq + '. ' + x.stop + (x.today ? ' · ' + x.today.replace(/,/g, ', ').replace(/_/g, ' ') : ''))),
          w ? h('button', { class: 'btn sm', onclick: () => dialogForm('Bus log: ' + x.full_name, [field('What happened', 'kind', { options: [['boarded', 'Got on the bus'], ['dropped_off', 'Dropped off'], ['absent', 'Did not take the bus']] })], (v) => api('POST', '/transport/log', { student_id: x.id, kind: v.kind }), 'Save and tell parent') }, 'Log') : null)) : h('p', { class: 'muted' }, 'No riders yet.')));
    } else {
      const d = await api('GET', '/transport/routes');
      out.append(h('p', { class: 'muted small' }, 'Live bus tracking needs a GPS tracker on each bus. Until then, staff log boarding and drop-off and parents get a notice.'),
        w ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('Add route', [field('Name', 'name', { required: true, max: 60 }), field('Plate', 'plate', { max: 20 }), field('Driver', 'driver_name', { max: 80 }), field('Driver phone', 'driver_phone', { max: 30 }), field('Seats', 'capacity', { type: 'number', min: 1, value: 30 })], (v) => api('POST', '/transport/routes', v), 'Save') }, 'Add route')) : '',
        h('div', { class: 'card' }, d.routes.length ? d.routes.map((x) => h('a', { class: 'item', href: '#/transport/r/' + x.id }, h('div', { class: 'main' }, h('b', {}, x.name), h('div', { class: 'muted small' }, (x.driver_name || 'no driver') + ' · ' + x.stops + ' stops')), h('span', { class: 'muted small' }, x.riders + '/' + x.capacity))) : h('p', { class: 'muted' }, 'No routes yet.')));
    }
    return ['transport', out];
  }

  const dayOf = (iso) => (iso || '').slice(0, 16).replace('T', ' ');
  function certificateWindow(c) {
    const w = window.open('', '_blank'); if (!w) { toast('Allow pop-ups to print the certificate'); return; }
    const esc = (t) => String(t).replace(/[&<>"]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x]));
    w.document.write('<!doctype html><meta charset="utf-8"><title>Certificate</title><style>body{font-family:Georgia,serif;text-align:center;padding:60px 30px;border:8px double #14532d;margin:20px}h1{font-size:34px;color:#14532d}h2{font-size:30px;margin:30px 0}p{font-size:18px}</style><body><p>' + esc(c.school) + '</p><h1>Certificate of participation</h1><p>This certifies that</p><h2>' + esc(c.student) + '</h2><p>took part in</p><h2>' + esc(c.event) + '</h2><p>' + esc(c.held_on) + '</p><script>window.onload=function(){window.print()}<\/script></body>');
    w.document.close();
  }
  const qrBox = (code, label) => { const d = h('div', { class: 'qrbox' }); d.innerHTML = window.MIS_QR.svg(code, 200); d.append(h('div', { class: 'muted small' }, label || code)); return d; };

  async function events(sub, id) {
    const w = can('events:write');
    const out = h('div', {}, h('h1', {}, 'Events'), needBranch());
    if (sub === 'e' && id) {
      const d = await api('GET', '/events/' + id), e = d.event, open = e.status === 'open';
      out.append(h('p', {}, h('a', { href: '#/events' }, 'Back')), h('div', { class: 'card' }, h('div', { class: 'row sp', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, e.title), badge(e.status, open ? 'ok' : 'warn')), h('p', { class: 'muted small' }, e.held_on + (e.location ? ' · ' + e.location : '') + ' · ' + d.registrations.length + (e.capacity ? ' of ' + e.capacity : '') + ' registered'), e.description ? h('p', {}, e.description) : null,
        w ? h('div', { class: 'actions' }, h('button', { class: 'btn sm', onclick: async () => { const sd = await api('GET', '/students'); dialogForm('Register a student', [field('Student', 'student_id', { options: opt(sd.students, (x) => x.full_name + ' (' + x.student_no + ')') })], (v) => api('POST', '/events/' + id + '/register', { student_id: Number(v.student_id) }), 'Register'); } }, 'Register student'),
          h('button', { class: 'btn sm alt', onclick: () => dialogForm('Check in', [field('Ticket code or Smart ID code', 'code', { required: true, max: 60 })], async (v) => { const c = v.code.trim(); const r = await api('POST', '/events/' + id + '/checkin', c.startsWith('EV-') ? { token: c } : { code: c }); toast(r.student + ' checked in'); }, 'Check in') }, 'Scan / check in'),
          h('button', { class: 'btn sm alt', onclick: () => { if (open && !confirm('Close registration for this event? You can reopen it later.')) return; act(() => api('POST', '/events/' + id + '/status', { status: open ? 'closed' : 'open' }), 'Saved'); } }, open ? 'Close registration' : 'Reopen'),
          h('button', { class: 'btn sm alt', onclick: () => download('event_attendance') }, 'CSV')) : null),
        h('div', { class: 'card' }, h('h2', {}, 'Registered'), d.registrations.length ? d.registrations.map((r) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, r.full_name), h('div', { class: 'muted small' }, r.student_no)), r.checked_in_at ? badge('attended', 'ok') : badge('not yet', 'warn'),
          r.checked_in_at ? h('button', { class: 'btn sm alt', onclick: async () => { try { certificateWindow((await api('GET', '/events/' + id + '/certificate/' + r.student_id)).certificate); } catch (x) { toast(x.message); } } }, 'Certificate') : null)) : h('p', { class: 'muted' }, 'Nobody yet.')),
        h('div', { class: 'card' }, h('div', { class: 'row sp', style: 'margin:0 0 6px' }, h('h2', { style: 'margin:0' }, 'Photos and videos'), w ? h('button', { class: 'btn sm', onclick: () => dialogForm('Add a link', [field('Link (https://)', 'url', { required: true, max: 500 }), field('Caption', 'caption', { max: 150 })], (v) => api('POST', '/events/' + id + '/media', v), 'Add') }, 'Add link') : null),
          h('p', { class: 'muted small' }, 'Links to files kept in the school drive or on YouTube. Uploading files here needs file storage, which is not connected.'), d.media.length ? d.media.map((m) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('a', { href: m.url, target: '_blank', rel: 'noopener noreferrer' }, m.caption || m.url)), w ? h('button', { class: 'btn sm alt', onclick: () => act(() => api('DELETE', '/events/' + id + '/media/' + m.id), 'Removed') }, 'Remove') : null)) : h('p', { class: 'muted' }, 'Nothing yet.')));
    } else {
      const d = await api('GET', '/events');
      out.append(w ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('New event', [field('Title', 'title', { required: true, max: 120 }), field('Date', 'held_on', { type: 'date', value: todayStr(), required: true }), field('Place', 'location', { max: 100 }), field('Seats (0 = no limit)', 'capacity', { type: 'number', min: 0, value: 0 }), field('About', 'description', { area: true, max: 1000 })], (v) => api('POST', '/events', v), 'Create') }, 'New event')) : '',
        h('div', { class: 'card' }, d.events.length ? d.events.map((e) => h('a', { class: 'item', href: '#/events/e/' + e.id }, h('div', { class: 'main' }, h('b', {}, e.title), h('div', { class: 'muted small' }, e.held_on + ' · ' + e.registered + ' registered · ' + e.checked_in + ' attended')), badge(e.status, e.status === 'open' ? 'ok' : 'warn'))) : h('p', { class: 'muted' }, 'No events yet.')));
    }
    return ['events', out];
  }

  async function smartid() {
    const d = await api('GET', '/smartid'), out = h('div', {}, h('h1', {}, 'Smart ID'), needBranch());
    out.append(h('p', { class: 'muted small' }, 'Each card is a QR code. NFC cards use the same code but need a reader and writer. Deactivating a card works at once.'),
      h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: async () => { const sd = await api('GET', '/students'); dialogForm('Issue a card', [field('Student', 'student_id', { options: opt(sd.students, (x) => x.full_name + ' (' + x.student_no + ')') })], async (v) => { const r = await api('POST', '/smartid/issue', { student_id: Number(v.student_id) }); toast('Card issued: ' + r.code); }, 'Issue (replaces the old card)'); } }, 'Issue student card'),
        h('button', { class: 'btn alt', onclick: () => dialogForm('Scan at the gate', [field('Card code', 'code', { required: true, max: 60 })], async (v) => { const r = await api('POST', '/smartid/gate', { code: v.code.trim() }); toast((r.name || 'Staff') + ': ' + r.note); }, 'Scan') }, 'Gate scan'),
        h('button', { class: 'btn alt', onclick: () => download('smart_ids') }, 'CSV')),
      h('div', { class: 'card' }, d.cards.length ? d.cards.map((c) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, c.holder), h('div', { class: 'muted small' }, c.kind + ' · ' + c.code + (c.status === 'deactivated' ? ' · ' + c.reason : ''))), badge(c.status, c.status === 'active' ? 'ok' : 'bad'),
        c.status === 'active' ? h('button', { class: 'btn sm alt', onclick: () => { const dlg = modal('Card: ' + c.holder, h('div', {}, qrBox(c.code, c.code), h('div', { class: 'actions' }, h('button', { class: 'btn danger', onclick: () => dialogForm('Deactivate card', [field('Reason', 'reason', { value: 'lost', max: 100 })], (v) => api('POST', '/smartid/' + c.id + '/deactivate', v), 'Deactivate now') }, 'Deactivate'), h('button', { class: 'btn alt', onclick: () => dlg.close() }, 'Close')))); } }, 'Show') : null)) : h('p', { class: 'muted' }, 'No cards yet.')));
    return ['smartid', out];
  }

  async function comms() {
    const w = can('comms:write');
    const [d, ob] = await Promise.all([api('GET', '/comms/messages'), api('GET', '/comms/outbox')]);
    const out = h('div', {}, h('h1', {}, 'Announcements'), needBranch());
    out.append(w ? h('p', {}, h('button', { class: 'btn', onclick: async () => { const cl = (await api('GET', '/classes')).classes; dialogForm('New announcement', [field('Type', 'kind', { options: [['announcement', 'Announcement'], ['emergency', 'Emergency alert (needs acknowledgement)']] }), field('To', 'audience', { options: [['all', 'Everyone in the branch'], ['parents', 'Parents'], ['staff', 'Staff'], ['students', 'Students'], ['class', 'One class']] }), field('Class (only for One class)', 'class_id', { options: opt(cl, (c) => c.grade_name + ' ' + c.name, 'None') }), field('Title', 'title', { required: true, max: 120 }), field('Message', 'body', { area: true, max: 2000, required: true }), field('Also queue SMS (sent by hand until a provider is connected)', 'sms', { options: [['', 'No'], ['1', 'Yes']] }), field('Also queue WhatsApp', 'wa', { options: [['', 'No'], ['1', 'Yes']] }), field('Also queue email', 'em', { options: [['', 'No'], ['1', 'Yes']] })],
        async (v) => { const ch = ['in_app']; if (v.sms) ch.push('sms'); if (v.wa) ch.push('whatsapp'); if (v.em) ch.push('email'); const r = await api('POST', '/comms/send', { kind: v.kind, audience: v.audience, class_id: v.class_id ? Number(v.class_id) : undefined, title: v.title, body: v.body, channels: ch }); toast('Sent to ' + r.recipients + ' people'); }, 'Send'); } }, 'New announcement')) : '',
      ob.outbox.length ? h('div', { class: 'card' }, h('h2', {}, 'Waiting to send by hand (' + ob.outbox.length + ')'), h('p', { class: 'muted small' }, ob.note), h('p', {}, h('button', { class: 'btn sm alt', onclick: () => download('outbox') }, 'CSV')), ob.outbox.slice(0, 30).map((o) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, o.channel + ' to ' + o.address), h('div', { class: 'muted small' }, o.title)), w ? h('button', { class: 'btn sm', onclick: () => act(() => api('POST', '/comms/outbox/' + o.id + '/sent', {}), 'Marked sent') }, 'Sent') : null))) : null,
      h('div', { class: 'card' }, h('h2', {}, 'History'), d.messages.length ? d.messages.map((m) => { const inapp = (m.stats.channels.find((c) => c.channel === 'in_app') || {}).n || 0; return h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, m.title), h('div', { class: 'muted small' }, dayOf(m.created_at) + ' · ' + m.audience + ' · ' + inapp + ' in app' + (m.kind === 'emergency' ? ' · ' + m.stats.acknowledged + ' acknowledged' : '') + ' · by ' + m.by)), m.kind === 'emergency' ? badge('emergency', 'bad') : null); }) : h('p', { class: 'muted' }, 'Nothing sent yet.')));
    return ['comms', out];
  }

  async function chat(sub, id) {
    const out = h('div', {}, h('h1', {}, 'Messages'));
    const mod = has('super_admin', 'branch_admin'), talk = has('parent', 'teacher');
    if (sub === 't' && id) {
      const d = await api('GET', '/chat/threads/' + id), box = h('input', { placeholder: 'Write a message', 'aria-label': 'Message', maxlength: 1000 });
      const mItem = (m) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, m.sender_id === d.me ? 'You' : m.sender), h('div', {}, m.body), h('div', { class: 'muted small' }, dayOf(m.ts))), m.status === 'held' ? badge('waiting for a moderator', 'warn') : null);
      const list = h('div', { class: 'card', id: 'chat-list', 'aria-live': 'polite' }, d.messages.length ? d.messages.map(mItem) : h('p', { class: 'muted', id: 'chat-empty' }, 'No messages yet.'));
      out.append(h('p', {}, h('a', { href: '#/chat' }, 'Back')), list,
        d.thread.parent_id === d.me || d.thread.teacher_id === d.me ? h('form', { class: 'card', onsubmit: async (e) => { e.preventDefault(); if (!box.value.trim()) return; try { const r = await api('POST', '/chat/threads/' + id + '/messages', { body: box.value }); if (r.status === 'held') toast('Held for a moderator: ' + r.reason); render(); } catch (x) { toast(x.message); } } }, h('div', { class: 'field' }, box), h('button', { class: 'btn', type: 'submit' }, 'Send')) : null);
      // Live updates: ask for messages newer than the last one every 5 seconds while this page is open and visible.
      let last = d.messages.reduce((a, m) => Math.max(a, m.id), 0);
      if (d.thread.parent_id === d.me || d.thread.teacher_id === d.me) api('POST', '/chat/threads/' + id + '/read', {}).then(updateChatBadge).catch(() => {});
      chatTimer = setInterval(async () => {
        if (document.hidden || location.hash !== '#/chat/t/' + id || !document.getElementById('chat-list')) return;
        try {
          const r = await api('GET', '/chat/threads/' + id + '/poll?after=' + last), fresh = r.messages.filter((m) => m.id > last);
          if (!fresh.length) return;
          const e0 = document.getElementById('chat-empty'); if (e0) e0.remove();
          const lst = document.getElementById('chat-list'); fresh.forEach((m) => { if (m.sender_id !== d.me) lst.append(mItem(m)); else if (!lst.querySelector('[data-m="' + m.id + '"]')) lst.append(mItem(m)); });
          last = fresh[fresh.length - 1].id; api('POST', '/chat/threads/' + id + '/read', {}).then(updateChatBadge).catch(() => {});
        } catch { /* try again next time */ }
      }, 5000);
    } else {
      const [d, held, who, un] = await Promise.all([api('GET', '/chat/threads'), mod ? api('GET', '/chat/held') : { held: [] }, talk ? api('GET', '/chat/teachers') : { people: [] }, talk ? api('GET', '/chat/unread') : { threads: [] }]);
      const unreadBy = Object.fromEntries(un.threads.map((x) => [x.thread_id, x.unread]));
      out.append(talk ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('Start a conversation', [field('With', 'k', { options: who.people.map((p) => [p.student_id + ':' + p.user_id, p.name + (has('parent') ? ' (about ' + p.student_id + ')' : '')]) })], async (v) => { const [s, u] = v.k.split(':'); const r = await api('POST', '/chat/threads', { student_id: Number(s), with_user_id: Number(u) }); location.hash = '#/chat/t/' + r.id; }, 'Open') }, 'New message')) : '',
        mod ? h('div', { class: 'card' }, h('h2', {}, 'Waiting for a moderator (' + held.held.length + ')'), h('p', { class: 'muted small' }, 'Messages with a link, a phone number or a blocked word are held here.'), held.held.length ? held.held.map((m) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, m.sender + ' about ' + m.student), h('div', {}, m.body), h('div', { class: 'muted small' }, m.reason)), h('button', { class: 'btn sm', onclick: () => act(() => api('POST', '/chat/messages/' + m.id + '/moderate', { decision: 'approved' }), 'Approved') }, 'Approve'), h('button', { class: 'btn sm alt', onclick: () => act(() => api('POST', '/chat/messages/' + m.id + '/moderate', { decision: 'rejected' }), 'Rejected') }, 'Reject'))) : h('p', { class: 'muted' }, 'Nothing waiting.')) : '',
        talk ? h('div', { class: 'card' }, d.threads.length ? d.threads.map((t) => h('a', { class: 'item', href: '#/chat/t/' + t.id }, h('div', { class: 'main' }, h('b', {}, t.other), h('div', { class: 'muted small' }, t.student + (t.last ? ' · ' + t.last.slice(0, 50) : ''))), unreadBy[t.id] ? badge(unreadBy[t.id] + ' new', 'warn') : null)) : h('p', { class: 'muted' }, 'No conversations yet.')) : '');
    }
    return ['chat', out];
  }

  // ---------- LMS: courses, lessons, quizzes, discussion, certificates, homework hand-in, statistics ----------
  const AUTHORS = ['super_admin', 'branch_admin', 'teacher'];
  const progressBar = (p, label) => h('div', { class: 'pbar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': p, 'aria-label': label || 'Progress' }, h('div', { style: 'width:' + Math.max(0, Math.min(100, p)) + '%' }));
  const fmtDay = (iso) => (iso ? String(iso).slice(0, 10) : 'never');
  function videoEmbed(url) {
    let m = /^https:\/\/(?:www\.)?youtube\.com\/watch\?(?:.*&)?v=([\w-]{6,15})/.exec(url) || /^https:\/\/youtu\.be\/([\w-]{6,15})/.exec(url);
    if (m) return h('iframe', { class: 'video', src: 'https://www.youtube-nocookie.com/embed/' + m[1], title: 'Video lesson', allowfullscreen: true, loading: 'lazy', referrerpolicy: 'strict-origin-when-cross-origin' });
    if (/\.(mp4|webm)(\?|$)/i.test(url)) return h('video', { class: 'video', src: url, controls: true, preload: 'metadata' });
    return null;
  }
  async function lmsNewCourse() {
    const cls = (await api('GET', '/classes')).classes;
    if (!cls.length) { toast('Add a class first (Academics).'); return; }
    const subj = h('select', { id: 'nc-sub', name: 'subject_id' });
    const load = async (cid) => { const d = await api('GET', '/classes/' + cid); subj.replaceChildren(...d.subjects.filter((s) => has('super_admin', 'branch_admin') || s.teacher_id === session.user.id).map((s) => h('option', { value: s.subject_id }, s.name))); if (!subj.children.length) subj.append(h('option', { value: '' }, 'No subject of yours in this class')); };
    const cs = h('select', { id: 'nc-class', name: 'class_id', onchange: (e) => load(e.target.value) }, cls.map((c) => h('option', { value: c.id }, c.grade_name + ' ' + c.name)));
    load(cls[0].id);
    dialogForm('New course', [h('div', { class: 'field' }, h('label', { for: 'nc-class' }, 'Class'), cs), h('div', { class: 'field' }, h('label', { for: 'nc-sub' }, 'Subject'), subj), field('Course title', 'title', { required: true, max: 120 }), field('What students will learn', 'description', { area: true, max: 1000 })],
      async (v) => { const r = await api('POST', '/lms/courses', v); location.hash = '#/lms/c/' + r.id; }, 'Create course');
  }
  function lessonDialog(courseId, l) {
    const kinds = [['text', 'Reading (text)'], ['video', 'Video (https link)'], ['link', 'Web resource (https link)']];
    dialogForm(l ? 'Edit lesson' : 'Add lesson', [field('Title', 'title', { required: true, max: 120, value: l && l.title }), field('Type', 'kind', { options: kinds, value: l ? l.kind : 'text' }),
      field('Text (for reading lessons)', 'body', { area: true, max: 6000, value: l && l.body }), field('Link (for video or web resource)', 'url', { type: 'url', max: 500, value: l && l.url, mode: 'url' }), field('Minutes to finish', 'minutes', { type: 'number', min: 1, value: l ? l.minutes : 5 })],
      (v) => (l ? api('PUT', '/lms/lessons/' + l.id, v) : api('POST', '/lms/courses/' + courseId + '/lessons', v)), l ? 'Save' : 'Add lesson');
  }
  function quizDialog(courseId) {
    const qs = [];
    const box = h('div', {});
    const addQ = () => {
      const t = h('textarea', { 'aria-label': 'Question', maxlength: 400, required: true }), ops = [0, 1, 2, 3].map((i) => h('input', { 'aria-label': 'Option ' + (i + 1), maxlength: 200, placeholder: 'Option ' + (i + 1) }));
      const sel = h('select', { 'aria-label': 'Correct option' }, ops.map((_, i) => h('option', { value: i }, 'Correct: option ' + (i + 1))));
      const pts = h('input', { type: 'number', min: 1, max: 10, value: 1, 'aria-label': 'Points' });
      const kind = h('select', { 'aria-label': 'Question type' }, h('option', { value: 'mc' }, 'Multiple choice'), h('option', { value: 'written' }, 'Written answer (you grade it)'));
      const model = h('input', { 'aria-label': 'Model answer', maxlength: 500, placeholder: 'Model answer for grading (students see it after grading)' });
      const mcBox = h('div', {}, ops.map((o) => h('div', { class: 'field' }, o)), h('div', { class: 'field' }, sel)), wBox = h('div', { class: 'field', hidden: true }, model);
      kind.onchange = () => { mcBox.hidden = kind.value === 'written'; wBox.hidden = kind.value !== 'written'; };
      qs.push({ t, ops, sel, pts, kind, model });
      box.append(h('fieldset', { class: 'qbox' }, h('legend', {}, 'Question ' + qs.length), h('div', { class: 'field' }, kind), h('div', { class: 'field' }, t), mcBox, wBox, h('label', { class: 'small muted' }, 'Points ', pts)));
    };
    addQ(); addQ();
    const chk = (id, label, on) => h('label', { class: 'small', style: 'display:flex;gap:8px;align-items:center;min-height:44px' }, h('input', { id, type: 'checkbox', checked: on }), label);
    const f = h('div', {}, h('div', { class: 'field' }, h('label', { for: 'qz-t' }, 'Quiz title'), h('input', { id: 'qz-t', maxlength: 120 })),
      h('div', { class: 'grid2' }, h('div', { class: 'field' }, h('label', { for: 'qz-p' }, 'Pass mark (%)'), h('input', { id: 'qz-p', type: 'number', min: 1, max: 100, value: 60 })), h('div', { class: 'field' }, h('label', { for: 'qz-m' }, 'Time limit (minutes, 0 = none)'), h('input', { id: 'qz-m', type: 'number', min: 0, max: 240, value: 0 }))),
      h('div', { class: 'field' }, h('label', { for: 'qz-a' }, 'Tries allowed (0 = as many as they like)'), h('input', { id: 'qz-a', type: 'number', min: 0, max: 20, value: 0 })),
      chk('qz-s', 'Shuffle questions and options for each student', false), chk('qz-r', 'Show the right answers after a try', true), box,
      h('p', { class: 'muted small' }, 'Leave an option empty to use fewer than 4. Each multiple choice question needs 2 or more options.'));
    const err = errBox();
    let dlg;
    const save = h('button', { class: 'btn', type: 'button', onclick: async () => {
      err.hidden = true;
      try {
        const questions = qs.map((q) => { if (q.kind.value === 'written') return { kind: 'written', text: q.t.value, model_answer: q.model.value, points: Number(q.pts.value) }; const options = q.ops.map((o) => o.value.trim()); const keep = options.map((o, i) => [o, i]).filter((x) => x[0]); return { text: q.t.value, options: keep.map((x) => x[0]), correct_index: keep.findIndex((x) => x[1] === Number(q.sel.value)), points: Number(q.pts.value) }; });
        if (questions.some((q) => q.kind !== 'written' && q.correct_index < 0)) throw new Error('The correct option cannot be empty.');
        const g = (i) => document.getElementById(i);
        await api('POST', '/lms/courses/' + courseId + '/quizzes', { title: g('qz-t').value, pass_pct: Number(g('qz-p').value), time_limit_min: Number(g('qz-m').value || 0), max_attempts: Number(g('qz-a').value || 0), shuffle: g('qz-s').checked, show_answers: g('qz-r').checked, questions });
        dlg.close(); render();
      } catch (e) { err.textContent = e.message; err.hidden = false; }
    } }, 'Save quiz');
    dlg = modal('New quiz', h('div', {}, err, f, h('div', { class: 'row' }, save, h('button', { class: 'btn alt', type: 'button', onclick: () => addQ() }, 'Add question'), closeBtn(() => dlg))));
  }
  async function lms(sub, id) {
    if (sub === 'c' && id) return lmsCourse(id);
    if (sub === 'quiz' && id) return lmsQuiz(id);
    if (sub === 'grade' && id) return lmsGrade(id);
    if (sub === 'forum' && id) return lmsForum(id);
    if (sub === 'learners' && id) return lmsLearners(id);
    if (sub === 'cert' && id) return lmsCert(id);
    const d = await api('GET', '/lms/courses');
    const out = h('div', {}, h('h1', {}, 'Courses'), needBranch());
    if (has(...AUTHORS)) out.append(h('p', {}, h('button', { class: 'btn', onclick: lmsNewCourse }, 'New course'), ' ', has('super_admin', 'executive', 'branch_admin', 'principal', 'teacher') ? h('a', { class: 'btn alt', href: '#/lmsstats' }, 'Statistics') : null));
    const student = has('student', 'parent');
    out.append(h('div', { class: 'card' }, d.courses.length ? d.courses.map((c) => h('a', { class: 'item', href: '#/lms/c/' + c.id + (c.student_id && has('parent') ? '?s=' + c.student_id : '') },
      h('div', { class: 'main' }, h('b', {}, c.title), h('div', { class: 'muted small' }, [c.subject_name, c.grade_name ? c.grade_name + ' ' + c.class_name : c.class_name, c.student_name, c.lessons + ' lessons', c.quizzes + ' quizzes'].filter(Boolean).join(' · ')),
        student ? [progressBar(c.progress.percent, c.title + ' progress'), h('div', { class: 'muted small' }, c.progress.percent + '% done')] : (c.status === 'published' ? h('div', { class: 'muted small' }, c.learners + ' learners · average progress ' + pctText(c.avg_progress) + ' · ' + c.completed + ' finished') : null)),
      student ? (c.certificate ? badge('certificate', 'ok') : null) : badge(c.status, c.status === 'published' ? 'ok' : 'warn'))) : h('p', { class: 'muted' }, student ? 'No courses yet. Your teachers will add them here.' : 'No courses yet. Create the first one.')));
    return ['lms', out];
  }
  async function lmsCourse(id) {
    const d = await api('GET', '/lms/courses/' + id), c = d.course, st = !!d.progress, edit = c.can_edit;
    const out = h('div', {}, h('p', {}, h('a', { href: '#/lms' }, 'All courses')), h('h1', {}, c.title), h('p', { class: 'muted' }, [c.subject_name, c.grade_name + ' ' + c.class_name].join(' · ') + (edit ? '' : '')), c.description ? h('p', {}, c.description) : null);
    if (st) out.append(h('div', { class: 'card' }, h('div', { class: 'row sp' }, h('b', {}, d.progress.percent + '% complete'), h('span', { class: 'muted small' }, d.progress.lessons_done + ' of ' + d.progress.lessons + ' lessons · ' + d.progress.quizzes_passed + ' of ' + d.progress.quizzes + ' quizzes passed')), progressBar(d.progress.percent, 'Course progress'),
      d.certificate ? h('p', {}, h('a', { class: 'btn', href: '#/lms/cert/' + id + (has('parent') ? '?s=' + d.student_id : '') }, 'View certificate')) : h('p', { class: 'muted small' }, 'Finish every lesson and pass every quiz to earn your certificate.')));
    if (edit) out.append(h('div', { class: 'row', style: 'margin-bottom:12px' }, h('button', { class: 'btn sm', onclick: () => lessonDialog(id) }, 'Add lesson'), h('button', { class: 'btn sm alt', onclick: () => quizDialog(id) }, 'Add quiz'),
      h('button', { class: 'btn sm alt', onclick: () => dialogForm('Course details', [field('Title', 'title', { required: true, max: 120, value: c.title }), field('Description', 'description', { area: true, max: 1000, value: c.description })], (v) => api('PUT', '/lms/courses/' + id, v), 'Save') }, 'Edit details'),
      c.status === 'published' ? h('button', { class: 'btn sm alt', onclick: () => { if (confirm('Archive this course? Students will no longer see it.')) act(() => api('PUT', '/lms/courses/' + id, { status: 'archived' }), 'Course archived'); } }, 'Archive')
        : h('button', { class: 'btn sm', onclick: () => act(() => api('PUT', '/lms/courses/' + id, { status: 'published' }), 'Published. Students are notified.') }, 'Publish'),
      h('a', { class: 'btn sm alt', href: '#/lms/learners/' + id }, 'Learners')));
    if (edit && c.status !== 'published') out.append(h('p', { class: 'note' }, 'This course is a draft. Only staff can see it until you publish.'));
    out.append(h('div', { class: 'card' }, h('h2', {}, 'Lessons'), d.lessons.length ? d.lessons.map((l, i) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('a', { class: 't', href: '#/lms/c/' + id + '/' + l.id }, (i + 1) + '. ' + l.title), h('div', { class: 'muted small' }, ({ text: 'Reading', video: 'Video', link: 'Web resource' })[l.kind] + ' · ' + l.minutes + ' min'),
      edit ? h('div', { class: 'row', style: 'margin-top:8px;flex-wrap:wrap' }, h('button', { class: 'btn sm alt', 'aria-label': 'Move up', disabled: i === 0, onclick: () => act(() => api('POST', '/lms/lessons/' + l.id + '/move', { dir: 'up' })) }, 'Up'), h('button', { class: 'btn sm alt', 'aria-label': 'Move down', disabled: i === d.lessons.length - 1, onclick: () => act(() => api('POST', '/lms/lessons/' + l.id + '/move', { dir: 'down' })) }, 'Down'),
        h('button', { class: 'btn sm alt', onclick: () => lessonDialog(id, l) }, 'Edit'), h('button', { class: 'btn sm alt', onclick: () => { if (confirm('Delete this lesson?')) act(() => api('DELETE', '/lms/lessons/' + l.id), 'Lesson deleted'); } }, 'Delete')) : null),
      st ? (l.done ? badge('done', 'ok') : badge('to do', 'warn')) : null)) : h('p', { class: 'muted' }, 'No lessons yet.')));
    out.append(h('div', { class: 'card' }, h('h2', {}, 'Quizzes'), d.quizzes.length ? d.quizzes.map((z) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('a', { class: 't', href: '#/lms/quiz/' + z.id }, z.title), h('div', { class: 'muted small' }, z.questions + ' questions · pass mark ' + z.pass_pct + '%' + (st ? (z.attempts ? ' · best ' + z.best + '%' : ' · not tried') : ' · ' + z.attempts + ' attempts' + (z.pending ? ' · ' + z.pending + ' to grade' : '')))),
      st ? (z.passed ? badge('passed', 'ok') : z.attempts ? badge('try again', 'warn') : null) : edit ? h('button', { class: 'btn sm alt', onclick: () => { if (confirm('Delete this quiz?')) act(() => api('DELETE', '/lms/quizzes/' + z.id), 'Quiz deleted'); } }, 'Delete') : null)) : h('p', { class: 'muted' }, 'No quizzes yet.')),
      h('p', {}, h('a', { class: 'btn alt', href: '#/lms/forum/' + id }, 'Discussion (' + d.forum_posts + ')')));
    return ['lms', out];
  }
  async function lmsLesson(courseId, lessonId) {
    const d = await api('GET', '/lms/courses/' + courseId), i = d.lessons.findIndex((x) => String(x.id) === String(lessonId));
    if (i < 0) return ['lms', h('p', {}, 'Lesson not found.')];
    const l = d.lessons[i], st = !!d.progress && has('student'), emb = l.kind === 'video' ? videoEmbed(l.url) : null;
    const prev = d.lessons[i - 1], next = d.lessons[i + 1];
    return ['lms', h('div', {}, h('p', {}, h('a', { href: '#/lms/c/' + courseId }, d.course.title)), h('h1', {}, l.title), h('p', { class: 'muted small' }, 'Lesson ' + (i + 1) + ' of ' + d.lessons.length + ' · ' + l.minutes + ' min'),
      h('div', { class: 'card' }, l.body ? h('div', { class: 'prose' }, l.body.split(/\n{2,}/).map((p) => h('p', {}, p))) : null, emb, l.url && !emb ? h('p', {}, h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer' }, l.kind === 'video' ? 'Open the video' : 'Open the resource')) : null,
        l.kind === 'video' && emb ? h('p', { class: 'muted small' }, 'Progress counts when you press "Mark as done". The app cannot see how much of the video you watched.') : null,
        st ? (l.done ? h('p', {}, badge('Done', 'ok')) : h('button', { class: 'btn', onclick: () => act(() => api('POST', '/lms/lessons/' + l.id + '/complete', {}), 'Lesson done') }, 'Mark as done')) : null),
      h('div', { class: 'row sp' }, prev ? h('a', { class: 'btn alt', href: '#/lms/c/' + courseId + '/' + prev.id }, 'Previous') : h('span', {}), next ? h('a', { class: 'btn', href: '#/lms/c/' + courseId + '/' + next.id }, 'Next lesson') : h('a', { class: 'btn', href: '#/lms/c/' + courseId }, 'Back to course')))];
  }
  async function lmsQuiz(id) {
    const d = await api('GET', '/lms/quizzes/' + id), student = has('student'), qz = d.quiz;
    const rules = [qz.time_limit_min ? qz.time_limit_min + ' minute limit' : null, qz.shuffle ? 'questions are shuffled' : null, qz.max_attempts ? qz.max_attempts + ' tries' : 'unlimited tries', qz.show_answers ? 'right answers shown after a try' : 'right answers hidden', qz.has_written ? 'has written answers a teacher grades' : null].filter(Boolean).join(' · ');
    const out = h('div', {}, h('p', {}, h('a', { href: '#/lms/c/' + qz.course_id }, 'Back to course')), h('h1', {}, qz.title), h('p', { class: 'muted small' }, 'Pass mark ' + qz.pass_pct + '%. ' + rules + '.'));
    if (!student) {
      out.append(h('div', { class: 'card' }, d.questions.map((q, n) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, (n + 1) + '. ' + q.text + ' (' + q.points + ' pt)'), q.kind === 'written' ? h('div', { class: 'muted' }, 'Written answer. Model answer: ' + (q.model_answer || 'none')) : q.options.map((o, i) => h('div', { class: i === q.correct_index ? '' : 'muted' }, (i === q.correct_index ? 'Correct: ' : '') + o)))))));
      if (qz.has_written) out.append(h('p', {}, h('a', { class: 'btn', href: '#/lms/grade/' + id }, 'Grade written answers')));
      return ['lms', out];
    }
    const past = d.attempts.length ? h('div', { class: 'card' }, h('h2', {}, 'Your tries'), d.attempts.map((a) => h('div', { class: 'item' }, h('div', { class: 'main' }, a.pending ? 'Waiting for your teacher to grade' : a.pct + '% (' + a.points + ' of ' + a.total + ')', h('div', { class: 'muted small' }, a.submitted_at.slice(0, 16).replace('T', ' '))), badge(a.pending ? 'pending' : a.passed ? 'passed' : 'not passed', a.pending ? 'warn' : a.passed ? 'ok' : 'bad')))) : null;
    const form = (questions, run) => {
      const ans = {}, box = h('div', { class: 'card' });
      let timer = null, submitted = false;
      const result = h('div', { role: 'status', 'aria-live': 'polite' });
      const clock = run && run.deadline ? h('div', { class: 'note', role: 'timer', 'aria-live': 'off', style: 'position:sticky;top:0;z-index:5' }) : null;
      questions.forEach((q, n) => box.append(h('fieldset', { class: 'qbox' }, h('legend', {}, (n + 1) + '. ' + q.text + (q.points > 1 ? ' (' + q.points + ' pt)' : '')),
        q.kind === 'written' ? h('textarea', { 'aria-label': 'Your answer to question ' + (n + 1), maxlength: 2000, rows: 4, oninput: (e) => { ans[q.id] = e.target.value; } }) : q.options.map((o, i) => h('label', { class: 'item opt' }, h('input', { type: 'radio', name: 'q' + q.id, onchange: () => { ans[q.id] = i; } }), h('div', { class: 'main' }, o))))));
      const submit = async (auto) => {
        if (submitted) return;
        const unanswered = questions.filter((q) => ans[q.id] === undefined || ans[q.id] === '').length;
        if (!auto && unanswered && !confirm(unanswered + ' question(s) have no answer. They score zero. Submit anyway?')) return;
        submitted = true; clearInterval(timer); btn.disabled = true;
        try {
          const r = await api('POST', '/lms/quizzes/' + id + '/attempt', { answers: ans, run_id: run ? run.run_id : undefined });
          result.replaceChildren(h('div', { class: 'card ' + (r.pending ? '' : r.passed ? 'okc' : 'warnc') }, h('h2', {}, r.late ? 'Time was up' : r.pending ? 'Sent. Waiting for your teacher' : r.passed ? 'Passed' : 'Not passed yet'), r.note ? h('p', {}, r.note) : null, h('p', {}, h('b', {}, r.pct + '%'), ' (' + r.points + ' of ' + r.total + ' points). Pass mark ' + r.pass_pct + '%.'),
            r.review.map((q, n) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, (n + 1) + '. ' + q.text), q.kind === 'written' ? h('div', { class: 'small' }, 'Your answer: ' + (q.answer || 'none')) : h('div', { class: 'small' }, (q.right ? 'Right: ' : q.chosen === null ? 'No answer.' : 'Your answer: ' + q.options[q.chosen] + '.') + (q.correct_index === null || q.right ? (q.correct_index === null ? '' : q.options[q.correct_index]) : ' Correct: ' + q.options[q.correct_index]))), q.kind === 'written' ? badge('to be graded', 'warn') : badge(q.right ? 'right' : 'wrong', q.right ? 'ok' : 'bad'))),
            h('p', {}, h('a', { class: 'btn', href: '#/lms/c/' + qz.course_id }, 'Back to course'), ' ', h('button', { class: 'btn alt', onclick: render }, 'Back to quiz'))));
          box.hidden = true; if (clock) clock.hidden = true; result.scrollIntoView({ block: 'start' });
        } catch (x) { toast(x.message); submitted = false; btn.disabled = false; }
      };
      const btn = h('button', { class: 'btn', onclick: () => submit(false) }, 'Submit answers');
      box.append(btn);
      if (clock) {
        const skew = Date.parse(run.server_time) - Date.now(), end = Date.parse(run.deadline);
        const tick = () => { const left = Math.round((end - (Date.now() + skew)) / 1000); if (left <= 0) { clock.textContent = 'Time is up. Sending your answers.'; submit(true); return; } clock.textContent = 'Time left: ' + Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'); clock.setAttribute('aria-label', Math.ceil(left / 60) + ' minutes left'); };
        tick(); timer = setInterval(tick, 1000);
        window.addEventListener('hashchange', () => clearInterval(timer), { once: true });
      }
      return h('div', {}, clock, box, result);
    };
    if (d.questions.length) { out.append(...[past, form(d.questions, null)].filter(Boolean)); return ['lms', out]; }
    const left = qz.max_attempts ? qz.max_attempts - d.runs_used : null;
    const start = h('button', { class: 'btn', onclick: async (e) => { e.target.disabled = true; try { const run = await api('POST', '/lms/quizzes/' + id + '/start', {}); const holder = h('div', {}, form(run.questions, run)); startCard.replaceWith(holder); } catch (x) { toast(x.message); e.target.disabled = false; } } }, 'Start quiz');
    const startCard = h('div', { class: 'card' }, h('h2', {}, d.question_count + ' questions'), h('p', {}, qz.time_limit_min ? 'The timer starts when you press Start and does not stop if you leave the page. Your answers are sent when time runs out.' : 'There is no time limit.'), left !== null ? h('p', { class: 'small' }, left > 0 ? left + ' of ' + qz.max_attempts + ' tries left.' : 'You have used all your tries.') : null, left === 0 ? null : start);
    out.append(...[past, startCard].filter(Boolean));
    return ['lms', out];
  }
  async function lmsGrade(id) {
    const d = await api('GET', '/lms/quizzes/' + id + '/grading');
    const out = h('div', {}, h('p', {}, h('a', { href: '#/lms/quiz/' + id }, 'Back to quiz')), h('h1', {}, 'Grade: ' + d.quiz.title), h('p', { class: 'muted small' }, d.pending + ' answer(s) waiting.'));
    out.append(h('div', { class: 'card' }, d.answers.length ? d.answers.map((a) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, a.full_name), h('div', { class: 'small' }, a.text), h('div', {}, a.answer || h('span', { class: 'muted' }, 'No answer')), a.model_answer ? h('div', { class: 'muted small' }, 'Model answer: ' + a.model_answer) : null, a.feedback ? h('div', { class: 'small' }, 'Feedback: ' + a.feedback) : null),
      a.score === null ? h('button', { class: 'btn sm', onclick: () => dialogForm('Grade ' + a.full_name, [field('Score (0 to ' + a.points + ')', 'score', { type: 'number', min: 0, value: 0, required: true }), field('Feedback', 'feedback', { max: 500 })], (v) => api('PUT', '/lms/attempts/' + a.attempt_id + '/written/' + a.question_id, { score: Number(v.score), feedback: v.feedback }), 'Save grade') }, 'Grade') : badge(a.score + ' / ' + a.points, 'ok'))) : h('p', { class: 'muted' }, 'No written answers yet.')));
    return ['lms', out];
  }
  async function lmsForum(id) {
    const d = await api('GET', '/lms/courses/' + id + '/forum'), cd = await api('GET', '/lms/courses/' + id);
    const out = h('div', {}, h('p', {}, h('a', { href: '#/lms/c/' + id }, cd.course.title)), h('h1', {}, 'Discussion'));
    const reply = (parent) => dialogForm(parent ? 'Reply' : 'New post', [field(parent ? 'Your reply' : 'Your question or idea', 'body', { area: true, max: 1000, required: true })], (v) => api('POST', '/lms/courses/' + id + '/forum', { body: v.body, parent_id: parent }), 'Post');
    const post = (p) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('div', { class: 'small muted' }, p.author + (['teacher', 'branch_admin', 'super_admin'].includes(p.author_role) ? ' (staff)' : '') + ' · ' + p.created_at.slice(0, 16).replace('T', ' ')),
      p.hidden ? h('div', { class: 'muted' }, 'Hidden by a teacher' + (p.hidden_reason ? ': ' + p.hidden_reason : '') + (p.body && d.can_moderate ? '. Text: ' + p.body : '')) : h('div', {}, p.body)),
      d.can_moderate ? h('button', { class: 'btn sm alt', onclick: () => { if (p.hidden) act(() => api('POST', '/lms/forum/' + p.id + '/hide', { hidden: false }), 'Post shown'); else { const r = prompt('Why hide this post? (optional)'); if (r !== null) act(() => api('POST', '/lms/forum/' + p.id + '/hide', { reason: r }), 'Post hidden'); } } }, p.hidden ? 'Show' : 'Hide') : null);
    if (d.can_post) out.append(h('p', {}, h('button', { class: 'btn', onclick: () => reply(null) }, 'New post')));
    out.append(...(d.threads.length ? d.threads.map((t) => h('div', { class: 'card' }, post(t), t.replies.map((r) => h('div', { style: 'margin-left:18px;border-left:3px solid var(--line);padding-left:8px' }, post(r))), d.can_post && !t.hidden ? h('button', { class: 'btn sm alt', style: 'margin-top:8px', onclick: () => reply(t.id) }, 'Reply') : null)) : [h('div', { class: 'card' }, h('p', { class: 'muted' }, 'No posts yet.' + (d.can_post ? ' Ask the first question.' : '')))]), h('p', { class: 'muted small' }, 'Be kind. Teachers can hide posts. Do not share phone numbers or private details.'));
    return ['lms', out];
  }
  async function lmsLearners(id) {
    const d = await api('GET', '/lms/courses/' + id + '/learners'), cd = await api('GET', '/lms/courses/' + id);
    return ['lms', h('div', {}, h('p', {}, h('a', { href: '#/lms/c/' + id }, cd.course.title)), h('h1', {}, 'Learners'), h('div', { class: 'card scroll' }, h('table', { class: 'tbl' }, h('tr', {}, ['Student', 'Progress', 'Lessons', 'Quizzes passed', 'Quiz average', 'Last activity', 'Certificate'].map((x) => h('th', { scope: 'col' }, x))),
      d.learners.map((r) => h('tr', {}, h('td', {}, r.full_name), h('td', {}, r.percent + '%'), h('td', {}, r.lessons_done + '/' + r.lessons), h('td', {}, r.quizzes_passed + '/' + r.quizzes), h('td', {}, pctText(r.quiz_avg)), h('td', {}, fmtDay(r.last_activity)), h('td', {}, r.certificate ? 'Yes' : 'No'))))), h('p', { class: 'muted small' }, 'Sorted with the least progress first.'))];
  }
  async function lmsCert(id) {
    const s = new URLSearchParams(location.hash.split('?')[1] || '').get('s');
    const d = await api('GET', '/lms/courses/' + id + '/certificate' + (s ? '?student_id=' + s : ''));
    return ['lms', h('div', {}, h('p', { class: 'noprint' }, h('a', { href: '#/lms/c/' + id }, 'Back to course')), h('div', { class: 'cert' }, h('div', { class: 'small' }, d.school), h('h1', {}, 'Certificate of completion'), h('p', {}, 'This certifies that'), h('div', { class: 'who2' }, d.student), h('p', {}, 'has completed all lessons and quizzes of'), h('div', { class: 'what' }, d.course), h('p', { class: 'muted' }, d.subject + ' · ' + d.branch), h('p', { class: 'small' }, 'Issued ' + d.issued_at.slice(0, 10) + ' · Code ' + d.code)),
      h('p', { class: 'noprint' }, h('button', { class: 'btn', onclick: () => window.print() }, 'Print or save as PDF'), ' ', h('span', { class: 'muted small' }, 'Staff can check the code under Courses.')))];
  }
  // ----- teaching: grading queue and weekly lesson plans -----
  async function teaching(sub) {
    // The review handler accepts only these roles, so the buttons follow the handler, not a read permission.
    const tch = has('teacher'), rev = has('super_admin', 'branch_admin', 'principal'), canMark = can('homework:write');
    // The marking queue needs homework:write. A reviewer without it opens on lesson plans instead of a 403.
    const tab = sub === 'plans' || !canMark ? 'plans' : '';
    const out = h('div', {}, h('h1', {}, 'Teaching'), needBranch(), h('div', { class: 'tabs' }, [['', 'To mark'], ['plans', 'Lesson plans']].filter(([k]) => k !== '' || canMark).map(([k, t]) => h('a', { href: '#/teacher' + (k ? '/' + k : ''), class: tab === k ? 'on' : '' }, t))));
    if (tab === 'plans') {
      const d = await api('GET', '/lesson-plans');
      const fields = (p = {}) => [field('Topic', 'topic', { required: true, max: 150, value: p.topic }), field('Objectives', 'objectives', { area: true, max: 1000, value: p.objectives }), field('Activities', 'activities', { area: true, max: 1500, value: p.activities }), field('Resources', 'resources', { max: 500, value: p.resources }), field('Homework', 'homework_note', { max: 500, value: p.homework_note })];
      const add = async () => { const cls = (await api('GET', '/classes')).classes, subs = (await api('GET', '/subjects')).subjects; dialogForm('New lesson plan', [field('Class', 'class_id', { options: cls.map((c) => [c.id, c.grade_name + ' ' + c.name]) }), field('Subject', 'subject_id', { options: subs.map((x) => [x.id, x.name]) }), field('Any day in the week', 'week_of', { type: 'date', required: true })].concat(fields()), (v) => api('POST', '/lesson-plans', { ...v, class_id: Number(v.class_id), subject_id: Number(v.subject_id) }), 'Save draft'); };
      const colour = { draft: '', submitted: 'warn', approved: 'ok', returned: 'bad' };
      out.append(tch ? h('p', {}, h('button', { class: 'btn', onclick: add }, 'New lesson plan')) : '', h('div', { class: 'card' }, d.plans.length ? d.plans.map((p) => h('div', { class: 'item', style: 'flex-wrap:wrap' }, h('div', { class: 'main' }, h('b', {}, p.topic), h('div', { class: 'muted small' }, ['Week of ' + p.week_of, p.grade_name + ' ' + p.class_name, p.subject_name, rev ? p.teacher_name : ''].filter(Boolean).join(' · ')), p.objectives ? h('div', { class: 'small' }, p.objectives) : null, p.review_note ? h('div', { class: 'note' }, 'Reviewer: ' + p.review_note) : null), badge(p.status, colour[p.status]),
        h('div', { class: 'actions', style: 'width:100%;margin-top:6px' }, tch && (p.status === 'draft' || p.status === 'returned') ? [h('button', { class: 'btn sm', onclick: () => act(() => api('POST', '/lesson-plans/' + p.id + '/submit', {}), 'Sent for review') }, 'Submit'), ' ', h('button', { class: 'btn sm alt', onclick: () => dialogForm('Edit lesson plan', fields(p), (v) => api('PUT', '/lesson-plans/' + p.id, v), 'Save') }, 'Edit'), ' ', h('button', { class: 'btn sm alt', onclick: () => confirm('Delete this plan?') && act(() => api('DELETE', '/lesson-plans/' + p.id), 'Deleted') }, 'Delete')] : null,
          rev && p.status === 'submitted' ? [h('button', { class: 'btn sm', onclick: () => act(() => api('POST', '/lesson-plans/' + p.id + '/review', { decision: 'approved' }), 'Approved') }, 'Approve'), ' ', h('button', { class: 'btn sm alt', onclick: () => dialogForm('Return the plan', [field('What should change?', 'note', { required: true, max: 400 })], (v) => api('POST', '/lesson-plans/' + p.id + '/review', { decision: 'returned', note: v.note }), 'Return') }, 'Return')] : null))) : h('p', { class: 'muted' }, 'No lesson plans yet.')));
    } else {
      const d = await api('GET', '/teacher/queue');
      out.append(h('p', { class: 'muted small' }, d.total ? d.total + ' waiting to be marked.' : 'Nothing waiting. All marked.'),
        h('div', { class: 'card' }, h('h2', {}, 'Homework hand-ins (' + d.homework.length + ')'), d.homework.length ? d.homework.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.full_name), h('div', { class: 'muted small' }, [x.title, x.class_name, x.subject_name, x.late ? 'late' : ''].filter(Boolean).join(' · '))), h('a', { class: 'btn sm', href: '#/homework/sub/' + x.homework_id }, 'Mark'))) : h('p', { class: 'muted' }, 'None.')),
        h('div', { class: 'card' }, h('h2', {}, 'Written quiz answers (' + d.written.length + ')'), d.written.length ? d.written.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.full_name), h('div', { class: 'muted small' }, [x.title, x.course_title, x.class_name].filter(Boolean).join(' · '))), h('a', { class: 'btn sm', href: '#/lms/grade/' + x.quiz_id }, 'Mark'))) : h('p', { class: 'muted' }, 'None.')));
    }
    return ['teacher', out];
  }
  // ----- office: approvals, visitors, alumni, student import -----
  async function office(sub) {
    const adm = can('students:write'), org = has('super_admin', 'branch_admin', 'principal', 'executive');
    const tabs = [['', 'Approvals']].concat(org ? [['visitors', 'Visitors'], ['alumni', 'Alumni']] : []).concat(adm ? [['import', 'Import students']] : []);
    const out = h('div', {}, h('h1', {}, 'Office'), needBranch(), h('div', { class: 'tabs' }, tabs.map(([k, t]) => h('a', { href: '#/office' + (k ? '/' + k : ''), class: (sub || '') === k ? 'on' : '' }, t))));
    if (sub === 'visitors' && org) {
      const d = await api('GET', '/visitors');
      out.append(adm ? h('p', {}, h('button', { class: 'btn', onclick: () => dialogForm('Check in a visitor', [field('Full name', 'full_name', { required: true, max: 100 }), field('Phone', 'phone', { type: 'tel', max: 30 }), field('ID number', 'id_no', { max: 30 }), field('Purpose', 'purpose', { required: true, max: 200 }), field('Person visited', 'host', { max: 100 }), field('Badge number', 'badge', { max: 20 })], (v) => api('POST', '/visitors', v), 'Check in') }, 'Check in a visitor')) : null,
        h('div', { class: 'card' }, h('h2', {}, 'Today: ' + d.inside + ' inside'), d.visitors.length ? d.visitors.map((v) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, v.full_name), h('div', { class: 'muted small' }, [v.purpose, v.host ? 'to see ' + v.host : '', v.student ? 'about ' + v.student : '', v.badge ? 'badge ' + v.badge : '', 'in ' + v.in_at.slice(11, 16) + (v.out_at ? ', out ' + v.out_at.slice(11, 16) : '')].filter(Boolean).join(' · '))), v.out_at ? badge('left') : (adm ? h('button', { class: 'btn sm', onclick: () => act(() => api('POST', '/visitors/' + v.id + '/out', {}), 'Checked out') }, 'Check out') : badge('inside', 'warn')))) : h('p', { class: 'muted' }, 'No visitors today.')));
    } else if (sub === 'alumni' && org) {
      const q = new URLSearchParams((location.hash.split('?')[1] || '')).get('q') || '', d = await api('GET', '/alumni?q=' + encodeURIComponent(q));
      out.append(h('form', { class: 'card', onsubmit: (e) => { e.preventDefault(); location.hash = '#/office/alumni?q=' + encodeURIComponent(e.target.q.value); } }, h('div', { class: 'field' }, h('input', { name: 'q', value: q, placeholder: 'Search name, employer or studies', 'aria-label': 'Search alumni' })), h('button', { class: 'btn', type: 'submit' }, 'Search')),
        h('div', { class: 'card' }, d.alumni.length ? d.alumni.map((a) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, a.full_name), h('div', { class: 'muted small' }, [a.left_year ? 'left ' + a.left_year : '', a.study, a.employer, a.email, a.phone].filter(Boolean).join(' · ') || 'No details yet')), adm ? h('button', { class: 'btn sm alt', onclick: () => dialogForm('Alumni: ' + a.full_name, [field('Email', 'email', { type: 'email', value: a.email, max: 120 }), field('Phone', 'phone', { value: a.phone, max: 30 }), field('Employer', 'employer', { value: a.employer, max: 120 }), field('Studies', 'study', { value: a.study, max: 120 }), field('Note', 'note', { value: a.note, max: 500 })], (v) => api('PUT', '/alumni/' + a.id, v), 'Save') }, 'Edit') : null)) : h('p', { class: 'muted' }, 'No graduated students found. Mark a student Graduated on the student page.')));
    } else if (sub === 'import' && adm) {
      const cls = (await api('GET', '/classes')).classes, res = h('div', { 'aria-live': 'polite' }), ta = h('textarea', { rows: 8, 'aria-label': 'CSV text', placeholder: 'full_name,dob,gender,national_id\nOmar Ali,2016-02-02,male,' }), fi = h('input', { type: 'file', accept: '.csv,text/csv', id: 'csvf' }), sel = h('select', { 'aria-label': 'Class' }, h('option', { value: '' }, 'Do not enrol'), cls.map((c) => h('option', { value: c.id }, c.grade_name + ' ' + c.name)));
      fi.addEventListener('change', async () => { if (fi.files[0]) ta.value = await fi.files[0].text(); });
      const run = async (dry) => { try { const r = await api('POST', '/students/import', { csv: ta.value, class_id: sel.value ? Number(sel.value) : undefined, dry_run: dry }); res.replaceChildren(h('div', { class: r.errors.length ? 'err' : 'note' }, dry ? (r.valid + ' of ' + r.rows + ' rows are valid.' + (r.errors.length ? ' Fix these first:' : ' Press Import.')) : r.imported + ' students imported.'), r.errors.map((x) => h('div', { class: 'small' }, 'Row ' + x.row + ': ' + x.error))); if (!dry) toast(r.imported + ' students imported'); } catch (e) { res.replaceChildren(h('div', { class: 'err' }, e.message)); } };
      out.append(h('div', { class: 'card' }, h('p', { class: 'muted small' }, 'First row: full_name, dob (YYYY-MM-DD), gender (male or female). Optional: national_id, nationality, medical_notes. Up to 1000 rows. Check first, then import. If one row fails nothing is added.'), h('div', { class: 'field' }, h('label', { for: 'csvf' }, 'CSV file'), fi), h('div', { class: 'field' }, h('label', {}, 'Or paste the rows'), ta), h('div', { class: 'field' }, h('label', {}, 'Enrol all in'), sel), h('div', { class: 'actions' }, h('button', { class: 'btn alt', type: 'button', onclick: () => run(true) }, 'Check'), h('button', { class: 'btn', type: 'button', onclick: () => { if (confirm('Import these students?')) run(false); } }, 'Import')), res));
    } else {
      const d = await api('GET', '/approvals');
      const decide = (r, dec) => dialogForm((dec === 'approved' ? 'Approve' : 'Reject') + ' request', [field('Note (optional)', 'note', { max: 300 })], (v) => api('POST', '/approvals/' + r.id + '/decide', { decision: dec, note: v.note }), dec === 'approved' ? 'Approve' : 'Reject');
      const ask = (kind) => kind === 'grade' ? dialogForm('Ask for a grade change', [field('Assessment number', 'assessment_id', { type: 'number', min: 1, required: true }), field('Student number', 'student_id', { type: 'number', min: 1, required: true }), field('New score', 'new_score', { type: 'number', step: '0.01', min: 0, required: true }), field('Reason', 'reason', { required: true, max: 300 })], (v) => api('POST', '/approvals', { kind: 'grade_change', assessment_id: Number(v.assessment_id), student_id: Number(v.student_id), new_score: Number(v.new_score), reason: v.reason }), 'Send for approval')
        : dialogForm('Ask for a refund', [field('Invoice number', 'invoice_id', { type: 'number', min: 1, required: true }), field('Amount to refund', 'amount', { type: 'number', step: '0.01', min: 0.01, required: true }), field('Reason', 'reason', { required: true, max: 300 })], (v) => api('POST', '/approvals', { kind: 'refund', invoice_id: Number(v.invoice_id), amount: Number(v.amount), reason: v.reason }), 'Send for approval');
      out.append(has('teacher') || has('finance') || adm ? h('p', {}, has('teacher') || adm ? h('button', { class: 'btn', onclick: () => ask('grade') }, 'Ask for grade change') : null, ' ', has('finance') || adm ? h('button', { class: 'btn alt', onclick: () => ask('refund') }, 'Ask for refund') : null) : null,
        h('p', { class: 'muted small' }, 'A second person must approve a score change or a refund. You cannot approve your own request.'),
        h('div', { class: 'card' }, d.requests.length ? d.requests.map((r) => h('div', { class: 'item', style: 'flex-wrap:wrap' }, h('div', { class: 'main' }, h('b', {}, (r.kind === 'refund' ? 'Refund ' + money(Math.round(r.amount * 100)) : 'Score ' + r.old_value + ' to ' + r.amount) + ' · ' + r.student), h('div', { class: 'muted small' }, r.reason + ' · by ' + r.requested_name + (r.decided_name ? ' · decided by ' + r.decided_name : '') + (r.decision_note ? ': ' + r.decision_note : ''))), badge(r.status, r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'bad' : 'warn'),
          adm && r.status === 'pending' ? h('div', { class: 'actions', style: 'width:100%;margin-top:6px' }, h('button', { class: 'btn sm', onclick: () => decide(r, 'approved') }, 'Approve'), h('button', { class: 'btn sm alt', onclick: () => decide(r, 'rejected') }, 'Reject')) : null)) : h('p', { class: 'muted' }, 'No requests.')));
    }
    return ['office', out];
  }

  // ----- homework hand-in and grading -----
  const readB64 = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(new Error('Could not read the file')); r.readAsDataURL(file); });
  async function prepFile(file) {
    if (/^image\/(jpeg|png)$/.test(file.type)) {
      const url = URL.createObjectURL(file), img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not open the image')); i.src = url; });
      const k = Math.min(1, 1280 / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
      let q = 0.75, data = cv.toDataURL('image/jpeg', q).split(',')[1];
      while (data.length > 400000 && q > 0.3) { q -= 0.15; data = cv.toDataURL('image/jpeg', q).split(',')[1]; }
      return { file_data: data, file_mime: 'image/jpeg', file_name: file.name.replace(/\.\w+$/, '') + '.jpg' };
    }
    if (file.size > 300000) throw new Error('This file is over 300 KB. Use a smaller file or send a photo.');
    return { file_data: await readB64(file), file_mime: file.type || 'text/plain', file_name: file.name };
  }
  async function fetchFile(hwId, sid) {
    try { const f = await api('GET', '/homework/' + hwId + '/submissions/' + sid + '/file'); const bin = atob(f.file_data), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); const a = h('a', { href: URL.createObjectURL(new Blob([bytes], { type: f.file_mime })), download: f.file_name }); document.body.append(a); a.click(); a.remove(); } catch (e) { toast(e.message); }
  }
  async function myHomework() {
    const d = await api('GET', '/my/homework');
    const label = { todo: ['to do', 'warn'], overdue: ['overdue', 'bad'], submitted: ['handed in', ''], graded: ['graded', 'ok'] };
    return ['myhw', h('div', {}, h('h1', {}, 'My homework'), h('div', { class: 'card' }, d.homework.length ? d.homework.map((x) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, x.title), h('div', { class: 'muted small' }, x.subject_name + ' · due ' + x.due_on + (x.late ? ' · handed in late' : '')), x.details ? h('div', { class: 'small' }, x.details) : null, x.rubric ? h('div', { class: 'small muted' }, 'How it is marked (out of ' + x.max_score + '): ' + x.rubric) : null,
      x.graded_at ? h('div', { class: 'small' }, h('b', {}, 'Score ' + x.score + '/' + x.max_score), x.feedback ? ' · ' + x.feedback : '') : null),
      badge(label[x.state][0], label[x.state][1]),
      x.state !== 'graded' ? h('button', { class: 'btn sm' + (x.submitted_at ? ' alt' : ''), onclick: () => {
        const err = errBox(), fi = h('input', { type: 'file', id: 'hw-file', accept: 'image/*,application/pdf,text/plain', 'aria-describedby': 'hw-hint' }); let dlg;
        const f = h('form', { novalidate: true, onsubmit: async (e) => { e.preventDefault(); err.hidden = true; const btn = e.submitter; btn.disabled = true; try { const body = { body: f.elements.body.value }; if (fi.files[0]) Object.assign(body, await prepFile(fi.files[0])); const r = await api('POST', '/my/homework/' + x.id + '/submit', body); dlg.close(); toast(r.late ? 'Handed in. It is marked late.' : 'Handed in on time.'); render(); } catch (z) { err.textContent = z.message; err.hidden = false; } finally { btn.disabled = false; } } },
          err, h('div', { class: 'field' }, h('label', { for: 'hw-body' }, 'Your answer'), h('textarea', { id: 'hw-body', name: 'body', maxlength: 3000 }, x.body || '')), h('div', { class: 'field' }, h('label', { for: 'hw-file' }, 'Photo or file (optional)'), fi, h('div', { id: 'hw-hint', class: 'muted small' }, 'Photos are shrunk for you. Other files: PDF or text, up to 300 KB.' + (x.file_name ? ' You already attached ' + x.file_name + '. Choose a new file to replace it, or leave empty to keep none.' : ''))),
          h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, x.submitted_at ? 'Hand in again' : 'Hand in'), closeBtn(() => dlg)));
        dlg = modal(x.title, f);
      } }, x.submitted_at ? 'Change' : 'Hand in') : null)) : h('p', { class: 'muted' }, 'No homework yet.'))) ];
  }
  async function hwSubmissions(id) {
    const d = await api('GET', '/homework/' + id + '/submissions'), hw = d.homework;
    return ['homework', h('div', {}, h('p', {}, h('a', { href: '#/homework' }, 'Back to homework')), h('h1', {}, hw.title), h('p', { class: 'muted small' }, 'Due ' + hw.due_on + ' · marked out of ' + hw.max_score + (hw.rubric ? ' · ' + hw.rubric : '')),
      hw.can_grade ? h('p', {}, h('button', { class: 'btn sm alt', onclick: () => dialogForm('How it is marked', [field('Rubric (shown to students)', 'rubric', { area: true, max: 1000, value: hw.rubric }), field('Maximum score', 'max_score', { type: 'number', min: 1, value: hw.max_score })], (v) => api('PUT', '/homework/' + id + '/rubric', { rubric: v.rubric, max_score: Number(v.max_score) }), 'Save') }, 'Rubric and maximum score')) : null,
      h('div', { class: 'card' }, d.submissions.map((s) => h('div', { class: 'item' }, h('div', { class: 'main' }, h('b', {}, s.full_name), h('div', { class: 'muted small' }, s.submitted_at ? 'Handed in ' + s.submitted_at.slice(0, 16).replace('T', ' ') + (s.late ? ' (late)' : '') : 'Not handed in'), s.body ? h('div', { class: 'small' }, s.body) : null,
        s.file_name ? h('button', { class: 'btn sm alt', onclick: () => fetchFile(id, s.student_id) }, 'Open ' + s.file_name) : null, s.graded_at ? h('div', { class: 'small' }, h('b', {}, s.score + '/' + hw.max_score), s.feedback ? ' · ' + s.feedback : '') : null),
        s.submitted_at ? (s.graded_at ? badge('graded', 'ok') : badge('to grade', 'warn')) : (hw.due_on < todayStr() ? badge('missing', 'bad') : badge('waiting', 'warn')),
        s.submitted_at && hw.can_grade ? h('button', { class: 'btn sm', onclick: () => dialogForm('Grade ' + s.full_name, [field('Score (0 to ' + hw.max_score + ')', 'score', { type: 'number', min: 0, step: 'any', required: true, value: s.score }), field('Feedback', 'feedback', { area: true, max: 500, value: s.feedback })], (v) => api('PUT', '/homework/' + id + '/submissions/' + s.student_id, { score: v.score, feedback: v.feedback }), 'Save grade') }, s.graded_at ? 'Change grade' : 'Grade') : null))), h('p', { class: 'muted small' }, 'A graded hand-in is locked for the student.'))];
  }
  // ----- LMS statistics dashboard -----
  async function lmsStats() {
    const d = await api('GET', '/lms/stats'), mx = Math.max(1, ...d.daily.map((x) => x.events));
    const sec = (t, ...k) => h('div', { class: 'card' }, h('h2', {}, t), k);
    const out = h('div', {}, h('p', {}, h('a', { href: '#/lms' }, 'Courses')), h('h1', {}, 'LMS statistics'), needBranch(), h('p', { class: 'muted small' }, d.window + ' Updated ' + d.as_of.slice(0, 16).replace('T', ' ') + ' UTC.'),
      h('div', { class: 'stats' }, stat(pctText(d.learners.active_7d_rate), 'Learners active, 7 days'), stat(pctText(d.completion.avg_progress), 'Average course progress'), stat(pctText(d.completion.completion_rate), 'Courses finished'), stat(pctText(d.quizzes_stats.pass_rate), 'Quiz pass rate'), stat(pctText(d.homework.on_time_rate), 'Homework on time'), stat(d.certificates === undefined ? d.completion.certificates : d.completion.certificates, 'Certificates issued')),
      sec('Reach', h('div', { class: 'stats' }, stat(d.learners.eligible, 'Learners with a course'), stat(d.learners.never_started, 'Never started', d.learners.never_started ? 'neg' : ''), stat(d.learners.active_30d, 'Active, 30 days'), stat(d.content.courses_published, 'Published courses'), stat(d.content.lessons, 'Lessons'), stat(d.content.quizzes, 'Quizzes')),
        d.content.classes_total ? h('p', { class: 'small' }, d.content.classes_with_course + ' of ' + d.content.classes_total + ' classes have a published course.' + (d.classes_without_course.length ? ' Without one: ' + d.classes_without_course.join(', ') + '.' : '')) : null,
        d.content.courses_without_quiz ? h('p', { class: 'small' }, d.content.courses_without_quiz + ' published course(s) have no quiz, so there is no check of learning.') : null),
      sec('Activity, last 14 days', h('div', { class: 'spark', role: 'img', 'aria-label': 'Daily learning activity for 14 days: ' + d.daily.map((x) => x.day.slice(5) + ' ' + x.events).join(', ') }, d.daily.map((x) => h('div', { class: 'col', title: x.day + ': ' + x.events + ' actions, ' + x.learners + ' learners' }, h('div', { style: 'height:' + Math.round((x.events / mx) * 100) + '%' }), h('span', {}, x.day.slice(8))))), h('p', { class: 'muted small' }, 'Actions are lessons done, quiz tries, posts and hand-ins. Opening a course counts as activity too.')),
      sec('Quizzes', h('p', { class: 'small' }, d.quizzes_stats.attempts + ' tries by ' + d.quizzes_stats.takers + ' students. Average best score ' + pctText(d.quizzes_stats.avg_best_score) + '. Tries per student and quiz: ' + (d.quizzes_stats.tries_per_pair === null ? 'no data' : d.quizzes_stats.tries_per_pair) + '.'),
        d.quizzes_stats.hardest.length ? [h('p', { class: 'small muted' }, 'Hardest questions (at least 3 answers). Low numbers mean the question or the lesson needs a look.'), d.quizzes_stats.hardest.map((q) => bar(q.text.slice(0, 70), q.correct_rate || 0, 100, (q.correct_rate === null ? 0 : q.correct_rate) + '% right'))] : h('p', { class: 'muted small' }, 'Not enough quiz answers yet.')),
      sec('Homework', h('div', { class: 'stats' }, stat(d.homework.expected, 'Expected hand-ins'), stat(d.homework.on_time, 'On time'), stat(d.homework.late, 'Late'), stat(d.homework.missing, 'Missing', d.homework.missing ? 'neg' : ''), stat(d.homework.ungraded, 'Waiting for grade'), stat(d.homework.avg_days_to_grade === null ? 'no data' : d.homework.avg_days_to_grade + ' d', 'Days to grade')), h('p', { class: 'muted small' }, 'Counts homework due in the last 60 days. Parents and students are reminded once when homework is due today or tomorrow.')),
      sec('Discussion', h('p', { class: 'small' }, d.forum.threads + ' posts, ' + d.forum.replies + ' replies. ' + d.forum.unanswered_2d + ' posts with no reply for over 2 days.')),
      d.by_class.length ? sec('Progress by class', d.by_class.map((c) => bar(c.class_name, c.avg_progress, 100, c.avg_progress + '% · ' + c.completed + ' finished'))) : null,
      sec('Learners to follow up (' + d.at_risk_total + ')', h('p', { class: 'muted small' }, 'Rule based, not machine learning: no activity in 14 days, or quiz average under 50%. A person decides what to do.'),
        d.at_risk.length ? d.at_risk.map((s) => h('a', { class: 'item', href: '#/student/' + s.student_id }, h('div', { class: 'main' }, h('b', {}, s.full_name), h('div', { class: 'muted small' }, s.class_name + ' · ' + s.progress + '% progress · ' + s.reasons.join(', '))))) : h('p', { class: 'muted' }, 'Nobody flagged.')),
      d.teachers.length ? h('div', { class: 'card scroll' }, h('h2', {}, 'Teachers'), h('table', { class: 'tbl' }, h('tr', {}, ['Teacher', 'Courses', 'Published', 'Homework set', 'Graded', 'To grade'].map((x) => h('th', { scope: 'col' }, x))), d.teachers.map((t) => h('tr', {}, h('td', {}, t.teacher), h('td', {}, t.courses), h('td', {}, t.published), h('td', {}, t.hw_set), h('td', {}, t.graded), h('td', {}, t.backlog))))) : null,
      has('super_admin', 'executive', 'branch_admin', 'principal') ? h('p', {}, h('button', { class: 'btn alt', onclick: async () => { try { const res = await api('GET', '/lms/stats.csv', undefined, true); const a = h('a', { href: URL.createObjectURL(await res.blob()), download: 'lms-progress.csv' }); document.body.append(a); a.click(); a.remove(); } catch (e) { toast(e.message); } } }, 'Download progress CSV')) : null);
    return ['lmsstats', out];
  }


  // ---------- public admissions form (no login) ----------
  // ----- bus driver: own login, own token, own route only -----
  async function driverScreen() {
    const KEY = 'mis-driver', tok = () => sessionStorage.getItem(KEY);
    const call = async (method, path, body) => { const r = await fetch('/api/v1' + path, { method, headers: { 'content-type': 'application/json', ...(tok() ? { authorization: 'Bearer ' + tok() } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (r.status === 401 && tok() && path !== '/driver/login') { sessionStorage.removeItem(KEY); driverScreen(); throw new Error('Please sign in again'); } if (!r.ok) throw new Error(j.error || 'Request failed'); return j; };
    const wrap = (...k) => $app.replaceChildren(h('div', { class: 'auth' }, h('h1', {}, 'Bus driver'), ...k, h('p', {}, h('a', { href: '#/' }, 'Staff and parents: sign in'))));
    if (!tok()) {
      const err = errBox(), f = form([field('Username', 'username', { required: true, max: 40, auto: 'username' }), field('Password', 'password', { type: 'password', required: true, max: 200, auto: 'current-password' })], async (v) => { try { const r = await call('POST', '/driver/login', v); sessionStorage.setItem(KEY, r.token); driverScreen(); } catch (e) { err.hidden = false; err.textContent = e.message; } }, 'Sign in');
      return wrap(h('div', { class: 'card' }, f, err));
    }
    let d; try { d = await call('GET', '/driver/route'); } catch (e) { return; }
    const mark = async (x, kind) => { try { await call('POST', '/driver/log', { student_id: x.id, kind }); toast(x.full_name + ' saved'); driverScreen(); } catch (e) { toast(e.message); } };
    const label = { boarded: 'On the bus', dropped_off: 'Dropped off', absent: 'Absent' };
    const rows = d.riders.map((x) => { const done = (x.today || '').split(',').filter(Boolean); return h('div', { class: 'item', style: 'flex-wrap:wrap' }, h('div', { class: 'main' }, h('b', {}, x.full_name), h('div', { class: 'muted small' }, x.seq + '. ' + x.stop)), done.length ? badge(done.map((k) => label[k]).join(', '), 'ok') : null,
      h('div', { class: 'actions', style: 'width:100%;margin-top:6px' }, ['boarded', 'dropped_off', 'absent'].filter((k) => !done.includes(k)).map((k) => h('button', { class: k === 'absent' ? 'btn sm alt' : 'btn sm', onclick: () => mark(x, k) }, k === 'boarded' ? 'Got on' : k === 'dropped_off' ? 'Dropped off' : 'Absent')))); });
    wrap(h('p', { class: 'muted' }, d.driver + ' · ' + d.route.name + (d.route.plate ? ' · ' + d.route.plate : '')), h('div', { class: 'card' }, d.riders.length ? rows : h('p', { class: 'muted' }, 'No students on this bus yet.')), h('p', {}, h('button', { class: 'btn alt', onclick: () => driverScreen() }, 'Refresh'), ' ', h('button', { class: 'btn alt', onclick: () => { sessionStorage.removeItem(KEY); driverScreen(); } }, 'Sign out')), h('p', { class: 'muted small' }, 'Parents get a message when you tap. GPS tracking is not included.'));
  }
  async function applyScreen() {
    let d; try { d = await api('GET', '/public/admissions'); } catch (e) { $app.replaceChildren(h('div', { class: 'auth' }, h('div', { class: 'err' }, e.message))); return; }
    const wrap = (...k) => $app.replaceChildren(h('div', { class: 'auth' }, h('h1', {}, 'Apply to the school'), ...k, h('p', {}, h('a', { href: '#/' }, 'Staff and parents: sign in'))));
    const hash = location.hash.split('?')[1] || '', st = new URLSearchParams(hash);
    if (location.hash.startsWith('#/apply/status')) {
      const res = h('div', { 'aria-live': 'polite' });
      const f = form([field('Reference (like APP-12)', 'reference', { required: true, max: 20 }), field('Phone number you used', 'phone', { type: 'tel', required: true, max: 30 })], async (v) => { try { const r = await api('GET', '/public/apply-status?reference=' + encodeURIComponent(v.reference) + '&phone=' + encodeURIComponent(v.phone)); res.replaceChildren(h('div', { class: 'card' }, h('b', {}, r.child), h('p', {}, 'Status: ' + r.status + (r.interview_at ? '. Interview: ' + r.interview_at : '')))); } catch (e) { res.replaceChildren(h('div', { class: 'err' }, e.message)); } }, 'Check status');
      return wrap(h('p', { class: 'muted' }, 'Check your application.'), f, res, h('p', {}, h('a', { href: '#/apply' }, 'New application')));
    }
    if (!d.schools.length) return wrap(h('p', { class: 'note' }, 'No school is taking applications right now. Please call the school office.'));
    if (st.get('done')) return wrap(h('div', { class: 'card' }, h('h2', {}, 'Thank you'), h('p', {}, 'Your application was received. Your reference is '), h('p', {}, h('b', {}, st.get('done'))), h('p', { class: 'muted small' }, 'Keep it. The school will call you on the phone number you gave.')), h('p', {}, h('a', { href: '#/apply/status' }, 'Check status later')));
    const sel = d.schools.length > 1 ? field('School', 'branch_id', { options: d.schools.map((x) => [x.branch.id, x.branch.name + (x.branch.city ? ', ' + x.branch.city : '')]) }) : null, one = d.schools[0];
    const f = form([sel, field('Grade', 'grade_id', { options: one.grades.map((g) => [g.id, g.name]) }), field('Child full name', 'applicant_name', { required: true, max: 100, auto: 'off' }), field('Date of birth', 'dob', { type: 'date', required: true }), field('Gender', 'gender', { options: [['male', 'Male'], ['female', 'Female']] }),
      field('Your name', 'guardian_name', { required: true, max: 100, auto: 'name' }), field('Your phone', 'guardian_phone', { type: 'tel', required: true, max: 30, auto: 'tel' }), field('Your email (optional)', 'guardian_email', { type: 'email', max: 120, auto: 'email' }), field('Anything we should know (optional)', 'notes', { area: true, max: 500 }),
      h('div', { style: 'position:absolute;left:-9999px', 'aria-hidden': 'true' }, h('label', {}, 'Leave empty', h('input', { name: 'website', tabindex: '-1', autocomplete: 'off' })))],
      async (v) => { const body = { ...v, grade_id: Number(v.grade_id), branch_id: Number(v.branch_id || one.branch.id) }; const r = await api('POST', '/public/apply', body); location.hash = '#/apply?done=' + encodeURIComponent(r.reference); }, 'Send application');
    if (sel) sel.querySelector('select').addEventListener('change', (e) => { const sc = d.schools.find((x) => String(x.branch.id) === e.target.value); const g = f.querySelector('select[name=grade_id]'); g.replaceChildren(...sc.grades.map((x) => h('option', { value: x.id }, x.name))); });
    wrap(h('p', { class: 'muted' }, 'Fill this form. The school office will contact you.'), f, h('p', {}, h('a', { href: '#/apply/status' }, 'Check an application')));
  }
  let chatTimer = null, chatUnread = 0;
  async function updateChatBadge() {
    if (!session || !has('parent', 'teacher')) return;
    try { chatUnread = (await api('GET', '/chat/unread')).total; } catch { return; }
    const a = document.querySelector('nav a[href="#/chat"]'); if (a) a.textContent = chatUnread ? 'Messages (' + chatUnread + ')' : 'Messages';
  }
  setInterval(() => { if (!document.hidden) updateChatBadge(); }, 20000);
  async function render() {
    if (chatTimer) { clearInterval(chatTimer); chatTimer = null; }
    if (/^#\/driver/.test(location.hash)) return driverScreen();
    if (!session && /^#\/apply/.test(location.hash)) return applyScreen();
    if (!session) return authScreen();
    try {
      if (!branches.length || !session.loaded) { branches = (await api('GET', '/branches')).branches; session.loaded = true; branchSel = sessionStorage.getItem('mis-branch') || (branches.length === 1 && isGlobal() ? String(branches[0].id) : ''); }
      if (!perms.length) perms = (await api('GET', '/me')).perms || [];
      const hash = location.hash.replace(/^#\/?/, '').split('?')[0].split('/'), p = hash[0] || '';
      if (!p && has('parent', 'student')) return (location.hash = '#/portal');
      const map = { teacher: () => teaching(hash[1]), office: () => office(hash[1]), bi: () => bi(hash[1]), events: () => events(hash[1], hash[2]), smartid: () => smartid(), comms: () => comms(), chat: () => chat(hash[1], hash[2]), clinic: () => clinic(hash[1], hash[2]), cafeteria: () => cafeteria(hash[1], hash[2]), transport: () => transport(hash[1], hash[2]), inventory: () => inventory(hash[1], hash[2]), procure: () => procure(hash[1], hash[2]), library: () => library(hash[1], hash[2]), mylib: () => myLibrary(), questions: () => questionBank(), myexams: () => myExams(hash[1]), hr: () => hr(hash[1], hash[2]), grades: () => grades(hash[1], hash[2]), homework: () => hash[1] === 'sub' && hash[2] ? hwSubmissions(hash[2]) : homework(hash[1]), lms: () => hash[1] === 'c' && hash[3] ? lmsLesson(hash[2], hash[3]) : lms(hash[1], hash[2]), lmsstats: () => lmsStats(), ttplan: () => hash[1] === 'date' ? ttPlan(null, hash[2]) : ttPlan(hash[1]), myhw: () => myHomework(), timetable: () => timetable(hash[1]), report: () => reportCard(hash[1]), '': home, students: () => hash[1] ? null : students(), student: () => student(hash[1]), admissions, attendance: () => attendance(hash[1]), fees, academics, admin: () => hash[1] === 'audit' ? auditPage() : admin(), portal, account };
      const fn = map[p] || home, pageKey = PARENT_PAGE[p] || p;
      let r;
      if (!pageAllowed(p, pageKey)) r = [pageKey, h('div', { class: 'card' }, h('h1', {}, 'Not available'), h('p', { class: 'muted' }, 'This page is not part of your role. An admin can give you the permission if you need it.'))];
      else { try { r = await (typeof fn === 'function' ? fn() : fn); } catch (e) { if (/Session ended/.test(String(e.message))) throw e; r = [pageKey, pageError(e)]; } }
      const [active, content] = r || ['', h('p', {}, 'Not found')];
      if (p === 'admin' && !hash[1] && can('audit:read')) content.append(h('p', {}, h('a', { href: '#/admin/audit' }, 'View audit log')));
      try { const al = (await api('GET', '/my/alerts')).alerts.filter((a) => !a.acked); if (al.length) content.prepend(...al.map((a) => h('div', { class: 'err', role: 'alert' }, h('b', {}, 'Emergency: ' + a.title), h('div', {}, a.body), h('button', { class: 'btn sm', onclick: () => act(() => api('POST', '/my/alerts/' + a.id + '/ack', {}), 'Thank you, noted') }, 'I have read this')))); } catch { /* alerts are best effort */ }
      shell(active, content); updateChatBadge();
    } catch (e) { if (session) $app.replaceChildren(h('main', {}, h('div', { class: 'err' }, e.message), h('button', { class: 'btn alt', onclick: render }, 'Try again'), ' ', h('button', { class: 'btn alt', onclick: () => { save(null); render(); } }, 'Sign out'))); }
  }
  window.addEventListener('hashchange', render);
  render();
})();
