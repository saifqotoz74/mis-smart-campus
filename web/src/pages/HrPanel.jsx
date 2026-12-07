import React, { useState } from 'react';
import { api, useLoad, Screen, Card, Badge, Form, Field, Avatar, t, fmtDate, fmtRange } from '../ui.jsx';

// The stored kind, as a word the reader gets in their own language.
const KIND = { annual: 'Annual', sick: 'Sick', unpaid: 'Unpaid leave' };

// Salaries are never shown here. The salary box on the add form only sends a value.
function Employee({ id }) {
  const [n, setN] = useState(0), [msg, setMsg] = useState('');
  const emp = useLoad(() => api('GET', '/employees'), [n]);
  const rv = useLoad(() => api('GET', '/employees/' + id + '/reviews'), [id, n]);
  const tr = useLoad(() => api('GET', '/employees/' + id + '/trainings'), [id, n]);
  return (
    <div><p><a className="backlink" href="#/hr">{t('Staff & pay')}</a></p>
      <Screen state={emp}>{(d) => {
        const e = d.employees.find((x) => String(x.id) === String(id));
        if (!e) return <p className="muted">{t('Employee not found')}</p>;
        return (<div><h1>{e.full_name}</h1>
          <p className="muted">{[e.job_title, e.department, t('Hired') + ' ' + fmtDate(e.hired_on)].filter(Boolean).join(' · ')}</p>
          {msg && <p className="muted" role="status">{msg}</p>}
          <Card><h2>{t('Edit')}</h2>
            <Form onSubmit={async (v) => { await api('PATCH', '/employees/' + id, { job_title: v.job_title, department: v.department }); setMsg(t('Saved')); setN(n + 1); }}>
              <Field label="Job title" name="job_title" defaultValue={e.job_title} required />
              <Field label="Department" name="department" defaultValue={e.department || ''} />
            </Form></Card></div>);
      }}</Screen>
      <h2>{t('Reviews')}</h2>
      <Screen state={rv}>{(d) => (
        <div><Card>{d.reviews.length ? d.reviews.map((r) => (
          <div className="item" key={r.id}><div className="main"><span className="t">{r.period}</span> <Badge>{r.average}/5</Badge>
            <div className="muted small">{[r.reviewer, r.goals, r.comments].filter(Boolean).join(' · ')}</div></div></div>)) : <p className="muted">{t('No reviews yet. Add the first review with the form below.')}</p>}</Card>
          <Card><h3>{t('Add review')}</h3>
            <Form secondary label="Add review" onSubmit={async (v) => { await api('POST', '/employees/' + id + '/reviews', { period: v.period, quality: v.quality, teamwork: v.teamwork, punctuality: v.punctuality, initiative: v.initiative, goals: v.goals, comments: v.comments }); setMsg(t('Review added')); setN(n + 1); }}>
              <Field label="Period" name="period" placeholder="2026-Q1" required />
              {['quality', 'teamwork', 'punctuality', 'initiative'].map((k) => <Field key={k} label={k[0].toUpperCase() + k.slice(1)} name={k} type="number" min="1" max="5" defaultValue="3" required />)}
              <Field label="Goals" name="goals" />
              <Field label="Comments" name="comments" />
            </Form></Card></div>
      )}</Screen>
      <h2>{t('Training')}</h2>
      <Screen state={tr}>{(d) => (
        <Card>{d.trainings.length ? d.trainings.map((x) => (
          <div className="item" key={x.id}><div className="main"><span className="t">{x.title}</span> <Badge c={x.expired ? 'bad' : ''}>{x.expired ? t('Expired') : x.status}</Badge>
            <div className="muted small">{[x.provider, fmtDate(x.held_on), x.hours + ' h', x.expires_on && t('Valid until') + ' ' + fmtDate(x.expires_on)].filter(Boolean).join(' · ')}</div></div></div>)) : <p className="muted">{t('No training yet. Training an employee attends is recorded here.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}

function Leave({ emps }) {
  const [n, setN] = useState(0), [msg, setMsg] = useState('');
  const st = useLoad(() => api('GET', '/leave'), [n]);
  return (
    <div><h2>{t('Leave')}</h2>
      {msg && <p className="muted" role="status">{msg}</p>}
      <Screen state={st}>{(d) => (
        <Card>{d.leave.length ? d.leave.map((l) => (
          <div className="item" key={l.id}><div className="main"><span className="t">{l.full_name}</span> <Badge c={l.status === 'approved' ? 'ok' : l.status === 'rejected' ? 'bad' : ''}>{t(l.status[0].toUpperCase() + l.status.slice(1))}</Badge>
            <div className="muted small">{[l.kind && t(KIND[l.kind] || l.kind), fmtRange(l.from_on, l.to_on), l.reason].filter(Boolean).join(' · ')}</div>
            {l.status === 'pending' && <div className="row">
              <button className="btn" onClick={async () => { try { await api('POST', '/leave/' + l.id + '/decide', { status: 'approved' }); setMsg(t('Approved')); setN(n + 1); } catch (x) { setMsg(x.message); } }}>{t('Approve')}</button>
              <button className="btn alt" onClick={async () => { try { await api('POST', '/leave/' + l.id + '/decide', { status: 'rejected' }); setMsg(t('Rejected')); setN(n + 1); } catch (x) { setMsg(x.message); } }}>{t('Reject')}</button></div>}</div></div>)) : <p className="muted">{t('No leave requests yet. Add one with the form below.')}</p>}</Card>
      )}</Screen>
      <Card><h3>{t('New leave request')}</h3>
        <Form secondary label="Add leave" onSubmit={async (v) => { if (!v.employee_id) throw new Error(t('Pick an employee')); await api('POST', '/leave', { employee_id: Number(v.employee_id), kind: v.kind, from_on: v.from_on, to_on: v.to_on, reason: v.reason }); setMsg(t('Leave added')); setN(n + 1); }}>
          <Field label="Employee" name="employee_id" options={[['', t('Pick an employee')], ...emps.map((e) => [String(e.id), e.full_name])]} />
          <Field label="Kind" name="kind" options={[['annual', t('Annual')], ['sick', t('Sick')], ['unpaid', t('Unpaid leave')]]} />
          <Field label="From" name="from_on" type="date" hint="Order: month / day / year" required />
          <Field label="To" name="to_on" type="date" required />
          <Field label="Reason" name="reason" />
        </Form></Card>
    </div>
  );
}

export function Hr({ parts }) {
  const [n, setN] = useState(0), [msg, setMsg] = useState('');
  const st = useLoad(() => api('GET', '/employees'), [n]);
  if (parts && parts[1] === 'emp' && parts[2]) return <Employee id={parts[2]} />;
  return (
    <div><h1>{t('Staff & pay')}</h1>
      {msg && <p className="muted" role="status">{msg}</p>}
      <Screen state={st}>{(d) => (
        <div>
          <Card>{d.employees.length ? d.employees.map((e) => (
            <div className="item" key={e.id}><Avatar name={e.full_name} /><div className="main"><a className="t" href={'#/hr/emp/' + e.id}>{e.full_name}</a>
              <div className="muted small">{[e.job_title, e.department, t('Hired') + ' ' + fmtDate(e.hired_on)].filter(Boolean).join(' · ')}</div></div></div>
          )) : <p className="muted">{t('No staff yet. Staff records are kept on Staff and pay.')}</p>}</Card>
          <Card><h2>{t('Add employee')}</h2>
            <Form label="Add employee" onSubmit={async (v) => { await api('POST', '/employees', { full_name: v.full_name, job_title: v.job_title, department: v.department, hired_on: v.hired_on, base_salary: v.base_salary, national_id: v.national_id }); setMsg(t('Employee added')); setN(n + 1); }}>
              <Field label="Full name" name="full_name" required />
              <Field label="Job title" name="job_title" required />
              <Field label="Department" name="department" />
              <Field label="Hired on" name="hired_on" type="date" hint="Order: month / day / year" required />
              <Field label="Monthly salary" name="base_salary" type="number" step="0.01" min="0" required />
              <Field label="National ID" name="national_id" />
            </Form></Card>
          <Leave emps={d.employees} />
          <p><a className="btn alt" href="/#/hr">{t('Payroll in classic version')}</a></p>
        </div>
      )}</Screen>
    </div>
  );
}
