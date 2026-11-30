import React from 'react';
import { t } from '../ui.jsx';
import Home from './Home.jsx';
import Students from './Students.jsx';
import StudentDetail from './StudentDetail.jsx';
import Attendance from './Attendance.jsx';
import Grades from './Grades.jsx';
import Timetable from './Timetable.jsx';
import { Courses, MyHomework, MyExams } from './Lms.jsx';
import { Fees, Portal } from './Fees.jsx';
import { Inventory, Events, Teaching } from './Ops.jsx';
import { Admissions, Library, Clinic } from './Office.jsx';
import { Transport, Cafeteria, Comms, Chat } from './Services.jsx';
import { Procure, SmartId } from './Admin.jsx';
import { Hr } from './HrPanel.jsx';
import { Account, Academics } from './Account.jsx';
import Bi from './Bi.jsx';
import QuestionBank from './QuestionBank.jsx';
import AdminPanel from './AdminPanel.jsx';
import LmsStats from './LmsStats.jsx';
import Homework from './Homework.jsx';
import MyLibrary from './MyLibrary.jsx';

// A screen that is not ported yet opens in the classic version, so nothing is lost while the React app grows.
function Classic({ parts }) {
  const hash = '#/' + parts.join('/');
  return <div><h1>{t('Not in the new version yet')}</h1><p className="muted">{t('This screen still works in the classic version.')}</p><p><a className="btn" href={'/' + hash}>{t('Open in classic version')}</a></p></div>;
}
export const PAGES = { '': Home, students: Students, student: StudentDetail, attendance: Attendance, grades: Grades, timetable: Timetable, fees: Fees, inventory: Inventory, bi: Bi, account: Account, academics: Academics, hr: Hr, procure: Procure, smartid: SmartId, transport: Transport, cafeteria: Cafeteria, comms: Comms, chat: Chat, admissions: Admissions, library: Library, clinic: Clinic, events: Events, teacher: Teaching, portal: Portal, lms: Courses, myhw: MyHomework, myexams: MyExams, questions: QuestionBank, admin: AdminPanel, lmsstats: LmsStats, homework: Homework, mylib: MyLibrary, __classic: Classic };
