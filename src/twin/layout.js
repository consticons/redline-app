// From the plant to places, sizes and pipe routes. No graphics in here, so it runs in a
// worker and in Node. The same plant always gives the same result.
//
//   layout(plant) -> {
//     items:  { id: { at: [x, y, z], turn, size, assumed, … } }   machines, and everything that sits in a pipe
//     pipes:  { id: { path: [[x, y, z], …], radius } }            from `from` to `to`
//     racks, zones, bounds, report }
//
// All lengths are metres, y is the height. size says how big a machine is and where each
// number comes from, assumed lists what the drawing does not say. The arrangement itself
// is always a proposal, as long as the plant has no `place`.
import { network, kindOf } from './network.js';
import { sizeOf, footprint, outer, sizeText } from './sizes.js';
import { place, MAIN } from './place.js';
import { nozzles } from './nozzles.js';
import { Router, Space, tidy, length, dist, LEG } from './route.js';

const legOf = (rad) => Math.max(0.3, rad * 3 + 0.15); // how far a pipe runs straight before its first bend
const r3 = (v) => Math.round(v * 1000) / 1000;

export function layout(plant, { onProgress } = {}) {
  const net = network(plant); if (!net.machines.length) return empty(net);
  const machines = net.machines.map((m) => prepare(plant, net, m)), links = neighbours(net);
  let best = null, widths = {};
  for (let n = 0; n < 4; n++) { // the racks grow until all pipes fit on them
    const got = arrange(plant, net, machines, links, widths, (p) => onProgress?.((n + p) / 4));
    const fits = got.need.racks.every((w, i) => w <= got.site.rows[i].rack + 0.05) && (!got.site.main || got.need.main <= got.site.main.x1 - got.site.main.x0 + 0.05);
    if (!best || fits || got.touching.length <= best.touching.length) best = got;
    if (fits) break;
    widths = { racks: got.need.racks.map((w, i) => Math.max(w, got.site.rows[i].rack)), main: Math.max(got.need.main, widths.main || 0) };
  }
  onProgress?.(1);
  return output(net, best);
}

function prepare(plant, net, m) {
  const i = m.item, sheet = plant.sheets.find((s) => s.id === i.sheet), [w, h] = sheet?.size || [1600, 900];
  const size = sizeOf(i.type, (f) => net.read.of(i, f), m.pipes, i.orientation), at = i.at || [w / 2, h / 2];
  return { id: i.id, type: i.type, size, block: `${i.sheet || ''}|${i.area || ''}`, sx: at[0] / w, sy: at[1] / h, ends: m.pipes.length };
}

// Which machines are connected, also past branches.
function neighbours(net) {
  const links = [], reach = (r, seen = new Set()) => { // machines at the ends of a run and of everything that hangs on it
    if (!r || seen.has(r)) return []; seen.add(r);
    return [r.from, r.to].flatMap((E, k) => (E.kind === 'equipment' ? [{ id: E.item, start: k === 0 }] : E.run && E.run !== r ? reach(E.run, seen) : []));
  };
  for (const r of net.runs) {
    const mine = reach(r); const weight = 1 + Math.min(1, (r.dn || 50) / 200);
    for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length && j < i + 6; j++) if (mine[i].id !== mine[j].id) { const [a, b] = mine[i].start || !mine[j].start ? [mine[i], mine[j]] : [mine[j], mine[i]]; links.push({ a: a.id, b: b.id, weight: r.from.kind === 'equipment' && r.to.kind === 'equipment' ? weight : weight * 0.6 }); }
  }
  return links;
}

