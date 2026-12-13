// Convierte tus metas y tareas en un plan día por día, y calcula dinero y atrasos.

import { schedule } from './scheduler.js';
import { est } from './store.js';
import { weekDays, dow, slug, mondayOf, today } from './util.js';

export const PRIORITY = { 1: 'Alta', 2: 'Media', 3: 'Baja' };

export const VIRALITY = { alta: 'Alta', media: 'Media', baja: 'Baja' };

/** Reproducciones de la semana: las reales que cargaste, o el estimado de la marca. */
export function viewsFor(S, week, b) {
  const v = S.money[week]?.[b.id]?.views;
  return v === undefined || v === null || v === '' ? (+b.viewsPerVideo || 0) * (+b.videosPerWeek || 0) : +v;
}
export const hasRealViews = (S, week, b) => {
  const v = S.money[week]?.[b.id]?.views;
  return !(v === undefined || v === null || v === '');
};

/** Lo que paga una marca según su contrato: fijo (por video o por bloque, con tope) + variable por reproducciones. */
export function brandPay(b, videos, views) {
  const paid = +b.maxPaid > 0 ? Math.min(videos, +b.maxPaid) : videos;
  const every = Math.max(1, Math.round(+b.payEvery || 1));
  const fixed = Math.floor(paid / every) * (+b.payAmount || 0);
  const variable = ((+b.cpm || 0) * (+views || 0)) / 1000;
  return { fixed, variable, total: fixed + variable };
}

export const brandWeekPay = (S, week, b) => brandPay(b, +b.videosPerWeek || 0, viewsFor(S, week, b));

/** Texto corto del contrato: "US$ 50 cada 10 videos · + US$ 1 cada 1.000 repr." */
export function contractText(b, cur = 'US$') {
  const m = (n) => `${cur} ${(+n || 0).toLocaleString('es-AR')}`;
  const every = Math.max(1, Math.round(+b.payEvery || 1));
  const parts = [];
  if (+b.payAmount) parts.push(every === 1 ? `${m(b.payAmount)} por video` : `${m(b.payAmount)} cada ${every} videos`);
  if (+b.maxPaid) parts.push(`máximo ${b.maxPaid} videos pagos`);
  if (+b.cpm) parts.push(`+ ${m(b.cpm)} cada 1.000 reproducciones`);
  return parts.join(' · ') || 'Sin pago cargado';
}

export const producerWeekly = (S) => ((+S.producer.payMonthly || 0) * 12) / 52;

