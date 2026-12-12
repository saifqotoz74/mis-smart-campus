import React from 'react';
import { api, useLoad, Screen, Card, Badge, Form, Field, Avatar, t, fmtDate, fmtDateTime, Phrase } from '../ui.jsx';
import ChatThread from './ChatThread.jsx';

// The rider's state as the same words the buttons use, never the stored value.
const RIDER_STATE = { boarded: 'Boarded', dropped_off: 'Dropped off', absent: 'Absent' };
import { money } from '../lib/nav.js';

export async function findStudent(no) {
  no = String(no || '').trim();
  const r = await api('GET', '/students?q=' + encodeURIComponent(no));
  const s = r.students.find((x) => x.student_no === no);
  if (!s) throw new Error(t('No student with that number'));
  return s;
}

function RouteDetail({ id }) {
  const [n, setN] = React.useState(0), [msg, setMsg] = React.useState(''), [err, setErr] = React.useState('');
  const st = useLoad(() => api('GET', '/transport/routes/' + id), [id, n]);
  const bump = () => setN((x) => x + 1);
  const act = async (fn) => { setErr(''); try { await fn(); bump(); } catch (e) { setErr(e.message); } };
  return (
    <div><p><a className="backlink" href="#/transport">{t('Transport')}</a></p>
      <Screen state={st}>{(d) => (
        <div><h1>{d.route.name}</h1>
          <p className="muted">{<Phrase p={[d.route.plate, d.route.driver_name, d.route.driver_phone, t('Seats') + ': ' + d.route.capacity]} />}</p>
          {err && <div className="err" role="alert">{err}</div>}
          {msg && <p className="muted" role="status">{msg}</p>}
          <h2>{t('Stops')}</h2>
          <Card>{d.stops.length ? d.stops.map((p) => <div className="item" key={p.id}><div className="main"><span className="t"><bdi dir="ltr">{p.seq}.</bdi> {p.name}</span></div><b>{p.pickup_time}</b></div>) : <p className="muted">{t('No stops yet. Add the first stop for this route with the form below.')}</p>}
            <Form secondary label="Add stop" onSubmit={async (v) => { await api('POST', '/transport/routes/' + id + '/stops', { name: v.name, seq: v.seq, pickup_time: v.pickup_time }); bump(); }}>
              <Field label="Stop name" name="name" required />
              <Field label="Stop number" name="seq" type="number" min="1" required />
              <Field label="Pickup time (HH:MM)" name="pickup_time" placeholder="07:15" required />
            </Form></Card>
          <h2>{t('Riders')}</h2>
          <Card>{d.riders.length ? d.riders.map((r) => (
            <div className="item" key={r.id}><div className="main"><span className="t">{r.full_name}</span>
              <div className="muted small">{<Phrase p={[r.student_no, r.stop, r.today && t(RIDER_STATE[r.today] || r.today)]} />}</div>
              <div className="row acts"><span className="actions">{[['boarded', 'Boarded'], ['dropped_off', 'Dropped off'], ['absent', 'Absent']].map(([k, l]) => <button key={k} className="btn alt" type="button" onClick={() => act(async () => { await api('POST', '/transport/log', { student_id: r.id, kind: k }); setMsg(r.full_name + ': ' + t(l) + '. ' + t('Parents were notified.')); })}>{t(l)}</button>)}</span>
                <button className="btn danger" type="button" onClick={() => { if (window.confirm(t('Remove from this bus?'))) act(() => api('DELETE', '/transport/riders/' + r.id)); }}>{t('Remove from route')}</button></div></div></div>
          )) : <p className="muted">{t('No riders yet. Add a pupil to this bus with the form below.')}</p>}
            {d.stops.length ? (
              <Form label="Add rider" onSubmit={async (v) => { const s = await findStudent(v.student_no); await api('POST', '/transport/riders', { student_id: s.id, route_id: Number(id), stop_id: Number(v.stop_id) }); bump(); }}>
                <Field label="Student number" name="student_no" required />
                <Field label="Stop" name="stop_id" options={d.stops.map((p) => [p.id, '\u2066' + p.seq + '.\u2069 ' + p.name])} />
              </Form>
            ) : <p className="muted small">{t('Add a stop first.')}</p>}</Card>
        </div>
      )}</Screen>
    </div>
  );
}

