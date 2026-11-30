import React from 'react';
import { api, useLoad, Screen, Card, Badge, t } from '../ui.jsx';
import ChatThread from './ChatThread.jsx';
import { money } from '../lib/nav.js';

export function Transport() {
  const st = useLoad(() => api('GET', '/transport/routes'), []);
  return (
    <div><h1>{t('Transport')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.routes.length ? d.routes.map((r) => (
          <div className="item" key={r.id}><div className="main"><a className="t" href={'/#/transport/' + r.id}>{r.name}</a>
            <div className="muted small">{[r.plate, r.driver_name, t('Riders') + ': ' + r.riders + '/' + r.capacity, t('Stops') + ': ' + r.stops].filter(Boolean).join(' · ')}</div></div></div>
        )) : <p className="muted">{t('No routes yet.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}

export function Cafeteria() {
  const st = useLoad(() => api('GET', '/cafeteria/menu'), []);
  return (
    <div><h1>{t('Cafeteria')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.items.length ? d.items.map((m) => (
          <div className="item" key={m.id}><div className="main"><span className="t">{m.name}</span>
            <div className="muted small">{[m.category, m.allergens && t('Allergens') + ': ' + m.allergens].filter(Boolean).join(' · ')}</div></div>
            <b>{money(m.price_cents)}</b></div>
        )) : <p className="muted">{t('No menu items.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}

export function Comms() {
  const st = useLoad(() => api('GET', '/comms/messages'), []);
  return (
    <div><h1>{t('Announcements')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.messages.length ? d.messages.map((m) => (
          <div className="item" key={m.id}><div className="main"><span className="t">{m.title}</span>
            <div className="muted small">{[m.audience, (m.created_at || '').slice(0, 10), m.by].filter(Boolean).join(' · ')}</div>
            <div>{m.body}</div></div>
            {m.kind === 'emergency' && <Badge c="bad">{t('Emergency')}</Badge>}</div>
        )) : <p className="muted">{t('No announcements yet.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}

export function Chat({ parts }) {
  if (parts && parts[1]) return <ChatThread id={parts[1]} />;
  const st = useLoad(() => api('GET', '/chat/threads'), []);
  return (
    <div><h1>{t('Messages')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.threads.length ? d.threads.map((m) => (
          <div className="item" key={m.id}><div className="main"><a className="t" href={'#/chat/' + m.id}>{m.other + ' · ' + m.student}</a>
            <div className="muted small">{m.last || ''}</div></div></div>
        )) : <p className="muted">{t('No conversations yet.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}
