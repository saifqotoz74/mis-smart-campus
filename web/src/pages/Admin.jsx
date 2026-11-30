import React from 'react';
import { api, useLoad, Screen, Card, Badge, t } from '../ui.jsx';

// Salary is not shown here on purpose: pay detail stays in the classic Staff and pay screen.
export function Hr() {
  const st = useLoad(() => api('GET', '/employees'), []);
  return (
    <div><h1>{t('Staff & pay')}</h1>
      <Screen state={st}>{(d) => (
        <div>
          <Card>{d.employees.length ? d.employees.map((e) => (
            <div className="item" key={e.id}><div className="main"><span className="t">{e.full_name}</span>
              <div className="muted small">{[e.job_title, e.department, t('Hired') + ' ' + e.hired_on].filter(Boolean).join(' · ')}</div></div></div>
          )) : <p className="muted">{t('No staff yet.')}</p>}</Card>
          <p><a className="btn alt" href="/#/hr">{t('Payroll and details in classic version')}</a></p>
        </div>
      )}</Screen>
    </div>
  );
}

export function Procure() {
  const st = useLoad(() => api('GET', '/suppliers'), []);
  return (
    <div><h1>{t('Purchasing')}</h1>
      <Screen state={st}>{(d) => (
        <div>
          <Card>{d.suppliers.length ? d.suppliers.map((s) => (
            <div className="item" key={s.id}><div className="main"><span className="t">{s.name}</span>
              <div className="muted small">{[s.contact, s.phone, s.email, t('Orders') + ': ' + s.orders].filter(Boolean).join(' · ')}</div></div>
              {s.on_time_percent != null && <Badge c={s.on_time_percent >= 80 ? 'ok' : 'bad'}>{s.on_time_percent + '% ' + t('on time')}</Badge>}</div>
          )) : <p className="muted">{t('No suppliers yet.')}</p>}</Card>
          <p><a className="btn alt" href="/#/procure">{t('Orders in classic version')}</a></p>
        </div>
      )}</Screen>
    </div>
  );
}

export function SmartId() {
  const st = useLoad(() => api('GET', '/smartid'), []);
  return (
    <div><h1>{t('Smart ID')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.cards.length ? d.cards.map((c) => (
          <div className="item" key={c.id}><div className="main"><span className="t">{c.holder}</span>
            <div className="muted small">{[c.kind, c.code, c.issued_at && c.issued_at.slice(0, 10)].filter(Boolean).join(' · ')}</div></div>
            <Badge c={c.status === 'active' ? 'ok' : 'bad'}>{c.status}</Badge></div>
        )) : <p className="muted">{t('No cards yet.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}
