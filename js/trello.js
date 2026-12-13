// Lectura de tu tablero de Trello (solo lectura, con tu clave y token gratuitos).

import { slug } from './util.js';

const API = 'https://api.trello.com/1';

async function get(cfg, path, params = {}) {
  const u = new URL(API + path);
  u.searchParams.set('key', cfg.key.trim());
  u.searchParams.set('token', cfg.token.trim());
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  let r;
  try {
    r = await fetch(u);
  } catch {
    throw new Error('No hay conexión con Trello. Revisá tu internet.');
  }
  if (r.status === 401) throw new Error('Trello rechazó la clave o el token. Volvé a copiarlos en Ajustes.');
  if (!r.ok) throw new Error(`Trello respondió con un error (${r.status}).`);
  return r.json();
}

export const myBoards = (cfg) => get(cfg, '/members/me/boards', { fields: 'name,url', filter: 'open' });

export async function loadBoard(cfg, boardId) {
  const [lists, cards] = await Promise.all([
    get(cfg, `/boards/${boardId}/lists`, { fields: 'name', filter: 'open' }),
    get(cfg, `/boards/${boardId}/cards`, { fields: 'name,desc,idList,labels,shortUrl', filter: 'open' }),
  ]);
  return {
    at: Date.now(),
    lists: lists.map((l) => ({ id: l.id, name: l.name })),
    cards: cards.map((c) => ({
      id: c.id,
      name: c.name,
      desc: c.desc || '',
      idList: c.idList,
      url: c.shortUrl,
      labels: (c.labels || []).map((l) => l.name).filter(Boolean),
    })),
  };
}

export function authorizeUrl(key, returnUrl) {
  const p = new URLSearchParams({
    expiration: 'never',
    name: 'Asistente',
    scope: 'read',
    response_type: 'token',
    key: key.trim(),
  });
  if (returnUrl) {
    p.set('return_url', returnUrl);
    p.set('callback_method', 'fragment');
  }
  return `https://trello.com/1/authorize?${p}`;
}

// Categorías de guiones. Lo más preciso es ponerle una etiqueta en Trello con el
// nombre de la categoría; si no tiene etiqueta, se adivina por palabras clave.
export const CATEGORIES = [
  {
    id: 'viralidad',
    name: 'Viralidad',
    color: '#FF2E88',
    kw: ['viral', 'gancho', 'hook', 'reto', 'mr beast', 'reaccion', 'reaccionar', 'polemic', 'tendencia', 'trend', 'locura', 'que pasaria'],
  },
  {
    id: 'seguidores',
    name: 'Seguidores',
    color: '#B8FF3C',
    kw: ['seguidor', 'serie', 'identidad', 'comunidad', 'mi vida', 'historia', 'emotivo', 'cta', 'proceso', 'documentar', 'por que hago'],
  },
  {
    id: 'autoridad',
    name: 'Autoridad',
    color: '#22D3EE',
    kw: ['autoridad', 'estudiar', 'aprendi', 'como lo hice', 'tips', 'consejo', 'sabias que', 'informativo'],
  },
  { id: 'ugc', name: 'UGC', color: '#FFD23F', kw: ['ugc', 'marca', 'producto', 'publicidad'] },
  // Solo por etiqueta: ideas de otros creadores, notas y recordatorios (no son guiones).
  { id: 'referencia', name: 'Referencia', color: '#6B7280', kw: [] },
];
export const OTHER = { id: 'otros', name: 'Sin clasificar', color: '#9CA3AF' };

export function classify(card, listName = '') {
  const labels = card.labels.map(slug);
  for (const c of CATEGORIES) if (labels.some((l) => l.includes(c.id) || l.includes(slug(c.name)))) return c.id;
  if (slug(listName).includes('ugc')) return 'ugc';
  const text = slug(card.name + ' ' + card.desc).replace(/-/g, ' ');
  let best = null;
  let bestHits = 0;
  for (const c of CATEGORIES) {
    const hits = c.kw.filter((k) => text.includes(k)).length;
    if (hits > bestHits) {
      best = c.id;
      bestHits = hits;
    }
  }
  return best || OTHER.id;
}
