import React, { useState } from 'react';
import { api, useLoad, Screen, Card, Form, Field, t, fmtDate } from '../ui.jsx';
import { setSession } from '../lib/api.js';

export function Account({ user }) {
  const [msg, setMsg] = useState('');
  const signOut = async () => { try { await api('POST', '/logout', {}); } catch { /* already ended */ } setSession(null); };
  return (
    <div><h1>{t('Account')}</h1>
      <Card><p><b>{user.name}</b></p><p className="muted">{[user.username, t(user.role)].filter(Boolean).join(' · ')}</p></Card>
      <h2>{t('Change password')}</h2>
      <Card>
        <Form label="Change password" onSubmit={async (v) => {
          setMsg('');
          await api('POST', '/password', { current_password: v.current_password, new_password: v.new_password });
          setMsg(t('Password changed.'));
        }}>
          <Field label="Current password" name="current_password" type="password" autoComplete="current-password" />
          <Field label="New password" name="new_password" type="password" autoComplete="new-password" />
        </Form>
        {msg && <p role="status">{msg}</p>}
      </Card>
      <p><button className="btn alt" onClick={signOut}>{t('Sign out')}</button></p>
    </div>
  );
}

export function Academics() {
  const yr = useLoad(() => api('GET', '/years'), []);
  const sb = useLoad(() => api('GET', '/subjects'), []);
  const cl = useLoad(() => api('GET', '/classes?current=1'), []);
  return (
    <div><h1>{t('Academics')}</h1>
      <h2>{t('Years and terms')}</h2>
      <Screen state={yr}>{(d) => (
        <Card>{d.years.length ? d.years.map((y) => (
          <div className="item" key={y.id}><div className="main"><span className="t">{y.name}</span>
            <div className="muted small">{[fmtRange(y.starts_on, y.ends_on), (y.terms || []).map((x) => x.name).join(', ')].filter(Boolean).join(' · ')}</div></div></div>
        )) : <p className="muted">{t('No academic years yet. A year holds the terms, classes and subjects below.')}</p>}</Card>
      )}</Screen>
      <h2>{t('Classes')}</h2>
      <Screen state={cl}>{(d) => (
        <Card>{d.classes.length ? d.classes.map((c) => (
          <div className="item" key={c.id}><div className="main"><span className="t">{(c.grade_name || '') + ' ' + c.name}</span>
            <div className="muted small">{[c.year_name, c.capacity && t('Capacity') + ': ' + c.capacity].filter(Boolean).join(' · ')}</div></div></div>
        )) : <p className="muted">{t('No classes yet. A class belongs to a year, so add the year first.')}</p>}</Card>
      )}</Screen>
      <h2>{t('Subjects')}</h2>
      <Screen state={sb}>{(d) => (
        <Card>{d.subjects.length ? d.subjects.map((s) => (
          <div className="item" key={s.id}><div className="main"><span className="t">{s.name}</span></div></div>
        )) : <p className="muted">{t('No subjects yet. Subjects are shared by every class in the school.')}</p>}</Card>
      )}</Screen>
      <p><a className="btn alt" href="/#/academics">{t('Edit in classic version')}</a></p>
    </div>
  );
}
