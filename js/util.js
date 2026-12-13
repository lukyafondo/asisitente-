// Utilidades de fechas, formato y texto.

export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (s, n) => {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
export const today = () => ymd(new Date());
/** Lunes de la semana de la fecha dada (semanas de lunes a domingo). */
export const mondayOf = (s) => addDays(s, -((parseYmd(s).getDay() + 6) % 7));
export const weekDays = (monday) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));
export const dow = (s) => parseYmd(s).getDay(); // 0 = domingo

export const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export const DAY_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
export const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const dayLabel = (s) => {
  const d = parseYmd(s);
  return `${DAY_NAMES[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
export const weekLabel = (monday) => {
  const a = parseYmd(monday);
  const b = parseYmd(addDays(monday, 6));
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()} al ${b.getDate()} ${MONTHS[b.getMonth()]}`
    : `${a.getDate()} ${MONTHS[a.getMonth()]} al ${b.getDate()} ${MONTHS[b.getMonth()]}`;
};

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const fmtMin = (m) => {
  m = Math.max(0, Math.round(+m || 0));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
};

export const money = (n, cur = 'US$') => `${cur} ${Math.round(+n || 0).toLocaleString('es-AR')}`;

export const slug = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const num = (v, def = 0) => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : def;
};
