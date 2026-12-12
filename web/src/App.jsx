import React, { useEffect, useState } from 'react';
import { api, getSession, setSession, onSession, refreshSession, getBranch, setBranch } from './lib/api.js';
import { t, lang, setLang } from './lib/i18n.js';
import { navFor } from './lib/nav.js';
import { Form, Field, useLoad } from './ui.jsx';
import { PAGES } from './pages/index.jsx';
import { Icon, Logo } from './lib/icons.jsx';
import { LogIn } from 'lucide-react';

function useHash() {
  const [h, setH] = useState(location.hash);
  useEffect(() => { const f = () => setH(location.hash); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  const [path, qs] = h.replace(/^#\/?/, '').split('?');
  return { parts: path.split('/'), query: new URLSearchParams(qs || '') };
}

function Login({ rerender }) {
  const [needsCode, setNeedsCode] = useState(false);
  return (
    <div className="auth">
      <section className="auth-hero"><Logo size={26} />
        <div className="spacer" style={{ height: 40 }} /><div><h2>{t('Everything your school needs, in one calm place.')}</h2><p>{t('Attendance, fees, grades, messages and courses for staff, students and families.')}</p></div>
        <small style={{ opacity: .6 }}>MIS Smart Campus</small></section>
      <section className="auth-pane">
        <button className="btn sm alt langbtn" type="button" onClick={() => { setLang(lang() === 'ar' ? 'en' : 'ar'); rerender(); }}>{lang() === 'ar' ? 'English' : 'العربية'}</button>
        <h1>{t('Welcome back')}</h1><p className="muted" style={{ margin: 0 }}>{t('Sign in to continue to your school.')}</p>
        <div className="card"><Form label="Sign in" onSubmit={async (v) => {
          try { setSession(await api('POST', '/login', v)); location.hash = '#/'; }
          catch (e) { if (/MFA code required/.test(e.message)) { setNeedsCode(true); throw new Error('Enter the code from your authenticator app'); } throw e; }
        }}>
          <Field label="Username" name="username" required autoComplete="username" />
          <Field label="Password" name="password" type="password" required autoComplete="current-password" />
          {needsCode ? <Field label="Authentication code" name="code" inputMode="numeric" /> : null}
        </Form></div>
        <div className="auth-links"><a href="/#/apply">{t('Applying for a place? Apply here')}</a><a href="/#/driver">{t('Bus driver')}</a><a href="/">{t('Classic version')}</a></div>
      </section>
    </div>
  );
}

const GROUPS = [['Overview', ['', 'portal', 'bi']], ['Learning', ['students', 'attendance', 'grades', 'lms', 'lmsstats', 'homework', 'myhw', 'myexams', 'questions', 'teacher', 'timetable', 'academics']],
  ['School office', ['admissions', 'fees', 'hr', 'office', 'procure', 'inventory', 'smartid']], ['Campus life', ['chat', 'comms', 'events', 'library', 'mylib', 'clinic', 'cafeteria', 'transport']], ['System', ['admin', 'account']]];
const grouped = (items) => GROUPS.map(([g, ks]) => [g, items.filter((n) => ks.includes(n[0]))]).filter(([, l]) => l.length);
const PRIMARY = ['', 'students', 'attendance', 'fees', 'chat', 'lms', 'portal', 'myhw', 'mylib'];

function Shell({ session, children, active, rerender }) {
  const u = session.user, global = ['super_admin', 'executive'].includes(u.role);
  const br = useLoad(() => api('GET', '/branches'), []);
  const [more, setMore] = useState(false);
  const items = navFor(u.role);
  const prim = PRIMARY.map((k) => items.find((n) => n[0] === k)).filter(Boolean).slice(0, 4);
  const cur = items.find((n) => n[0] === active);
  useEffect(() => { setMore(false); }, [active]);
  // One branch value for the whole shell: the nav picker, the phone topbar bar and the More sheet all read it.
  const [brId, setBrId] = useState(getBranch());
  const chooseBranch = (v) => { setBranch(v); setBrId(v); rerender(); };
  const branches = (br.data && br.data.branches) || [];
  const branchPicker = (id) => <select id={id} aria-label={t('Branch')} value={brId} onChange={(e) => chooseBranch(e.target.value)}><option value="">{t('All branches')}</option>{branches.map((b) => <option key={b.id} value={String(b.id)}>{b.code + ' ' + b.name}</option>)}</select>;
  const branchSel = global && branches.length ? branchPicker() : null;
  return (
    <>
      <a className="skip" href="#main">{t('Skip to content')}</a>
      <div className="topbar"><Logo size={16} /><span className="topbar-title">{cur ? t(cur[1]) : 'MIS Smart Campus'}</span>
        {global && branches.length ? <div className="topbar-branch"><label htmlFor="mis-branchsel">{t('Branch')}</label>{branchPicker('mis-branchsel')}</div> : null}
      </div>
      <div className="shell">
        <nav className="nav" aria-label="Main">
          <div className="brand"><Logo />MIS Smart Campus</div>
          {branchSel}
          {grouped(items).map(([g, list]) => <React.Fragment key={g}><div className="navgroup">{t(g)}</div>{list.map(([k, label]) => <a key={k} href={'#/' + k} className={active === k ? 'on' : ''} aria-current={active === k ? 'page' : undefined}><Icon k={k} size={19} />{t(label)}</a>)}</React.Fragment>)}
          <div className="who"><b>{u.name}</b><span className="muted small">{u.role.replace('_', ' ')}</span></div>
        </nav>
        <main id="main" tabIndex={-1}>{children}</main>
      </div>
      <nav className="tabbar" aria-label="Main">
        {prim.map(([k, label]) => <a key={k} href={'#/' + k} className={active === k ? 'on' : ''} aria-current={active === k ? 'page' : undefined}><span className="ic"><Icon k={k} size={21} /></span>{t(label)}</a>)}
        <button type="button" onClick={() => setMore(true)} className={more || (!prim.some((p) => p[0] === active) && active !== undefined && cur) ? 'on' : ''} aria-haspopup="dialog" aria-expanded={more}><span className="ic"><Icon k="more" size={21} /></span>{t('More')}</button>
      </nav>
      {more ? <><div className="sheet-bg" onClick={() => setMore(false)} /><div className="sheet" role="dialog" aria-label={t('More')}><div className="grip" />
        {branchSel ? <div style={{ marginBottom: 12 }}>{branchSel}</div> : null}
        {grouped(items).map(([g, list]) => <div key={g}><div className="navgroup">{t(g)}</div><div className="tiles">{list.map(([k, label]) => <a key={k} href={'#/' + k} className={active === k ? 'on' : ''}><Icon k={k} size={22} />{t(label)}</a>)}</div></div>)}
        <div className="who">{u.name} &middot; {u.role.replace('_', ' ')}</div></div></> : null}
    </>
  );
}

export default function App() {
  const [, force] = useState(0), rerender = () => force((x) => x + 1);
  useEffect(() => onSession(rerender), []);
  useEffect(() => { const i = setInterval(refreshSession, 10 * 60e3); const v = () => { if (!document.hidden) refreshSession(); }; document.addEventListener('visibilitychange', v); return () => { clearInterval(i); document.removeEventListener('visibilitychange', v); }; }, []);
  const { parts, query } = useHash();
  const session = getSession();
  if (!session) return <Login rerender={rerender} />;
  const key = parts[0] || '';
  const Page = PAGES[key] || PAGES.__classic;
  return <Shell session={session} active={key} rerender={rerender}><Page key={key + parts.join('/') + getBranch()} parts={parts} query={query} user={session.user} /></Shell>;
}