/** Todo el trabajo de una semana: metas fijas + tareas sueltas. */
export function buildItems(S, week) {
  const items = [];
  for (const b of S.brands.filter((b) => b.active !== false)) {
    const key = 'ugc:' + b.id;
    const pay = brandWeekPay(S, week, b);
    items.push({
      key,
      learnKey: key,
      kind: 'ugc',
      title: `UGC · ${b.name}`,
      short: b.name,
      color: b.color,
      qty: Math.round(+b.videosPerWeek || 0),
      unit: 'videos',
      perUnit: est(S, key, b.minPerVideo),
      priority: +b.priority || 1,
      divisible: true,
      pay: pay.total,
      payMin: pay.fixed,
    });
  }
  const P = S.personal;
  items.push({
    key: 'personal',
    learnKey: 'personal',
    kind: 'personal',
    title: P.name || 'Marca personal',
    short: P.name || 'Marca personal',
    color: '#B8FF3C',
    qty: Math.round(+P.videosPerWeek || 0),
    unit: 'videos',
    perUnit: est(S, 'personal', P.minPerVideo),
    priority: +P.priority || 2,
    divisible: true,
    pay: 0,
    payMin: 0,
  });
  const pr = S.producer;
  const home = Math.round(+pr.hoursPerWeek || 0);
  const pres = +pr.presencialHours || 0;
  const weekly = producerWeekly(S);
  const share = (h) => (home + pres ? (weekly * h) / (home + pres) : 0);
  items.push({
    key: 'producer',
    learnKey: null,
    kind: 'producer',
    title: `${pr.name || 'Productor'} (desde casa)`,
    short: pr.name || 'Productor',
    color: '#22D3EE',
    qty: home,
    unit: 'h',
    perUnit: 60,
    priority: +pr.priority || 1,
    divisible: true,
    pay: share(home),
    payMin: share(home),
  });
  if (pres > 0) {
    const dowFixed = +pr.presencialDow;
    items.push({
      key: 'producer-day',
      learnKey: null,
      kind: 'producer',
      title: `${pr.name || 'Productor'}: jornada presencial (${pres} h)`,
      short: `Jornada ${pr.name || 'Productor'}`,
      color: '#22D3EE',
      qty: 1,
      unit: '',
      perUnit: pres * 60,
      priority: +pr.priority || 1,
      divisible: false,
      pay: share(pres),
      payMin: share(pres),
      day: dowFixed >= 0 ? weekDays(week).find((d) => dow(d) === dowFixed) : null,
    });
  }
  for (const t of S.tasks.filter((t) => t.week === week)) {
    const qty = Math.round(+t.qty || 0);
    const learnKey = 'tarea:' + slug(t.title);
    const divisible = qty > 1;
    const total = +t.estMin || 30;
    items.push({
      key: 'task:' + t.id,
      learnKey,
      kind: 'task',
      title: t.title,
      short: t.title,
      color: '#FF7A1A',
      qty: divisible ? qty : 1,
      unit: divisible ? t.unit || 'u.' : '',
      perUnit: divisible ? est(S, learnKey, total / qty) : est(S, learnKey, total),
      priority: +t.priority || 2,
      divisible,
      pay: +t.pay || 0,
      payMin: +t.pay || 0,
      due: t.due || null,
    });
  }
  return items.filter((i) => i.qty > 0);
}

export const itemMap = (S, week) => Object.fromEntries(buildItems(S, week).map((i) => [i.key, i]));

export const eventsOn = (S, date) =>
  S.events.filter((e) => e.date === date).sort((a, b) => (a.time || '').localeCompare(b.time || ''));

export function capacityFor(S, date) {
  const base = (+S.settings.hoursPerDay[dow(date)] || 0) * 60;
  const busy = eventsOn(S, date).reduce((s, e) => s + (+e.durMin || 0), 0);
  return Math.max(0, base - busy);
}

export const doneOn = (S, date, key) => +S.progress[date]?.[key] || 0;

export function doneInWeek(S, week, key) {
  return weekDays(week).reduce((s, d) => s + doneOn(S, d, key), 0);
}

/**
 * Arma (o rearma) el plan de la semana desde una fecha. Los días anteriores quedan
 * como estaban; lo que falta hacer se reparte desde fromDate hasta el domingo.
 */
export function planWeek(S, week, fromDate) {
  const all = weekDays(week);
  const from = fromDate && fromDate > week ? fromDate : week;
  const days = all.filter((d) => d >= from);
  const prev = S.plans[week];
  const items = buildItems(S, week);

  const remaining = items
    .map((it) => {
      const done = doneInWeek(S, week, it.key);
      return { ...it, qty: it.divisible ? Math.max(0, it.qty - done) : done >= 1 ? 0 : 1 };
    })
    .filter((it) => it.qty > 0);

  const capacity = {};
  for (const d of days) {
    let cap = capacityFor(S, d);
    if (d === from) {
      for (const it of items) cap -= doneOn(S, d, it.key) * it.perUnit;
    }
    capacity[d] = Math.max(0, cap);
  }

  const res = schedule({ days, capacity, items: remaining });

  const planDays = {};
  for (const d of all) {
    if (d < from) planDays[d] = prev?.days?.[d] ? { ...prev.days[d] } : {};
    else planDays[d] = { ...res.days[d] };
  }
  // hoy: lo planeado incluye lo que ya hiciste
  for (const it of items) {
    const done = doneOn(S, from, it.key);
    if (done > 0) planDays[from][it.key] = (planDays[from][it.key] || 0) + done;
  }

  S.plans[week] = {
    days: planDays,
    overflowMin: res.overflowMin,
    overflowKeys: res.overflowKeys,
    stale: false,
    at: Date.now(),
  };
  return S.plans[week];
}

