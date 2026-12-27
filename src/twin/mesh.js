// From places and routes to the triangles of the whole plant. Runs in a worker.
//
// Machines are sorted into squares of ground, each square is one part to draw: what is
// not in view costs nothing. Railings, ladders and bolts are parts of their own and
// are only drawn close by.
import { Kit, Mesh, ROLES } from './kit.js';
import { buildMachine, buildFitting } from './models.js';
import { TIERS, MAIN } from './place.js';
import { kindOf } from './network.js';

const SQUARE = 48, AROUND = 8, BEND = 3; // metres, sides of a pipe, steps of a bend
const step = (a, b) => [0, 1, 2].map((k) => b[k] - a[k]), len = (v) => Math.hypot(...v);

// Where the sheets lie on the ground while the plant is folded flat: side by side, as big as the plant.
export function sheetPlaces(plant, bounds) {
  const list = plant.sheets.length ? plant.sheets : [{ id: undefined, size: [1600, 900] }], [x0, , z0] = bounds.min, [x1, , z1] = bounds.max, side = Math.sqrt(Math.max(12, x1 - x0) * Math.max(8, z1 - z0)), W = side * 1.25, D = side / 1.25, aspect = Math.max(...list.map((s) => s.size[0])) / Math.max(...list.map((s) => s.size[1])); // about the shape of a screen
  let cols = 1, best = 0;
  for (let c = 1; c <= list.length; c++) { const w = Math.min(W / c, (D / Math.ceil(list.length / c)) * aspect); if (w > best * 1.02) { best = w; cols = c; } }
  const w = best * 1.04, h = w / aspect, rows = Math.ceil(list.length / cols), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  return Object.fromEntries(list.map((s, i) => { const k = Math.min(w / s.size[0], h / s.size[1]) * 0.98; return [s.id, { x: cx + ((i % cols) - cols / 2) * w + (w - s.size[0] * k) / 2, z: cz + (Math.floor(i / cols) - rows / 2) * h + (h - s.size[1] * k) / 2, k, w: s.size[0] * k, h: s.size[1] * k }]; }));
}

export function mesh(plant, places) {
  const sheets = sheetPlaces(plant, places.bounds), any = Object.values(sheets)[0], flat = (sheet, p) => { const s = sheets[sheet] || any; return [s.x + p[0] * s.k, s.z + p[1] * s.k]; };
  const elements = [null], squares = new Map(), square = (x, z) => { const k = `${Math.floor(x / SQUARE)} ${Math.floor(z / SQUARE)}`; if (!squares.has(k)) { const big = new Mesh(), small = new Mesh(); squares.set(k, { big, small, kit: new Kit(big, small) }); } return squares.get(k).kit; };
  const items = new Map(plant.items.map((i) => [i.id, i]));

  for (const [id, L] of Object.entries(places.items)) if (L.size) {
    const i = items.get(id), k = square(L.at[0], L.at[2]), face = L.turn ? -1 : 1, s = sheets[i.sheet] || any;
    k.at(elements.length, L.at[0], L.at[2], face); buildMachine(k, i.type, L.size);
    const { w, l, h } = L.foot, to = i.at ? flat(i.sheet, i.at) : [L.at[0], L.at[2]];
    elements.push({ id, kind: 'machine', at: [L.at[0], L.at[2]], to, shrink: Math.min(1, ((i.box?.[2] || 60) * s.k) / Math.max(w, l)), box: [L.at[0] - w / 2, 0, L.at[2] - l / 2, L.at[0] + w / 2, h, L.at[2] + l / 2], guess: L.assumed.length ? 1 : 0, sheet: i.sheet });
  }
  for (const [id, L] of Object.entries(places.items)) if (!L.size) {
    const i = items.get(id), kind = i && kindOf(i); if (!kind || !(kind === 'valve' || kind === 'fitting')) continue;
    const r = Math.max(L.radius, 0.02), R = r * 3.2 + 0.1, [x, y, z] = L.at, k = square(x, z), to = i.at ? flat(i.sheet, i.at) : [x, z];
    k.at(elements.length, 0, 0, 1); buildFitting(k, { ...i, kind }, L.axis ?? 1, L.at, r);
    elements.push({ id, kind, at: [x, z], to, shrink: 1, box: [x - R, y - R, z - R, x + R, y + R * 1.6, z + R], guess: 0, sheet: i.sheet });
  }
  const steel = structure(places.racks, elements.length); elements.push({ id: null, kind: 'steel', at: [0, 0], to: [0, 0], shrink: 1, box: null, guess: 0 });
  const pipes = tubes(plant, places, elements, flat);

  // flanges where a pipe meets a machine
  for (const p of plant.pipes) for (const [E, first] of [[p.from, true], [p.to, false]]) {
    const L = places.pipes[p.id], m = places.items[E.item]; if (!L || !m?.size || L.path.length < 2) continue;
    const a = first ? L.path[0] : L.path.at(-1), b = first ? L.path[1] : L.path.at(-2), d = step(a, b), axis = d.reduce((q, v, k) => (Math.abs(v) > Math.abs(d[q]) ? k : q), 0), q = a.map((v, k) => v + (k === axis ? Math.sign(d[k]) * Math.min(0.22, Math.abs(d[k]) * 0.5) : 0));
    const k = square(m.at[0], m.at[2]); k.at(elements.findIndex((e) => e?.id === E.item), 0, 0, 1); k.fine(() => k.flange('xyz'[axis], ...q, L.radius));
  }
  const parts = [...squares.values()].flatMap(({ big, small }) => [{ ...big.done(), small: false }, { ...small.done(), small: true }]).filter((p) => p.index.length); if (steel.index.length) parts.push({ ...steel, small: false });
  return { elements, parts, pipes, sheets };
}
export const buffers = (m) => [...m.parts, m.pipes].flatMap((p) => Object.values(p).filter((v) => ArrayBuffer.isView(v)).map((v) => v.buffer)); // to hand them over without a copy