export function Transport({ parts }) {
  if (parts && parts[1]) return <RouteDetail id={parts[1]} />;
  const [n, setN] = React.useState(0);
  const st = useLoad(() => api('GET', '/transport/routes'), [n]);
  return (
    <div><h1>{t('Transport')}</h1>
      <Screen state={st}>{(d) => (
        <Card>{d.routes.length ? d.routes.map((r) => (
          <div className="item" key={r.id}><div className="main"><a className="t" href={'#/transport/' + r.id}>{r.name}</a>
            <div className="muted small">{<Phrase p={[r.plate, r.driver_name, t('Riders') + ': ' + r.riders + '/' + r.capacity, t('Stops') + ': ' + r.stops]} />}</div></div></div>
        )) : <p className="muted">{t('No routes yet. Add the first route with the form above.')}</p>}</Card>
      )}</Screen>
      <h2>{t('Add route')}</h2>
      <Card><Form label="Add route" onSubmit={async (v) => { await api('POST', '/transport/routes', { name: v.name, plate: v.plate, driver_name: v.driver_name, driver_phone: v.driver_phone, capacity: v.capacity }); setN(n + 1); }}>
        <Field label="Route name" name="name" required />
        <Field label="Plate" name="plate" />
        <Field label="Driver" name="driver_name" />
        <Field label="Driver phone" name="driver_phone" />
        <Field label="Seats" name="capacity" type="number" min="1" defaultValue="30" required />
      </Form></Card>
    </div>
  );
}

function Wallet({ no, onDone }) {
  const [n, setN] = React.useState(0), [err, setErr] = React.useState('');
  const st = useLoad(async () => { const s = await findStudent(no); return api('GET', '/cafeteria/students/' + s.id); }, [no, n]);
  return (
    <Screen state={st}>{(d) => (
      <Card>
        <h3>{d.student.full_name} ({d.student.student_no})</h3>
        <p><b>{t('Balance')}: {money(d.wallet.balance_cents)}</b> · {t('Spent today')}: {money(d.wallet.spent_today_cents)}{d.wallet.daily_limit_cents ? ' · ' + t('Daily limit') + ': ' + money(d.wallet.daily_limit_cents) : ''}</p>
        {err && <div className="err" role="alert">{err}</div>}
        {d.transactions.slice(0, 10).map((x) => (
          <div className="item" key={x.id}><div className="main"><span className="t">{x.note || x.kind}</span>
            <div className="muted small">{fmtDateTime(x.ts)} · {x.kind}</div>
            {x.kind === 'purchase' && <p><button className="btn alt" type="button" onClick={async () => { if (!window.confirm(t('Refund this purchase?'))) return; setErr(''); try { await api('POST', '/cafeteria/refund', { tx_id: x.id }); setN(n + 1); onDone(); } catch (e) { setErr(e.message); } }}>{t('Refund')}</button></p>}</div>
            <b>{money(x.amount_cents)}</b></div>
        ))}
      </Card>
    )}</Screen>
  );
}

