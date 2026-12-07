import React from 'react';
import { api, useLoad, Screen, Card, Stat, t } from '../ui.jsx';

const p = (v) => (v === null || v === undefined ? '-' : v + '%');
const n0 = (v) => (v === null || v === undefined ? '-' : v);
// The server composes these phrases in English. The page translates the ones it
// knows and prints anything else exactly as it arrived.
const reason = (s) => { const m = /^quiz average (\d+)%$/.exec(s); return m ? t('quiz average') + ' ' + m[1] + '%' : t(s); };

export default function LmsStats() {
  const st = useLoad(() => api('GET', '/lms/stats'), []);
  return (
    <div><h1>{t('LMS statistics')}</h1>
      <Screen state={st}>{(d) => (
        <div>
          <p className="muted small">{t(d.window)}</p>
          <h2>{t('Learners')}</h2>
          <div className="stats">
            <Stat n={d.learners.eligible} label="Learners" /><Stat n={d.learners.active_7d} label="Active in 7 days" />
            <Stat n={p(d.learners.active_7d_rate)} label="Active rate (7 days)" /><Stat n={d.learners.never_started} label="Never started" />
          </div>
          <h2>{t('Content')}</h2>
          <div className="stats">
            <Stat n={d.content.courses_published} label="Published courses" /><Stat n={d.content.courses_draft} label="Draft courses" />
            <Stat n={d.content.lessons} label="Lessons" /><Stat n={d.content.quizzes} label="Quizzes" />
          </div>
          <h2>{t('Completion')}</h2>
          <div className="stats">
            <Stat n={p(d.completion.avg_progress)} label="Average progress" /><Stat n={p(d.completion.completion_rate)} label="Completion rate" />
            <Stat n={d.completion.certificates} label="Certificates" />
          </div>
          <h2>{t('Quizzes')}</h2>
          <div className="stats">
            <Stat n={d.quizzes_stats.attempts} label="Attempts" /><Stat n={p(d.quizzes_stats.avg_best_score)} label="Average best score" />
            <Stat n={p(d.quizzes_stats.pass_rate)} label="Pass rate" /><Stat n={n0(d.quizzes_stats.tries_per_pair)} label="Tries per learner" />
          </div>
          {d.quizzes_stats.hardest && d.quizzes_stats.hardest.length > 0 && (
            <Card><h3>{t('Hardest questions')}</h3>{d.quizzes_stats.hardest.map((q) => <div className="item" key={q.id}><div className="main"><span className="t">{q.text}</span><div className="muted small">{q.quiz_title}</div></div><b>{p(q.correct_rate)}</b></div>)}</Card>
          )}
          <h2>{t('Homework')}</h2>
          <div className="stats">
            <Stat n={p(d.homework.on_time_rate)} label="On time" /><Stat n={p(d.homework.submit_rate)} label="Submitted" />
            <Stat n={d.homework.missing} label="Missing" /><Stat n={d.homework.ungraded} label="Not graded yet" />
          </div>
          <h2>{t('Forum')}</h2>
          <div className="stats"><Stat n={d.forum.threads} label="Threads" /><Stat n={d.forum.replies} label="Replies" /><Stat n={d.forum.unanswered_2d} label="Unanswered over 2 days" /></div>
          <h2>{t('By class')}</h2>
          <Card>{d.by_class.length ? d.by_class.map((c) => <div className="item" key={c.class_name}><div className="main"><span className="t">{c.class_name}</span><div className="muted small">{c.learners} {t('learners')} · {c.completed} {t('completed')}</div></div><b>{p(c.avg_progress)}</b></div>) : <p className="muted">{t('No data yet.')}</p>}
            {d.classes_without_course.length > 0 && <p className="muted small">{t('Classes without a course')}: {d.classes_without_course.join(', ')}</p>}</Card>
          <h2>{t('At risk')} ({d.at_risk_total})</h2>
          <Card>{d.at_risk.length ? d.at_risk.map((r, i) => <div className="item" key={i}><div className="main"><span className="t">{r.full_name || r.name}</span><div className="muted small">{[r.class_name, (r.reasons || []).map(reason).join(', ')].filter(Boolean).join(' · ')}</div></div></div>) : <p className="muted">{t('Nobody at risk.')}</p>}</Card>
          {d.teachers.length > 0 && (<div><h2>{t('Teachers')}</h2>
            <Card>{d.teachers.map((x) => <div className="item" key={x.teacher}><div className="main"><span className="t">{x.teacher}</span><div className="muted small">{x.published} {t('published courses')} · {x.hw_set} {t('homework set')} · {x.backlog} {t('to grade')}</div></div></div>)}</Card></div>)}
        </div>
      )}</Screen>
    </div>
  );
}
