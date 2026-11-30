import React, { useEffect, useState } from 'react';
import { api, getSession, setSession, onSession, refreshSession, getBranch, setBranch } from './lib/api.js';
import { t, lang, setLang } from './lib/i18n.js';
import { navFor } from './lib/nav.js';
import { Form, Field, useLoad } from './ui.jsx';
import { PAGES } from './pages/index.jsx';

function useHash() {
  const [h, setH] = useState(location.hash);
  useEffect(() => { const f = () => setH(location.hash); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  const [path, qs] = h.replace(/^#\/?/, '').split('?');
  return { parts: path.split('/'), query: new URLSearchParams(qs || '') };
}

function Login({ rerender }) {
  const [needsCode, setNeedsCode] = useState(false);
  return (
    <div className="auth"><h1>MIS Smart Campus</h1>
      <p><button className="btn sm alt" type="button" onClick={() => { setLang(lang() === 'ar' ? 'en' : 'ar'); rerender(); }}>{lang() === 'ar' ? 'English' : 'العربية'}</button></p>
      <div className="card"><Form label="Sign in" onSubmit={async (v) => {
        try { setSession(await api('POST', '/login', v)); location.hash = '#/'; }
        catch (e) { if (/MFA code required/.test(e.message)) { setNeedsCode(true); throw new Error('Enter the code from your authenticator app'); } throw e; }
      }}>
        <Field label="Username" name="username" required autoComplete="username" />
        <Field label="Password" name="password" type="password" required autoComplete="current-password" />
        {needsCode ? <Field label="Authentication code" name="code" inputMode="numeric" /> : null}
      </Form></div>
      <p><a href="/#/apply">{t('Applying for a place? Apply here')}</a> · <a href="/#/driver">{t('Bus driver')}</a> · <a href="/">{t('Classic version')}</a></p>
    </div>
  );
}

function Shell({ session, children, active, rerender }) {
  const u = session.user, global = ['super_admin', 'executive'].includes(u.role);
  const br = useLoad(() => api('GET', '/branches'), []);
  return (
    <>
      <a className="skip" href="#main">{t('Skip to content')}</a>
      <div className="shell">
        <nav className="nav" aria-label="Main">
          <div className="brand">MIS Smart Campus</div>
          {global && br.data ? <select aria-label="Branch" defaultValue={getBranch()} onChange={(e) => { setBranch(e.target.value); rerender(); }}><option value="">{t('All branches')}</option>{br.data.branches.map((b) => <option key={b.id} value={b.id}>{b.code} {b.name}</option>)}</select> : null}
          {navFor(u.role).map(([k, label]) => <a key={k} href={'#/' + k} className={active === k ? 'on' : ''} aria-current={active === k ? 'page' : undefined}>{t(label)}</a>)}
          <div className="who">{u.name}<br />{u.role.replace('_', ' ')}</div>
        </nav>
        <main id="main" tabIndex={-1}>{children}</main>
      </div>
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
