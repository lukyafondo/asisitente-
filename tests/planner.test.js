import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schedule } from '../js/scheduler.js';
import { defaults, learnFrom, est } from '../js/store.js';
import { planWeek, buildItems, weekMoney, daySummary, behindFor, dayMoney } from '../js/planner.js';
import { weekDays } from '../js/util.js';

const WEEK = '2026-12-14'; // lunes
const days = weekDays(WEEK);

function base() {
  const S = defaults();
  S.brands.forEach((b, i) => Object.assign(b, { name: ['Alfa', 'Beta', 'Gama'][i], minPay: 300, variableEst: 100 }));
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
  // domingo con 0 horas: sin trabajo
  assert.deepEqual(plan.days[days[6]], {});
});

test('reorganizar a mitad de semana conserva lo hecho y reparte lo que falta', () => {
  const S = base();
  planWeek(S, WEEK, WEEK);
  const key = 'ugc:' + S.brands[0].id;
  S.progress[days[0]] = { [key]: 1 }; // el lunes hizo 1 de los planeados
  const wed = days[2];
  S.progress[wed] = { [key]: 2 };
  const plan = planWeek(S, WEEK, wed);
  const total = days.reduce((s, d) => s + (plan.days[d][key] || 0), 0);
  const pastPlanned = (plan.days[days[0]][key] || 0) + (plan.days[days[1]][key] || 0);
  // lo que queda desde el miércoles = 15 - 3 hechos, más los 2 ya hechos hoy
  const fromWed = days.slice(2).reduce((s, d) => s + (plan.days[d][key] || 0), 0);
  assert.equal(fromWed, 15 - 3 + 2);
  assert.ok(total >= 15 && pastPlanned > 0);
});

test('dinero: mínimo, variable y override semanal', () => {
  const S = base();
  S.producer.pay = 200;
  let m = weekMoney(S, WEEK);
  assert.equal(m.minimum, 300 * 3 + 200);
  assert.equal(m.expected, 400 * 3 + 200);
  S.money[WEEK] = { [S.brands[0].id]: { variable: 500 } };
  m = weekMoney(S, WEEK);
  assert.equal(m.expected, 300 + 500 + 400 * 2 + 200);
  planWeek(S, WEEK, WEEK);
  const sum = days.reduce((s, d) => s + dayMoney(S, d), 0);
  assert.ok(Math.abs(sum - m.expected) < 0.01);
});

test('aprende el tiempo real', () => {
  const S = base();
  const k = 'ugc:' + S.brands[0].id;
  assert.equal(est(S, k, 20), 20);
  learnFrom(S, k, 30);
  assert.equal(est(S, k, 20), 30);
  learnFrom(S, k, 10);
  assert.equal(est(S, k, 20), 20);
});

test('resumen del día y atrasos', () => {
  const S = base();
  planWeek(S, WEEK, WEEK);
  const txt = daySummary(S, days[0]);
  assert.match(txt, /videos UGC/);
  assert.match(txt, /Luky a Fondo/);
  const behind = behindFor(S, WEEK, days[2]);
  assert.ok(behind.length > 0);
});
