import React, { useState, useEffect } from 'react';
import { api, useLoad, Screen, Card, Err, t, useClassLabel } from '../ui.jsx';

const STATUSES = ['present', 'absent', 'late', 'excused'];

function Roster({ cls, day }) {
  const st = useLoad(() => api('GET', '/classes/' + cls + '/attendance?day=' + day), [cls, day]);
  const [marks, setMarks] = useState({});
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { setMarks({}); setMsg(''); setErr(''); }, [cls, day]);
  const save = async (roster) => {
    setErr(''); setMsg('');
    const list = roster.map((r) => ({ student_id: r.student_id, status: marks[r.student_id] || r.status || 'present' }));
    try { await api('PUT', '/classes/' + cls + '/attendance', { day, marks: list }); setMsg(t('Saved.')); } catch (e) { setErr(e.message); }
  };
  return (
    <Screen state={st}>{(d) => (
      <Card>
        {d.roster.length ? d.roster.map((r) => (
          <div className="item" key={r.student_id}><div className="main"><span className="t">{r.full_name}</span>
            <div className="muted small">{r.student_no}</div></div>
            <select aria-label={r.full_name} value={marks[r.student_id] || r.status || 'present'} onChange={(e) => setMarks({ ...marks, [r.student_id]: e.target.value })}>
              {STATUSES.map((s) => <option key={s} value={s}>{t(s[0].toUpperCase() + s.slice(1))}</option>)}
            </select></div>
        )) : <p className="muted">{t('No students in this class. Pick another class above, or add students on the Students screen.')}</p>}
        <Err>{err}</Err>{msg && <p role="status">{msg}</p>}
        {d.roster.length > 0 && <button className="btn" onClick={() => save(d.roster)}>{t('Save')}</button>}
      </Card>
    )}</Screen>
  );
}

export default function Attendance() {
  const classLabel = useClassLabel();
  const cl = useLoad(() => api('GET', '/classes?current=1'), []);
  const [cls, setCls] = useState('');
  const [day, setDay] = useState(new Date().toISOString().slice(0, 10));
  return (
    <div><h1>{t('Attendance')}</h1>
      <Screen state={cl}>{(d) => (
        <div className="row">
          <div className="field"><select aria-label={t('Class')} value={cls} onChange={(e) => setCls(e.target.value)}>
            <option value="">{t('Choose a class')}</option>
            {d.classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}</select></div>
          <div className="field"><input type="date" aria-label={t('Day')} value={day} onChange={(e) => setDay(e.target.value)} /></div>
        </div>
      )}</Screen>
      {cls && <Roster cls={cls} day={day} />}
    </div>
  );
}
