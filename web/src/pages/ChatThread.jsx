import React, { useEffect, useRef, useState } from 'react';
import { api, useLoad, Screen, Card, Err, t, fmtDateTime } from '../ui.jsx';

// One parent/teacher conversation. Polls for new messages, marks read, posts with POST /chat/threads/:id/messages.
export default function ChatThread({ id }) {
  const st = useLoad(() => api('GET', '/chat/threads/' + encodeURIComponent(id)), [id]);
  const lst = useLoad(() => api('GET', '/chat/threads'), [id]);
  const meta = (lst.data && lst.data.threads.find((x) => String(x.id) === String(id))) || {};
  const [extra, setExtra] = useState([]);
  const [text, setText] = useState(''), [err, setErr] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const last = useRef(0);
  const d = st.data;
  const all = d ? [...d.messages, ...extra.filter((m) => !d.messages.some((x) => x.id === m.id))] : [];
  useEffect(() => { last.current = all.reduce((a, m) => Math.max(a, m.id), 0); });
  useEffect(() => {
    if (!d) return undefined;
    api('POST', '/chat/threads/' + id + '/read', {}).catch(() => {});
    const timer = setInterval(async () => {
      if (document.hidden) return;
      try {
        const r = await api('GET', '/chat/threads/' + id + '/poll?after=' + last.current);
        if (r.messages.length) { setExtra((e) => [...e, ...r.messages.filter((m) => !e.some((x) => x.id === m.id))]); api('POST', '/chat/threads/' + id + '/read', {}).catch(() => {}); }
      } catch (e) { /* next tick retries */ }
    }, 5000);
    return () => clearInterval(timer);
  }, [d && d.thread && d.thread.id]);
  const send = async (e) => {
    e.preventDefault(); setErr(''); setNote('');
    if (!text.trim()) return;
    setBusy(true);
    try {
      const r = await api('POST', '/chat/threads/' + id + '/messages', { body: text });
      setText('');
      if (r.status === 'held') setNote(t('Your message is held for a moderator to review.'));
      const p = await api('GET', '/chat/threads/' + id + '/poll?after=' + last.current);
      setExtra((x) => [...x, ...p.messages.filter((m) => !x.some((y) => y.id === m.id))]);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div>
      <p><a href="#/chat">{t('Messages')}</a></p>
      <Screen state={st}>{(data) => (
        <div>
          <h1>{meta.other ? meta.other + ' · ' + meta.student : t('Messages')}</h1>
          <Card>{all.length ? all.map((m) => (
            <div className="item" key={m.id}><div className="main">
              <span className="t">{m.sender_id === data.me ? t('You') : m.sender}</span>
              <div>{m.body}</div>
              <div className="muted small">{fmtDateTime(m.ts)}{m.status === 'held' ? ' · ' + t('Held for review') : ''}</div>
            </div></div>
          )) : <p className="muted">{t('No messages yet. Write the first one below.')}</p>}</Card>
          <form onSubmit={send} noValidate>
            <div className="field"><label htmlFor="f-body">{t('Message')}</label>
              <textarea id="f-body" name="body" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} /></div>
            <Err>{err}</Err>
            {note && <p className="muted" role="status">{note}</p>}
            <button className="btn" type="submit" disabled={busy}>{t('Send')}</button>
          </form>
        </div>
      )}</Screen>
    </div>
  );
}
