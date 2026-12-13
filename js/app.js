import * as U from './util.js';
import { load, save, importData, applyConfig, newBrand, learnFrom, markStale, defaults, BRAND_COLORS } from './store.js';
import * as P from './planner.js';
import * as T from './trello.js';
import * as C from './calendar.js';

const { esc, fmtMin } = U;

let S = load();

const defaultWeek = () => {
  const t = U.today();
  return U.dow(t) === 0 ? U.addDays(U.mondayOf(t), 7) : U.mondayOf(t);
};

const ui = { tab: 'hoy', week: defaultWeek(), cat: 'todos', loading: false, error: '', boards: null, modal: null, editBrand: null };

// Link de configuración inicial: ...#config=<datos>. Carga marcas, metas y horas.
if (location.hash.startsWith('#config=')) {
  try {
    const b64 = location.hash.slice(8).replace(/-/g, '+').replace(/_/g, '/');
    const cfg = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))));
    const names = (cfg.brands || []).map((b) => b.name).join(', ');
    if (confirm(`¿Cargar esta configuración?\n\nMarcas: ${names || '—'}\n\nReemplaza tus marcas, metas y horas. Tu progreso no se toca.`)) {
      applyConfig(S, cfg);
      save(S);
      ui.tab = 'metas';
    }
  } catch (e) {
    console.error('Configuración inválida', e);
  }
  history.replaceState(null, '', location.pathname + location.search);
}

// Token de Trello que vuelve en la dirección después de autorizar.
if (location.hash.startsWith('#token=')) {
  S.trello.token = location.hash.slice(7);
  history.replaceState(null, '', location.pathname + location.search);
  save(S);
  ui.tab = 'ajustes';
}

const money = (n) => U.money(n, S.settings.currency);
const appUrl = () => location.href.split('#')[0];

// ---------- iconos ----------
const ICON = {
  hoy: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  semana: '<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18M8 2v4M16 2v4"/>',
  cargar: '<path d="M12 5v14M5 12h14"/>',
  metas: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  guiones: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
  ajustes:
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"/>',
};
const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;

const TITLES = { hoy: 'Hoy', semana: 'Tu semana', cargar: 'Cargar semana', metas: 'Metas y dinero', guiones: 'Guiones', ajustes: 'Ajustes' };
const NAV = [
  ['hoy', 'Hoy'],
  ['semana', 'Semana'],
  ['cargar', 'Cargar'],
  ['metas', 'Metas'],
  ['guiones', 'Guiones'],
];

// ---------- helpers de vista ----------
const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
function setPath(obj, path, v) {
  const ks = path.split('.');
  let o = obj;
  for (let i = 0; i < ks.length - 1; i++) {
    if (o[ks[i]] == null || typeof o[ks[i]] !== 'object') o[ks[i]] = {};
    o = o[ks[i]];
  }
  o[ks.at(-1)] = v;
}

function field(label, path, { type = 'text', numeric = false, attrs = '', hint = '', placeholder = '' } = {}) {
  const v = getPath(S, path);
  return `<label class="field"><span>${label}</span><input type="${type}" data-bind="${path}" ${
    numeric ? 'data-num inputmode="decimal"' : ''
  } value="${esc(v ?? '')}" placeholder="${esc(placeholder)}" ${attrs}>${hint ? `<small>${hint}</small>` : ''}</label>`;
}

function prioSelect(path) {
  const v = +getPath(S, path) || 2;
  return `<label class="field"><span>Prioridad</span><select data-bind="${path}" data-num>${[1, 2, 3]
    .map((p) => `<option value="${p}" ${p === v ? 'selected' : ''}>${P.PRIORITY[p]}</option>`)
    .join('')}</select></label>`;
}

const weekSwitcher = () => `
  <div class="weeksw">
    <button class="icon-btn" data-action="week" data-d="-7" aria-label="Semana anterior">‹</button>
    <div><small>Semana</small><b>${U.weekLabel(ui.week)}</b>${ui.week === U.mondayOf(U.today()) ? '<em>actual</em>' : ''}</div>
    <button class="icon-btn" data-action="week" data-d="7" aria-label="Semana siguiente">›</button>
  </div>`;

const unitLabel = (it, qty) => (it.unit === 'h' ? `${qty} h` : it.unit ? `${qty} ${qty === 1 && it.unit === 'videos' ? 'video' : it.unit}` : '');

function learnInfo(learnKey, base) {
  const l = S.learn[learnKey];
  if (!l) return `Uso ${base} min hasta que registres tiempos reales.`;
  return `Aprendido de ${l.n} registro${l.n > 1 ? 's' : ''}: <b>${Math.round(l.est)} min</b>. Si cambiás el número, vuelvo a empezar desde tu valor.`;
}