function structure(racks, id) {
  const m = new Mesh(), k = new Kit(m).at(id, 0, 0, 1), beam = 0.2;
  for (const f of racks.frames) {
    for (const s of [-1, 1]) { k.box('steel', f.x, f.h / 2, f.z + (s * f.w) / 2, beam, f.h, beam); k.box('base', f.x, 0.1, f.z + (s * f.w) / 2, 0.6, 0.2, 0.6); }
    for (const y of TIERS) k.box('steel', f.x, y - 0.32, f.z, beam * 0.8, beam, f.w);
  }
  for (const r of racks.rows) if (racks.frames.length) for (const s of [-1, 1]) for (const y of TIERS) k.box('steel', (r.x0 + r.x1) / 2, y - 0.5, r.z + (s * r.width) / 2, r.x1 - r.x0 - 0.8, 0.16, 0.12);
  if (racks.main) {
    const { x0, x1, z0, z1 } = racks.main, n = Math.max(1, Math.round((z1 - z0) / 6)), w = x1 - x0, x = (x0 + x1) / 2, h = MAIN[1] + 0.3;
    for (let i = 0; i <= n; i++) { const z = z0 - 1.5 + ((z1 - z0 + 3) * i) / n; for (const s of [-1, 1]) { k.box('steel', x + (s * w) / 2, h / 2, z, beam, h, beam); k.box('base', x + (s * w) / 2, 0.1, z, 0.6, 0.2, 0.6); } for (const y of MAIN) k.box('steel', x, y - 0.32, z, w, beam, beam * 0.8); }
    for (const s of [-1, 1]) for (const y of MAIN) k.box('steel', x + (s * w) / 2, y - 0.5, (z0 + z1) / 2, 0.12, 0.16, z1 - z0 + 3);
  }
  return m.done();
}

