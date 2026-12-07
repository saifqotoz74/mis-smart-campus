import React, { useState } from 'react';
import { api, useLoad, Screen, Form, Field, Card, Badge, t, fmtDate } from '../ui.jsx';
import { money } from '../lib/nav.js';

// One invoice with its payments, and a form to record a payment (POST /invoices/:id/payments).
export default function InvoiceDetail({ id }) {
  const [n, setN] = useState(0);
  const st = useLoad(() => api('GET', '/invoices/' + encodeURIComponent(id)), [id, n]);
  return (
    <div>
      <p><a href="#/fees">{t('Fees')}</a></p>
      <Screen state={st}>{(d) => {
        const i = d.invoice;
        return (
          <div>
            <h1>{i.description || t('Invoice') + ' ' + i.id}</h1>
            <p className="muted">{[i.student_name, fmtDate(i.due_on)].filter(Boolean).join(' · ')} <Badge>{t(i.state ? i.state[0].toUpperCase() + i.state.slice(1) : '')}</Badge></p>
            <Card>
              <p>{t('Amount') + ': ' + money(i.amount_cents)}</p>
              {i.discount_cents > 0 && <p>{t('Discount') + ': ' + money(i.discount_cents)}</p>}
              <p>{t('Paid') + ': ' + money(i.paid_cents)}</p>
              <p><b>{t('Balance') + ': ' + money(i.balance_cents)}</b></p>
            </Card>
            <h2>{t('Payments')}</h2>
            <Card>{d.payments.length ? d.payments.map((p) => (
              <div className="item" key={p.id}><div className="main"><span className="t">{money(p.amount_cents)}</span>
                <div className="muted small">{[fmtDate(p.paid_on), p.method, p.received_by_name].filter(Boolean).join(' · ')}</div></div></div>
            )) : <p className="muted">{t('No payments recorded yet. Record one with the form below.')}</p>}</Card>
            {i.balance_cents > 0 && (<>
              <h2>{t('Record payment')}</h2>
              <Card>
                <Form label="Record payment" onSubmit={async (v) => {
                  await api('POST', '/invoices/' + i.id + '/payments', { amount: v.amount, method: v.method, paid_on: v.paid_on || undefined });
                  setN(n + 1);
                }}>
                  <Field label="Amount" name="amount" type="number" step="0.01" min="0" required defaultValue={(i.balance_cents / 100).toFixed(2)} />
                  <Field label="Method" name="method" options={[['cash', t('Cash')], ['card', t('Card')], ['transfer', t('Transfer')]]} />
                  <Field label="Paid on" name="paid_on" type="date" hint="Order: month / day / year" />
                </Form>
              </Card>
            </>)}
            <p><a className="btn alt" href={'/#/fees'}>{t('Open in classic version')}</a></p>
          </div>
        );
      }}</Screen>
    </div>
  );
}
