import React from 'react';
import { Home, LayoutDashboard, Users, GraduationCap, CalendarCheck, BookOpen, Library, CalendarDays, IdCard, Megaphone, MessageCircle, HeartPulse, Utensils, Bus, Boxes, ShoppingCart, FileQuestion, NotebookPen, ClipboardList, Presentation, Clock, Briefcase, Building2, Wallet, School, Settings, UserRound, MoreHorizontal, BarChart3, FileCheck, FolderOpen, School as SchoolIcon } from 'lucide-react';

const MAP = {
  '': Home, portal: Home, bi: LayoutDashboard, students: Users, admissions: FolderOpen, attendance: CalendarCheck, grades: GraduationCap,
  library: Library, mylib: Library, events: CalendarDays, smartid: IdCard, comms: Megaphone, chat: MessageCircle, clinic: HeartPulse,
  cafeteria: Utensils, transport: Bus, inventory: Boxes, procure: ShoppingCart, questions: FileQuestion, myexams: FileCheck, lms: BookOpen,
  lmsstats: BarChart3, myhw: NotebookPen, homework: ClipboardList, teacher: Presentation, timetable: Clock, hr: Briefcase, office: Building2,
  fees: Wallet, academics: School, admin: Settings, account: UserRound, more: MoreHorizontal
};
export function Icon({ k, size = 20, ...p }) {
  const C = MAP[k] || SchoolIcon;
  return <C size={size} strokeWidth={1.9} aria-hidden="true" {...p} />;
}
export const Logo = ({ size = 18 }) => <span className="logo"><SchoolIcon size={size} strokeWidth={1.9} color="#fff" aria-hidden="true" /></span>;