// Pipes are drawn from their middle line: the graphics card adds the thickness. So a
// pipe is to scale close by, and never thinner than a line from far away.
function tubes(plant, places, elements, flat) {
  const pos = [], nor = [], info = [], id = [], more = [], sheet = [], index = []; let n = 0;
  const outside = (E) => /^connector-(supply|waste)$/.test(plant.items.find((i) => i.id === E)?.type || ''), runs = new Map();
  for (const p of plant.pipes) { const L = places.pipes[p.id]; if (L) { if (!runs.has(L.run)) runs.set(L.run, false); if (outside(p.from.item) || outside(p.to.item)) runs.set(L.run, true); } }
  for (const p of plant.pipes) {
    const L = places.pipes[p.id]; if (!L || L.path.length < 2) continue;
    const e = elements.length, side = runs.get(L.run), rings = bend(L.path, L.radius), total = rings.at(-1).s || 1e-3, way = (p.path?.length > 1 ? p.path : [[0, 0], [1, 1]]).map((q) => flat(p.sheet, q)), on = along(way);
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const q of L.path) q.forEach((v, k) => { lo[k] = Math.min(lo[k], v - L.radius); hi[k] = Math.max(hi[k], v + L.radius); });
    for (const t of on.stops) if (t > 0.01 && t < 0.99) { const i = rings.findIndex((r) => r.s > t * total); if (i > 0 && Math.abs(rings[i].s - t * total) > 1e-3 && Math.abs(rings[i - 1].s - t * total) > 1e-3) { const a = rings[i - 1], b = rings[i], f = (t * total - a.s) / (b.s - a.s); rings.splice(i, 0, { p: a.p.map((v, k) => v + (b.p[k] - v) * f), u: a.u, v: a.v, s: t * total }); } } // a corner on the sheet needs one in space
    elements.push({ id: p.id, kind: 'pipe', at: [(lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2], to: [0, 0], shrink: 1, box: [...lo, ...hi], len: total, guess: L.assumed.length ? 1 : 0, sheet: p.sheet, side, path: L.path, radius: L.radius });
    rings.forEach((r, i) => {
      const [fx, fz] = on.at(r.s / total);
      for (let k = 0; k < AROUND; k++) { const a = (k / AROUND) * 6.283185, c = Math.cos(a), s = Math.sin(a); pos.push(...r.p); nor.push(...[0, 1, 2].map((q) => (r.u[q] * c + r.v[q] * s) * 127), 0); info.push(ROLES.indexOf(side ? 'aux' : 'main'), 255 * (0.5 + 0.5 * Math.min(1, r.p[1] / 2)), 0, 0); id.push(e); more.push(L.radius, r.s); sheet.push(fx, fz); }
      if (i) for (let k = 0; k < AROUND; k++) { const a = n + (i - 1) * AROUND + k, b = n + (i - 1) * AROUND + ((k + 1) % AROUND), c = a + AROUND, d = b + AROUND; index.push(a, b, d, a, d, c); }
    });
    n += rings.length * AROUND;
  }
  return { position: new Float32Array(pos), normal: new Int8Array(nor), info: new Uint8Array(info), id: new Float32Array(id), more: new Float32Array(more), sheet: new Float32Array(sheet), index: n > 65535 ? new Uint32Array(index) : new Uint16Array(index) };
}
function along(way) { const s = [0]; for (let i = 1; i < way.length; i++) s.push(s[i - 1] + Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1])); const L = s.at(-1) || 1; return { stops: s.map((v) => v / L), at: (t) => { const q = t * L; let i = s.findIndex((v) => v >= q - 1e-9); if (i < 1) i = 1; const f = (q - s[i - 1]) / (s[i] - s[i - 1] || 1); return [0, 1].map((k) => way[i - 1][k] + (way[i][k] - way[i - 1][k]) * f); } }; }

// Rings around the pipe, with round bends. Every ring keeps the turn of the one before it.
function bend(path, r) {
  const pts = [{ p: path[0] }];
  for (let i = 1; i < path.length - 1; i++) {
    const a = step(path[i], path[i - 1]), b = step(path[i], path[i + 1]), la = len(a), lb = len(b), k = Math.min(r * 3, la / 2, lb / 2); if (la < 1e-4 || lb < 1e-4) continue;
    const A = a.map((v) => v / la), B = b.map((v) => v / lb), p0 = path[i].map((v, q) => v + A[q] * k), p1 = path[i].map((v, q) => v + B[q] * k);
    for (let j = 0; j <= BEND; j++) { const t = j / BEND, w = [(1 - t) ** 2, 2 * t * (1 - t), t * t]; pts.push({ p: [0, 1, 2].map((q) => p0[q] * w[0] + path[i][q] * w[1] + p1[q] * w[2]) }); }
  }
  pts.push({ p: path.at(-1) });
  const clean = pts.filter((q, i) => !i || len(step(pts[i - 1].p, q.p)) > 1e-5); if (clean.length < 2) clean.push({ p: clean[0].p.map((v, k) => v + (k ? 0 : 1e-3)) });
  let s = 0, u = null;
  return clean.map((q, i) => {
    const a = clean[Math.max(0, i - 1)].p, b = clean[Math.min(clean.length - 1, i + 1)].p, d = step(a, b), l = len(d), t = d.map((v) => v / l);
    if (i) s += len(step(clean[i - 1].p, q.p));
    const from = u || (Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]), dot = from[0] * t[0] + from[1] * t[1] + from[2] * t[2], w = from.map((v, k) => v - t[k] * dot), lw = len(w) || 1; u = w.map((v) => v / lw);
    return { p: q.p, u, v: [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]], s };
  });
}
