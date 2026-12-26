// Finds the symbols of a drawing in its loose strokes. CAD programs rarely write a
// valve as one shape, they write six lines. So: strokes that close a loop are an
// outline, short slanted or round strokes that touch each other are a small symbol,
// and what is left over are the lines between them.
import { Grid, area, boxOf, centre, corners, dist, dot, flat, gapOf, grow, has, holds, inside, join, lengthOf, median, meets, mid, nearest, segments, sizeOf, square, tall, unit, upright, wide } from './geometry.js';

const near = (a, b, part) => Math.abs(a - b) <= part * Math.max(Math.abs(a), Math.abs(b));
const alike = (a, b) => a.ink === b.ink && near(a.w, b.w, 0.15);
const make = (q, pts, more) => { const b = boxOf(pts); return { ...q, pts, b, size: sizeOf(b), ...more }; };
export const FUNCTION = /^(?:PD|TD|FF|FQ|[AFLPQTSZHUYWGMXV])[ICRTASVEGHLYOQZ]{1,5}[+-]{0,2}$/;

// --- filled areas -----------------------------------------------------------------------
// CAD programs fill an area with many small triangles and then draw its rim once more.
// Both become one filled shape, so that a dot is a dot and an arrowhead a triangle.
export function solid(shapes) {
  const key = (p) => `${Math.round(p[0] * 20)},${Math.round(p[1] * 20)}`, tri = shapes.filter((q) => q.closed && !q.curved && q.pts.length <= 4 && q.w < 0.3 && ['dark', 'vivid'].includes(q.fill));
  const up = tri.map((_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, edges = new Map();
  tri.forEach((q, i) => { const k = q.pts.map(key); for (let a = 0; a < k.length; a++) for (let b = 0; b < a; b++) { if (k[a] === k[b]) continue; const e = [k[a], k[b]].sort().join(' '); if (edges.has(e)) up[root(i)] = root(edges.get(e)); else edges.set(e, i); } });
  const groups = new Map(); tri.forEach((q, i) => { const r = root(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(q); });
  const gone = new Set(), more = [], rims = new Grid(20); for (const q of shapes) if (!gone.has(q) && q.stroke && q.w >= 0.3 && q.pts.length > 2) rims.add(boxOf(q.pts), q);
  for (const g of groups.values()) {
    const pts = hull(g.flatMap((q) => q.pts)), b = boxOf(pts), rim = [...rims.near(b)].find((q) => !gone.has(q) && !g.includes(q) && boxOf(q.pts).every((v, i) => Math.abs(v - b[i]) < 0.6));
    if (g.length < 2 && !rim) continue; for (const q of g) gone.add(q); // one triangle with its rim drawn once more is one triangle too
    if (rim) { rim.fill = g[0].fill; rim.closed = true; } else more.push({ ...g[0], pts, curved: pts.length > 8 });
  }
  return [...shapes.filter((q) => !gone.has(q)), ...more];
}
function hull(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (l) => { const out = []; for (const q of l) { while (out.length > 1 && turn(out.at(-2), out.at(-1), q) <= 1e-9) out.pop(); out.push(q); } out.pop(); return out; };
  return [...half(p), ...half(p.slice().reverse())];
}

// --- strokes --------------------------------------------------------------------------
export function strokes(shapes, T) {
  const out = [], seen = new Set();
  for (const q of shapes) {
    const pts = q.pts.filter((p, i) => !i || dist(p, q.pts[i - 1]) > 1e-4 * T), b = boxOf(pts); if (pts.length < 2 || sizeOf(b) < 0.02 * T) continue;
    const ends = [pts[0], pts.at(-1)].map((p) => p.map((v) => Math.round((v / T) * 50)).join()).sort(), key = `${ends} ${Math.round((lengthOf(pts) / T) * 50)} ${q.closed}`; if (seen.has(key)) continue; seen.add(key); // drawn twice
    const closed = q.closed || (pts.length > 3 && dist(pts[0], pts.at(-1)) < 0.03 * T); if (closed && dist(pts[0], pts.at(-1)) < 0.03 * T) pts.pop();
    out.push({ ...q, pts, b, size: sizeOf(b), closed: closed && pts.length > 2, curved: q.curved || bent(pts, closed) });
  }
  return out;
}
// Round shapes are often written as many short pieces that all turn a little the same way.
function bent(pts, closed) {
  const p = closed ? [...pts, ...pts.slice(0, 3)] : pts; let run = 0, before = 0;
  for (let i = 1; i + 1 < p.length; i++) { const u = unit(p[i - 1], p[i]), v = unit(p[i], p[i + 1]), turn = Math.atan2(u[0] * v[1] - u[1] * v[0], dot(u, v)), soft = Math.abs(turn) > 0.02 && Math.abs(turn) < 0.8; run = soft ? (Math.sign(turn) === before ? run + 1 : 1) : 0; before = soft ? Math.sign(turn) : 0; if (run >= 3) return true; }
  return false;
}

// The same with every piece as a stroke of its own.
export function smooth(list, T) {
  const spots = new Map(), key = (p) => p.map((v) => Math.round((v / T) * 25)).join(), short = list.filter((q) => !q.closed && !q.dash && q.pts.length === 2 && q.size < 4 * T);
  for (const q of short) for (const p of q.pts) { const k = key(p); if (!spots.has(k)) spots.set(k, []); spots.get(k).push(q); }
  const next = (q, p) => { const l = (spots.get(key(p)) ?? []).filter((o) => o !== q); if (l.length !== 1 || !alike(l[0], q)) return null; const o = l[0], far = key(o.pts[0]) === key(p) ? o.pts[1] : o.pts[0], from = key(q.pts[0]) === key(p) ? q.pts[1] : q.pts[0], u = unit(from, p), v = unit(p, far), turn = Math.atan2(u[0] * v[1] - u[1] * v[0], dot(u, v)), a = dist(from, p), b = dist(p, far); return Math.abs(turn) > 0.015 && Math.abs(turn) < 0.75 && Math.min(a, b) > 0.35 * Math.max(a, b) ? { o, p: far, turn } : null; };
  const used = new Set(), out = [];
  for (const q of short) {
    if (used.has(q)) continue; const pts = q.pts.slice(), mine = [q], walk = (add, sign) => { let from = q, p = add === 'push' ? pts.at(-1) : pts[0]; for (;;) { const n = next(from, p); if (!n || used.has(n.o) || mine.includes(n.o) || (sign.v && Math.sign(n.turn) !== sign.v)) break; sign.v ??= Math.sign(n.turn); mine.push(n.o); pts[add](n.p); from = n.o; p = n.p; } };
    const s = {}; walk('push', s); walk('unshift', { v: s.v ? -s.v : undefined }); if (mine.length < 4) continue;
    for (const o of mine) used.add(o); const closed = dist(pts[0], pts.at(-1)) < 0.05 * T; if (closed) pts.pop(); out.push(make(q, pts, { curved: true, closed }));
  }
  return [...list.filter((q) => !used.has(q)), ...out];
}

// Many programs write a dashed line as single dashes.
export function dashes(list, T) {
  const rows = new Map(), used = new Set(), out = [], tips = new Map(), spot = (p) => p.map((v) => Math.round((v / T) * 12)).join();
  for (const q of list) if (!q.closed) for (const p of [q.pts[0], q.pts.at(-1)]) tips.set(spot(p), (tips.get(spot(p)) ?? 0) + 1);
  for (const q of list) {
    if (!q.closed && [q.pts[0], q.pts.at(-1)].every((p) => tips.get(spot(p)) > 1)) continue; // the side of something, not a dash
    if (q.closed || q.dash || q.pts.length !== 2 || q.size > 6 * T || !square(q.pts)) continue; const across = flat(q.pts), at = across ? q.b[1] : q.b[0], key = `${q.ink} ${q.w.toFixed(2)} ${across} ${Math.round((at / T) * 12)}`;
    if (!rows.has(key)) rows.set(key, []); rows.get(key).push({ q, across, at, from: across ? q.b[0] : q.b[1], to: across ? q.b[2] : q.b[3] });
  }
  const slant = new Grid(3 * T); for (const q of list) if (q.pts.length > 2 || !square(q.pts)) slant.add(q.b, q);
  const filled = (a, b) => { const [m, h] = a.across ? [[(a.to + b.from) / 2, a.at], [(b.from - a.to) / 2, 0.2 * T]] : [[a.at, (a.to + b.from) / 2], [0.2 * T, (b.from - a.to) / 2]]; return slant.near([m[0] - h[0], m[1] - h[1], m[0] + h[0], m[1] + h[1]]).size > 0; }; // a valve between two pieces of pipe
  for (const row of rows.values()) {
    if (row.length < 3) continue; row.sort((a, b) => a.from - b.from); let run = [row[0]];
    const flush = () => { const gaps = run.slice(1).map((d, i) => d.from - run[i].to), g = gaps.length ? median(gaps) : 0; if (run.length > 3 && gaps.filter((x) => Math.abs(x - g) < 0.25 * g).length > 0.7 * gaps.length) { for (const d of run) used.add(d.q); const { across, at, q } = run[0], a = run[0].from, b = run.at(-1).to; out.push(make(q, across ? [[a, at], [b, at]] : [[at, a], [at, b]], { dash: true, made: true })); } };
    for (const d of row.slice(1)) { const g = d.from - run.at(-1).to; if (g > 0.03 * T && g < 1.6 * T && !filled(run.at(-1), d)) run.push(d); else { flush(); run = [d]; } } flush();
  }
  return [...list.filter((q) => !used.has(q)), ...out];
}

// --- outlines ---------------------------------------------------------------------------
// Closed shapes, and loops of open strokes that meet at their ends.
export function outlines(list, T) {
  const out = list.filter((q) => q.closed).map((q) => ({ ...q, of: [q], poly: q.pts })), open = list.filter((q) => !q.closed && !q.dash), e = 0.09 * T, spots = new Map(), nodes = [];
  const node = (p) => { const [i, j] = p.map((v) => Math.floor(v / e)); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const n of spots.get(`${i + a},${j + b}`) ?? []) if (dist(n.p, p) < e) return n; const n = { p, at: [] }; nodes.push(n); const k = `${i},${j}`; if (!spots.has(k)) spots.set(k, []); spots.get(k).push(n); return n; };
  for (const q of open) { q.n = [node(q.pts[0]), node(q.pts.at(-1))]; for (const n of q.n) n.at.push(q); }
  const slanted = (q) => q.curved || segments(q.pts).some((s) => !square(s)), seen = new Set();
  for (const q of open) {
    if (q.n[0] === q.n[1] || q.size > 90 * T) continue; const soft = slanted(q), most = soft ? 9 : 5;
    const back = new Map([[q.n[0], null]]); let ring = [q.n[0]], found = false; // the shortest way back to where the stroke began
    for (let step = 0; step < most && ring.length && !found; step++) { const next = []; for (const n of ring) for (const o of n.at) { if (o === q || !alike(o, q) || o.size > 90 * T) continue; const m = o.n[0] === n ? o.n[1] : o.n[0]; if (back.has(m)) continue; back.set(m, { n, o }); if (m === q.n[1]) { found = true; break; } next.push(m); } ring = next; }
    if (!found) continue;
    const of = [q], poly = q.pts.slice(); for (let n = q.n[1]; back.get(n); ) { const { n: before, o } = back.get(n), pts = o.n[0] === n ? o.pts : o.pts.slice().reverse(); poly.push(...pts.slice(1)); of.push(o); n = before; } poly.pop();
    const key = of.map((o) => list.indexOf(o)).sort((a, b) => a - b).join(); if (seen.has(key)) continue; seen.add(key);
    const b = boxOf(poly), turns = corners(poly).length, round = of.filter((o) => o.curved).reduce((s, o) => s + lengthOf(o.pts), 0), slant = of.some(slanted), all = lengthOf([...poly, poly[0]]);
    if (!slant && !(turns === 4 && Math.min(wide(b), tall(b)) > 0.25 * T)) continue; // a loop of pipes has more corners than a box
    if (slant && round < 0.07 * all && turns > 9) continue;
    out.push({ ...q, closed: true, pts: poly, poly, of, b, size: sizeOf(b), curved: round > 0 });
  }
  for (const q of open) delete q.n;
  for (const c of out) { const w = wide(c.b), h = tall(c.b); c.area = area(c.poly); c.corners = c.curved ? [] : corners(c.poly); c.round = c.curved && near(w, h, 0.12) && Math.abs(c.area / (w * h) - Math.PI / 4) < 0.06; c.dark = c.closed && ['dark', 'vivid'].includes(c.fill); }
  return out;
}

// A block arrow or a pointed box: the way to another sheet. -> direction it points to, or null
export function pointer(c) {
  if (c.curved || c.corners.length < 5 || c.corners.length > 8) return null; const [x, y] = centre(c.b), w = wide(c.b), h = tall(c.b), e = 0.06 * c.size, hits = [];
  for (const [dir, k, v, across, m, span] of [[[1, 0], 0, c.b[2], 1, y, h], [[-1, 0], 0, c.b[0], 1, y, h], [[0, 1], 1, c.b[3], 0, x, w], [[0, -1], 1, c.b[1], 0, x, w]]) { const on = c.corners.filter((p) => Math.abs(p[k] - v) < e); if (on.length === 1 && Math.abs(on[0][across] - m) < 0.08 * span) hits.push(dir); }
  const real = hits.filter((d) => !hits.some((o) => o[0] === -d[0] && o[1] === -d[1])); return real.length === 1 ? real[0] : null; // the head of a block arrow also has a tip on both of its sides
}

// --- hatching: insulation along a pipe or on a wall ----------------------------------------
export function hatching(list, T) {
  const slant = list.filter((q) => !q.closed && !q.curved && q.pts.length === 2 && !square(q.pts) && q.size < 4 * T).map((q) => ({ q, c: centre(q.b), v: unit(...(q.pts[0][0] < q.pts[1][0] ? q.pts : [q.pts[1], q.pts[0]])) })), grid = new Grid(3 * T), used = new Set(), marks = [];
  for (const s of slant) grid.add(s.q.b, s);
  for (const s of slant) {
    if (used.has(s)) continue; const run = [s]; used.add(s);
    for (const a of run) for (const o of grid.near(grow(a.q.b, 1.3 * T))) if (!used.has(o) && alike(o.q, a.q) && Math.abs(dot(o.v, a.v)) > 0.995 && dist(o.c, a.c) < 2 * T && (Math.abs(o.c[0] - a.c[0]) < 0.35 * T || Math.abs(o.c[1] - a.c[1]) < 0.35 * T)) { used.add(o); run.push(o); }
    if (run.length > 3) marks.push({ b: run.map((r) => r.q.b).reduce(join), of: run.map((r) => r.q) }); else for (const r of run.slice(1)) used.delete(r);
  }
  const gone = new Set(marks.flatMap((m) => m.of));
  for (const m of marks) { const long = wide(m.b) > tall(m.b), [cx, cy] = centre(m.b), z = grow(m.b, 0.25 * T); for (const q of list) if (!gone.has(q) && q.pts.length === 2 && holds(z, q.b) && (long ? flat(q.pts) && Math.abs(q.b[1] - cy) > 0.2 * tall(m.b) : upright(q.pts) && Math.abs(q.b[0] - cx) > 0.2 * wide(m.b))) gone.add(q); }
  return { list: list.filter((q) => !gone.has(q)), marks };
}

// --- arrowheads ------------------------------------------------------------------------------
// Open ones are two short strokes that meet, filled ones a small dark triangle.
// touching(p): does something other than a line end here?
export function arrowheads(list, T, blocked) {
  const gone = new Set(), arrows = [], put = (tip, base, size, more) => arrows.push({ tip, dir: unit(base, tip), size, ...more });
  const tight = (q) => !q.closed && !q.curved && q.size < 2.2 * T && !blocked.has(q), grid = new Grid(2 * T); for (const q of list) if (!q.dash) grid.add(grow(q.b, 0.05 * T), q);
  const e = 0.07 * T, ends = (q) => [q.pts[0], q.pts.at(-1)], linked = (a, b, not) => [...grid.near(grow([...a, ...a], e))].some((q) => !not.includes(q) && q.size < 2.5 * T && nearest(q.pts, a, q.closed).d < e && nearest(q.pts, b, q.closed).d < e);
  const axis = (u, v) => { const m = unit([0, 0], [u[0] + v[0], u[1] + v[1]]); return Math.max(Math.abs(m[0]), Math.abs(m[1])) > 0.995 ? m : null; };
  for (const q of list) if (tight(q) && q.pts.length === 3) {
    const [a, tip, b] = q.pts, u = unit(tip, a), v = unit(tip, b), c = dot(u, v); if (c < -0.2 || c > 0.97 || !near(dist(a, tip), dist(b, tip), 0.12) || square([a, tip]) || linked(a, b, [q])) continue;
    gone.add(q); put(tip, mid(a, b), q.size);
  }
  const slant = list.filter((q) => tight(q) && q.pts.length === 2 && !square(q.pts) && !gone.has(q));
  for (const q of slant) for (const tip of ends(q)) {
    if (gone.has(q)) break; const far = ends(q).find((p) => p !== tip), here = [...grid.near(grow([...tip, ...tip], e))].filter((o) => o !== q && !o.closed && ends(o).some((p) => dist(p, tip) < e)), others = here.filter((o) => slant.includes(o) && !gone.has(o));
    if (others.length !== 1) continue; const o = others[0], end = ends(o).reduce((a, b) => (dist(a, tip) > dist(b, tip) ? a : b)), u = unit(tip, far), v = unit(tip, end), c = dot(u, v);
    if (!near(dist(far, tip), dist(end, tip), 0.12) || c < -0.2 || c > 0.97 || !axis(u, v) || linked(far, end, [q, o])) continue;
    gone.add(q); gone.add(o); put(tip, mid(far, end), Math.max(q.size, o.size));
  }
  // filled triangles, also with a notch
  const dark = list.filter((q) => q.closed && !q.curved && ['dark', 'vivid'].includes(q.fill) && q.size < 2.2 * T && !blocked.has(q)).map((q) => ({ q, c: corners(q.pts) })).filter((x) => x.c.length === 3 || (x.c.length === 4 && area(x.c) < 0.45 * wide(x.q.b) * tall(x.q.b)));
  for (const { q, c } of dark) {
    const three = c.length === 3 ? c : c.filter((_, k) => k !== c.map((_, i) => ({ i, a: area(c.filter((_, j) => j !== i)) })).sort((a, b) => b.a - a.a)[0].i);
    const best = three.map((p) => { const [a, b] = three.filter((x) => x !== p); return { p, base: mid(a, b), v: Math.abs(dist(a, p) - dist(b, p)) + (dist(a, b) > 1.45 * dist(a, p) ? 99 * T : 0), w: dist(a, b) }; }).sort((a, b) => a.v - b.v || a.w - b.w)[0];
    if (dark.some((o) => o.q !== q && near(o.q.size, q.size, 0.3) && o.c.some((p) => dist(p, best.p) < 0.15 * T) && dist(centre(o.q.b), centre(q.b)) > 0.6 * q.size)) continue; // half of a valve
    gone.add(q); put(best.p, best.base, q.size, { filled: true, base: best.base });
  }
  return { list: list.filter((q) => !gone.has(q)), arrows };
}

// Two circles of one size side by side are two machines, a double pump, even where they touch.
export const twins = (a, b) => !!(a?.round && b?.round) && near(a.size, b.size, 0.2) && dist(centre(a.b), centre(b.b)) > 0.75 * wide(a.b);

// --- small symbols -------------------------------------------------------------------------------
// Slanted, round and closed pieces that touch form one symbol. Straight ones inside its box belong to it.
export function glyphs(list, outs, T) {
  const small = outs.filter((c) => c.size < 8 * T), member = new Set(small.flatMap((c) => c.of)), seeds = [...small.map((c) => ({ b: c.b, c, of: c.of, w: c.w }))];
  for (const q of list) if (!member.has(q) && !q.closed && !q.dash && q.size < 4 * T && (q.curved || segments(q.pts).some((s) => !square(s)))) seeds.push({ b: q.b, of: [q], w: q.w });
  const up = seeds.map((_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, grid = new Grid(3 * T), e = 0.09 * T; seeds.forEach((s, i) => grid.add(grow(s.b, e), i));
  const touch = (a, b) => a.of.some((q) => b.of.some((o) => q === o || (meets(grow(q.b, e), o.b) && (q.pts.some((p) => nearest(o.pts, p, o.closed).d < e) || o.pts.some((p) => nearest(q.pts, p, q.closed).d < e) || segments(q.pts, q.closed).some((s) => segments(o.pts, o.closed).some((r) => cross(s, r)))))));
  seeds.forEach((s, i) => { for (const j of grid.near(grow(s.b, e))) if (j < i && root(i) !== root(j) && ((!twins(s.c, seeds[j].c) && touch(s, seeds[j])) || (s.c && holds(grow(s.b, e), seeds[j].b)) || (seeds[j].c && holds(grow(seeds[j].b, e), s.b)))) up[root(i)] = root(j); });
  const groups = new Map(); seeds.forEach((s, i) => { const r = root(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(s); });
  const out = [...groups.values()].map((g) => ({ b: g.map((s) => s.b).reduce(join), of: new Set(g.flatMap((s) => s.of)), outs: g.filter((s) => s.c).map((s) => s.c) }));
  for (const g of out.slice()) { const o = g.of.size === 1 && !g.outs.length && out.find((x) => x !== g && x.of.size > 1 && holds(grow(x.b, 0.15 * T), g.b)); if (o) { for (const q of g.of) o.of.add(q); out.splice(out.indexOf(g), 1); } }
  const taken = new Set(out.flatMap((g) => [...g.of]));
  for (const g of out) { g.size = sizeOf(g.b); if (g.size < 0.25 * T) continue; const z = grow(g.b, 0.05 * T); for (const q of list) if (!taken.has(q) && !q.dash && holds(z, q.b)) { taken.add(q); g.of.add(q); } }
  return { list: list.filter((q) => !taken.has(q)), glyphs: out.map((g) => ({ ...g, of: [...g.of] })) };
}
const cross = ([a, b], [c, d]) => { const s = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };

// What a small symbol is, from its pieces. -> { kind, type, sure, axis }
export function glyphType(g, T) {
  const w = wide(g.b), h = tall(g.b), long = w > 1.15 * h ? 'x' : h > 1.15 * w ? 'y' : null, segs = g.of.flatMap((q) => (q.curved ? [] : segments(q.pts, q.closed))).filter(([a, b]) => dist(a, b) > 0.15 * T), slant = segs.filter((s) => !square(s)), [cx, cy] = centre(g.b);
  const rounds = g.outs.filter((c) => c.round), dots = [...rounds.filter((c) => c.dark || c.size < 0.35 * g.size), ...g.of.filter((q) => q.curved && ['dark', 'vivid'].includes(q.fill) && q.size < 0.5 * g.size)], rings = rounds.filter((c) => !dots.includes(c)), tri = g.outs.filter((c) => c.corners.length === 3), box = g.outs.filter((c) => c.corners.length === 4 && c.corners.every((p, i) => square([p, c.corners[(i + 1) % 4]], 0.05)));
  const halves = tips(tri, T), bows = [...g.outs.filter((c) => c.corners.length === 4 && twisted(c.corners)), ...halves.map((x) => ({ b: join(x.a.b, x.b.b), right: x.right }))], waves = g.of.some((q) => q.pts.length > 4 && !q.curved && segments(q.pts).filter((s) => !square(s)).length > 2) || segs.length > 14;
  const X = slant.filter(([a, b]) => Math.abs(b[0] - a[0]) > 0.8 * Math.min(w, h) * 0.8 && Math.abs(b[1] - a[1]) > 0.3 * h).length;
  const F = (type, sure = 0.9) => ({ kind: 'fitting', type, sure }), V = (type, sure = 0.9) => ({ kind: 'valve', type, sure });
  if (bows.length || (halves.length && tri.length > 1)) {
    if (waves && (bows.some((b) => b.right) || tri.length > 1)) return V('valve-relief', 0.85);
    if (halves.length > 1 && tri.length > 2) return V('valve-3way', 0.8);
    if (bows.some((b) => b.right)) return V('valve-angle', 0.8);
    const c = centre(bows[0].b), mine = (l) => l.some((x) => dist(centre(x.b), c) < 0.3 * T); return V(mine(rings) ? 'valve-ball' : mine(dots) ? 'valve-globe' : 'valve', mine(rings) || mine(dots) ? 0.85 : 0.9);
  }
  if (rings.length && tri.length > 1) return V('valve-ball', 0.8);
  // A spring, three short strokes side by side, on the slanted sides of an angle valve: it opens on its own.
  const coils = g.of.filter((q) => !q.curved && q.pts.length === 2 && !square(q.pts)), spring = coils.some((a) => coils.filter((b) => Math.abs(dot(unit(...a.pts), unit(...b.pts))) > 0.995 && near(a.size, b.size, 0.2) && dist(centre(a.b), centre(b.b)) < 1.2 * a.size).length > 2);
  if (spring && !g.outs.length && g.of.filter((q) => q.pts.length > 2 && segments(q.pts).some((s) => !square(s))).length > 1) return V('valve-relief', 0.75);
  if (rings.length === 1 && slant.length >= 4 && rings[0].size < 0.7 * g.size) return V('valve-ball', 0.8);
  if (box.length && slant.length) { const d = dots[0] && centre(dots[0].b); return d && dist(d, [cx, cy]) < 0.2 * g.size ? V('valve-butterfly', 0.7) : V('valve-check', 0.7); }
  if (box.length && rings.length) return F('sight-glass', 0.6);
  if (box.length) return F('flow-meter', 0.4);
  if (tri.length === 1 && slant.length < 5) return F('reducer', 0.8);
  if (rings.length === 1 && g.of.length < 5 && slant.length && rings[0].size > 0.8 * g.size) return F('steam-trap', 0.6);
  if (g.outs.some((c) => c.corners.length === 4 && !twisted(c.corners))) return F('strainer', 0.4);
  if (X >= 4) return V('valve', 0.5);
  return F('fitting', 0.3);
}
const twisted = (c) => cross([c[0], c[1]], [c[2], c[3]]) || cross([c[1], c[2]], [c[3], c[0]]);
// Triangles that touch with their tips.
function tips(tri, T) {
  const out = [], tip = (t) => t.corners.map((p) => { const [a, b] = t.corners.filter((x) => x !== p); return { p, v: Math.abs(dist(a, p) - dist(b, p)), base: mid(a, b) }; }).sort((a, b) => a.v - b.v);
  for (let i = 0; i < tri.length; i++) for (let j = 0; j < i; j++) { const a = tri[i], b = tri[j]; let hit = null; for (const p of tip(a).slice(0, 2)) for (const q of tip(b).slice(0, 2)) if (dist(p.p, q.p) < 0.25 * Math.max(a.size, b.size) + 0.02 * T && p.v < 0.3 * a.size && q.v < 0.3 * b.size) hit ??= { p, q }; if (hit) { const c = dot(unit(hit.p.p, hit.p.base), unit(hit.q.p, hit.q.base)); if (c < 0.5) out.push({ a, b, right: Math.abs(c) < 0.5 }); } }
  return out;
}