function arrange(plant, net, machines, links, widths, progress) {
  const site = place(machines, links, widths), M = site.machines, space = new Space(), router = new Router(space, site.rows, site.main);
  for (const m of M.values()) space.add([m.x - m.foot.w / 2, 0, m.z - m.foot.l / 2, m.x + m.foot.w / 2, m.foot.h + 0.1, m.z + m.foot.l / 2], m.id);
  const frames = legs(site); for (const [x, z, h] of frames.posts) space.add([x - 0.16, 0, z - 0.16, x + 0.16, h, z + 0.16], 'rack');

  // Where each run goes on from a machine, to give it a good place there.
  const spot = (E, seen = new Set()) => { if (E.kind === 'equipment') return M.get(E.item); const r = E.run; if (!r || seen.has(r)) return null; seen.add(r); for (const F of [r.from, r.to]) { const m = spot(F, seen); if (m) return m; } return null; };
  const radius = (r) => outer(r.dn) / 2, wants = new Map(), N = new Map();
  for (const r of net.runs) for (const [E, F, end] of [[r.from, r.to, 0], [r.to, r.from, 1]]) if (M.has(E.item) && E.kind === 'equipment') {
    const m = M.get(E.item), other = spot(F, new Set([r])), x = other ? other.x + (other.row !== m.row ? -1e3 : 0) : end ? -1e4 : 1e4;
    if (!wants.has(m.id)) wants.set(m.id, []); wants.get(m.id).push({ key: `${r.id} ${end}`, port: E.port, out: end === 0, r: radius(r), want: x * m.face });
  }
  for (const [id, list] of wants) { const m = M.get(id); for (const [k, q] of nozzles(m.type, m.size, list)) {
    const p = [m.x + m.face * q.p[0], q.p[1], m.z + m.face * q.p[2]], d = [q.d[0], q.d[1], q.d[2] * m.face], rad = list.find((x) => x.key === k).r, s = p.map((v, i) => v + d[i] * (legOf(rad) + 0.1));
    N.set(k, { p, d, m, s }); router.lay([p, s], rad + 0.03, k.slice(0, k.lastIndexOf(' '))); // nobody may block the way out
  } }

  const done = new Map(), seats = new Map(), touching = [], loose = []; // seats: item -> { p, axis } on its run
  const terminal = (r, end) => { // one end of a run: the possible places to start from
    const E = end ? r.to : r.from, q = N.get(`${r.id} ${end}`), rad = radius(r), leg = legOf(rad);
    if (q) { const { s, m } = q; return [{ s, lead: [q.p, s], skip: new Set([m.id, r.id]), own: new Set([r.id]), row: m.row, face: q.d[1] ? m.face : q.d[2], top: !!q.d[1], front: m.z + (m.face * m.foot.l) / 2 }]; }
    const seat = seats.get(E.item);
    if (seat && E.run !== r) return [[0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]].filter((d) => !d[seat.axis]).map((d) => { const l = Math.max(leg, seat.r + rad + 0.2), s = seat.p.map((v, k) => v + d[k] * l); return { s, lead: [seat.p, s], skip: new Set([E.run.id, r.id]), own: new Set([r.id]), row: seat.row, tee: true, up: d[1] }; }).filter((T) => T.s[1] > 0.25);
    return null;
  };
  const ending = (r, end) => { const E = end ? r.to : r.from, item = net.items.get(E.item); return { item, small: (r.dn || 25) <= 40 || r.on.some((o) => /relief|rupture/.test(net.items.get(o.item)?.type)) || !/^connector-(sheet|supply|delivery)$/.test(item?.type) && !item?.label && !(r.dn > 80) }; };
  const open = (r, end, other) => { const row = other?.row ?? 0, left = -2.5; return { edge: end ? site.rows[row].x1 + 2.5 : left, row, lead: [], skip: router.none, own: router.none }; }; // an open end stops before the main rack, whose pipes climb there

  const lay = (r) => {
    const rad = radius(r), As = terminal(r, 0), Bs = terminal(r, 1); let way = null;
    if (As && Bs) {
      for (const A of As) for (const B of Bs) if (A.row === B.row) { const d = router.direct(A, B, rad, A.tee || B.tee ? 9 : 16); if (d && (!way || d.cost < way.cost)) way = { ...d, clean: true }; }
      if (!way) way = over(As, Bs, rad);
    } else if (As || Bs) {
      const end = As ? 1 : 0, Ts = As || Bs, e = ending(r, end);
      way = e.small && stub(Ts, rad, r) || over(Ts, [open(r, end, Ts[0])], rad);
      if (end === 0) way = { ...way, points: way.points.slice().reverse() };
    } else { const A = open(r, 0, null), B = open(r, 1, null); way = router.along(A, B, rad, site.rows[0]); }
    router.book(way); router.lay(way.points, rad, r.id); if (!way.clean) touching.push(r.id);
    done.set(r.id, way.points); seat(r, way.points, rad);
  };
  const over = (As, Bs, rad) => { // over the rack. A branch tries every side, up and down first
    let first = null;
    for (const A of As) for (const B of Bs) { const way = router.rack(A, B, rad); if (way.clean) return way; first ??= way; }
    return first;
  };
  const stub = (Ts, rad, r) => { // a vent or a drain ends beside its machine
    const relief = r.on.some((o) => /relief|rupture/.test(net.items.get(o.item)?.type)), more = r.on.length * 0.45;
    for (const T of Ts) for (const [d, l] of [[1, (relief ? 1.6 : 0.6) + more], [-1, 0.5 + more], [1, 0.3 + more]]) { const p = tidy([...T.lead, [T.s[0], T.s[1] + d * l, T.s[2]]]); if (p.at(-1)[1] > 0.1 && p.length === (T.lead[0][0] === T.s[0] && T.lead[0][2] === T.s[2] ? 2 : 3) && router.free(p, rad, T, { skip: T.lead.length === p.length ? T.skip : T.own })) return { points: p, clean: true }; }
    return null;
  };
  // Valves and branches find their places along a run: in their order, off the bends, branches close to where they lead.
  const seat = (r, pts, rad) => {
    if (!r.on.length) return;
    const total = length(pts), along = [], half = Math.max(0.28, rad * 2.2); let s = 0;
    for (let i = 1; i < pts.length; i++) { const l = dist(pts[i - 1], pts[i]); if (l > half * 2.2) along.push([s + half + rad, s + l - half - rad, i]); s += l; }
    if (!along.length) along.push([0, total, 1]);
    const want = (o) => {
      const branch = net.runs.find((b) => b !== r && ((b.from.item === o.item && b.from.run === r) || (b.to.item === o.item && b.to.run === r))), F = branch && (branch.from.item === o.item ? branch.to : branch.from), m = F && spot(F, new Set([r, branch]));
      if (!m) return (total * o.after) / r.parts.length;
      let at = 0, least = Infinity; const goal = [m.x, 3.5, m.z];
      for (const [a, b, i] of along) { const [u, v] = [pts[i - 1], pts[i]], k = [0, 1, 2].find((x) => Math.abs(u[x] - v[x]) > 1e-4) ?? 0, from = a - before(pts, i - 1), to = b - before(pts, i - 1), dir = Math.sign(v[k] - u[k]), t = Math.min(to, Math.max(from, (goal[k] - u[k]) * dir)), p = u.slice(); p[k] += dir * t; const c = Math.abs(p[0] - goal[0]) * 2 + Math.abs(p[2] - goal[2]) + Math.abs(p[1] - goal[1]) * 0.3 + (p[1] > MAIN[0] - 0.5 ? 40 : 0); if (c < least) { least = c; at = a + (t - from); } }
      return at;
    };
    const n = r.on.length, gap = Math.min(half * 2 + 0.1, total / (n + 1)), fit = (v) => { let best = v, d = Infinity; for (const [a, b] of along) { const c = Math.min(b, Math.max(a, v)); if (Math.abs(c - v) < d) { d = Math.abs(c - v); best = c; } } return best; };
    const at = r.on.map((o) => fit(want(o)));
    for (let i = 1; i < n; i++) if (at[i] < at[i - 1] + gap) { at[i] = at[i - 1] + gap; const seg = along.find(([a, b]) => at[i] <= b); if (seg) at[i] = Math.max(at[i], seg[0]); }
    if (at[n - 1] > total - gap * 0.5) { at[n - 1] = along.at(-1)[1]; for (let i = n - 2; i >= 0; i--) if (at[i] > at[i + 1] - gap) { at[i] = at[i + 1] - gap; const seg = along.findLast(([a]) => at[i] >= a); if (seg) at[i] = Math.min(at[i], seg[1]); } }
    if (at[0] < 0 || at.some((v, i) => i && v <= at[i - 1])) for (let i = 0; i < n; i++) at[i] = (total * (i + 1)) / (n + 1);
    r.on.forEach((o, i) => { const { p, axis, dir } = point(pts, at[i]); const row = site.rows.reduce((b, x) => (Math.abs(x.z - p[2]) < Math.abs(b.z - p[2]) ? x : b)).i; seats.set(o.item, { p, axis, dir, r: rad, row, s: at[i] }); });
  };

  // Short and thick pipes first. A branch waits until the pipe it hangs on is there.
  const start = (r) => { const a = spot(r.from), b = spot(r.to), tee = [r.from, r.to].some((E) => E.kind !== 'equipment' && E.run); return (tee ? 500 : 0) + (a && b ? (a.row === b.row ? Math.abs(a.x - b.x) + (a.side === b.side ? 0 : 12) : 200) : 300) - (r.dn || 50) / 20; };
  let queue = net.runs.map((r) => ({ r, c: start(r) })).sort((a, b) => a.c - b.c || (a.r.id < b.r.id ? -1 : 1)).map((q) => q.r);
  while (queue.length) {
    const wait = queue.filter((r) => [r.from, r.to].some((E) => E.run && E.run !== r && !done.has(E.run.id))), ready = queue.filter((r) => !wait.includes(r));
    if (!ready.length) { loose.push(wait[0].id); ready.push(wait.shift()); } // pipes that only hang on each other
    for (const r of ready) lay(r);
    queue = wait; progress(done.size / net.runs.length);
  }
  return { site, frames, done, seats, touching, loose, need: router.widths(), tracks: router.tracks, mainTracks: router.mainTracks };
}
const before = (pts, n) => length(pts.slice(0, n + 1));
function point(pts, s) { // the place s metres along a path, and which way it runs there
  for (let i = 1; i < pts.length; i++) { const l = dist(pts[i - 1], pts[i]); if (s <= l || i === pts.length - 1) { const f = l ? Math.min(1, s / l) : 0, u = pts[i - 1], v = pts[i], axis = [0, 1, 2].reduce((b, k) => (Math.abs(v[k] - u[k]) > Math.abs(v[b] - u[b]) ? k : b), 0); return { p: u.map((x, k) => x + (v[k] - x) * f), axis, dir: Math.sign(v[axis] - u[axis]) || 1 }; } s -= l; }
  return { p: pts[0], axis: 0, dir: 1 };
}
function cut(pts, a, b) { // the piece between two places
  const out = [point(pts, a).p]; let s = 0;
  for (let i = 1; i < pts.length; i++) { s += dist(pts[i - 1], pts[i]); if (s > a + 1e-3 && s < b - 1e-3) out.push(pts[i]); }
  out.push(point(pts, b).p); return out;
}

