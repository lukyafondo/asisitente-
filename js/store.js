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
      hoursPerDay: { 0: 0, 1: 8, 2: 8, 3: 8, 4: 8, 5: 8, 6: 5 },
    },
    brands: [1, 2, 3].map((n, i) => ({
      id: uid(),
      name: `Marca ${n}`,
      color: BRAND_COLORS[i],
      videosPerWeek: 15,
      minPay: 0, // pago mínimo asegurado por semana
      variableEst: 0, // variable estimado por visitas, por semana
      minPerVideo: 20,
      priority: 1,
    })),
    personal: {
      name: 'Luky a Fondo',
      videosPerWeek: 25,
      minPerVideo: 30,
      priority: 2,
      followers: { current: 0, goal: 0, deadline: '' },
      followersHistory: [],
    },
    producer: { name: 'Productor', hoursPerWeek: 10, pay: 0, priority: 2 },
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
    if (raw) return merge(defaults(), JSON.parse(raw));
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
  return merge(defaults(), data);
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
