import React from 'react';
import { api, useLoad, Screen, Card, Badge, t } from '../ui.jsx';

export function Inventory() {
  const st = useLoad(() => api('GET', '/inventory/items'), []);
  return (
    <div><h1>{t('Inventory')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.items.length ? d.items.map((i) => (
          <div className="item" key={i.id}><div className="main"><span className="t">{i.name}</span>
            <div className="muted small">{[i.sku, t('In stock') + ': ' + i.qty, t('Reorder at') + ': ' + i.reorder_level].filter(Boolean).join(' · ')}</div></div>
            {i.low ? <Badge c="bad">{t('Low')}</Badge> : null}</div>
        )) : <p className="muted">{t('No items.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}

export function Events() {
  const st = useLoad(() => api('GET', '/events'), []);
  return (
    <div><h1>{t('Events')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.events.length ? d.events.map((e) => (
          <div className="item" key={e.id}><div className="main"><a className="t" href={'/#/events/' + e.id}>{e.title}</a>
            <div className="muted small">{[e.held_on, e.location, t('Registered') + ': ' + e.registered + (e.capacity ? '/' + e.capacity : ''), t('Checked in') + ': ' + e.checked_in].filter(Boolean).join(' · ')}</div></div>
            {e.status && <Badge>{e.status}</Badge>}</div>
        )) : <p className="muted">{t('No events.')}</p>}</Card>
      )}</Screen>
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
          )) : <p className="muted">{t('Nothing to mark.')}</p>}</Card>
          <h2>{t('Written answers')}</h2>
          <Card>{d.written.length ? d.written.map((w) => (
            <div className="item" key={w.attempt_id}><div className="main"><span className="t">{w.full_name}</span>
              <div className="muted small">{[w.title, w.course_title, w.class_name].filter(Boolean).join(' · ')}</div></div></div>
          )) : <p className="muted">{t('Nothing to mark.')}</p>}</Card>
          <p><a className="btn" href="/#/teacher">{t('Mark in classic version')}</a></p>
        </div>
      )}</Screen>
    </div>
  );
}