// ---------- vista HOY ----------
function viewHoy() {
  const d = U.today();
  const week = U.mondayOf(d);
  const plan = S.plans[week];
  const items = P.itemMap(S, week);
  const entries = P.effectivePlan(S, week, d)?.[d] || {};
  const doneToday = S.progress[d] || {};
  const prog = plan ? P.weekProgress(S, week) : [];
  const weekDoneOf = Object.fromEntries(prog.map((p) => [p.item.key, p]));
  const keys = new Set([...Object.keys(entries).filter((k) => entries[k] > 0), ...Object.keys(doneToday).filter((k) => doneToday[k] > 0)]);
  const rows = [...keys]
    .filter((k) => items[k])
    .map((k) => ({ it: items[k], planned: entries[k] || 0, done: P.doneOn(S, d, k), week: weekDoneOf[k] }))
    .sort((a, b) => P.stageOrder(a.it) - P.stageOrder(b.it) || a.it.priority - b.it.priority);
  const weekComplete = prog.length > 0 && prog.every((p) => p.complete);

  const totalMin = rows.reduce((s, r) => s + r.planned * r.it.perUnit, 0);
  const doneMin = rows.reduce((s, r) => s + Math.min(r.done, r.planned) * r.it.perUnit, 0);
  const pct = totalMin ? Math.round((doneMin / totalMin) * 100) : 0;
  const h = new Date().getHours();
  const greet = h < 13 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
  const name = S.settings.name.trim();
  const summary = P.daySummary(S, d);
  const evs = P.eventsOn(S, d);
  const behind = plan ? P.behindFor(S, week, d) : [];
  const nextWeek = U.addDays(week, 7);

  let html = `
  <section class="hero">
    <span class="pill">${U.dayLabel(d)}</span>
    <h2>${greet}${name ? `, ${esc(name)}` : ''}</h2>
    <p class="hero-sum">${
      summary ? `Para hoy: <b>${esc(summary)}</b>.` : plan ? 'Hoy no tenés trabajo planificado. Descansá o adelantá.' : 'Todavía no organizaste esta semana.'
    }</p>
    <div class="hero-stats">
      <div class="ring" style="--p:${pct}"><span>${pct}%</span></div>
      <div><small>Trabajo de hoy</small><b>${fmtMin(totalMin)}</b></div>
      <div><small>Generás hoy</small><b>${money(P.dayMoney(S, d))}</b></div>
    </div>
  </section>`;

  if (U.dow(d) === 0) {
    html += `<div class="banner lime"><div><b>Es domingo:</b> cargá tu semana que viene.</div>
      <button class="btn small dark" data-action="go-week" data-week="${nextWeek}" data-tab="cargar">${S.plans[nextWeek] ? 'Ver' : 'Cargar'}</button></div>`;
  }
  if (weekComplete) {
    const extra = prog.filter((p) => p.extra > 0);
    html += `<div class="banner lime big-win"><div><b>¡Completaste la semana!</b> Todo lo que hagas ahora es extra${
      extra.length ? `: ${extra.map((p) => `+${unitLabel(p.item, p.extra) || p.extra} ${esc(p.item.short)}`).join(', ')}` : ''
    }.</div></div>`;
  }
  if (!plan) {
    html += `<div class="empty"><p>Organizo tus metas fijas (UGC, ${esc(S.personal.name)}, productor) y tus tareas en los días que te quedan.</p>
      <button class="btn primary" data-action="plan-week" data-week="${week}">Organizar mi semana</button></div>`;
  } else {
    if (plan.stale)
      html += `<div class="banner orange"><div>Cambiaste metas o tareas. El plan quedó viejo.</div><button class="btn small dark" data-action="plan-week" data-week="${week}">Reorganizar</button></div>`;
    if (behind.length)
      html += `<div class="banner pink"><div><b>Te quedaron pendientes:</b> ${behind
        .map((b) => `${b.item.unit ? unitLabel(b.item, b.missing) + ' · ' : ''}${esc(b.item.short)}`)
        .join(', ')}.</div><button class="btn small dark" data-action="plan-week" data-week="${week}">Repartir</button></div>`;
    if (plan.overflowMin > 0)
      html += `<div class="banner red"><div>Esta semana no te alcanzan las horas: te faltan <b>${fmtMin(
        plan.overflowMin,
      )}</b>. Bajá metas o sumá horas en Ajustes.</div></div>`;
  }

  if (rows.length) {
    html += `<h3 class="sec">Para hoy</h3>` + rows.map(taskRow).join('');
  } else if (plan && !weekComplete) {
    html += `<p class="note">Hoy no te toca nada: adelantaste o es tu día libre. Si querés sumar, usá los + de abajo.</p>`;
  }

  if (prog.length) {
    const wp = (p) => `<div class="wp ${p.complete ? 'ok' : ''}" style="--c:${p.item.color}">
          <div class="wp-top"><b>${esc(p.item.title)}</b><span>${p.done}/${p.goal}${p.item.unit === 'h' ? ' h' : ''}${
      p.complete ? (p.extra ? ` · +${p.extra} extra` : ' · ✓') : ''
    }</span>
          <button class="round mini-plus" data-action="inc" data-key="${p.item.key}" aria-label="Sumar uno a ${esc(p.item.title)}">+</button></div>
          <div class="bar"><i style="width:${Math.min(100, p.goal ? (p.done / p.goal) * 100 : 0)}%"></i></div></div>`;
    // Lo que cuenta al final: subido, publicado, productor y tareas. Las etapas previas, plegadas.
    const isFinal = (it) => !it.stage || it.stage === 'subir' || it.stage === 'publicar';
    const finals = prog.filter((p) => isFinal(p.item));
    const steps = prog.filter((p) => !isFinal(p.item)).sort((a, b) => P.stageOrder(a.item) - P.stageOrder(b.item));
    html += `<h3 class="sec">Meta de la semana</h3><div class="card weekprog">${finals.map(wp).join('')}
      ${
        steps.length
          ? `<details class="steps-prog"><summary>Etapas: métricas, guiones, grabar, editar (${steps.filter((p) => p.complete).length}/${steps.length} listas)</summary>${steps
              .map(wp)
              .join('')}</details>`
          : ''
      }
      <small class="muted">La meta es semanal: si un día hacés de más, los días siguientes te piden menos.</small></div>`;
  }

  html += `<h3 class="sec">Agenda de hoy</h3>`;
  html += evs.length
    ? evs.map(eventRow).join('')
    : `<p class="muted">Sin reuniones hoy. Cargalas en <a href="#" data-action="go-week" data-week="${week}" data-tab="cargar">Cargar</a>.</p>`;
  return html;
}

function taskRow({ it, planned, done, week }) {
  const left = Math.max(0, planned - done);
  const pctItem = planned ? Math.min(100, Math.round((done / planned) * 100)) : 100;
  const ahead = done - planned;
  const perPay = it.unit && it.pay && it.qty ? it.pay / it.qty : 0;
  const timing = S.timer && S.timer.key === it.key;
  const progressTxt = it.unit ? (planned ? `${done}/${planned} ${it.unit}` : `${done} ${it.unit} hoy`) : done >= 1 ? 'Hecha' : 'Pendiente';
  return `
  <article class="task ${left === 0 ? 'is-done' : ''}" style="--c:${it.color}">
    <div class="task-head">
      <div>
        <div class="task-title">${esc(it.title)} <span class="prio p${it.priority}">${P.PRIORITY[it.priority]}</span></div>
        <div class="task-meta">${progressTxt} · ${
          week?.complete ? `<b class="ok-t">semana completa${week.extra ? ` (+${week.extra} extra)` : ''}</b>` : left ? `faltan ${fmtMin(left * it.perUnit)}` : ahead > 0 ? `<b class="ok-t">adelantaste ${ahead}</b>` : '¡Listo!'
        }${perPay ? ` · ≈ ${money(perPay)} c/u` : ''}${
          it.maxPerDay && left ? `<br><span class="hint">Máx. ${it.maxPerDay} por día · dejá 2–3 h entre uno y otro para no parecer spam</span>` : ''
        }</div>
      </div>
      <div class="steps">
        <button class="round" data-action="dec" data-key="${it.key}" aria-label="Restar uno">−</button>
        <button class="round plus" data-action="inc" data-key="${it.key}" aria-label="Sumar uno">+</button>
      </div>
    </div>
    <div class="bar"><i style="width:${pctItem}%"></i></div>
    ${
      it.learnKey
        ? `<div class="task-foot">${
            timing
              ? `<button class="chip-btn live" data-action="timer-stop">${icon('clock')}<span id="timer-el">0:00</span> Terminé</button>`
              : `<button class="chip-btn" data-action="timer-start" data-key="${it.key}">${icon('clock')} Cronometrar</button>`
          }<button class="chip-btn ghost" data-action="log" data-key="${it.key}">Anotar tiempo</button><span class="est">${Math.round(
            it.perUnit,
          )} min${it.unit ? ' c/u' : ''}</span></div>`
        : ''
    }
  </article>`;
}

function eventRow(e) {
  return `<div class="event">
    <div class="ev-time">${e.time || 'Todo el día'}</div>
    <div class="ev-body"><b>${esc(e.title)}</b>${e.notes ? `<small>${esc(e.notes)}</small>` : ''}</div>
    <a class="chip-btn" target="_blank" rel="noopener" href="${esc(
      C.gcalEventUrl({ title: e.title, date: e.date, time: e.time, durMin: e.durMin, details: e.notes }),
    )}">${icon('bell')} Avisarme</a>
  </div>`;
}

