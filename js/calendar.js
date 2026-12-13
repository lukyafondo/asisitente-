// Recordatorios con Google Calendar (gratis, sin cuentas extra ni servidores).
// Google Calendar te avisa en el celular aunque la app esté cerrada.

import { pad, parseYmd } from './util.js';

const stamp = (d) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
const dateStamp = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;

function at(date, time) {
  const d = parseYmd(date);
  const [h, m] = (time || '00:00').split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}

export function gcalEventUrl({ title, date, time, durMin = 60, details = '', recur = '' }) {
  let dates;
  if (time) {
    const start = at(date, time);
    const end = new Date(start.getTime() + Math.max(15, +durMin || 0) * 60000);
    dates = `${stamp(start)}/${stamp(end)}`;
  } else {
    const start = parseYmd(date);
    const end = parseYmd(date);
    end.setDate(end.getDate() + 1);
    dates = `${dateStamp(start)}/${dateStamp(end)}`;
  }
  const p = new URLSearchParams({ action: 'TEMPLATE', text: title, dates, details });
  if (recur) p.set('recur', recur);
  return `https://calendar.google.com/calendar/render?${p}`;
}

const icsText = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** Archivo .ics con avisos 30 minutos antes (sirve para Calendario de iPhone y Google en la web). */
export function buildIcs(events) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Asistente//ES', 'CALSCALE:GREGORIAN'];
  const now = stamp(new Date());
  for (const e of events) {
    const start = at(e.date, e.time || '09:00');
    const end = new Date(start.getTime() + Math.max(15, +e.durMin || 60) * 60000);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@asistente`,
      `DTSTAMP:${now}`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:${icsText(e.title)}`,
      `DESCRIPTION:${icsText(e.notes)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${icsText(e.title)}`,
      'TRIGGER:-PT30M',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
