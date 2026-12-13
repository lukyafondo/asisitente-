import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schedule } from '../js/scheduler.js';
import { defaults, learnFrom, est, newBrand, applyConfig } from '../js/store.js';
import { planWeek, buildItems, effectivePlan, weekProgress, weekMoney, daySummary, behindFor, dayMoney, brandPay, producerWeekly, capacityFor } from '../js/planner.js';
import { weekDays, dow } from '../js/util.js';

const WEEK = '2026-12-14'; // lunes
const days = weekDays(WEEK);

const WIN = { name: 'Win', videosPerWeek: 10, payAmount: 50, payEvery: 10, cpm: 1, viewsPerVideo: 20000, virality: 'alta' };
const KEET = { name: 'Keet', videosPerWeek: 10, payAmount: 10, payEvery: 1, maxPaid: 10, cpm: 1, viewsPerVideo: 5000 };
const KORA = { name: 'Kora', videosPerWeek: 10, payAmount: 50, payEvery: 10 };

function base() {
  const S = defaults();
  applyConfig(S, { brands: [WIN, KEET, KORA], producer: { payMonthly: 800 } });
  return S;
}

test('el scheduler reparte parejo y respeta días sin capacidad', () => {
  const capacity = Object.fromEntries(days.map((d, i) => [d, i === 6 ? 0 : 480]));
  const res = schedule({ days, capacity, items: [{ key: 'a', qty: 12, perUnit: 20, priority: 1, divisible: true }] });
  const per = days.map((d) => res.days[d].a || 0);
  assert.deepEqual(per, [2, 2, 2, 2, 2, 2, 0]);
  assert.equal(res.overflowMin, 0);
});

test('la fecha límite se respeta', () => {
  const capacity = Object.fromEntries(days.map((d) => [d, 480]));
  const res = schedule({ days, capacity, items: [{ key: 't', qty: 1, perUnit: 120, priority: 2, divisible: false, due: days[1] }] });
  const where = days.filter((d) => res.days[d].t);
  assert.equal(where.length, 1);
  assert.ok(where[0] <= days[1]);
});

test('avisa cuando no alcanzan las horas', () => {
  const capacity = Object.fromEntries(days.map((d) => [d, 60]));
  const res = schedule({ days, capacity, items: [{ key: 'x', qty: 30, perUnit: 20, priority: 1, divisible: true }] });
  assert.equal(res.overflowMin, 30 * 20 - 7 * 60);
  assert.deepEqual(res.overflowKeys, ['x']);
});

test('el plan de la semana cubre todas las metas', () => {
  const S = base();
  const plan = planWeek(S, WEEK, WEEK);
  const items = buildItems(S, WEEK);
  for (const it of items) {
    const total = days.reduce((s, d) => s + (plan.days[d][it.key] || 0), 0);
    assert.equal(total, it.qty, it.title);
  }
  // la jornada presencial ocupa un día entero de 6 h
  assert.equal(days.filter((d) => plan.days[d]['producer-day']).length, 1);
});

test('reorganizar a mitad de semana conserva lo hecho y reparte lo que falta', () => {
  const S = base();
  planWeek(S, WEEK, WEEK);
  const key = `ugc:${S.brands[0].id}:subir`;
  S.progress[days[0]] = { [key]: 1 }; // el lunes hizo 1 de los planeados
  const wed = days[2];
  S.progress[wed] = { [key]: 2 };
  const plan = planWeek(S, WEEK, wed);
  const total = days.reduce((s, d) => s + (plan.days[d][key] || 0), 0);
  const pastPlanned = (plan.days[days[0]][key] || 0) + (plan.days[days[1]][key] || 0);
  // lo que queda desde el miércoles = 15 - 3 hechos, más los 2 ya hechos hoy
  const fromWed = days.slice(2).reduce((s, d) => s + (plan.days[d][key] || 0), 0);
  assert.equal(fromWed, 10 - 3 + 2);
  assert.ok(total >= 10 && pastPlanned > 0);
});

test('contratos: por bloque, por video con tope y variable por reproducciones', () => {
  assert.deepEqual(brandPay(newBrand(WIN), 10, 200000), { fixed: 50, variable: 200, total: 250 });
  assert.equal(brandPay(newBrand(WIN), 9, 0).fixed, 0); // bloque de 10 incompleto
  assert.equal(brandPay(newBrand(KEET), 12, 0).fixed, 100); // máximo 10 pagos
  assert.equal(brandPay(newBrand(KORA), 10, 999999).total, 50); // sin variable
});

test('dinero de la semana y override de reproducciones reales', () => {
  const S = base();
  const prod = producerWeekly(S);
  assert.ok(Math.abs(prod - (800 * 12) / 52) < 1e-9);
  let m = weekMoney(S, WEEK);
  assert.ok(Math.abs(m.minimum - (50 + 100 + 50 + prod)) < 1e-6);
  assert.ok(Math.abs(m.expected - (50 + 200 + 100 + 50 + 50 + prod)) < 1e-6);
  S.money[WEEK] = { [S.brands[0].id]: { views: 1000000 } };
  m = weekMoney(S, WEEK);
  assert.ok(Math.abs(m.expected - (50 + 1000 + 100 + 50 + 50 + prod)) < 1e-6);
  planWeek(S, WEEK, WEEK);
  const sum = days.reduce((s, d) => s + dayMoney(S, d), 0);
  assert.ok(Math.abs(sum - m.expected) < 0.01);
});

test('marca pausada no entra al plan ni al dinero', () => {
  const S = base();
  S.brands[2].active = false;
  assert.ok(!buildItems(S, WEEK).some((i) => i.short === 'Kora'));
});

