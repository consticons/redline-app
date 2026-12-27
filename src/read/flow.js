// Which way does it flow? Arrows and the symbols of pumps say it, the rest follows:
// what goes into a valve comes out of it, and where three lines meet, two decide the third.
import { centre, dot, unit } from './geometry.js';

// chains: [{ a, b, votes }], a and b are places: { p, thing, at }. Afterwards every chain has
// dir (1: from a to b, -1: from b to a), sure from 0 to 1 and by: 'drawing' or 'rule'.
export function direct(chains) {
  const at = new Map(), touch = (k, c, end) => { if (!at.has(k)) at.set(k, []); at.get(k).push({ c, end }); };
  for (const c of chains) { c.dir = 0; c.sure = 0; touch(c.a.thing ?? c.a, c, 'a'); touch(c.b.thing ?? c.b, c, 'b'); }
  const role = ({ c, end }) => (c.dir ? ((c.dir > 0) === (end === 'a') ? 'out' : 'in') : null); // seen from the symbol: out means away from it
  const set = ({ c, end }, way, sure, by = 'rule') => { if (c.dir) return false; c.dir = (way === 'out') === (end === 'a') ? 1 : -1; c.sure = sure; c.by = by; return true; };
  const place = ({ c, end }) => c[end].p;
  const dead = new Set(), alive = (k) => at.get(k).filter((e) => !dead.has(e.c));
  // A bypass around a pump stands still. It must not decide where the lines at its ends flow.
  for (const [k, ends] of at) {
    if (k.kind !== 'machine' || !k.type?.startsWith('pump') || ends.length !== 2) continue;
    const key = (n) => n.thing ?? n, far = ({ c, end }) => c[end === 'a' ? 'b' : 'a'], straight = ({ c, end }) => { // the places where this side of the pump branches
      const found = []; let node = far({ c, end }), from = c; for (let i = 0; i < 12 && found.length < 3; i++) { const here = key(node); if (here === k || here.kind === 'machine' || here.kind === 'flag') break; const others = at.get(here).filter((e) => e.c !== from); if (!here.kind && others.length > 1) found.push(here);
        const u = unit(node.p, (from.a === node ? from.b : from.a).p), next = others.map((e) => ({ e, v: dot(u, unit(node.p, far(e).p)) })).sort((a, b) => a.v - b.v)[0]; if (!next || (others.length > 1 && next.v > -0.9)) break; from = next.e.c; node = far(next.e); } return found; };
    const [one, two] = ends.map(straight), goal = new Set(two);
    for (const start of one) {
      const back = new Map([[start, null]]); let ring = [start];
      for (let step = 0; step < 6 && ring.length; step++) { const next = []; for (const x of ring) for (const e of at.get(x)) { const y = key(far(e)); if (back.has(y) || y === k || y.kind === 'machine' || y.kind === 'flag' || one.includes(y)) continue; back.set(y, { x, c: e.c }); next.push(y); } ring = next; }
      for (const stop of goal) for (let y = stop; back.get(y); y = back.get(y).x) dead.add(back.get(y).c);
    }
  }
  // Branches that end at a closed valve or an instrument carry nothing. They must not decide where the rest flows.
  for (let more = true; more;) { more = false; for (const [k, ends] of at) if ((!k.kind && ends.length > 1) || k.kind === 'sign') { const l = alive(k); if (l.length === 1) { dead.add(l[0].c); set(l[0], 'in', 0.8); more = true; } } }

  const passes = (k) => k.kind === 'sign' || (k.kind === 'machine' && at.get(k).length === 2 && !['vessel', 'tank', 'drum', 'column', 'reactor'].includes(k.type));
  const spread = (start) => {
    const todo = [...start]; const push = (c) => todo.push(c.a.thing ?? c.a, c.b.thing ?? c.b);
    while (todo.length) {
      const k = todo.pop(), ends = at.has(k) && alive(k); if (!ends) continue;
      const groups = k.kind === 'machine' && k.pairs ? k.pairs.map((p) => ends.filter((e) => p.includes(e.c))) : !k.kind || passes(k) ? [ends] : [];
      for (const g of groups) { const open = g.filter((e) => !e.c.dir), known = g.filter((e) => e.c.dir); if (open.length !== 1 || !known.length) continue; const roles = new Set(known.map(role)); if (roles.size > 1) continue; const [r] = roles; if (set(open[0], r === 'in' ? 'out' : 'in', Math.min(...known.map((e) => e.c.sure)) * 0.97, known.every((e) => e.c.by === 'drawing') ? 'drawing' : 'rule')) push(open[0].c); }
    }
  };
  const all = () => [...at.keys()];

  for (const c of chains) if (c.votes && !dead.has(c)) { c.dir = Math.sign(c.votes); c.sure = 0.97; c.by = 'drawing'; }
  for (const [k, ends] of at) if (k.kind === 'flag') for (const e of ends) set(e, dot(unit(centre(k.b), place(e)), k.dir) > 0 ? 'out' : 'in', 0.95, 'drawing');
  spread(all());
  // Every pump is set by its own symbol before the lines carry that on, or one pump would decide for another.
  const done = [];
  for (const [k, ends] of at) if (k.kind === 'machine' && /^(pump|compressor)/.test(k.type ?? '') && k.look?.out && ends.length > 1) {
    const far = (e) => dot(unit(centre(k.b), place(e)), k.look.out), sorted = ends.slice().sort((x, y) => far(y) - far(x)); if (!ends.some((e) => role(e) === 'out') && set(sorted[0], 'out', 0.9)) done.push(sorted[0].c); for (const e of sorted.slice(1)) if (sorted.some((x) => role(x) === 'out') && set(e, 'in', 0.85)) done.push(e.c);
  }
  spread(done.flatMap((c) => [c.a.thing ?? c.a, c.b.thing ?? c.b]));
  const guess = [];
  for (const [k, ends] of at) for (const e of ends) {
    const [cx, cy] = k.b ? centre(k.b) : [0, 0], p = place(e), h = k.b ? (k.b[3] - k.b[1]) / 2 : 1, w = k.b ? (k.b[2] - k.b[0]) / 2 : 1, y = (p[1] - cy) / h, x = (p[0] - cx) / w;
    if (k.kind === 'machine') {
      if (['vessel', 'tank', 'drum', 'reactor'].includes(k.type)) guess.push(y > 0.85 ? [e, 'out', 0.6] : y < -0.85 ? [e, 'in', 0.5] : [e, 'in', 0.35]);
      else if (k.type === 'column') guess.push(Math.abs(y) > 0.9 ? [e, 'out', 0.6] : [e, 'in', 0.4]);
      else if (k.type?.startsWith('pump') || k.type === 'compressor') guess.push([e, x > 0.5 || y < -0.8 ? 'out' : 'in', 0.45]);
      else guess.push([e, x < -0.8 || y < -0.8 ? 'in' : 'out', 0.25]);
    } else if (k.type === 'valve-relief') guess.push([e, y > 0.6 ? 'in' : 'out', 0.65]);
    else if (!k.kind && ends.length === 1) guess.push([e, p[0] <= (e.end === 'a' ? e.c.b : e.c.a).p[0] ? 'out' : 'in', 0.15]);
  }
  for (const [e, way, sure] of guess.sort((a, b) => b[2] - a[2])) if (set(e, way, sure)) spread([e.c.a.thing ?? e.c.a, e.c.b.thing ?? e.c.b]);
  for (const c of chains) if (!c.dir) { c.dir = c.a.p[0] + c.a.p[1] <= c.b.p[0] + c.b.p[1] ? 1 : -1; c.sure = 0.1; c.by = 'rule'; }

}
