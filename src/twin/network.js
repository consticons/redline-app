// The plant as the 3D part needs it: machines, and pipes that run through.
//
// In the plant every valve and every branch cuts a pipe in two. In 3D a pipe has to
// run past them in one go, so the pieces are joined to runs here. Sheets are joined
// as well: two linked connectors are one pipe.
import { CATALOG } from '../model/catalog.js';

const GASES = /^(gas|steam|mixed)$/, VAPOUR = /^(vent|vapour|top|light|gasIn|gasOut|flue|h2|o2)$/;
export const kindOf = (item) => item.kind || CATALOG[item.type]?.kind || 'equipment';

// A value of a pipe or its line, with its origin.
export function reader(plant) {
  const lines = new Map(plant.lines.map((l) => [l.id, l]));
  const read = (o, field) => (o?.props?.[field] === undefined ? null : { value: o.props[field], by: (o.origin?.[`props.${field}`] || o.origin?.['*'])?.by || 'drawing' });
  return { of: read, pipe: (pipe, field) => read(pipe, field) ?? read(lines.get(pipe.line), field) };
}

export function network(plant) {
  const items = new Map(plant.items.map((i) => [i.id, i])), read = reader(plant);
  const pipes = plant.pipes.filter((p) => items.has(p.from.item) && items.has(p.to.item) && !(p.from.item === p.to.item && kindOf(items.get(p.from.item)) !== 'equipment'));
  const size = new Map(pipes.map((p) => { const g = read.pipe(p, 'dn'), phase = read.pipe(p, 'phase')?.value; return [p.id, { dn: g?.value > 0 ? g.value : null, known: !!g && g.by !== 'typical', gas: phase ? GASES.test(phase) : [p.from.port, p.to.port].some((x) => VAPOUR.test(x || '')) }]; }));
  const ends = new Map(plant.items.map((i) => [i.id, []])); // item -> [{ pipe, out }], out: the pipe starts here
  for (const p of pipes) { ends.get(p.from.item).push({ pipe: p, out: true }); ends.get(p.to.item).push({ pipe: p, out: false }); }

  const joined = new Map(); // end of a pipe -> the end it goes on with
  const key = (e) => `${e.pipe.id} ${e.out ? 0 : 1}`, join = (a, b, at) => { joined.set(key(a), { next: b, at }); joined.set(key(b), { next: a, at }); };
  const partner = new Map(); for (const l of plant.links || []) { partner.set(l.from, l.to); partner.set(l.to, l.from); }
  for (const i of plant.items) {
    const kind = kindOf(i), at = ends.get(i.id);
    if (kind === 'equipment' || kind === 'instrument') continue;
    if (kind === 'connector') {
      const other = partner.get(i.id), there = ends.get(other);
      if (at.length === 1 && there?.length === 1 && i.id < other && at[0].pipe !== there[0].pipe) join(at[0], there[0], [i.id, other]);
      continue;
    }
    if (at.length === 2) join(at[0], at[1], [i.id]);
    else if (at.length > 2) { const [a, b] = straight(at, i, size); join(a, b, [i.id]); }
  }

  // Walk from every loose end to the next one. What is left over afterwards runs in a circle.
  const seen = new Set(), runs = [], runOf = new Map(); // junction -> the run that goes through it
  const walk = (start) => {
    const parts = [], on = []; let e = start;
    for (;;) {
      seen.add(e.pipe.id); parts.push({ pipe: e.pipe, back: !e.out });
      const far = { pipe: e.pipe, out: !e.out }, go = joined.get(key(far));
      if (!go || seen.has(go.next.pipe.id)) { runs.push(finish(parts, on, start, far)); return; }
      for (const id of go.at) on.push({ item: id, after: parts.length });
      e = go.next;
    }
  };
  const all = pipes.flatMap((p) => [{ pipe: p, out: true }, { pipe: p, out: false }]);
  for (const e of all) if (!seen.has(e.pipe.id) && !joined.has(key(e)) ) walk(e);
  for (const e of all) if (!seen.has(e.pipe.id)) walk(e);

  function finish(parts, on, a, b) {
    let ids = [end(a), end(b)];
    if (parts.filter((p) => p.back).length * 2 > parts.length) { // the way the fluid takes
      const n = parts.length; parts = parts.reverse().map((p) => ({ pipe: p.pipe, back: !p.back })); on = on.reverse().map((o) => ({ item: o.item, after: n - o.after })); ids = ids.reverse();
    }
    const s = parts.map((p) => size.get(p.pipe.id)), dn = Math.max(0, ...s.map((x) => x.dn || 0));
    return { id: parts[0].pipe.id, parts, on, from: ids[0], to: ids[1], dn: dn || null, known: s.some((x) => x.known), gas: s.some((x) => x.gas), standby: parts.every((p) => p.pipe.standby) };
  }
  function end(e) { const E = e.out ? e.pipe.from : e.pipe.to; return { item: E.item, port: E.port, kind: kindOf(items.get(E.item)) }; }
  for (const r of runs) for (const o of r.on) if (!runOf.has(o.item)) runOf.set(o.item, r);
  for (const r of runs) for (const E of [r.from, r.to]) if (E.kind !== 'equipment') E.run = runOf.get(E.item) ?? null; // it hangs on another run, or it ends here

  // Machines. A motor that belongs to a pump is part of the pump.
  const owner = (i) => { let o = i, n = 0; while (o?.parent && items.get(o.parent) && n++ < 9) o = items.get(o.parent); return o.id; };
  const machines = plant.items.filter((i) => kindOf(i) === 'equipment' && (owner(i) === i.id || ends.get(i.id).length)).map((i) => ({ id: i.id, item: i, pipes: ends.get(i.id).map((e) => ({ ...size.get(e.pipe.id), port: (e.out ? e.pipe.from : e.pipe.to).port, out: e.out })) }));
  return { machines, runs, size, items, read };
}

// Where three or more pipes meet, two of them are the pipe that runs through: the ones on
// the same line, in the direction of the flow, thick before thin and straight before bent.
function straight(at, item, size) {
  let best = [at[0], at[1]], most = -Infinity;
  for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
    const a = at[i], b = at[j], va = heading(a), vb = heading(b);
    const score = (a.pipe.line && a.pipe.line === b.pipe.line ? 4 : 0) + (a.out !== b.out ? 5 : 0) + (va && vb ? -2 * (va[0] * vb[0] + va[1] * vb[1]) : 0) + ((size.get(a.pipe.id).dn || 0) + (size.get(b.pipe.id).dn || 0)) / 400;
    if (score > most + 1e-9) { most = score; best = [a, b]; }
  }
  return best;
}
function heading({ pipe, out }) { // on the sheet, away from the place where they meet
  const p = pipe.path; if (!p || p.length < 2) return null;
  const [a, b] = out ? [p[0], p[1]] : [p.at(-1), p.at(-2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return l ? [(b[0] - a[0]) / l, (b[1] - a[1]) / l] : null;
}
