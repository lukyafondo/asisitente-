// Estado de la app. Todo se guarda en el propio teléfono (localStorage).

import { uid } from './util.js';

const KEY = 'asistente.v1';

export const BRAND_COLORS = ['#FF2E88', '#8B5CF6', '#FF7A1A', '#22D3EE', '#FFD23F', '#B8FF3C'];

export function defaults() {
  return {
    version: 1,
    settings: {
      name: '',
      wakeTime: '07:00',
      currency: 'US$',
      // horas de trabajo disponibles por día de la semana (0 = domingo)
      hoursPerDay: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 6, 5: 6, 6: 6 },
    },
    brands: [1, 2, 3].map((n, i) => newBrand({ name: `Marca ${n}`, color: BRAND_COLORS[i] })),
    // Semana tipo: minutos por video en cada etapa (se ajustan solos con tus registros).
    workflow: {
      scriptDays: [5, 6], // días fuertes de guiones y métricas (0 = domingo)
      ugcDeadlineDow: 4, // último día para subir UGC (jueves)
      ugc: { metricas: 15, guion: 3, grabar: 3, editar: 10, subir: 2 }, // metricas: por marca
      personal: { metricas: 30, guion: 10, grabar: 5, editar: 15, publicar: 2 },
    },
    personal: {
      name: 'Luky a Fondo',
      videosPerWeek: 35,
      priority: 1,
      followers: { current: 0, goal: 0, deadline: '' },
      followersHistory: [],
    },
    producer: {
      name: 'Productor',
      hoursPerWeek: 3, // horas desde casa, repartidas en la semana
      presencialHours: 6, // jornada presencial (va entera en un solo día)
      presencialDow: -1, // día fijo de la jornada (0 = domingo) o -1 = que lo elija la app
      prepHours: 2, // guiones e ideas para los videos con el productor
      payMonthly: 0,
      priority: 1,
    },
    tasks: [], // tareas sueltas de una semana
    events: [], // reuniones y recordatorios con día y hora
    plans: {}, // lunes -> { days: { fecha: { key: cantidad } }, overflowMin, overflowKeys, stale }
    progress: {}, // fecha -> { key: cantidad hecha }
    learn: {}, // clave -> { est: minutos por unidad, n: registros }
    money: {}, // lunes -> { brandId: { variable } }
    timer: null, // { key, date, start }
    trello: { key: '', token: '', boardId: '', boardName: '', lists: [], cache: null },
  };
}

/** Marca UGC con su contrato. Pago fijo: payAmount cada payEvery videos (1 = por video). */
export function newBrand(over = {}) {
  return {
    id: uid(),
    name: 'Nueva marca',
    color: BRAND_COLORS[0],
    active: true,
    videosPerWeek: 10,
    payAmount: 0,
    payEvery: 1,
    maxPaid: 0, // máximo de videos que te pagan por semana (0 = sin máximo)
    cpm: 0, // dólares cada 1000 reproducciones
    viewsPerVideo: 0, // reproducciones que estimás por video
    virality: 'media',
    contractNotes: '',
    contractUrl: '',
    maxUploadsPerDay: 3, // para que TikTok/Instagram no lo tomen como spam
    ...over,
  };
}

/** Pasa datos guardados con versiones anteriores al formato actual. */
function normalize(S) {
  S.brands = (S.brands || []).map((b) => {
    if ('minPay' in b && !('payAmount' in b)) {
      b = { ...b, payAmount: b.minPay, payEvery: Math.max(1, +b.videosPerWeek || 1) };
      delete b.minPay;
      delete b.variableEst;
    }
    return newBrand(b);
  });
  if ('pay' in S.producer) {
    if (!S.producer.payMonthly) S.producer.payMonthly = Math.round(((+S.producer.pay || 0) * 52) / 12);
    delete S.producer.pay;
  }
  return S;
}

function merge(base, saved) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return saved ?? base;
  const out = { ...base };
  for (const k of Object.keys(saved || {})) {
    out[k] = k in base && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) ? merge(base[k], saved[k]) : saved[k];
  }
  return out;
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalize(merge(defaults(), JSON.parse(raw)));
  } catch (e) {
    console.error('No pude leer los datos guardados', e);
  }
  return defaults();
}

export function save(S) {
  localStorage.setItem(KEY, JSON.stringify(S));
}

export function importData(text) {
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object' || !data.settings) throw new Error('El archivo no es una copia de la app');
  return normalize(merge(defaults(), data));
}

/** Aplica una configuración inicial (marcas, metas, productor, horas) sin tocar tu progreso. */
export function applyConfig(S, cfg) {
  if (cfg.settings) Object.assign(S.settings, cfg.settings);
  if (cfg.personal) Object.assign(S.personal, cfg.personal);
  if (cfg.producer) Object.assign(S.producer, cfg.producer);
  if (cfg.workflow) S.workflow = { ...S.workflow, ...cfg.workflow, ugc: { ...S.workflow.ugc, ...cfg.workflow.ugc }, personal: { ...S.workflow.personal, ...cfg.workflow.personal } };
  if (Array.isArray(cfg.brands)) S.brands = cfg.brands.map((b, i) => newBrand({ color: BRAND_COLORS[i % BRAND_COLORS.length], ...b }));
  for (const plan of Object.values(S.plans)) plan.stale = true;
  return normalize(S);
}

/** Minutos por unidad: lo aprendido de tus registros, o el valor que cargaste. */
export function est(S, learnKey, fallback) {
  const l = learnKey && S.learn[learnKey];
  return l && l.n > 0 ? l.est : +fallback || 0;
}

/** Aprende de un registro real. Los primeros registros promedian; después pesa más lo reciente. */
export function learnFrom(S, learnKey, perUnit) {
  if (!learnKey || !(perUnit > 0)) return;
  const l = S.learn[learnKey];
  if (!l) S.learn[learnKey] = { est: perUnit, n: 1 };
  else {
    const w = l.n < 3 ? 1 / (l.n + 1) : 0.35;
    l.est = l.est * (1 - w) + perUnit * w;
    l.n += 1;
  }
}

/** Marca los planes de esta semana en adelante como desactualizados. */
export function markStale(S, fromMonday) {
  for (const [week, plan] of Object.entries(S.plans)) if (week >= fromMonday) plan.stale = true;
}
