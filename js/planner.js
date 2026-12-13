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

// ---------- semana tipo ----------
// Posición dentro de la semana de lunes a domingo (lunes = 0).
const pos = (d) => (d + 6) % 7;
const datesWhere = (week, test) => weekDays(week).filter((d) => test(pos(dow(d))));

export const STAGES = {
  metricas: { order: 0, verb: 'Revisar' },
  guion: { order: 1, verb: 'Guiones' },
  ideas: { order: 1, verb: 'Ideas' },
  grabar: { order: 2, verb: 'Grabar' },
  editar: { order: 3, verb: 'Editar' },
  subir: { order: 4, verb: 'Subir' },
  publicar: { order: 4, verb: 'Publicar' },
};
export const stageOrder = (it) => STAGES[it.stage]?.order ?? 5;

/** Ventanas de cada etapa según tu semana tipo. */
export function windows(S, week) {
  const W = S.workflow;
  const dl = pos(+W.ugcDeadlineDow); // último día para subir UGC
  const script = (W.scriptDays || []).map((d) => pos(+d));
  const ugcRecord = datesWhere(week, (p) => p > dl);
  const ugcEdit = datesWhere(week, (p) => p <= Math.max(0, dl - 2));
  const ugcUpload = datesWhere(week, (p) => p <= dl);
  const scriptDates = script.length ? datesWhere(week, (p) => script.includes(p)) : null;
  return {
    ugcGuion: scriptDates || (ugcRecord.length ? ugcRecord : ugcUpload),
    ugcGrabar: ugcRecord.length ? ugcRecord : ugcUpload,
    ugcEditar: ugcEdit,
    ugcSubir: ugcUpload,
    guiones: scriptDates || weekDays(week),
    all: weekDays(week),
  };
}

