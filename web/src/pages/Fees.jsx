import React from 'react';
import { api, useLoad, Screen, Card, Badge, Stat, t, fmtDate } from '../ui.jsx';
import InvoiceDetail from './InvoiceDetail.jsx';
import { money } from '../lib/nav.js';

const CLS = { paid: 'ok', partial: '', open: '' };
const STATES = ['', 'open', 'partial', 'overdue', 'paid'];
const today = () => new Date().toISOString().slice(0, 10);
// Two facts, two badges: how much is paid, and whether it is late. A half-paid
// invoice past its due date is both Partial and Overdue, and the filter chips
// below agree with the badges instead of contradicting them.
const payState = (i) => (i.balance_cents <= 0 ? 'paid' : i.paid_cents > 0 ? 'partial' : 'open');
const isOverdue = (i) => i.balance_cents > 0 && i.due_on < today();

function InvoiceRow({ i, link }) {
  return (
    <div className="item"><div className="main">{link ? <a className="t" href={'#/fees/' + i.id}>{i.description || t('Invoice') + ' ' + i.id}</a> : <span className="t">{i.description || t('Invoice') + ' ' + i.id}</span>}
      <div className="muted small">{[i.student_name, fmtDate(i.due_on), t('Balance') + ' ' + money(i.balance_cents)].filter(Boolean).join(' · ')}</div></div>
      <span className="badges">{isOverdue(i) ? <Badge c="bad">{t('Overdue')}</Badge> : null}<Badge c={CLS[payState(i)] || ''}>{t(payState(i)[0].toUpperCase() + payState(i).slice(1))}</Badge></span></div>
  );
}

export function Fees({ query, parts }) {
  if (parts && parts[1]) return <InvoiceDetail id={parts[1]} />;
  const state = query.get('state') || '';
  const st = useLoad(() => api('GET', '/invoices'), []);
  const sum = useLoad(() => api('GET', '/finance/summary'), []);
  return (
    <div><h1>{t('Fees')}</h1>
      <Screen state={sum}>{(m) => {
        const out = m.outstanding_cents || 0, over = m.overdue_cents || 0;
        const all = over > 0 && over === out;
        const share = out > 0 ? Math.round((over / out) * 100) : 0;
        return (<div className="stats">
          {over > 0 ? <Stat n={money(over)} label="Overdue" cls="neg" note={<Badge c="bad">{all ? t('All outstanding is overdue') : share + '% ' + t('of outstanding')}</Badge>} /> : null}
          {all ? null : <Stat n={money(out)} label="Outstanding" />}
          <Stat n={money(m.billed_cents)} label="Billed" />
          <Stat n={money(m.collected_cents)} label="Collected" />
        </div>);
      }}</Screen>
      <div className="row chips">
        {STATES.map((s) => <a key={s} className={'btn' + (s === state ? '' : ' alt')} href={'#/fees' + (s ? '?state=' + s : '')}>{t(s ? s[0].toUpperCase() + s.slice(1) : 'All')}</a>)}
      </div>
      <Screen state={st}>{(d) => (
        <Card>{(() => {
          const rows = d.invoices.filter((i) => !state || (state === 'overdue' ? isOverdue(i) : payState(i) === state));
          return rows.length ? rows.map((i) => <InvoiceRow key={i.id} i={i} link />) : <p className="muted">{t('No invoices.')}</p>;
        })()}</Card>
      )}</Screen>
    </div>
  );
}

export function Portal() {
  const st = useLoad(() => api('GET', '/portal'), []);
  return (
    <div><h1>{t('My family')}</h1>
      <Screen state={st}>{(d) => (d.children.length ? d.children.map((c) => (
        <div key={c.id}><h2>{c.full_name}</h2>
          <p className="muted">{c.student_no + ' · ' + (c.grade_name ? c.grade_name + ' ' + c.class_name : t('no class'))}</p>
          <Card>
            <p>{t('Present') + ': ' + (c.attendance_30d.present || 0) + ' · ' + t('Absent') + ': ' + (c.attendance_30d.absent || 0) + ' · ' + t('Late') + ': ' + (c.attendance_30d.late || 0)}</p>
            <p>{t('Balance') + ': ' + money(c.balance_cents)}</p>
          </Card>
          <h3>{t('Fees')}</h3>
          <Card>{c.invoices.length ? c.invoices.map((i) => <InvoiceRow key={i.id} i={{ ...i, student_name: '' }} />) : <p className="muted">{t('No invoices.')}</p>}</Card>
        </div>
      )) : <p className="muted">{t('No children linked.')}</p>)}</Screen>
    </div>
  );
}
