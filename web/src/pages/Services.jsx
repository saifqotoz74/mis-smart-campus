import React from 'react';
import { api, useLoad, Screen, Card, Badge, Form, Field, t } from '../ui.jsx';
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
  const [n, setN] = React.useState(0), [msg, setMsg] = React.useState('');
  const st = useLoad(() => api('GET', '/comms/messages'), [n]);
  return (
    <div><h1>{t('Announcements')}</h1>
      <h2>{t('Send an announcement')}</h2>
      <Card>
        <Form label="Send" onSubmit={async (v) => {
          const who = { all: t('everyone'), parents: t('all parents'), staff: t('all staff'), students: t('all students') }[v.audience];
          if (!window.confirm((v.kind === 'emergency' ? t('Send this EMERGENCY alert to ') : t('Send this announcement to ')) + who + '?')) return;
          const r = await api('POST', '/comms/send', { kind: v.kind, audience: v.audience, title: v.title, body: v.body });
          setMsg(t('Sent to') + ' ' + r.recipients + ' ' + t('people') + '. ' + t('SMS and WhatsApp channels are in the classic version.')); setN(n + 1);
        }}>
          <Field label="Title" name="title" required />
          <Field label="Message" name="body" area required />
          <Field label="Send to" name="audience" options={[['all', t('Everyone')], ['parents', t('Parents')], ['staff', t('Staff')], ['students', t('Students')]]} />
          <Field label="Type" name="kind" options={[['announcement', t('Announcement')], ['emergency', t('Emergency alert')]]} />
        </Form>
        {msg && <p className="muted" role="status">{msg}</p>}
      </Card>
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