// The steel of the racks: frames in even steps, as wide as the rack.
function legs(site) {
  const posts = [], frames = [];
  for (const r of site.rows) { const n = Math.max(1, Math.round(r.x1 / LEG)), top = 7; for (let i = 0; i <= n; i++) { const x = 0.4 + ((r.x1 - 0.8) * i) / n; frames.push({ row: r.i, x, z: r.z, w: r.rack, h: top }); for (const s of [-1, 1]) posts.push([x, r.z + (s * r.rack) / 2, top]); } }
  return { posts, frames };
}

function output(net, got) {
  const { site, done, seats, frames } = got, items = {}, pipes = {}, lo = [Infinity, 0, Infinity], hi = [-Infinity, 0, -Infinity];
  const grow = (x, y, z) => { [x, y, z].forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }); };
  for (const m of site.machines.values()) {
    items[m.id] = { at: [r3(m.x), 0, r3(m.z)], turn: m.face > 0 ? 0 : 180, size: m.size, text: sizeText(m.size), foot: m.foot, assumed: m.size.assumed };
    grow(m.x - m.foot.w / 2, 0, m.z - m.foot.l / 2); grow(m.x + m.foot.w / 2, m.foot.h, m.z + m.foot.l / 2);
  }
  for (const [id, s] of seats) items[id] = { at: s.p.map(r3), axis: s.axis, dir: s.dir, radius: r3(s.r) };
  for (const r of net.runs) {
    const pts = done.get(r.id), total = length(pts), stops = [0, ...r.on.map((o) => seats.get(o.item)?.s ?? 0), total];
    for (const p of pts) grow(...p);
    // two connectors that are one pipe sit at the same place, so several stops can lie between two pieces
    let k = 0; const at = [0]; r.parts.forEach((_, i) => { while (k < r.on.length && r.on[k].after <= i + 1) k++; at.push(i === r.parts.length - 1 ? total : stops[k]); });
    r.parts.forEach(({ pipe, back }, i) => { const path = cut(pts, at[i], Math.max(at[i], at[i + 1])).map((p) => p.map(r3)); pipes[pipe.id] = { path: back ? path.reverse() : path, radius: r3(outer(net.size.get(pipe.id).dn ?? r.dn) / 2), assumed: net.size.get(pipe.id).known ? [] : ['dn'], run: r.id }; });
    for (const [E, p] of [[r.from, pts[0]], [r.to, pts.at(-1)]]) if (E.kind !== 'equipment' && !items[E.item]) items[E.item] = { at: p.map(r3), end: true, radius: r3(outer(r.dn) / 2) };
  }
  const names = new Map(); for (const m of site.machines.values()) names.set(m.block, m.id);
  return {
    items, pipes, racks: { rows: site.rows.map((r) => ({ x0: 0, x1: r3(r.x1), z: r3(r.z), width: r3(r.rack) })), main: site.main && { x0: site.main.x0, x1: site.main.x1, z0: r3(site.rows[0].z), z1: r3(site.rows.at(-1).z) }, frames: frames.frames },
    zones: site.zones.map((z) => ({ sheet: z.block.split('|')[0], area: z.block.split('|').slice(1).join('|'), x0: r3(z.x0), x1: r3(z.x1), z0: r3(z.z0), z1: r3(z.z1) })),
    bounds: { min: lo.map(r3), max: hi.map(r3) },
    report: { touching: got.touching, loose: got.loose, machines: site.machines.size, estimated: [...site.machines.values()].filter((m) => m.size.assumed.length).length, pipes: net.pipes?.length ?? Object.keys(pipes).length, guessed: Object.values(pipes).filter((p) => p.assumed.length).length },
  };
}
const empty = () => ({ items: {}, pipes: {}, racks: { rows: [], main: null, frames: [] }, zones: [], bounds: { min: [0, 0, 0], max: [10, 5, 10] }, report: { touching: [], loose: [], machines: 0, estimated: 0, pipes: 0, guessed: 0 } });
