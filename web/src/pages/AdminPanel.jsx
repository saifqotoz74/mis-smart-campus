import React from 'react';
import { api, useLoad, Screen, Card, Badge, Form, Field, t, fmtDateTime } from '../ui.jsx';
import { getBranch } from '../lib/api.js';

const cap = (s) => t(String(s || '').replace(/_/g, ' '));

function Branches({ user }) {
  const [n, setN] = React.useState(0);
  const st = useLoad(() => api('GET', '/branches'), [n]);
  return (
    <div><h2>{t('Branches')}</h2>
      <Screen state={st}>{(d) => (
        <Card>{d.branches.map((b) => <div className="item" key={b.id}><div className="main"><b>{b.code} {b.name}</b><div className="muted small">{b.city}</div></div><Badge c={b.active ? 'ok' : 'bad'}>{b.active ? t('Active') : t('Closed')}</Badge></div>)}
          {user.role === 'super_admin' && (
            <Form secondary label="Add branch" onSubmit={async (v) => { await api('POST', '/branches', { code: v.code, name: v.name, city: v.city }); setN(n + 1); }}>
              <Field label="Code" name="code" required maxLength="10" />
              <Field label="Name" name="name" required />
              <Field label="City" name="city" />
            </Form>
          )}</Card>
      )}</Screen>
    </div>
  );
}

function Users({ user, onChange }) {
  const [n, setN] = React.useState(0), [err, setErr] = React.useState(''), [msg, setMsg] = React.useState(''), [k, setK] = React.useState(0), [pw, setPw] = React.useState(0);
  const st = useLoad(() => api('GET', '/users'), [n]);
  // Global roles choose the branch a new user belongs to; everyone else is pinned to their own by the server.
  const global = ['super_admin', 'executive'].includes(user.role);
  const br = useLoad(() => api('GET', '/branches'), []);
  const branches = (br.data && br.data.branches) || [];
  const roles = user.role === 'super_admin' ? ['super_admin', 'executive', 'branch_admin', 'principal', 'teacher', 'finance', 'parent', 'student'] : ['principal', 'teacher', 'finance', 'parent', 'student'];
  const act = async (fn, ok) => { setErr(''); setMsg(''); try { await fn(); if (ok) setMsg(ok); setN((x) => x + 1); onChange(); } catch (e) { setErr(e.message); } };
  return (
    <div><h2>{t('Users')}</h2>
      {err && <div className="err" role="alert">{err}</div>}
      {msg && <p className="muted" role="status">{msg}</p>}
      <Screen state={st}>{(d) => (
        <Card>{d.users.map((u) => (
          <div className="item" key={u.id}><div className="main"><b>{u.name}</b>
            <div className="muted small">{[u.username, cap(u.role), u.branch_code].filter(Boolean).join(' · ')}</div>
            {u.id !== user.id && (
              <div className="actions">
                <button type="button" className={'btn ' + (u.active ? 'danger' : 'alt')} onClick={() => { if (u.active && !window.confirm(t('Disable') + ' ' + u.name + '? ' + t('They will be signed out and cannot sign in until you enable them again.'))) return; act(() => api('PATCH', '/users/' + u.id, { active: u.active ? 0 : 1 }), u.active ? t('Disabled') : t('Enabled')); }}>{u.active ? t('Disable') : t('Enable')}</button>
                <button type="button" className="btn alt" onClick={() => { const p = window.prompt(t('New password (8 or more characters) for') + ' ' + u.name); if (p) act(() => api('PATCH', '/users/' + u.id, { password: p }), t('Password changed. They were signed out.')); }}>{t('Reset password')}</button>
              </div>
            )}</div>
            <Badge c={u.active ? 'ok' : 'bad'}>{u.active ? t('Active') : t('Disabled')}</Badge></div>
        ))}
          <h3>{t('Add user')}</h3>
          <Form key={k} label="Create user" onSubmit={async (v) => { if (!v.role) throw new Error(t('Choose a role')); if (global && !v.branch_id) throw new Error(t('Choose a branch')); const body = { name: v.name, username: v.username, password: v.password, role: v.role }; if (global && v.branch_id) body.branch_id = Number(v.branch_id); await api('POST', '/users', body); setMsg(t('User created.')); setK(k + 1); setN((x) => x + 1); onChange(); }}>
            <Field label="Name" name="name" required />
            <Field label="Username" name="username" required />
            <Field label="Password (8+)" name="password" type="password" required autoComplete="new-password" />
            <Field label="Role" name="role" required options={[['', t('Choose a role')], ...roles.map((r) => [r, cap(r)])]} />
            {global && branches.length ? <Field label="Branch" name="branch_id" required defaultValue={getBranch()} options={[['', t('Choose a branch')], ...branches.map((b) => [String(b.id), b.code + ' ' + b.name])]} /> : null}
          </Form></Card>
      )}</Screen>
    </div>
  );
}

function Audit({ v }) {
  const st = useLoad(() => api('GET', '/audit'), [v]);
  return (
    <div><h2>{t('Audit log')}</h2>
      <Screen state={st}>{(d) => (
        <Card>{d.audit.length ? d.audit.slice(0, 60).map((a) => (
          <div className="item" key={a.id}><div className="main"><span className="t">{a.action} {a.entity}{a.detail ? ': ' + a.detail : ''}</span>
            <div className="muted small">{[fmtDateTime(a.ts || a.created_at), a.user_name].filter(Boolean).join(' · ')}</div></div></div>
        )) : <p className="muted">{t('Nothing logged yet. Every sign-in and every change is recorded here.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}

export default function AdminPanel({ user }) {
  const can = ['super_admin', 'branch_admin'].includes(user.role);
  const [v, setV] = React.useState(0);
  return (
    <div><h1>{t('Admin')}</h1>
      <Branches user={user} />
      {can && <Users user={user} onChange={() => setV(v + 1)} />}
      <Audit v={v} />
      <p className="muted small">{t('CSV export is in the classic version.')} <a href="/#/admin">{t('Open classic')}</a></p>
    </div>
  );
}