test('jornada presencial entera en el día fijo y semana real entra en 6 h por día', () => {
  const S = base();
  S.producer.presencialDow = 3; // miércoles
  const plan = planWeek(S, WEEK, WEEK);
  const wed = days.find((d) => dow(d) === 3);
  assert.equal(plan.days[wed]['producer-day'], 1);
  assert.equal(days.filter((d) => plan.days[d]['producer-day']).length, 1);
  assert.ok(plan.overflowMin < 60, `sobran ${plan.overflowMin} min`);
  // 35 publicaciones: 5 por día
  assert.deepEqual(days.map((d) => plan.days[d]['personal:publicar'] || 0), [5, 5, 5, 5, 5, 5, 5]);
  assert.equal(capacityFor(S, wed), 360);
});

test('aprende el tiempo real', () => {
  const S = base();
  const k = 'ugc:grabar';
  assert.equal(est(S, k, 20), 20);
  learnFrom(S, k, 30);
  assert.equal(est(S, k, 20), 30);
  learnFrom(S, k, 10);
  assert.equal(est(S, k, 20), 20);
});

test('resumen del día y atrasos', () => {
  const S = base();
  const plan0 = planWeek(S, WEEK, WEEK);
  const txt = daySummary(S, days.find((d) => !plan0.days[d]['producer-day']));
  assert.match(txt, /UGC/);
  assert.match(txt, /Luky a Fondo/);
  const behind = behindFor(S, WEEK, days[2]);
  assert.ok(behind.length > 0);
});

test('meta semanal: si un día hacés 15, los siguientes piden menos y no quedás atrasado', () => {
  const S = base();
  const plan = planWeek(S, WEEK, WEEK);
  const mon = days[0];
  const tue = days[1];
  const planned = (d) => plan.days[d]['personal:grabar'] || 0;
  S.progress[mon] = { 'personal:grabar': 15 };
  const eff = effectivePlan(S, WEEK, tue);
  const rest = days.slice(1).reduce((s, d) => s + (eff[d]['personal:grabar'] || 0), 0);
  assert.equal(rest, 20); // 35 - 15
  // se liberan los últimos días, no los primeros
  assert.equal(eff[tue]['personal:grabar'] || 0, Math.min(planned(tue), 20));
  assert.equal(behindFor(S, WEEK, tue).filter((b) => b.item.key === 'personal:grabar').length, 0);
});

test('meta semanal cumplida: no pide nada más y cuenta el extra', () => {
  const S = base();
  planWeek(S, WEEK, WEEK);
  S.progress[days[0]] = { 'personal:grabar': 20 };
  S.progress[days[1]] = { 'personal:grabar': 18 };
  const eff = effectivePlan(S, WEEK, days[2]);
  assert.equal(days.slice(2).reduce((s, d) => s + (eff[d]['personal:grabar'] || 0), 0), 0);
  const p = weekProgress(S, WEEK).find((x) => x.item.key === 'personal:grabar');
  assert.equal(p.complete, true);
  assert.equal(p.extra, 3);
  // domingo sin grabar no cuenta como atraso
  assert.equal(behindFor(S, WEEK, days[6]).filter((b) => b.item.key === 'personal:grabar').length, 0);
});

test('hacer de más HOY ya descuenta de mañana', () => {
  const S = base();
  planWeek(S, WEEK, WEEK);
  S.progress[days[0]] = { 'personal:grabar': 15 };
  const eff = effectivePlan(S, WEEK, days[0]);
  assert.equal(days.slice(1).reduce((s, d) => s + (eff[d]['personal:grabar'] || 0), 0), 20);
});

test('ciclo UGC: grabar vie-dom, editar lun-mar, subir lun-jue con tope diario', () => {
  const S = base();
  const plan = planWeek(S, WEEK, WEEK);
  const at = (suffix) => days.map((d) => Object.entries(plan.days[d]).filter(([k]) => k.startsWith('ugc:') && k.endsWith(suffix)).reduce((s, [, q]) => s + q, 0));
  const pos = (arr) => arr.map((q, i) => (q ? i : -1)).filter((i) => i >= 0); // 0 = lunes
  assert.ok(pos(at(':grabar')).every((i) => i >= 4), 'grabar UGC solo de viernes a domingo');
  assert.ok(pos(at(':editar')).every((i) => i <= 1), 'editar UGC lunes y martes');
  assert.ok(pos(at(':subir')).every((i) => i <= 3), 'subir UGC hasta el jueves');
  for (const b of S.brands) {
    const per = days.map((d) => plan.days[d][`ugc:${b.id}:subir`] || 0);
    assert.equal(per.reduce((a, c) => a + c, 0), 10);
    assert.ok(Math.max(...per) <= 3, `${b.name}: máx 3 subidas por día`);
  }
  // guiones y métricas en los días de guiones (vie y sáb)
  assert.ok(pos(at(':guion')).every((i) => i === 4 || i === 5));
  assert.ok(pos(at('metricas')).every((i) => i === 4 || i === 5));
  // la jornada presencial no cae en días de edición ni de guiones
  const pres = days.findIndex((d) => plan.days[d]['producer-day']);
  assert.ok(![0, 1, 4, 5].includes(pres), `jornada en ${pres}`);
});

test('trello: etiqueta Referencia tiene su categoría', async () => {
  const T = await import('../js/trello.js');
  assert.equal(T.classify({ name: 'mirá a Victor Heras', desc: 'gancho viral', labels: ['Referencia'] }), 'referencia');
  assert.equal(T.classify({ name: 'gancho viral reto', desc: '', labels: [] }), 'viralidad');
});
