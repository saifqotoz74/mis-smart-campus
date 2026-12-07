import React from 'react';
import EventDetail from './EventDetail.jsx';
import { api, useLoad, Screen, Card, Badge, Form, Field, t, fmtDate } from '../ui.jsx';

function StockRow({ i, onDone }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="item"><div className="main"><span className="t">{i.name}</span>
      <div className="muted small">{[i.sku, t('In stock') + ': ' + i.qty, t('Reorder at') + ': ' + i.reorder_level, i.location].filter(Boolean).join(' · ')}</div>
      {!open && <p><button className="btn alt" type="button" onClick={() => setOpen(true)}>{t('Change stock')}</button></p>}
      {open && (
        <Form label="Save" onSubmit={async (v) => {
          await api('POST', '/inventory/items/' + i.id + '/move', { delta: Number(v.delta), reason: v.reason });
          setOpen(false); onDone();
        }}>
          <Field label="Change (use a minus to take stock out)" name="delta" type="number" step="1" required />
          <Field label="Reason" name="reason" required />
        </Form>
      )}
    </div>
      {i.low ? <Badge c="bad">{t('Low')}</Badge> : null}</div>
  );
}

export function Inventory() {
  const [n, setN] = React.useState(0);
  const st = useLoad(() => api('GET', '/inventory/items'), [n]);
  return (
    <div><h1>{t('Inventory')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.items.length ? d.items.map((i) => <StockRow key={i.id} i={i} onDone={() => setN(n + 1)} />) : <p className="muted">{t('No stock items yet. Add the first one with the form above.')}</p>}</Card>
      )}</Screen>
      <h2>{t('Add item')}</h2>
      <Card>
        <Form label="Add item" onSubmit={async (v) => {
          await api('POST', '/inventory/items', { sku: v.sku, name: v.name, category: v.category, unit: v.unit, qty: v.qty, reorder_level: v.reorder_level, location: v.location });
          setN(n + 1);
        }}>
          <Field label="SKU" name="sku" required />
          <Field label="Name" name="name" required />
          <Field label="Category" name="category" />
          <Field label="Unit (pcs, box)" name="unit" />
          <Field label="Opening quantity" name="qty" type="number" min="0" defaultValue="0" />
          <Field label="Reorder at" name="reorder_level" type="number" min="0" defaultValue="0" />
          <Field label="Location" name="location" />
        </Form>
      </Card>
    </div>
  );
}

export function Events({ parts }) {
  if (parts && parts[1]) return <EventDetail id={parts[1]} />;
  const [n, setN] = React.useState(0);
  const st = useLoad(() => api('GET', '/events'), [n]);
  return (
    <div><h1>{t('Events')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.events.length ? d.events.map((e) => (
          <div className="item" key={e.id}><div className="main"><a className="t" href={'#/events/' + e.id}>{e.title}</a>
            <div className="muted small">{[fmtDate(e.held_on), e.location, t('Registered') + ': ' + e.registered + (e.capacity ? '/' + e.capacity : ''), t('Checked in') + ': ' + e.checked_in].filter(Boolean).join(' · ')}</div></div>
            {e.status && <Badge>{t(e.status[0].toUpperCase() + e.status.slice(1))}</Badge>}</div>
        )) : <p className="muted">{t('No events yet. Create one with the form above.')}</p>}</Card>
      )}</Screen>
      <h2>{t('New event')}</h2>
      <Card><Form label="Create event" onSubmit={async (v) => { await api('POST', '/events', { title: v.title, description: v.description, held_on: v.held_on, location: v.location, capacity: v.capacity }); setN(n + 1); }}>
        <Field label="Title" name="title" required />
        <Field label="Description" name="description" area />
        <Field label="Date" name="held_on" type="date" hint="Order: month / day / year" required />
        <Field label="Location" name="location" />
        <Field label="Capacity (empty for no limit)" name="capacity" type="number" min="1" />
      </Form></Card>
    </div>
  );
}

export function Teaching() {
  const st = useLoad(() => api('GET', '/teacher/queue'), []);
  return (
    <div><h1>{t('Teaching')}</h1>
      <Screen state={st}>{(d) => (
        <div>
          <p className="muted">{t('To mark') + ': ' + d.total}</p>
          <h2>{t('Homework')}</h2>
          <Card>{d.homework.length ? d.homework.map((h) => (
            <div className="item" key={h.homework_id + '-' + h.student_id}><div className="main"><span className="t">{h.full_name}</span>
              <div className="muted small">{[h.title, h.class_name, h.subject_name, h.late ? t('Late') : ''].filter(Boolean).join(' · ')}</div></div></div>
          )) : <p className="muted">{t('Nothing to mark yet. Homework handed in appears here for marking.')}</p>}</Card>
          <h2>{t('Written answers')}</h2>
          <Card>{d.written.length ? d.written.map((w) => (
            <div className="item" key={w.attempt_id}><div className="main"><span className="t">{w.full_name}</span>
              <div className="muted small">{[w.title, w.course_title, w.class_name].filter(Boolean).join(' · ')}</div></div></div>
          )) : <p className="muted">{t('Nothing to mark yet. Homework handed in appears here for marking.')}</p>}</Card>
          <p><a className="btn" href="/#/teacher">{t('Mark in classic version')}</a></p>
        </div>
      )}</Screen>
    </div>
  );
}
