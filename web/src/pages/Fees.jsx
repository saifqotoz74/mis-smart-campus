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
// One bucket per invoice, so the chips partition the list and their counts add
// up to All. The badge can show two facts; the chip is the single bucket the
// bursar acts on, and a half-paid late invoice is one to chase.
const bucket = (i) => (i.balance_cents <= 0 ? 'paid' : isOverdue(i) ? 'overdue' : i.paid_cents > 0 ? 'partial' : 'open');
const isOverdue = (i) => i.balance_cents > 0 && i.due_on < today();

const label = (s) => t(s[0].toUpperCase() + s.slice(1));
const payLabel = (i) => label(payState(i));
// A badge says one thing. The due date is a fact about the group, so lateness
// is said once in the group header and a row carries only how much is paid. A
// group that is not due yet has nothing late about it, so its header says
// nothing about being late.
const payBadge = (i) => <Badge c={CLS[payState(i)] || ''}>{payLabel(i)}</Badge>;
// A row shown without a group header above it (a parent's own invoices) has to
// carry both facts in one badge, so it names the bucket the bursar acts on.
const bucketBadge = (i) => <Badge c={bucket(i) === 'overdue' ? 'bad' : CLS[payState(i)] || ''}>{label(bucket(i))}</Badge>;
const late = (g) => g.due < today() && g.rows.some((r) => r.balance_cents > 0);
// A pill appears only where it differs. When every row in a group shares one
// payment state the rows carry no pill and the header says the state once, in
// words: a count when there is a number to chase, "all" when there is not.
const sharedState = (g) => {
  const s = g.rows.length ? payState(g.rows[0]) : null;
  return s && g.rows.every((r) => payState(r) === s) ? s : null;
};
const stateText = (g) => {
  const s = sharedState(g);
  if (!s) return null;
  if (s === 'open') return late(g) ? g.rows.length + ' ' + t('open') : t('all open');
  if (s === 'paid') return t('all paid');
  return g.rows.length + ' ' + t('partial');
};

// A row says only what differs from the rows around it. Description, due date
// and status are printed once above the list when every row shares them; the
// pupil and the balance stay on the row, because those are what differ.
function InvoiceRow({ i, link, showDesc = true, showDue = true, badge = 'pay' }) {
  const title = showDesc ? (i.description || t('Invoice') + ' ' + i.id) : (i.student_name || i.description || t('Invoice') + ' ' + i.id);
  const meta = [showDesc ? i.student_name : '', showDue ? fmtDate(i.due_on) : '', t('Balance') + ' ' + money(i.balance_cents)].filter(Boolean).join(' · ');
  return (
    <div className="item"><div className="main">{link ? <a className="t" href={'#/fees/' + i.id}>{title}</a> : <span className="t">{title}</span>}
      <div className="muted small">{meta}</div></div>
      {badge === 'bucket' ? bucketBadge(i) : badge === 'pay' ? payBadge(i) : null}</div>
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
      <Screen state={st}>{(d) => (<>
        <div className="row chips">
          {STATES.map((s) => <a key={s} className={'btn' + (s === state ? '' : ' alt')} href={'#/fees' + (s ? '?state=' + s : '')}>{t(s ? s[0].toUpperCase() + s.slice(1) : 'All')}<span className="cnt">{(s ? d.invoices.filter((i) => bucket(i) === s) : d.invoices).length}</span></a>)}
        </div>
        <Card>{(() => {
          const rows = d.invoices.filter((i) => !state || bucket(i) === state);
          if (!rows.length) return <p className="muted">{t('No invoices match this filter. Pick another filter to see the rest.')}</p>;
          // One header per fee plan and due date. The old rule printed a header
          // only when every row in the list matched, which stops working the
          // moment a second plan is billed, and that is the normal state.
          const groups = [], at = new Map();
          rows.forEach((r) => {
            const k = (r.description || '') + '\u0000' + r.due_on;
            if (!at.has(k)) { const g = { desc: r.description || '', due: r.due_on, rows: [] }; at.set(k, g); groups.push(g); }
            at.get(k).rows.push(r);
          });
          groups.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
          groups.forEach((g) => g.rows.sort((a, b) => (a.student_name || '').localeCompare(b.student_name || '')));
          return groups.map((g) => {
            const st = stateText(g);
            return (
              <div className="cardgroup" key={g.desc + g.due}>
                <div className="cardhead">
                  {g.desc ? <span className="t">{g.desc}</span> : null}
                  <span>{t('Due')} {fmtDate(g.due)}</span>
                  {late(g) ? <Badge c="bad">{t('Overdue')}</Badge> : null}
                  {st ? <span>{st}</span> : null}
                </div>
                {g.rows.map((i) => <InvoiceRow key={i.id} i={i} link showDesc={false} showDue={false} badge={st ? null : 'pay'} />)}
              </div>
            );
          });
        })()}</Card>
      </>)}</Screen>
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
          <Card>{c.invoices.length ? c.invoices.map((i) => <InvoiceRow key={i.id} i={{ ...i, student_name: '' }} badge="bucket" />) : <p className="muted">{t('No invoices for your children yet. The school office issues them each term.')}</p>}</Card>
        </div>
      )) : <p className="muted">{t('No children are linked to your account yet. Ask the school office to link them.')}</p>)}</Screen>
    </div>
  );
}