// ---------- vista SEMANA ----------
function viewSemana() {
  const week = ui.week;
  const plan = S.plans[week];
  const t = U.today();
  const items = P.itemMap(S, week);
  const isPast = U.addDays(week, 6) < t;
  const isCurrent = U.mondayOf(t) === week;
  const m = P.weekMoney(S, week);

  let html = weekSwitcher();
  html += `<div class="money-strip">
    <div><small>Mínimo asegurado</small><b>${money(m.minimum)}</b></div>
    <div class="hot"><small>Esperado con variable</small><b>${money(m.expected)}</b></div>
  </div>`;

  if (!plan) {
    html += isPast
      ? `<p class="muted">Esta semana ya pasó y no tuvo plan.</p>`
      : `<div class="empty"><p>Repartí tus metas y tareas en los días de esta semana.</p><button class="btn primary" data-action="plan-week" data-week="${week}">Organizar semana</button></div>`;
    return html;
  }
  if (!isPast)
    html += `<button class="btn ${plan.stale ? 'primary' : 'outline'} wide" data-action="plan-week" data-week="${week}">${icon('refresh')} ${
      isCurrent ? 'Reorganizar desde hoy' : 'Reorganizar semana'
    }</button>`;
  if (plan.stale && !isPast) html += `<p class="note orange-t">Cambiaste metas o tareas: tocá reorganizar.</p>`;
  if (plan.overflowMin > 0)
    html += `<div class="banner red"><div>No te alcanzan las horas: te faltan <b>${fmtMin(plan.overflowMin)}</b>. Bajá metas, prioridades o sumá horas en Ajustes.</div></div>`;

  const eff = P.effectivePlan(S, week, t);
  for (const d of U.weekDays(week)) {
    const cap = P.capacityFor(S, d);
    const entries = Object.entries(eff[d] || {}).filter(([k, q]) => q > 0 && items[k]);
    const load = entries.reduce((s, [k, q]) => s + q * items[k].perUnit, 0);
    const evs = P.eventsOn(S, d);
    const w = cap ? Math.min(100, (load / cap) * 100) : load ? 100 : 0;
    html += `<section class="day ${d === t ? 'is-today' : ''} ${d < t ? 'is-past' : ''}">
      <header><b>${U.DAY_NAMES[U.dow(d)]}</b><span>${U.parseYmd(d).getDate()} ${U.MONTHS[U.parseYmd(d).getMonth()]}</span>
        <span class="load">${fmtMin(load)}${cap ? ` / ${fmtMin(cap)}` : ''}</span></header>
      <div class="bar ${load > cap + 1 ? 'over' : ''}"><i style="width:${w}%"></i></div>
      <div class="chips">${entries
        .map(([k, q]) => {
          const it = items[k];
          const done = P.doneOn(S, d, k);
          const lbl = it.unit ? `<b>${q}${it.unit === 'h' ? ' h' : ''}</b> ${esc(it.short)}` : `<b>${esc(it.short)}</b>`;
          return `<span class="chip ${done >= q ? 'ok' : ''}" style="--c:${it.color}">${lbl}</span>`;
        })
        .join('')}
      ${evs.map((e) => `<span class="chip ev" style="--c:#fff">${icon('clock')} ${e.time || ''} ${esc(e.title)}</span>`).join('')}
      ${!entries.length && !evs.length ? `<span class="muted">${cap ? 'Libre' : 'Descanso'}</span>` : ''}</div>
    </section>`;
  }
  return html;
}

// ---------- vista CARGAR ----------
function viewCargar() {
  const week = ui.week;
  const days = U.weekDays(week);
  const tasks = S.tasks.filter((t) => t.week === week);
  const evs = S.events.filter((e) => e.date >= week && e.date <= days[6]).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  return `${weekSwitcher()}
  <p class="note">Tus metas fijas (UGC, ${esc(S.personal.name)} y ${esc(S.producer.name)}) se cargan solas desde <a href="#" data-action="tab" data-tab="metas">Metas</a>. Acá sumás lo demás.</p>

  <form class="card form" data-form="task">
    <h3>Nueva tarea</h3>
    <label class="field"><span>¿Qué tenés que hacer?</span><input name="title" required maxlength="120" placeholder="Ej: Editar videos del productor"></label>
    <div class="seg">${[1, 2, 3]
      .map((p) => `<label><input type="radio" name="priority" value="${p}" ${p === 2 ? 'checked' : ''}><span class="p${p}">${P.PRIORITY[p]}</span></label>`)
      .join('')}</div>
    <div class="row">
      <label class="field"><span>Tiempo mínimo (min)</span><input name="estMin" type="number" inputmode="numeric" min="5" step="5" value="60" required></label>
      <label class="field"><span>Cantidad (opcional)</span><input name="qty" type="number" inputmode="numeric" min="0" placeholder="Ej: 4"></label>
    </div>
    <div class="row">
      <label class="field"><span>Te pagan (opcional)</span><input name="pay" type="number" inputmode="decimal" min="0" placeholder="0"></label>
      <label class="field"><span>Hasta el día</span><select name="due"><option value="">Cualquiera</option>${days
        .map((d) => `<option value="${d}">${U.DAY_NAMES[U.dow(d)]} ${U.parseYmd(d).getDate()}</option>`)
        .join('')}</select></label>
    </div>
    <small class="muted">Si cargás cantidad (ej. 4 videos), la reparto en varios días. Si ya hiciste esta misma tarea antes, uso tu tiempo real.</small>
    <button class="btn primary wide">Agregar tarea</button>
  </form>

  ${tasks.length ? `<h3 class="sec">Tareas de la semana</h3>` : ''}
  ${tasks
    .map(
      (t) => `<div class="li"><div><b>${esc(t.title)}</b><small><span class="prio p${t.priority}">${P.PRIORITY[t.priority]}</span> ${fmtMin(t.estMin)}${
        t.qty > 1 ? ` · ${t.qty} u.` : ''
      }${t.pay ? ` · ${money(t.pay)}` : ''}${t.due ? ` · hasta ${U.DAY_SHORT[U.dow(t.due)]}` : ''}</small></div>
      <button class="icon-btn danger" data-action="del-task" data-id="${t.id}" aria-label="Borrar">${icon('trash')}</button></div>`,
    )
    .join('')}

  <form class="card form" data-form="event">
    <h3>Reunión o recordatorio</h3>
    <label class="field"><span>¿Qué es?</span><input name="title" required maxlength="120" placeholder="Ej: Reunión con la marca"></label>
    <div class="row">
      <label class="field"><span>Día</span><input name="date" type="date" required value="${U.today() >= week && U.today() <= days[6] ? U.today() : week}"></label>
      <label class="field"><span>Hora</span><input name="time" type="time" value="10:00"></label>
    </div>
    <div class="row">
      <label class="field"><span>Duración (min)</span><input name="durMin" type="number" inputmode="numeric" min="0" step="15" value="60"></label>
      <label class="field"><span>Nota</span><input name="notes" maxlength="200" placeholder="Opcional"></label>
    </div>
    <button class="btn primary wide">Agregar a la agenda</button>
  </form>

  ${evs.length ? `<h3 class="sec">Agenda de la semana</h3>` : ''}
  ${evs
    .map(
      (e) => `<div class="li"><div><b>${esc(e.title)}</b><small>${U.DAY_NAMES[U.dow(e.date)]} ${U.parseYmd(e.date).getDate()} · ${e.time || 'todo el día'}${
        e.durMin ? ` · ${fmtMin(e.durMin)}` : ''
      }</small></div>
      <a class="icon-btn" target="_blank" rel="noopener" aria-label="Avisarme en Google Calendar" href="${esc(
        C.gcalEventUrl({ title: e.title, date: e.date, time: e.time, durMin: e.durMin, details: e.notes }),
      )}">${icon('bell')}</a>
      <button class="icon-btn danger" data-action="del-event" data-id="${e.id}" aria-label="Borrar">${icon('trash')}</button></div>`,
    )
    .join('')}
  ${evs.length ? `<p class="note">Tocá la campanita para que Google Calendar te avise en el celular. <a href="#" data-action="ics">Descargar todas (.ics)</a></p>` : ''}

  <button class="btn primary wide big" data-action="plan-week" data-week="${week}">Organizar semana</button>`;
}