/**
 * Plan "efectivo": la meta es SEMANAL. Lo que adelantaste se descuenta de los días que
 * vienen (se liberan primero los últimos días de la semana). Los días pasados quedan
 * como estaban planeados.
 */
export function effectivePlan(S, week, now = today()) {
  const plan = S.plans[week];
  if (!plan) return null;
  const days = weekDays(week);
  const items = itemMap(S, week);
  const out = {};
  for (const d of days) out[d] = d < now ? { ...(plan.days[d] || {}) } : {};
  for (const [key, it] of Object.entries(items)) {
    let rem = Math.max(0, it.qty - days.filter((d) => d < now).reduce((s, d) => s + doneOn(S, d, key), 0));
    for (const d of days) {
      if (d < now) continue;
      const target = Math.min(plan.days[d]?.[key] || 0, rem);
      if (target > 0) out[d][key] = target;
      rem = Math.max(0, rem - (d === now ? Math.max(target, doneOn(S, d, key)) : target));
    }
  }
  return out;
}

/** Avance semanal de cada meta: hecho / meta. */
export function weekProgress(S, week) {
  return buildItems(S, week).map((it) => {
    const done = doneInWeek(S, week, it.key);
    return { item: it, done, goal: it.qty, complete: done >= it.qty, extra: Math.max(0, done - it.qty) };
  });
}

/** Lo planeado para días ya pasados que todavía no hiciste (lo que adelantaste hoy también cuenta). */
export function behindFor(S, week, todayStr) {
  const plan = S.plans[week];
  if (!plan) return [];
  const items = itemMap(S, week);
  const out = [];
  for (const key of Object.keys(items)) {
    let planned = 0;
    for (const d of weekDays(week)) {
      if (d >= todayStr) break;
      planned += plan.days[d]?.[key] || 0;
    }
    const missing = planned - doneInWeek(S, week, key);
    if (missing > 0) out.push({ item: items[key], missing });
  }
  return out;
}

export function weekMoney(S, week) {
  const items = buildItems(S, week);
  const minimum = items.reduce((s, i) => s + i.payMin, 0);
  const expected = items.reduce((s, i) => s + i.pay, 0);
  return { minimum, expected, variable: expected - minimum, items };
}

/** Dinero que corresponde a lo planeado para un día (proporcional a la cantidad). */
export function dayMoney(S, date, now = today()) {
  const week = mondayOf(date);
  const plan = effectivePlan(S, week, now)?.[date] || {};
  const items = itemMap(S, week);
  let total = 0;
  for (const [key, qty] of Object.entries(plan)) {
    const it = items[key];
    if (it && it.qty > 0) total += (qty / it.qty) * it.pay;
  }
  return total;
}

/** Resumen en una frase: "10 videos UGC, 5 de Luky a Fondo y 2 h con Productor". */
export function daySummary(S, date, now = today()) {
  const week = mondayOf(date);
  const plan = effectivePlan(S, week, now)?.[date] || {};
  const items = itemMap(S, week);
  let ugc = 0;
  const parts = [];
  const tail = [];
  for (const [key, qty] of Object.entries(plan)) {
    const it = items[key];
    if (!it || !qty) continue;
    if (it.kind === 'ugc') ugc += qty;
    else if (it.kind === 'personal') tail.unshift(`${qty} de ${it.short}`);
    else if (it.key === 'producer-day') tail.unshift(`jornada presencial con ${S.producer.name || 'el productor'}`);
    else if (it.kind === 'producer') tail.push(`${qty} h con ${it.short}`);
  }
  const tasks = Object.keys(plan).filter((k) => k.startsWith('task:') && items[k] && plan[k] > 0).length;
  if (ugc) parts.push(`${ugc} videos UGC`);
  parts.push(...tail);
  if (tasks) parts.push(tasks === 1 ? '1 tarea más' : `${tasks} tareas más`);
  if (!parts.length) return '';
  return parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ' y ' + parts.at(-1);
}
