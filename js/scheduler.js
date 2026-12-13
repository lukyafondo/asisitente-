// Reparte el trabajo de la semana entre los días disponibles.
//
// items: [{ key, qty, perUnit, priority (1 alta, 2 media, 3 baja), divisible, due? }]
//   - divisible: se reparte de a una unidad (un video, una hora).
//   - no divisible: va entero a un solo día (qty = 1, perUnit = minutos totales).
//   - day: día fijo (ej. la jornada presencial), si está dentro del rango.
//   - days: días permitidos (ej. grabar UGC de viernes a domingo).
//   - maxPerDay: tope por día (ej. subir 3 videos por cuenta para no parecer spam).
// capacity: { 'YYYY-MM-DD': minutos libres ese día }
//
// Estrategia: primero lo más prioritario y con fecha límite más cercana. Cada unidad
// va al día que queda menos cargado en proporción a su capacidad, así el trabajo
// queda parejo y nunca se concentra todo en un día.

const dueOrder = (it) => it.due || '9999-99-99';

export function schedule({ days, capacity, items }) {
  const load = {};
  const out = {};
  for (const d of days) {
    load[d] = 0;
    out[d] = {};
  }
  const overflow = new Set();
  const working = days.filter((d) => (capacity[d] || 0) > 0);
  const pool = working.length ? working : days;

  const sorted = [...items].sort(
    // Primero lo que tiene día fijo, después los bloques enteros (necesitan un día con
    // lugar), después lo que tiene pocos días posibles y al final lo flexible, que
    // rellena los huecos.
    (a, b) =>
      !!b.day - !!a.day ||
      !!a.divisible - !!b.divisible ||
      (a.days?.length ?? 7) - (b.days?.length ?? 7) || // lo que tiene menos días posibles va antes
      a.priority - b.priority ||
      dueOrder(a).localeCompare(dueOrder(b)) ||
      b.qty * b.perUnit - a.qty * a.perUnit,
  );

  for (const it of sorted) {
    const units = it.divisible ? Math.round(it.qty) : 1;
    const unitMin = it.perUnit;
    let allowed;
    if (it.day && days.includes(it.day)) allowed = [it.day];
    else {
      allowed = pool.filter((d) => (!it.due || d <= it.due) && (!it.days || it.days.includes(d)));
      // la ventana ya pasó (ej. reorganizás un miércoles): lo que queda, en los días que siguen
      if (!allowed.length) allowed = pool.filter((d) => !it.due || d <= it.due);
      if (!allowed.length) allowed = [pool[0]];
    }
    for (let u = 0; u < units; u++) {
      let cands = it.maxPerDay ? allowed.filter((d) => (out[d][it.key] || 0) < it.maxPerDay) : allowed;
      if (!cands.length) cands = allowed;
      let best = cands[0];
      let bestScore = Infinity;
      for (const d of cands) {
        const cap = capacity[d] > 0 ? capacity[d] : 1;
        const score = (load[d] + unitMin) / cap;
        if (score < bestScore - 1e-9) {
          best = d;
          bestScore = score;
        }
      }
      if (load[best] + unitMin > (capacity[best] || 0) + 0.5) overflow.add(it.key);
      load[best] += unitMin;
      out[best][it.key] = (out[best][it.key] || 0) + 1;
    }
  }

  let overflowMin = 0;
  for (const d of days) overflowMin += Math.max(0, load[d] - (capacity[d] || 0));
  return { days: out, load, overflowMin: Math.round(overflowMin), overflowKeys: [...overflow] };
}