// ---------- vista METAS ----------
function viewMetas() {
  const week = ui.week;
  const m = P.weekMoney(S, week);
  const cur = S.settings.currency;
  const f = S.personal.followers;
  const fPct = f.goal > 0 ? Math.min(100, Math.round((f.current / f.goal) * 100)) : 0;
  let pace = '';
  const hist = (S.personal.followersHistory || []).filter((h) => +h.value > 0);
  if (f.goal && f.current >= f.goal) pace = '¡Meta cumplida! Poné una nueva.';
  else if (f.goal > f.current) {
    const faltan = f.goal - f.current;
    pace = `Te faltan <b>${faltan.toLocaleString('es-AR')}</b>.`;
    if (f.deadline) {
      const weeks = Math.max(1, Math.ceil((U.parseYmd(f.deadline) - U.parseYmd(U.today())) / (7 * 864e5)));
      pace += ` Para llegar a tiempo: <b>+${Math.ceil(faltan / weeks).toLocaleString('es-AR')}</b> por semana.`;
    }
    if (hist.length >= 2) {
      const a = hist[0];
      const b = hist.at(-1);
      const daysSpan = (U.parseYmd(b.date) - U.parseYmd(a.date)) / 864e5;
      const gain = +b.value - +a.value;
      if (daysSpan >= 3 && gain > 0) {
        const perWeek = (gain / daysSpan) * 7;
        const eta = U.addDays(U.today(), Math.ceil((faltan / perWeek) * 7));
        pace += ` A tu ritmo actual (<b>+${Math.round(perWeek).toLocaleString('es-AR')}</b> por semana) llegás el <b>${U.dayLabel(eta)} ${U.parseYmd(eta).getFullYear()}</b>.`;
      } else if (daysSpan >= 3) pace += ' Con tu ritmo actual no estás creciendo: revisá qué videos funcionaron.';
    } else pace += ' Actualizá los seguidores cada semana y te calculo cuándo llegás.';
  }

  const active = S.brands.filter((b) => b.active !== false);
  const brandMoney = active
    .map((b) => {
      const pay = P.brandWeekPay(S, week, b);
      const real = P.hasRealViews(S, week, b);
      return `<div class="mrow" style="--c:${b.color}"><span class="dot"></span>
      <div><b>${esc(b.name)}</b><small>${b.videosPerWeek} videos · fijo ${money(pay.fixed)}</small></div>
      ${
        +b.cpm
          ? `<label class="mini"><input type="number" inputmode="numeric" min="0" data-num data-bind="money.${week}.${b.id}.views" value="${esc(
              S.money[week]?.[b.id]?.views ?? '',
            )}" placeholder="${esc(((+b.viewsPerVideo || 0) * (+b.videosPerWeek || 0)).toLocaleString('es-AR'))}" aria-label="Reproducciones de la semana de ${esc(b.name)}"></label>`
          : `<span class="muted small">sin variable</span>`
      }
      <div class="tot">${money(pay.total)}${+b.cpm ? `<small>+${money(pay.variable)} ${real ? 'real' : 'est.'}</small>` : ''}</div></div>`;
    })
    .join('');
  const prodPay = P.producerWeekly(S);
  const taskPay = m.items.filter((i) => i.kind === 'task').reduce((s, i) => s + i.pay, 0);

  return `${weekSwitcher()}
  <section class="card money">
    <h3>Dinero de la semana</h3>
    <div class="money-strip">
      <div><small>Mínimo asegurado</small><b>${money(m.minimum)}</b></div>
      <div class="hot"><small>Esperado</small><b>${money(m.expected)}</b></div>
    </div>
    <p class="note">Al mes ≈ <b>${money((m.expected * 52) / 12)}</b> si todas las semanas son así.</p>
    <div class="mrow head"><span></span><span>Marca</span><span>Reproducciones</span><span>Total</span></div>
    ${brandMoney}
    ${
      prodPay
        ? `<div class="mrow" style="--c:#22D3EE"><span class="dot"></span><div><b>${esc(S.producer.name)}</b><small>${money(
            S.producer.payMonthly,
          )} por mes</small></div><span></span><div class="tot">${money(prodPay)}</div></div>`
        : ''
    }
    ${taskPay ? `<div class="mrow" style="--c:#FF7A1A"><span class="dot"></span><div><b>Tareas</b></div><span></span><div class="tot">${money(taskPay)}</div></div>` : ''}
    <small class="muted">Cuando sepas las reproducciones reales de la semana, cargalas y recalculo el variable. Vacío = uso tu estimado.</small>
  </section>

  <h3 class="sec">Marcas UGC <small class="muted">(${active.length} activas)</small></h3>
  ${S.brands.map((b, i) => (ui.editBrand === b.id ? brandEdit(b, i) : brandView(b, i, cur))).join('')}
  <button class="btn outline wide" data-action="add-brand">+ Agregar marca</button>

  <section class="card" style="--c:#B8FF3C">
    <h3 class="tag">Marca personal</h3>
    ${field('Nombre', 'personal.name')}
    <div class="row">${field('Videos por semana', 'personal.videosPerWeek', { type: 'number', numeric: true, hint: `= ${Math.ceil((+S.personal.videosPerWeek || 0) / 7)} publicaciones por día` })}${prioSelect(
      'personal.priority',
    )}</div>
  </section>

  ${timesCard()}

  <section class="card">
    <h3>Seguidores de Instagram</h3>
    <div class="big-num">${(+f.current || 0).toLocaleString('es-AR')} <small>/ ${(+f.goal || 0).toLocaleString('es-AR')}</small></div>
    <div class="bar thick"><i style="width:${fPct}%"></i></div>
    ${pace ? `<p class="note">${pace}</p>` : ''}
    <div class="row">${field('Seguidores hoy', 'personal.followers.current', { type: 'number', numeric: true })}${field(
      'Meta',
      'personal.followers.goal',
      { type: 'number', numeric: true },
    )}</div>
    ${field('Fecha para llegar (opcional)', 'personal.followers.deadline', { type: 'date' })}
  </section>

  <section class="card" style="--c:#22D3EE">
    <h3 class="tag">${esc(S.producer.name)}</h3>
    ${field('Nombre', 'producer.name')}
    <div class="row">${field('Horas desde casa (semana)', 'producer.hoursPerWeek', { type: 'number', numeric: true })}${field(
      'Jornada presencial (h)',
      'producer.presencialHours',
      { type: 'number', numeric: true, hint: '0 = no hay' },
    )}</div>
    ${field('Guiones e ideas para sus videos (h por semana)', 'producer.prepHours', { type: 'number', numeric: true, hint: 'Va en tus días de guiones' })}
    <label class="field"><span>Día de la jornada presencial</span><select data-bind="producer.presencialDow" data-num>
      <option value="-1" ${+S.producer.presencialDow < 0 ? 'selected' : ''}>Cambia: que la app elija el mejor día</option>
      ${[1, 2, 3, 4, 5, 6, 0].map((d) => `<option value="${d}" ${+S.producer.presencialDow === d ? 'selected' : ''}>${U.DAY_NAMES[d]}</option>`).join('')}
    </select></label>
    <div class="row">${field(`Pago mensual (${esc(cur)})`, 'producer.payMonthly', { type: 'number', numeric: true, hint: `≈ ${money(prodPay)} por semana` })}${prioSelect(
      'producer.priority',
    )}</div>
  </section>`;
}

const STAGE_LABEL = { metricas: 'Revisar métricas', guion: 'Guion / idea', grabar: 'Grabar', editar: 'Editar', subir: 'Subir', publicar: 'Publicar' };

function timesCard() {
  const row = (area, st) => {
    const lk = `${area}:${st}`;
    const l = S.learn[lk];
    const label = st === 'metricas' ? `${STAGE_LABEL[st]} (min${area === 'ugc' ? ' por marca' : ''})` : `${STAGE_LABEL[st]} (min/video)`;
    return field(label, `workflow.${area}.${st}`, {
      type: 'number',
      numeric: true,
      hint: l ? `Real: <b>${Math.round(l.est)} min</b> (${l.n} reg.)` : '',
    });
  };
  const grid = (area, stages) => `<div class="tgrid">${stages.map((st) => row(area, st)).join('')}</div>`;
  return `<section class="card">
    <h3>Tiempos por etapa</h3>
    <p class="muted small">Cuanto mejor tengas el guion, más rápido grabás y editás. Cuando cronometrás, la app usa tu tiempo real; si cambiás un número, vuelve a empezar desde el tuyo.</p>
    <h4 style="--c:var(--pink)">UGC</h4>${grid('ugc', ['metricas', 'guion', 'grabar', 'editar', 'subir'])}
    <h4 style="--c:var(--lime)">${esc(S.personal.name)}</h4>${grid('personal', ['metricas', 'guion', 'grabar', 'editar', 'publicar'])}
  </section>`;
}

function brandStats(b) {
  const pay = P.brandPay(b, +b.videosPerWeek || 0, (+b.viewsPerVideo || 0) * (+b.videosPerWeek || 0));
  const per = +b.videosPerWeek ? pay.total / +b.videosPerWeek : 0;
  const its = P.buildItems(S, ui.week);
  const mins =
    ['guion', 'grabar', 'editar', 'subir'].reduce((s, st) => s + (its.find((i) => i.key === `ugc:${b.id}:${st}`)?.perUnit ?? +S.workflow.ugc[st] ?? 0), 0) +
    (+S.workflow.ugc.metricas || 0) / Math.max(1, +b.videosPerWeek || 1);
  const perHour = mins ? (per * 60) / mins : 0;
  return { pay, per, perHour, mins };
}

function brandView(b, i, cur) {
  const st = brandStats(b);
  const off = b.active === false;
  return `<section class="card brandcard ${off ? 'off' : ''}" style="--c:${b.color}">
    <div class="card-top">
      <h3 class="tag">${esc(b.name)}</h3>
      ${off ? '<span class="pill-off">Pausada</span>' : `<span class="vir v-${esc(b.virality)}">Viralidad ${P.VIRALITY[b.virality] || 'Media'}</span>`}
    </div>
    <div class="contract">
      <div><small>Videos por semana</small><b>${b.videosPerWeek}</b></div>
      <div><small>Rinde por video</small><b>${money(st.per)}</b></div>
      <div><small>Rinde por hora</small><b>${money(st.perHour)}</b></div>
    </div>
    <p class="terms"><b>Contrato:</b> ${esc(P.contractText(b, cur))}</p>
    ${b.contractNotes ? `<p class="terms notes">${esc(b.contractNotes)}</p>` : ''}
    <p class="muted small">Estimado con ${(+b.viewsPerVideo || 0).toLocaleString('es-AR')} reproducciones por video y ${Math.round(
      st.mins,
    )} min por video (guion + grabar + editar + subir). Subís hasta ${b.maxUploadsPerDay} por día.</p>
    <div class="brand-actions">
      ${b.contractUrl ? `<a class="chip-btn" href="${esc(b.contractUrl)}" target="_blank" rel="noopener">Ver contrato ›</a>` : ''}
      <button class="chip-btn" data-action="brand-edit" data-id="${b.id}">Editar</button>
      <button class="chip-btn" data-action="brand-toggle" data-i="${i}">${off ? 'Reactivar' : 'Pausar'}</button>
      <button class="chip-btn ghost danger-t" data-action="del-brand" data-i="${i}">Borrar</button>
    </div>
  </section>`;
}

function brandEdit(b, i) {
  const vir = b.virality || 'media';
  return `<section class="card brandcard editing" style="--c:${b.color}">
    <div class="card-top"><button class="swatch" data-action="brand-color" data-i="${i}" aria-label="Cambiar color"></button><h3>Editar marca</h3></div>
    ${field('Nombre', `brands.${i}.name`)}
    <div class="row">${field('Videos por semana', `brands.${i}.videosPerWeek`, { type: 'number', numeric: true })}${field(
      'Máx. subidas por día',
      `brands.${i}.maxUploadsPerDay`,
      { type: 'number', numeric: true, hint: 'Para no parecer spam' },
    )}</div>
    <h4>Contrato</h4>
    <div class="row">${field('Te pagan (US$)', `brands.${i}.payAmount`, { type: 'number', numeric: true })}${field('cada cuántos videos', `brands.${i}.payEvery`, {
      type: 'number',
      numeric: true,
      hint: '1 = por video',
    })}</div>
    <div class="row">${field('Máximo de videos pagos', `brands.${i}.maxPaid`, { type: 'number', numeric: true, hint: '0 = sin máximo' })}${field(
      'US$ cada 1.000 reproducciones',
      `brands.${i}.cpm`,
      { type: 'number', numeric: true, hint: '0 = sin variable' },
    )}</div>
    <div class="row">${field('Reproducciones por video (estimado)', `brands.${i}.viewsPerVideo`, { type: 'number', numeric: true })}
      <label class="field"><span>Viralidad</span><select data-bind="brands.${i}.virality">${Object.entries(P.VIRALITY)
        .map(([k, v]) => `<option value="${k}" ${k === vir ? 'selected' : ''}>${v}</option>`)
        .join('')}</select></label></div>
    <label class="field"><span>Notas del contrato</span><textarea data-bind="brands.${i}.contractNotes" rows="3" placeholder="Condiciones, fechas de pago, contacto…">${esc(
      b.contractNotes,
    )}</textarea></label>
    ${field('Link al contrato (Drive, PDF, mail…)', `brands.${i}.contractUrl`, { type: 'url', placeholder: 'https://' })}
    ${prioSelect(`brands.${i}.priority`)}
    <button class="btn primary wide" data-action="brand-done">Listo</button>
  </section>`;
}

// ---------- vista GUIONES ----------
function viewGuiones() {
  const tr = S.trello;
  if (!tr.key || !tr.token) {
    return `<section class="card">
      <h3>Conectá tu Trello</h3>
      <p>Así veo los guiones de tu tablero y los separo en <b>Seguidores</b>, <b>Viralidad</b>, <b>Autoridad</b> y <b>UGC</b>. Es gratis y solo lectura: la app no puede cambiar nada de tu Trello.</p>
      <button class="btn primary wide" data-action="tab" data-tab="ajustes">Ir a conectar</button>
    </section>`;
  }
  if (!tr.boardId) return boardPicker();

  const data = tr.cache;
  let html = `<div class="g-head"><div><small>Tablero</small><b>${esc(tr.boardName)}</b></div>
    <button class="icon-btn" data-action="trello-refresh" aria-label="Actualizar">${icon('refresh', ui.loading ? 'spin' : '')}</button></div>`;
  if (ui.error) html += `<div class="banner red"><div>${esc(ui.error)}</div></div>`;
  if (!data) return html + `<p class="muted">${ui.loading ? 'Cargando tus guiones…' : ''}</p>`;

  const listName = Object.fromEntries(data.lists.map((l) => [l.id, l.name]));
  const sel = tr.lists.length ? new Set(tr.lists) : null;
  const cards = data.cards
    .filter((c) => !sel || sel.has(c.idList))
    .map((c) => ({ ...c, cat: T.classify(c, listName[c.idList]) }));
  const cats = [...T.CATEGORIES, T.OTHER];
  const count = (id) => cards.filter((c) => c.cat === id).length;
  const shown = ui.cat === 'todos' ? cards : cards.filter((c) => c.cat === ui.cat);

  html += `<details class="lists"><summary>Listas que miro (${sel ? sel.size : 'todas'})</summary><div class="chips">${data.lists
    .map((l) => `<button class="chip toggle ${!sel || sel.has(l.id) ? 'on' : ''}" data-action="toggle-list" data-id="${l.id}">${esc(l.name)}</button>`)
    .join('')}</div></details>`;
  html += `<div class="cats"><button class="cat ${ui.cat === 'todos' ? 'on' : ''}" data-action="cat" data-cat="todos" style="--c:#fff">Todos <i>${cards.length}</i></button>${cats
    .map((c) => `<button class="cat ${ui.cat === c.id ? 'on' : ''}" data-action="cat" data-cat="${c.id}" style="--c:${c.color}">${c.name} <i>${count(c.id)}</i></button>`)
    .join('')}</div>`;
  html += shown
    .slice(0, 300)
    .map((c) => {
      const cat = cats.find((x) => x.id === c.cat);
      return `<article class="guion" style="--c:${cat.color}">
        <div class="g-meta"><span class="badge">${cat.name}</span><span>${esc(listName[c.idList] || '')}</span></div>
        <b>${esc(c.name)}</b>
        ${c.desc ? `<p>${esc(c.desc.slice(0, 180))}${c.desc.length > 180 ? '…' : ''}</p>` : ''}
        <a href="${esc(c.url)}" target="_blank" rel="noopener">Abrir en Trello ›</a>
      </article>`;
    })
    .join('');
  if (!shown.length) html += `<p class="muted">No hay guiones en esta categoría.</p>`;
  html += `<p class="note">Para que la separación sea exacta, ponele a cada tarjeta una etiqueta en Trello: <b>Seguidores</b>, <b>Viralidad</b>, <b>Autoridad</b>, <b>UGC</b> o <b>Referencia</b> (ideas de otros creadores y notas). Sin etiqueta, la adivino por las palabras.</p>`;
  return html;
}

function boardPicker() {
  let html = `<section class="card"><h3>Elegí tu tablero</h3>`;
  if (ui.error) html += `<div class="banner red"><div>${esc(ui.error)}</div></div>`;
  if (!ui.boards) html += `<button class="btn primary wide" data-action="trello-boards">${ui.loading ? 'Buscando…' : 'Ver mis tableros'}</button>`;
  else
    html += ui.boards
      .map((b) => `<button class="li pick" data-action="trello-pick" data-id="${b.id}" data-name="${esc(b.name)}"><b>${esc(b.name)}</b><span>›</span></button>`)
      .join('');
  return html + `</section>`;
}

function ugcCycleText() {
  const dl = +S.workflow.ugcDeadlineDow;
  const p = (d) => (d + 6) % 7;
  const names = (fromPos, toPos) => {
    const list = [1, 2, 3, 4, 5, 6, 0].filter((d) => p(d) >= fromPos && p(d) <= toPos).map((d) => U.DAY_SHORT[d]);
    return list.length > 1 ? `${list[0]} a ${list.at(-1)}` : list[0] || '—';
  };
  const dlp = p(dl);
  return `<p class="note">Ciclo UGC: <b>grabás ${dlp < 6 ? names(dlp + 1, 6) : names(0, dlp)}</b> (para la semana siguiente), <b>editás ${names(
    0,
    Math.max(0, dlp - 2),
  )}</b> y <b>subís ${names(0, dlp)}</b> con tope diario. Así te sacás UGC de encima temprano y el resto de la semana es para tu marca.</p>`;
}

// ---------- vista AJUSTES ----------
function viewAjustes() {
  const tr = S.trello;
  const order = [1, 2, 3, 4, 5, 6, 0];
  const tomorrow = U.addDays(U.today(), 1);
  const daily = C.gcalEventUrl({
    title: '☀️ Mirá tu plan del día',
    date: tomorrow,
    time: S.settings.wakeTime || '07:00',
    durMin: 15,
    details: `Abrí tu Asistente: ${appUrl()}`,
    recur: 'RRULE:FREQ=DAILY',
  });
  return `
  <section class="card">
    <h3>Vos</h3>
    ${field('Tu nombre', 'settings.name', { placeholder: 'Luky' })}
    <div class="row">${field('Me levanto a las', 'settings.wakeTime', { type: 'time' })}
      <label class="field"><span>Moneda</span><select data-bind="settings.currency">${['US$', '$', '€', 'R$']
        .map((c) => `<option ${c === S.settings.currency ? 'selected' : ''}>${c}</option>`)
        .join('')}</select></label></div>
  </section>

  <section class="card">
    <h3>Horas de trabajo por día</h3>
    <p class="muted">Con esto reparto la semana. Poné 0 en los días que no trabajás.</p>
    <div class="hours">${order
      .map(
        (d) => `<label><span>${U.DAY_SHORT[d]}</span><input type="number" inputmode="decimal" min="0" max="16" step="0.5" data-num data-bind="settings.hoursPerDay.${d}" value="${esc(
          S.settings.hoursPerDay[d],
        )}"></label>`,
      )
      .join('')}</div>
  </section>

  <section class="card">
    <h3>Tu semana tipo</h3>
    <p class="muted small">Días fuertes de guiones: ahí van las métricas de la semana pasada, los guiones de UGC y de ${esc(
      S.personal.name,
    )} y las ideas para ${esc(S.producer.name)}.</p>
    <div class="daypick">${[1, 2, 3, 4, 5, 6, 0]
      .map(
        (d) =>
          `<button class="${(S.workflow.scriptDays || []).map(Number).includes(d) ? 'on' : ''}" data-action="toggle-scriptday" data-d="${d}">${U.DAY_SHORT[d]}</button>`,
      )
      .join('')}</div>
    <label class="field"><span>Último día para subir UGC</span><select data-bind="workflow.ugcDeadlineDow" data-num>${[1, 2, 3, 4, 5, 6, 0]
      .map((d) => `<option value="${d}" ${+S.workflow.ugcDeadlineDow === d ? 'selected' : ''}>${U.DAY_NAMES[d]}</option>`)
      .join('')}</select></label>
    ${ugcCycleText()}
  </section>

  <section class="card">
    <h3>Aviso de cada mañana</h3>
    <p>Un evento diario en Google Calendar a las <b>${esc(S.settings.wakeTime)}</b> que te avisa en el celular y te trae directo a tu plan del día. Se crea una sola vez.</p>
    <a class="btn primary wide" target="_blank" rel="noopener" href="${esc(daily)}">${icon('bell')} Crear aviso diario</a>
  </section>

  <section class="card">
    <h3>Trello</h3>
    <ol class="steps-list">
      <li>Entrá a <a href="https://trello.com/power-ups/admin" target="_blank" rel="noopener">trello.com/power-ups/admin</a>, creá un Power-Up (nombre "Asistente", cualquier espacio de trabajo) y en <b>API key</b> generá tu clave.</li>
      <li>Pegá la clave acá abajo.</li>
      <li>Tocá <b>Obtener token</b>, aceptá, copiá el token que te muestra Trello y pegalo abajo.</li>
    </ol>
    ${field('Clave (API key)', 'trello.key', { attrs: 'autocomplete="off" spellcheck="false"' })}
    ${tr.key ? `<a class="btn outline wide" target="_blank" rel="noopener" href="${esc(T.authorizeUrl(tr.key))}">Obtener token</a>` : ''}
    ${field('Token', 'trello.token', { attrs: 'autocomplete="off" spellcheck="false"' })}
    ${
      tr.key && tr.token
        ? tr.boardId
          ? `<p class="note">Conectado a <b>${esc(tr.boardName)}</b>. <a href="#" data-action="trello-change">Cambiar tablero</a></p>`
          : boardPicker()
        : ''
    }
  </section>

  <section class="card">
    <h3>Copia de seguridad</h3>
    <p class="muted">Tus datos viven solo en este celular. Bajate una copia cada tanto; si cambiás de teléfono, la importás.</p>
    <div class="row"><button class="btn outline" data-action="export">Descargar copia</button><button class="btn outline" data-action="import">Importar copia</button></div>
    <input type="file" id="import-file" accept="application/json,.json" hidden>
  </section>

  <button class="btn danger-o wide" data-action="reset">Borrar todo y empezar de cero</button>
  <p class="note center">Asistente · gratis, sin cuentas y sin servidores.</p>`;
}

// ---------- modal ----------
function viewModal() {
  const m = ui.modal;
  if (!m) return '';
  if (m.type === 'log') {
    const it = P.itemMap(S, U.mondayOf(m.date))[m.key];
    if (!it) return '';
    return `<div class="overlay" data-action="modal-close"></div>
    <div class="sheet" role="dialog" aria-modal="true">
      <h3>¿Cuánto tardaste?</h3>
      <p class="muted">${esc(it.title)}</p>
      <div class="row">
        <label class="field"><span>Minutos</span><input id="m-min" type="number" inputmode="numeric" min="1" value="${esc(m.minutes)}" placeholder="Ej: 45"></label>
        <label class="field"><span>${it.unit ? `¿Cuántos ${esc(it.unit)} hiciste?` : 'Hecha'}</span><input id="m-qty" type="number" inputmode="numeric" min="0" value="${esc(
          m.qty,
        )}"></label>
      </div>
      <small class="muted">Con esto ajusto cuánto te lleva cada ${it.unit === 'videos' ? 'video' : 'unidad'}. Ahora calculo ${Math.round(it.perUnit)} min.</small>
      <div class="row"><button class="btn outline" data-action="modal-close">Cancelar</button><button class="btn primary" data-action="modal-save">Guardar</button></div>
    </div>`;
  }
  return '';
}

// ---------- render ----------
const VIEWS = { hoy: viewHoy, semana: viewSemana, cargar: viewCargar, metas: viewMetas, guiones: viewGuiones, ajustes: viewAjustes };
let pendingRender = false;

function render() {
  pendingRender = false;
  document.getElementById('top').innerHTML = `
    <div><div class="brand">ASISTENTE</div><h1>${TITLES[ui.tab]}</h1></div>
    <button class="icon-btn ${ui.tab === 'ajustes' ? 'on' : ''}" data-action="tab" data-tab="ajustes" aria-label="Ajustes">${icon('ajustes')}</button>`;
  document.getElementById('view').innerHTML = VIEWS[ui.tab]();
  document.getElementById('nav').innerHTML = NAV.map(
    ([id, label]) =>
      `<button class="${ui.tab === id ? 'on' : ''} ${id === 'cargar' ? 'fab' : ''}" data-action="tab" data-tab="${id}">${icon(id)}<span>${label}</span></button>`,
  ).join('');
  document.getElementById('modal').innerHTML = viewModal();
  tick();

  const tr = S.trello;
  if (ui.tab === 'guiones' && tr.key && tr.token && tr.boardId && !ui.loading && !ui.error && (!tr.cache || Date.now() - tr.cache.at > 10 * 60e3)) {
    setTimeout(loadTrello, 0);
  }
}

/** Re-render sin robarte el foco mientras estás escribiendo en un campo. */
function softRender() {
  setTimeout(() => {
    const a = document.activeElement;
    if (a && a.matches('input, select, textarea') && document.getElementById('view').contains(a)) pendingRender = true;
    else render();
  }, 0);
}
document.addEventListener('focusout', () =>
  setTimeout(() => {
    const a = document.activeElement;
    if (pendingRender && !(a && a.matches('input, select, textarea'))) render();
  }, 0),
);

function commit() {
  save(S);
  render();
}

let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function tick() {
  const el = document.getElementById('timer-el');
  if (el && S.timer) {
    const s = Math.floor((Date.now() - S.timer.start) / 1000);
    const h = Math.floor(s / 3600);
    const mm = Math.floor((s % 3600) / 60);
    const ss = s % 60;
    el.textContent = h ? `${h}:${U.pad(mm)}:${U.pad(ss)}` : `${mm}:${U.pad(ss)}`;
  }
}
setInterval(tick, 1000);

async function loadTrello() {
  if (ui.loading) return;
  ui.loading = true;
  ui.error = '';
  render();
  try {
    S.trello.cache = await T.loadBoard(S.trello, S.trello.boardId);
    save(S);
  } catch (err) {
    ui.error = err.message;
  }
  ui.loading = false;
  render();
}

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

function addProgress(date, key, delta) {
  S.progress[date] ||= {};
  S.progress[date][key] = Math.max(0, (+S.progress[date][key] || 0) + delta);
}

// ---------- eventos ----------
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const a = b.dataset.action;
  if (b.tagName === 'A' && b.getAttribute('href') === '#') e.preventDefault();
  const key = b.dataset.key;
  const t = U.today();

  switch (a) {
    case 'tab':
      ui.tab = b.dataset.tab;
      ui.error = '';
      window.scrollTo(0, 0);
      render();
      break;
    case 'week':
      ui.week = U.addDays(ui.week, +b.dataset.d);
      render();
      break;
    case 'go-week':
      ui.week = b.dataset.week;
      ui.tab = b.dataset.tab;
      window.scrollTo(0, 0);
      render();
      break;
    case 'plan-week': {
      const w = b.dataset.week || ui.week;
      if (U.addDays(w, 6) < t) return toast('Esa semana ya pasó');
      P.planWeek(S, w, U.mondayOf(t) === w ? t : w);
      save(S);
      if (ui.tab === 'cargar') {
        ui.tab = 'semana';
        window.scrollTo(0, 0);
      }
      render();
      toast(S.plans[w].overflowMin > 0 ? 'Listo, pero no te alcanzan las horas' : 'Semana organizada');
      break;
    }
    case 'inc':
    case 'dec':
      addProgress(t, key, a === 'inc' ? 1 : -1);
      commit();
      break;
    case 'timer-start':
      S.timer = { key, date: t, start: Date.now() };
      commit();
      break;
    case 'timer-stop': {
      if (!S.timer) return;
      const mins = Math.max(1, Math.round((Date.now() - S.timer.start) / 60000));
      ui.modal = { type: 'log', key: S.timer.key, date: S.timer.date, minutes: mins, qty: 1 };
      S.timer = null;
      commit();
      break;
    }
    case 'log':
      ui.modal = { type: 'log', key, date: t, minutes: '', qty: 1 };
      render();
      break;
    case 'modal-close':
      ui.modal = null;
      render();
      break;
    case 'modal-save': {
      const m = ui.modal;
      const mins = U.num(document.getElementById('m-min').value, 0);
      const qty = Math.round(U.num(document.getElementById('m-qty').value, 0));
      const it = P.itemMap(S, U.mondayOf(m.date))[m.key];
      ui.modal = null;
      if (it && qty > 0) {
        addProgress(m.date, m.key, qty);
        if (mins > 0) learnFrom(S, it.learnKey, mins / qty);
        commit();
        toast(mins > 0 ? `Anotado: ${Math.round(mins / qty)} min c/u. Voy ajustando.` : 'Anotado');
      } else render();
      break;
    }
    case 'del-task':
      S.tasks = S.tasks.filter((x) => x.id !== b.dataset.id);
      markStale(S, ui.week);
      commit();
      break;
    case 'del-event':
      S.events = S.events.filter((x) => x.id !== b.dataset.id);
      markStale(S, ui.week);
      commit();
      break;
    case 'ics': {
      const days = U.weekDays(ui.week);
      const evs = S.events.filter((x) => x.date >= days[0] && x.date <= days[6]);
      download(`agenda-${ui.week}.ics`, C.buildIcs(evs), 'text/calendar');
      break;
    }
    case 'add-brand': {
      const nb = newBrand({ color: BRAND_COLORS[S.brands.length % BRAND_COLORS.length] });
      S.brands.push(nb);
      ui.editBrand = nb.id;
      markStale(S, U.mondayOf(t));
      commit();
      break;
    }
    case 'brand-edit':
      ui.editBrand = b.dataset.id;
      render();
      break;
    case 'brand-done':
      ui.editBrand = null;
      render();
      break;
    case 'brand-toggle': {
      const br = S.brands[+b.dataset.i];
      br.active = br.active === false;
      markStale(S, U.mondayOf(t));
      commit();
      toast(br.active ? `${br.name} activa otra vez` : `${br.name} pausada: no entra en el plan`);
      break;
    }
    case 'del-brand': {
      const br = S.brands[+b.dataset.i];
      if (br && confirm(`¿Borrar la marca ${br.name} y su contrato? Si solo dejás de trabajar un tiempo, mejor pausala.`)) {
        S.brands.splice(+b.dataset.i, 1);
        markStale(S, U.mondayOf(t));
        commit();
      }
      break;
    }
    case 'brand-color': {
      const br = S.brands[+b.dataset.i];
      br.color = BRAND_COLORS[(BRAND_COLORS.indexOf(br.color) + 1) % BRAND_COLORS.length];
      commit();
      break;
    }
    case 'trello-boards':
      ui.loading = true;
      ui.error = '';
      render();
      try {
        ui.boards = await T.myBoards(S.trello);
      } catch (err) {
        ui.error = err.message;
      }
      ui.loading = false;
      render();
      break;
    case 'trello-pick':
      Object.assign(S.trello, { boardId: b.dataset.id, boardName: b.dataset.name, cache: null, lists: [] });
      ui.boards = null;
      ui.tab = 'guiones';
      commit();
      break;
    case 'trello-change':
      Object.assign(S.trello, { boardId: '', boardName: '', cache: null, lists: [] });
      commit();
      break;
    case 'trello-refresh':
      ui.error = '';
      loadTrello();
      break;
    case 'toggle-list': {
      const all = S.trello.cache?.lists.map((l) => l.id) || [];
      let sel = S.trello.lists.length ? [...S.trello.lists] : [...all];
      sel = sel.includes(b.dataset.id) ? sel.filter((x) => x !== b.dataset.id) : [...sel, b.dataset.id];
      S.trello.lists = sel.length === all.length ? [] : sel;
      commit();
      break;
    }
    case 'toggle-scriptday': {
      const d = +b.dataset.d;
      const cur = (S.workflow.scriptDays || []).map(Number);
      S.workflow.scriptDays = cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d];
      markStale(S, U.mondayOf(t));
      commit();
      break;
    }
    case 'cat':
      ui.cat = b.dataset.cat;
      render();
      break;
    case 'export':
      download(`asistente-copia-${t}.json`, JSON.stringify(S, null, 1), 'application/json');
      break;
    case 'import':
      document.getElementById('import-file').click();
      break;
    case 'reset':
      if (confirm('¿Seguro? Se borran TODOS tus datos de este celular.') && confirm('Última confirmación: ¿borrar todo?')) {
        S = defaults();
        ui.tab = 'hoy';
        commit();
      }
      break;
  }
});

document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(f));
  if (f.dataset.form === 'task') {
    S.tasks.push({
      id: U.uid(),
      week: ui.week,
      title: fd.title.trim(),
      priority: +fd.priority || 2,
      estMin: Math.max(5, U.num(fd.estMin, 30)),
      qty: Math.round(U.num(fd.qty, 0)),
      pay: U.num(fd.pay, 0),
      due: fd.due || '',
    });
    markStale(S, ui.week);
    commit();
    toast('Tarea agregada');
  } else if (f.dataset.form === 'event') {
    S.events.push({
      id: U.uid(),
      title: fd.title.trim(),
      date: fd.date,
      time: fd.time || '',
      durMin: Math.max(0, U.num(fd.durMin, 0)),
      notes: (fd.notes || '').trim(),
    });
    markStale(S, U.mondayOf(fd.date));
    commit();
    toast('Agregado. Tocá la campanita para que te avise.');
  }
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.id === 'import-file') {
    const file = el.files[0];
    if (!file) return;
    try {
      S = importData(await file.text());
      commit();
      toast('Copia importada');
    } catch (err) {
      toast(err.message || 'No pude leer ese archivo');
    }
    return;
  }
  const path = el.dataset.bind;
  if (!path) return;
  let v = el.dataset.num !== undefined ? (el.value === '' && path.startsWith('money.') ? '' : U.num(el.value, 0)) : el.value;
  if (path.startsWith('trello.')) v = String(v).trim();
  setPath(S, path, v);

  const mStage = path.match(/^workflow\.(ugc|personal)\.(\w+)$/);
  if (mStage) delete S.learn[`${mStage[1]}:${mStage[2]}`];
  if (path === 'personal.followers.current') S.personal.followersHistory.push({ date: U.today(), value: v });
  if (/^(workflow|brands\.\d+\.(videosPerWeek|maxUploadsPerDay|active)|personal\.(videosPerWeek|priority)|producer\.(hoursPerWeek|presencialHours|presencialDow|prepHours|priority)|settings\.hoursPerDay)/.test(path))
    markStale(S, U.mondayOf(U.today()));
  if (path === 'trello.key' || path === 'trello.token') {
    Object.assign(S.trello, { boardId: '', boardName: '', cache: null });
    ui.boards = null;
    ui.error = '';
  }
  save(S);
  softRender();
});

render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
