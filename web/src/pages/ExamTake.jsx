import React, { useState } from 'react';
import { api, useLoad, Screen, Card, Err, t } from '../ui.jsx';

// Sit an open exam. One submission only, so the student confirms first.
export default function ExamTake({ id }) {
  const [n, setN] = useState(0);
  const st = useLoad(() => api('GET', '/my/exams/' + encodeURIComponent(id)), [id, n]);
  const [ans, setAns] = useState({}), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [res, setRes] = useState(null);
  const submit = async (e, qs) => {
    e.preventDefault(); setErr('');
    const left = qs.filter((q) => ans[q.id] === undefined).length;
    const ok = window.confirm(left ? t('You left questions blank. Hand in anyway? You can only hand in once.') : t('Hand in your answers? You can only hand in once.'));
    if (!ok) return;
    setBusy(true);
    try { setRes(await api('POST', '/my/exams/' + id + '/submit', { answers: ans })); setN(n + 1); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  // The server's message is not copy. A student with no open exam is in an
  // ordinary state, not an error, so the screen says that in our own words and
  // never prints the API's English text in either language.
  const notOpen = /not found or not open/i.test(st.error || '');
  return (
    <div>
      <p><a href="#/myexams">{t('My exams')}</a></p>
      {st.error ? (
        <div>
          <h1>{notOpen ? t('No open exam') : t('This exam is not available right now.')}</h1>
          <Card><p>{notOpen ? t('There is no open exam for you right now. An exam appears here while it is open for your class.') : t('Nothing to show here right now. Try again later, or open My exams for the ones you can sit.')}</p>
            {notOpen ? null : <button className="btn alt" type="button" onClick={st.reload}>{t('Try again')}</button>}</Card>
        </div>
      ) : (
      <Screen state={st}>{(d) => (
        <div>
          <h1>{d.title}</h1>
          {d.submitted ? (
            <Card><p>{t('Handed in.')}</p>
              {(d.result || res) && <p><b>{t('Result') + ': ' + (d.result ? d.result.points + '/' + d.result.total : res.points + '/' + res.total)}</b></p>}</Card>
          ) : (
            <form noValidate onSubmit={(e) => submit(e, d.questions)}>
              {d.questions.map((q, i) => (
                <Card key={q.id}>
                  <p><b><bdi dir="ltr">{i + 1}.</bdi> {q.text}</b> <span className="muted small">{q.points + ' ' + t('pts')}</span></p>
                  {q.options.map((o, k) => (
                    <label key={k} style={{ display: 'block', margin: '6px 0' }}>
                      <input type="radio" name={'q' + q.id} checked={ans[q.id] === k} onChange={() => setAns({ ...ans, [q.id]: k })} /> {o}
                    </label>
                  ))}
                </Card>
              ))}
              <Err>{err}</Err>
              <button className="btn" type="submit" disabled={busy}>{t('Hand in')}</button>
            </form>
          )}
        </div>
      )}</Screen>
      )}
    </div>
  );
}
