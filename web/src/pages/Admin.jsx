import React, { useState } from 'react';
import { api, useLoad, Screen, Card, Badge, Form, Field, t, fmtDate } from '../ui.jsx';
import { money } from '../lib/nav.js';

// Salary is not shown here on purpose: pay detail stays in the classic Staff and pay screen.
export function Hr() {
  const st = useLoad(() => api('GET', '/employees'), []);
  return (
    <div><h1>{t('Staff & pay')}</h1>
      <Screen state={st}>{(d) => (
        <div>
          <Card>{d.employees.length ? d.employees.map((e) => (
            <div className="item" key={e.id}><div className="main"><span className="t">{e.full_name}</span>
              <div className="muted small">{[e.job_title, e.department, t('Hired') + ' ' + fmtDate(e.hired_on)].filter(Boolean).join(' · ')}</div></div></div>
          )) : <p className="muted">{t('No staff yet. Staff records are kept on Staff and pay.')}</p>}</Card>
          <p><a className="btn alt" href="/#/hr">{t('Payroll and details in classic version')}</a></p>
        </div>
      )}</Screen>
    </div>
  );
}

function OrderForm({ r, sup, done }) {
  return (
    <Form label="Order" onSubmit={async (v) => {
      if (!v.supplier_id) throw new Error(t('Pick a supplier'));
      await api('POST', '/requests/' + r.id + '/order', { supplier_id: Number(v.supplier_id), expected_on: v.expected_on });
      done();
    }}>
      <Field label="Supplier" name="supplier_id" options={[['', t('Pick a supplier')], ...sup.map((x) => [String(x.id), x.name])]} />
      <Field label="Expected on" name="expected_on" type="date" hint="Order: month / day / year" required />
    </Form>
  );
}

// Teachers may raise a request, but only the roles with procure:read see every request, the orders and the suppliers.
const PROCURE_READ = ['super_admin', 'executive', 'branch_admin', 'principal', 'finance'];
const PROCURE_APPROVE = ['super_admin', 'branch_admin'];

function Buying({ read, canApprove }) {
  const [n, setN] = useState(0), [msg, setMsg] = useState('');
  const rq = useLoad(() => api('GET', '/requests'), [n]);
  const od = useLoad(() => (read ? api('GET', '/orders') : Promise.resolve({ orders: [] })), [n, read]);
  const sup = useLoad(() => (read ? api('GET', '/suppliers') : Promise.resolve({ suppliers: [] })), [read]);
  const act = async (fn, ok) => { setMsg(''); try { await fn(); setMsg(ok); setN(n + 1); } catch (e) { setMsg(e.message); } };
  return (
    <div>
      {msg && <p className="muted" role="status">{msg}</p>}
      <h2>{t('Requests')}</h2>
      <Screen state={rq}>{(d) => (
        <Card>{d.requests.length ? d.requests.map((r) => (
          <div className="item" key={r.id}><div className="main"><span className="t">{r.title}</span>
            <div className="muted small">{[money(r.total_cents), r.requested_by_name || r.requester].filter(Boolean).join(' · ')}</div>
            {r.status === 'approved' && <OrderForm r={r} sup={sup.data ? sup.data.suppliers : []} done={() => { setMsg(t('Ordered.')); setN(n + 1); }} />}
            {(canApprove && (r.status === 'pending' || r.status === 'pending_l2')) && (
              <div className="row">
                <button className="btn" type="button" onClick={() => act(() => api('POST', '/requests/' + r.id + '/decide', { decision: 'approved' }), t('Approved.'))}>{t('Approve')}</button>
                <button className="btn alt" type="button" onClick={() => act(() => api('POST', '/requests/' + r.id + '/decide', { decision: 'rejected' }), t('Rejected.'))}>{t('Reject')}</button>
              </div>)}
          </div><Badge>{t(r.status[0].toUpperCase() + r.status.slice(1))}</Badge></div>
        )) : <p className="muted">{t('No requests yet. A request raised by a department appears here for approval.')}</p>}</Card>
      )}</Screen>
      <h2>{t('New request')}</h2>
      <Card>
        <Form label="Send request" onSubmit={async (v) => {
          await api('POST', '/requests', { title: v.title, reason: v.reason, lines: [{ description: v.description, qty: Number(v.qty), unit_cost: v.unit_cost }] });
          setMsg(t('Request sent.')); setN(n + 1);
        }}>
          <Field label="Title" name="title" required />
          <Field label="Reason" name="reason" />
          <Field label="Item" name="description" required />
          <Field label="Quantity" name="qty" type="number" min="1" defaultValue="1" />
          <Field label="Unit cost" name="unit_cost" type="number" step="0.01" min="0" />
        </Form>
      </Card>
      {read ? <><h2>{t('Orders')}</h2>
      <Screen state={od}>{(d) => (
        <Card>{d.orders.length ? d.orders.map((o) => (
          <div className="item" key={o.id}><div className="main"><span className="t">{o.title}</span>
            <div className="muted small">{[o.supplier, money(o.total_cents), fmtDate(o.expected_on), o.received_on ? fmtDate(o.received_on) : ''].filter(Boolean).join(' · ')}</div>
            {o.status === 'ordered' && <p><button className="btn" type="button" onClick={() => { if (window.confirm(t('Mark as received? Stock goes up for linked items.'))) act(() => api('POST', '/orders/' + o.id + '/receive', {}), t('Received.')); }}>{t('Receive')}</button></p>}
          </div><Badge>{t(o.status[0].toUpperCase() + o.status.slice(1))}</Badge></div>
        )) : <p className="muted">{t('No orders yet. An approved request becomes an order here.')}</p>}</Card>
      )}</Screen></> : null}
    </div>
  );
}

export function Procure({ user }) {
  const read = PROCURE_READ.includes(user.role), canApprove = PROCURE_APPROVE.includes(user.role);
  const st = useLoad(() => (read ? api('GET', '/suppliers') : Promise.resolve({ suppliers: [] })), [read]);
  return (
    <div><h1>{t('Purchasing')}</h1>
      {read ? <Screen state={st}>{(d) => (
        <Card>{d.suppliers.length ? d.suppliers.map((s) => (
          <div className="item" key={s.id}><div className="main"><span className="t">{s.name}</span>
            <div className="muted small">{[s.contact, s.phone, s.email, t('Orders') + ': ' + s.orders].filter(Boolean).join(' · ')}</div></div>
            {s.on_time_percent != null && <Badge c={s.on_time_percent >= 80 ? 'ok' : 'bad'}>{s.on_time_percent + '% ' + t('on time')}</Badge>}</div>
        )) : <p className="muted">{t('No suppliers yet. A purchase request needs a supplier on record.')}</p>}</Card>
      )}</Screen> : null}
      <Buying read={read} canApprove={canApprove} />
      <p><a className="btn alt" href="/#/procure">{t('New requests and approvals detail in classic version')}</a></p>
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
            <div className="muted small">{[c.kind, c.code, c.issued_at && fmtDate(c.issued_at)].filter(Boolean).join(' · ')}</div></div>
            <Badge c={c.status === 'active' ? 'ok' : 'bad'}>{t(c.status[0].toUpperCase() + c.status.slice(1))}</Badge></div>
        )) : <p className="muted">{t('No cards yet. A card is issued against a student record.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}