export function Cafeteria() {
  const [n, setN] = React.useState(0), [msg, setMsg] = React.useState(''), [no, setNo] = React.useState(''), [err, setErr] = React.useState('');
  const bump = () => setN((x) => x + 1);
  const st = useLoad(() => api('GET', '/cafeteria/menu'), [n]);
  return (
    <div><h1>{t('Cafeteria')}</h1>
      <Card>
        <h2>{t('Student wallet')}</h2>
        {msg && <p className="muted" role="status">{msg}</p>}
        <Form secondary label="Show wallet" onSubmit={async (v) => { await findStudent(v.student_no); setNo(v.student_no.trim()); }}>
          <Field label="Student number" name="student_no" required />
        </Form>
        {no && <Wallet key={no + n} no={no} onDone={bump} />}
        {no && (
          <div>
            <h3>{t('Top up')}</h3>
            <Form label="Top up" onSubmit={async (v) => {
              const s = await findStudent(no);
              const r = await api('POST', '/cafeteria/topup', { student_id: s.id, amount: v.amount });
              setMsg(t('Balance now') + ' ' + money(r.balance_cents)); bump();
            }}><Field label="Amount" name="amount" type="number" step="0.01" min="0" required /></Form>
            <h3>{t('Sell')}</h3>
            <Form label="Sell" onSubmit={async (v) => {
              const s = await findStudent(no);
              const body = { student_id: s.id, items: [{ menu_id: Number(v.menu_id), qty: Number(v.qty) }] };
              try { var r = await api('POST', '/cafeteria/sale', body); }
              catch (e) {
                if (/^Allergy warning/.test(e.message) && window.confirm(e.message + '. ' + t('Sell anyway?'))) r = await api('POST', '/cafeteria/sale', { ...body, override_allergy: true });
                else throw e;
              }
              setMsg(t('Sold') + ' ' + money(r.total_cents) + '. ' + t('Balance now') + ' ' + money(r.balance_cents)); bump();
            }}>
              <Field label="Item" name="menu_id" options={(st.data ? st.data.items.filter((m) => m.active) : []).map((m) => [m.id, m.name + ' (' + money(m.price_cents) + ')'])} />
              <Field label="Quantity" name="qty" type="number" min="1" max="20" defaultValue="1" required />
            </Form>
          </div>
        )}
      </Card>
      <h2>{t('Menu')}</h2>
      <Card>
        <Form label="Add item" onSubmit={async (v) => {
          await api('POST', '/cafeteria/menu', { name: v.name, category: v.category, price: v.price, allergens: v.allergens });
          setMsg(t('Menu item added.')); bump();
        }}>
          <Field label="Name" name="name" required />
          <Field label="Category" name="category" />
          <Field label="Price" name="price" type="number" step="0.01" min="0" required />
          <Field label="Allergens (comma separated)" name="allergens" />
        </Form>
      </Card>
      {err && <div className="err" role="alert">{err}</div>}
      <Screen state={st}>{(d) => (
        <Card>{d.items.length ? d.items.map((m) => (
          <div className="item" key={m.id}><div className="main"><span className="t">{m.name}</span>
            <div className="muted small">{<Phrase p={[m.category, m.allergens && t('Allergens') + ': ' + m.allergens, !m.active && t('Hidden')]} />}</div>
            <p><button className="btn alt" type="button" onClick={async () => { setErr(''); try { await api('POST', '/cafeteria/menu/' + m.id + '/active', { active: !m.active }); bump(); } catch (e) { setErr(e.message); } }}>{m.active ? t('Hide') : t('Show')}</button></p></div>
            <b>{money(m.price_cents)}</b></div>
        )) : <p className="muted">{t('No menu items yet. Add the first item with the form below.')}</p>}</Card>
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
            <div className="muted small">{<Phrase p={[m.audience, fmtDate(m.created_at), m.by]} />}</div>
            <div>{m.body}</div></div>
            {m.kind === 'emergency' && <Badge c="bad">{t('Emergency')}</Badge>}</div>
        )) : <p className="muted">{t('No announcements yet. Send the first one with the form above.')}</p>}</Card>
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
          <div className="item" key={m.id}><Avatar name={m.other} /><div className="main"><a className="t" href={'#/chat/' + m.id}>{m.other + ' · ' + m.student}</a>
            <div className="muted small">{m.last || ''}</div></div></div>
        )) : <p className="muted">{t('No conversations yet. One opens when a parent or a teacher starts it.')}</p>}</Card>
      )}</Screen>
    </div>
  );
}
