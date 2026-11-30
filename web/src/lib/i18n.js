import AR from './ar.json';
export const lang = () => (localStorage.getItem('mis-lang') === 'ar' ? 'ar' : 'en');
export const t = (s) => (lang() === 'ar' && typeof s === 'string' && AR[s]) || s;
export function applyLang() { document.documentElement.lang = lang(); document.documentElement.dir = lang() === 'ar' ? 'rtl' : 'ltr'; }
export function setLang(l) { localStorage.setItem('mis-lang', l === 'ar' ? 'ar' : 'en'); applyLang(); }
