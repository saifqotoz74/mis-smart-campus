import React, { useState, useEffect, useRef } from 'react';
import { api, useLoad, Screen, Card, Badge, Err, t, fmtDateTime, Phrase } from '../ui.jsx';

function Review({ r }) {
  return (
    <div>
      <Card>
        <h2>{t('Result')}: {r.pct}% {r.pending ? '' : <Badge c={r.passed ? 'ok' : 'bad'}>{r.passed ? t('Passed') : t('Not passed')}</Badge>}</h2>
        <p className="muted">{r.points + '/' + r.total + ' · ' + t('Pass') + ' ' + r.pass_pct + '%'}</p>
        {r.note && <p role="status">{r.note}</p>}
      </Card>
      {r.review.map((q, i) => (
        <Card key={q.id}>
          <p><b><bdi dir="ltr">{i + 1}.</bdi> {q.text}</b></p>
          {q.kind === 'written'
            ? <p className="small">{q.answer || t('No answer')}{q.model_answer ? ' · ' + t('Model answer') + ': ' + q.model_answer : ''}</p>
            : <p className="small">{q.chosen === null ? t('No answer') : q.options[q.chosen]} {q.right ? <Badge c="ok">{t('Correct')}</Badge> : <Badge c="bad">{t('Wrong')}</Badge>}{!q.right && q.correct_index !== null ? ' · ' + t('Right answer') + ': ' + q.options[q.correct_index] : ''}</p>}
        </Card>
      ))}
    </div>
  );
}

function Run({ id, run, onDone }) {
  const [ans, setAns] = useState({}), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [res, setRes] = useState(null), [left, setLeft] = useState(null);
  const ansRef = useRef(ans); ansRef.current = ans;
  const submitted = useRef(false);
  const offset = useRef(run.server_time ? Date.parse(run.server_time) - Date.now() : 0);
  const send = async (auto) => {
    if (submitted.current) return;
    submitted.current = true; setBusy(true); setErr('');
    try { setRes(await api('POST', '/lms/quizzes/' + id + '/attempt', { run_id: run.run_id, answers: ansRef.current })); onDone(); }
    catch (x) { submitted.current = false; setErr(x.message); } finally { setBusy(false); }
  };
  useEffect(() => {
    if (!run.deadline) return undefined;
    const tick = () => { const s = Math.round((Date.parse(run.deadline) - (Date.now() + offset.current)) / 1000); setLeft(s); if (s <= 0) send(true); };
    tick(); const iv = setInterval(tick, 1000); return () => clearInterval(iv);
  }, []); // eslint-disable-line
  if (res) return <Review r={res} />;
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); const blank = run.questions.filter((q) => ans[q.id] === undefined || ans[q.id] === '').length; if (window.confirm(blank ? t('You left questions blank. Hand in anyway?') : t('Hand in your answers?'))) send(false); }}>
      {left !== null && <p className="muted" role="timer">{t('Time left')}: {Math.max(0, Math.floor(left / 60))}:{String(Math.max(0, left % 60)).padStart(2, '0')}</p>}
      {run.questions.map((q, i) => (
        <Card key={q.id}>
          <p><b><bdi dir="ltr">{i + 1}.</bdi> {q.text}</b> <span className="muted small">{q.points + ' ' + t('pts')}</span></p>
          {q.kind === 'written'
            ? <textarea aria-label={t('Your answer')} value={ans[q.id] || ''} onChange={(e) => setAns({ ...ans, [q.id]: e.target.value })} />
            : q.options.map((o, k) => (
              <label key={k} style={{ display: 'block', margin: '6px 0' }}>
                <input type="radio" name={'q' + q.id} checked={ans[q.id] === k} onChange={() => setAns({ ...ans, [q.id]: k })} /> {o}
              </label>
            ))}
        </Card>
      ))}
      <Err>{err}</Err>
      <button className="btn" type="submit" disabled={busy}>{t('Hand in')}</button>
    </form>
  );
}

export default function LmsQuiz({ id }) {
  const [n, setN] = useState(0), [run, setRun] = useState(null), [err, setErr] = useState('');
  const st = useLoad(() => api('GET', '/lms/quizzes/' + id), [id, n]);
  const start = async () => { setErr(''); try { setRun(await api('POST', '/lms/quizzes/' + id + '/start')); } catch (e) { setErr(e.message); } };
  return (
    <div>
      <Screen state={st}>{(d) => (
        <div>
          <p><a className="backlink" href={'#/lms/' + d.quiz.course_id}>{t('Course')}</a></p>
          <h1>{d.quiz.title}</h1>
          <p className="muted">{<Phrase p={[t('Pass') + ' ' + d.quiz.pass_pct + '%', d.quiz.time_limit_min ? d.quiz.time_limit_min + ' ' + t('minutes') : '', d.quiz.max_attempts ? t('Tries') + ': ' + d.quiz.max_attempts : '']} />}</p>
          {d.attempts === undefined ? (
            <Card><p>{d.questions.length + ' ' + t('questions')}</p><p className="muted small">{t('Only students take quizzes. Editing quizzes is in the classic version.')} <a href={'/#/lms/quiz/' + id}>{t('Open classic')}</a></p></Card>
          ) : run ? <Run id={id} run={run} onDone={() => setN((x) => x + 1)} /> : (
            <div>
              <Err>{err}</Err>
              <p><button className="btn" type="button" onClick={start}>{d.attempts.length ? t('Try again') : t('Start quiz')}</button></p>
              {d.attempts.length > 0 && <Card><h3>{t('Earlier tries')}</h3>{d.attempts.map((a) => <div className="item" key={a.id}><div className="main"><span className="t">{a.pct}%</span><div className="muted small">{fmtDateTime(a.submitted_at)}{a.pending ? ' · ' + t('Waiting for your teacher') : ''}</div></div>{!a.pending && <Badge c={a.passed ? 'ok' : 'bad'}>{a.passed ? t('Passed') : t('Not passed')}</Badge>}</div>)}</Card>}
            </div>
          )}
        </div>
      )}</Screen>
    </div>
  );
}