/** Todo el trabajo de una semana, etapa por etapa, + tareas sueltas. */
export function buildItems(S, week) {
  const items = [];
  const W = S.workflow;
  const win = windows(S, week);
  const brands = S.brands.filter((b) => b.active !== false);

  // UGC: los videos que subís esta semana (hasta el día límite) se grabaron el fin de
  // semana anterior. Lo que grabás después del día límite es para la semana que viene.
  const ugcStage = (b, stage, days, extra = {}) => {
    const learnKey = 'ugc:' + stage;
    return {
      key: `ugc:${b.id}:${stage}`,
      learnKey,
      kind: 'ugc',
      stage,
      brandId: b.id,
      title: `${STAGES[stage].verb} UGC · ${b.name}`,
      short: `${STAGES[stage].verb.toLowerCase()} ${b.name}`,
      color: b.color,
      qty: Math.round(+b.videosPerWeek || 0),
      unit: stage === 'guion' ? 'guiones' : 'videos',
      perUnit: est(S, learnKey, W.ugc[stage]),
      priority: 1,
      divisible: true,
      days,
      pay: 0,
      payMin: 0,
      ...extra,
    };
  };
  if (brands.length) {
    const mins = (+W.ugc.metricas || 0) * brands.length;
    if (mins > 0)
      items.push({
        key: 'ugc:metricas',
        learnKey: null,
        kind: 'ugc',
        stage: 'metricas',
        title: 'Revisar qué videos UGC funcionaron',
        short: 'revisar métricas UGC',
        color: '#FFD23F',
        qty: 1,
        unit: '',
        perUnit: mins,
        priority: 1,
        divisible: false,
        days: win.ugcGuion,
        pay: 0,
        payMin: 0,
      });
  }
  for (const b of brands) {
    const pay = brandWeekPay(S, week, b);
    items.push(ugcStage(b, 'guion', win.ugcGuion));
    items.push(ugcStage(b, 'grabar', win.ugcGrabar));
    items.push(ugcStage(b, 'editar', win.ugcEditar.length ? win.ugcEditar : win.ugcSubir));
    items.push(
      ugcStage(b, 'subir', win.ugcSubir, {
        maxPerDay: Math.max(1, Math.round(+b.maxUploadsPerDay || 3)),
        pay: pay.total,
        payMin: pay.fixed,
      }),
    );
  }

  // Marca personal
  const P = S.personal;
  const pq = Math.round(+P.videosPerWeek || 0);
  const pName = P.name || 'Marca personal';
  const pStage = (stage, days, extra = {}) => ({
    key: 'personal:' + stage,
    learnKey: 'personal:' + stage,
    kind: 'personal',
    stage,
    title: `${STAGES[stage].verb} · ${pName}`,
    short: `${STAGES[stage].verb.toLowerCase()} ${pName}`,
    color: '#B8FF3C',
    qty: pq,
    unit: stage === 'guion' ? 'guiones' : 'videos',
    perUnit: est(S, 'personal:' + stage, W.personal[stage]),
    priority: +P.priority || 1,
    divisible: true,
    days,
    pay: 0,
    payMin: 0,
    ...extra,
  });
  if (pq > 0) {
    if (+W.personal.metricas > 0)
      items.push({
        key: 'personal:metricas',
        learnKey: null,
        kind: 'personal',
        stage: 'metricas',
        title: `Revisar métricas · ${pName}`,
        short: `revisar métricas ${pName}`,
        color: '#B8FF3C',
        qty: 1,
        unit: '',
        perUnit: +W.personal.metricas,
        priority: 1,
        divisible: false,
        days: win.guiones,
        pay: 0,
        payMin: 0,
      });
    items.push(pStage('guion', win.guiones));
    items.push(pStage('grabar', win.all));
    items.push(pStage('editar', win.all));
    items.push(pStage('publicar', win.all, { maxPerDay: Math.ceil(pq / 7) }));
  }

  // Productor
  const pr = S.producer;
  const prName = pr.name || 'Productor';
  const home = Math.round(+pr.hoursPerWeek || 0);
  const pres = +pr.presencialHours || 0;
  const prep = Math.round(+pr.prepHours || 0);
  const weekly = producerWeekly(S);
  const share = (h) => (home + pres ? (weekly * h) / (home + pres) : 0);
  if (prep > 0)
    items.push({
      key: 'producer-prep',
      learnKey: null,
      kind: 'producer',
      stage: 'ideas',
      title: `Guiones e ideas para ${prName}`,
      short: `ideas ${prName}`,
      color: '#22D3EE',
      qty: prep,
      unit: 'h',
      perUnit: 60,
      priority: +pr.priority || 1,
      divisible: true,
      days: win.guiones,
      pay: 0,
      payMin: 0,
    });
  if (home > 0)
    items.push({
      key: 'producer',
      learnKey: null,
      kind: 'producer',
      title: `${prName} (desde casa)`,
      short: prName,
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
      title: `${prName}: jornada presencial (${pres} h)`,
      short: `jornada ${prName}`,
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

  // Si la jornada presencial no tiene día fijo, va al día con menos trabajo atado a
  // ventanas (así no te come un día de edición o de guiones).
  const presItem = items.find((i) => i.key === 'producer-day');
  if (presItem && !presItem.day) {
    const demand = Object.fromEntries(weekDays(week).map((d) => [d, 0]));
    for (const it of items)
      if (it.days && it.days.length) for (const d of it.days) demand[d] += (it.qty * it.perUnit) / it.days.length;
    const free = weekDays(week).filter((d) => (+S.settings.hoursPerDay[dow(d)] || 0) * 60 >= presItem.perUnit);
    const pool = free.length ? free : weekDays(week);
    presItem.day = pool.reduce((a, b) => (demand[b] < demand[a] ? b : a));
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

/** Resumen en una frase: "grabar 10 UGC, subir 6 UGC, publicar 5 de Luky a Fondo y jornada con Productor". */
export function daySummary(S, date, now = today()) {
  const week = mondayOf(date);
  const plan = effectivePlan(S, week, now)?.[date] || {};
  const items = itemMap(S, week);
  const pName = S.personal.name || 'tu marca';
  const prName = S.producer.name || 'el productor';
  const sum = {};
  const add = (k, n) => (sum[k] = (sum[k] || 0) + n);
  let tasks = 0;
  for (const [key, qty] of Object.entries(plan)) {
    const it = items[key];
    if (!it || !qty) continue;
    if (it.kind === 'task') tasks++;
    else if (it.key === 'producer-day') add('presencial', 1);
    else if (it.key === 'producer-prep') add('prep', qty);
    else if (it.key === 'producer') add('prod', qty);
    else add(`${it.kind}:${it.stage}`, it.stage === 'metricas' ? 1 : qty);
  }
  const V = {
    'ugc:metricas': () => 'revisar qué UGC funcionó',
    'ugc:guion': (n) => `${n} guiones UGC`,
    'ugc:grabar': (n) => `grabar ${n} UGC`,
    'ugc:editar': (n) => `editar ${n} UGC`,
    'ugc:subir': (n) => `subir ${n} UGC`,
    presencial: () => `jornada presencial con ${prName}`,
    'personal:metricas': () => `revisar métricas de ${pName}`,
    'personal:guion': (n) => `${n} guiones de ${pName}`,
    'personal:grabar': (n) => `grabar ${n} de ${pName}`,
    'personal:editar': (n) => `editar ${n} de ${pName}`,
    'personal:publicar': (n) => `publicar ${n} de ${pName}`,
    prep: (n) => `${n} h de ideas para ${prName}`,
    prod: (n) => `${n} h con ${prName}`,
  };
  const parts = Object.keys(V)
    .filter((k) => sum[k])
    .map((k) => V[k](sum[k]));
  if (tasks) parts.push(tasks === 1 ? '1 tarea más' : `${tasks} tareas más`);
  if (!parts.length) return '';
  return parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ' y ' + parts.at(-1);
}
