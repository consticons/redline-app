// The lines between the symbols, as a net: places (nodes) and the strokes between them (edges).
// A line can be cut into many strokes, stop at a flange, or have a gap where it passes another one.
import { Grid, boxOf, crossing, dist, dot, flat, grow, has, inside, lengthOf, mid, nearest, segments, square, tall, unit, upright, wide } from './geometry.js';
import { boxOfText } from './regions.js';

// How far a place is from a symbol, 0 inside.
export function reach(thing, p) {
  if (!thing.polys?.length) { const b = thing.b; return Math.hypot(Math.max(0, b[0] - p[0], p[0] - b[2]), Math.max(0, b[1] - p[1], p[1] - b[3])); }
  let d = Infinity; for (const poly of thing.polys) { if (inside(poly, p)) return 0; d = Math.min(d, nearest(poly, p, true).d); } return d;
}
const middle = (pts) => { let left = lengthOf(pts) / 2; for (let i = 1; i < pts.length; i++) { const d = dist(pts[i - 1], pts[i]); if (left <= d) { const f = d ? left / d : 0; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]; } left -= d; } return pts.at(-1); };
const rim = (b) => [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];

// list: open strokes, things: symbols with b and maybe polys, dots: places where lines are joined
// bows: small arcs where a line steps over another one
export function net(list, things, { dots, bows, words = [], T }) {
  const spots = new Grid(5 * T); for (const t of things) spots.add(grow(t.b, 1.2 * T), t);
  const e = 0.1 * T, slack = (q) => Math.min(0.28 * T, e + q.w / 2);

  // 1. What runs into a symbol ends at its outline.
  let lines = [];
  for (const q of list) {
    const close = [...spots.near(q.b)]; let pieces = [{ ...q, ends: [null, null] }];
    for (const t of close) pieces = pieces.flatMap((p) => cut(p, t, T));
    lines.push(...pieces);
  }

  // A thin line close beside a thick one is its heating, not a second pipe.
  { const near = gridOf(lines, T), out = new Set();
    for (const q of lines) { let on = 0; const all = lengthOf(q.pts); for (const s of segments(q.pts)) { const L = dist(...s), u = unit(...s); for (const o of near.near(grow(boxOf(s), 0.5 * T))) if (o.w > 1.3 * q.w) for (const r of segments(o.pts)) { if (Math.abs(dot(u, unit(...r))) < 0.999) continue; const off = Math.abs((r[0][0] - s[0][0]) * u[1] - (r[0][1] - s[0][1]) * u[0]); if (off < 0.06 * T || off > 0.5 * T) continue; const [a, b] = r.map((p) => dot([p[0] - s[0][0], p[1] - s[0][1]], u)).sort((x, y) => x - y); on += Math.max(0, Math.min(L, b) - Math.max(0, a)); } } if (on > 0.5 * all) out.add(q); }
    lines = lines.filter((q) => !out.has(q)); }

  // 2. Bars across a line are flanges. They end nothing.
  const flanges = [], bar = (q) => q.pts.length === 2 && !q.dash && square(q.pts) && q.b && lengthOf(q.pts) < 2.4 * T && lengthOf(q.pts) > 0.2 * T && !q.ends[0] && !q.ends[1];
  let grid = gridOf(lines, T); const gone = new Set();
  for (const q of lines) {
    if (!bar(q)) continue; const c = mid(...q.pts), L = lengthOf(q.pts), across = flat(q.pts), others = [...grid.near(grow(q.b, 0.8 * T))].filter((o) => o !== q && !gone.has(o));
    if (others.some((o) => q.pts.some((p) => nearest(o.pts, p).d < e))) continue; // something goes on at its end
    const along = (s) => (across ? flat(s) : upright(s)) && Math.abs(across ? s[0][1] - c[1] : s[0][0] - c[0]) < 0.15 * T;
    const beside = [...grid.near(grow(q.b, 1.8 * T))].filter((o) => o !== q && along([o.pts[0], o.pts.at(-1)])); if (q.pts.every((p) => beside.some((o) => Math.min(dist(p, o.pts[0]), dist(p, o.pts.at(-1))) < 1.7 * T))) continue; // a single dash between two others, not a bar across a line
    const hit = others.some((o) => o.pts.length > 1 && [[o.pts[0], o.pts[1]], [o.pts.at(-1), o.pts.at(-2)]].some(([p, n]) => { const runs = across ? upright([p, n]) : flat([p, n]); if (!runs) return false; const off = across ? Math.abs(p[0] - c[0]) : Math.abs(p[1] - c[1]), away = across ? Math.abs(p[1] - c[1]) : Math.abs(p[0] - c[0]); return off < 0.2 * L && away < 0.75 * T; }) || segments(o.pts).some((s) => (across ? upright(s) : flat(s)) && nearest(s, c).d < 0.1 * L && nearest(s, c).t > 0.02 && nearest(s, c).t < 0.98));
    if (hit) { gone.add(q); flanges.push(c); }
  }
  lines = lines.filter((q) => !gone.has(q));

  // 3. Where a line ends on another one, both are joined. A line that stops at the rim of a dot ends in it.
  // A dashed line may stop a whole gap before the dot that it runs towards.
  const towards = (q, i, d) => { const u = unit(q.pts[i ? i - 1 : 1], q.pts[i]), x = d[0] - q.pts[i][0], y = d[1] - q.pts[i][1]; return q.dash && x * u[0] + y * u[1] > 0 && Math.abs(x * u[1] - y * u[0]) < 0.15 * T && Math.hypot(x, y) < (d.r ?? 0) + 1.3 * T; };
  for (const d of dots) for (const q of gridOf(lines, T).near(grow([...d, ...d], (d.r ?? 0) + 1.4 * T))) for (const k of [0, 1]) { const i = k ? q.pts.length - 1 : 0; if (!q.ends[k] && (dist(q.pts[i], d) < (d.r ?? 0) + 0.08 * T || towards(q, i, d))) q.pts = q.pts.map((p, j) => (j === i ? [d[0], d[1]] : p)); }
  const cuts = new Map(lines.map((q) => [q, []])); grid = gridOf(lines, T);
  for (const q of lines) [q.pts[0], q.pts.at(-1)].forEach((p, k) => { if (q.ends[k]) return; for (const o of grid.near(grow([...p, ...p], 0.3 * T))) { if (o === q) continue; const tol = Math.max(e, slack(o)), ends = [o.pts[0], o.pts.at(-1)]; if (ends.some((x) => dist(x, p) < tol)) continue; const n = nearest(o.pts, p); if (n.d < tol) cuts.get(o).push(n); } });
  // An end that reaches a little too far.
  for (const q of lines) for (const k of [0, 1]) { if (q.ends[k]) continue; const [p, n] = k ? [q.pts.at(-1), q.pts.at(-2)] : [q.pts[0], q.pts[1]], L = dist(p, n); if (L < 0.8 * T) continue; for (const o of grid.near(boxOf([p, n]))) { if (o === q || o.dash !== q.dash) continue; for (const [i, r] of segments(o.pts).entries()) { const t = crossing([p, n], r); if (t === null || t * L > 0.45 * T || t * L < 0.02 * T) continue; const x = [p[0] + (n[0] - p[0]) * t, p[1] + (n[1] - p[1]) * t]; q.pts[k ? q.pts.length - 1 : 0] = x; if (dist(x, o.pts[0]) > e && dist(x, o.pts.at(-1)) > e) cuts.get(o).push({ p: x, i, t: dist(r[0], x) / (dist(...r) || 1), d: 0 }); break; } } }
  for (const p of dots) for (const o of grid.near(grow([...p, ...p], 0.2 * T))) { const n = nearest(o.pts, p); if (n.d < 0.2 * T && [o.pts[0], o.pts.at(-1)].every((x) => dist(x, p) > 0.2 * T)) cuts.get(o).push(n); }
  const nodes = [], places = new Grid(T), edges = [];
  const node = (p, tol, thing) => { let best = null; if (!thing) for (const n of places.near(grow([...p, ...p], tol))) if (!n.thing && dist(n.p, p) <= tol && (!best || dist(n.p, p) < dist(best.p, p))) best = n; if (!best) { best = { p, at: [], thing: thing ?? null }; nodes.push(best); places.add([...p, ...p], best); } return best; };
  const link = (a, b, pts, q, more) => { const x = { a, b, pts, w: q.w, ink: q.ink, dash: !!q.dash, flow: 0, sure: 0, ...more }; edges.push(x); a.at.push(x); b.at.push(x); return x; };
  for (const q of lines) {
    const at = cuts.get(q).sort((a, b) => a.i - b.i || a.t - b.t); let pts = [q.pts[0]], i = 0, from = node(q.pts[0], slack(q), q.ends[0]);
    const close = (n) => { if (n !== from || lengthOf(pts) > T) link(from, n, pts, q); };
    for (const c of at) { while (i < c.i) pts.push(q.pts[++i]); pts.push(c.p); const n = node(c.p, 0.15 * T); if (n !== from) { close(n); from = n; pts = [c.p]; } }
    while (i < q.pts.length - 1) pts.push(q.pts[++i]); close(node(q.pts.at(-1), slack(q), q.ends[1]));
  }

  // Lines that were drawn twice.
  for (const n of nodes) for (let i = n.at.length - 1; i > 0; i--) { const x = n.at[i], o = n.at.slice(0, i).find((y) => ((y.a === x.a && y.b === x.b) || (y.a === x.b && y.b === x.a)) && Math.abs(lengthOf(x.pts) - lengthOf(y.pts)) < 0.2 * T && nearest(y.pts, middle(x.pts)).d < 0.15 * T); if (!o) continue; o.w = Math.max(o.w, x.w); for (const m of [x.a, x.b]) m.at.splice(m.at.indexOf(x), 1); edges.splice(edges.indexOf(x), 1); }

  // 4. Ends that touch a symbol belong to it.
  for (const n of nodes) if (!n.thing) { const t = [...spots.near([...n.p, ...n.p])].map((x) => ({ x, d: reach(x, n.p) })).sort((a, b) => a.d - b.d)[0]; if (t && t.d < 0.14 * T + Math.max(...n.at.map((x) => x.w)) / 2) n.thing = t.x; }

  // 5. Loose ends: first to each other across a gap, then to whatever lies right ahead.
  const loose = () => nodes.filter((n) => !n.thing && n.at.length === 1), ahead = (n) => { const x = n.at[0], pts = x.a === n ? x.pts : x.pts.slice().reverse(); let k = 1; while (k < pts.length - 1 && dist(pts[0], pts[k]) < 0.05 * T) k++; return unit(pts[k], pts[0]); };
  const pairs = [], open = loose(), far = new Grid(6 * T); for (const n of open) { n.u = ahead(n); far.add([...n.p, ...n.p], n); }
  const between = (a, b) => edges.some((x) => x !== a.at[0] && x !== b.at[0] && segments(x.pts).some((s) => { const t = crossing([a.p, b.p], s); return t !== null && t > 0.02 && t < 0.98; })), blocked = (a, b) => [...spots.near(boxOf([a.p, b.p]))].some((t) => [0.2, 0.5, 0.8].some((k) => reach(t, [a.p[0] + (b.p[0] - a.p[0]) * k, a.p[1] + (b.p[1] - a.p[1]) * k]) === 0));
  // A name written into a pipe breaks it: "--- HTGS ---". The gap is then about as long as the word.
  const inked = words.map((w) => boxOfText(w)), written = (a, b, g) => inked.some((x) => { const n = nearest([a.p, b.p], mid([x[0], x[1]], [x[2], x[3]])), long = Math.max(wide(x), tall(x)); return n.d < 0.6 * T && n.t > 0.15 && n.t < 0.85 && g < long + 3 * T; });
  for (const a of open) for (const b of far.near(grow([...a.p, ...a.p], 12 * T))) {
    if (a === b || a.at[0] === b.at[0] || open.indexOf(a) > open.indexOf(b)) continue; const g = dist(a.p, b.p), u = unit(a.p, b.p); if (g < 1e-6) { pairs.push({ a, b, g }); continue; }
    const dash = a.at[0].dash && b.at[0].dash, same = a.at[0].ink === b.at[0].ink, off = Math.abs((b.p[0] - a.p[0]) * a.u[1] - (b.p[1] - a.p[1]) * a.u[0]), facing = dot(a.u, u) > 0.98 || off < 0.12 * T, straight = facing && dot(a.u, u) > 0 && dot(a.u, b.u) < -0.98 && off < 0.2 * T;
    if (straight && !blocked(a, b) && (g < (dash ? 2 : 1.7) * T || (same && (bows.some((c) => nearest([a.p, b.p], c).d < 0.8 * T) || between(a, b) || written(a, b, g))))) pairs.push({ a, b, g });
    else if (dash && same && g < 1.6 * T && Math.abs(dot(a.u, b.u)) < 0.1) pairs.push({ a, b, g: g + T, corner: true });
    else if (g < 0.3 * T && !dash) pairs.push({ a, b, g: g + 0.3 * T });
  }
  const done = new Set(); for (const { a, b, g } of pairs.sort((x, y) => x.g - y.g)) { if (done.has(a) || done.has(b)) continue; done.add(a); done.add(b); link(a, b, [a.p, b.p], a.at[0], { gap: g > 0.3 * T }); }
  for (const n of loose()) {
    const u = n.u ?? ahead(n), dash = n.at[0].dash, far1 = (dash ? 1.3 : 0.95) * T, tip = [n.p[0] + u[0] * far1, n.p[1] + u[1] * far1];
    const t = [...spots.near(boxOf([n.p, tip]))].map((x) => ({ x, d: ray(x, n.p, tip) })).filter((x) => x.d !== null).sort((a, b) => a.d - b.d)[0] ?? [...spots.near(grow([...n.p, ...n.p], 0.4 * T))].map((x) => ({ x, d: reach(x, n.p) })).filter((x) => x.d < 0.4 * T).sort((a, b) => a.d - b.d)[0]; if (t) { n.thing = t.x; continue; }
    const s = [n.p, [n.p[0] + u[0] * (dash ? 1.3 : 0.55) * T, n.p[1] + u[1] * (dash ? 1.3 : 0.55) * T]], hit = edges.filter((x) => x !== n.at[0] && !x.gap).map((x) => { for (const r of segments(x.pts)) { const k = crossing(s, r); if (k !== null) return { x, k, p: [s[0][0] + (s[1][0] - s[0][0]) * k, s[0][1] + (s[1][1] - s[0][1]) * k] }; } return null; }).filter(Boolean).sort((a, b) => a.k - b.k)[0];
    if (hit) { const m = split(hit.x, hit.p); link(n, m, [n.p, hit.p], n.at[0]); }
  }
  function split(x, p) { // cuts an edge in two and returns the new place
    for (const n of [x.a, x.b]) if (dist(n.p, p) < 0.15 * T) return n; const c = nearest(x.pts, p), m = { p: c.p, at: [], thing: null }; nodes.push(m); x.b.at.splice(x.b.at.indexOf(x), 1);
    link(m, x.b, [c.p, ...x.pts.slice(c.i + 1)], x); x.pts = [...x.pts.slice(0, c.i + 1), c.p]; x.b = m; m.at.push(x); return m;
  }
  return { nodes, edges, flanges, split };
}

const gridOf = (lines, T) => { const g = new Grid(4 * T); for (const q of lines) { q.b = boxOf(q.pts); g.add(grow(q.b, 0.1 * T), q); } return g; };
function ray(t, a, b) { let best = null; for (const poly of t.polys?.length ? t.polys : [rim(t.b)]) for (const s of segments(poly, true)) { const k = crossing([a, b], s); if (k !== null && (best === null || k < best)) best = k; } return best; }

// Cuts a stroke at the outline of a symbol and drops what lies inside.
function cut(q, t, T) {
  const polys = t.polys?.length ? t.polys : [rim(grow(t.b, -0.02 * T))], within = (p) => polys.some((poly) => inside(poly, p)), marks = [];
  if (!q.pts.some((p) => has(grow(t.b, 0.1 * T), p)) && !segments(q.pts).some((s) => polys.some((poly) => segments(poly, true).some((r) => crossing(s, r) !== null)))) return [q];
  segments(q.pts).forEach((s, i) => { for (const poly of polys) for (const r of segments(poly, true)) { const k = crossing(s, r); if (k !== null) marks.push({ i, t: Math.min(1, Math.max(0, k)), p: [s[0][0] + (s[1][0] - s[0][0]) * k, s[0][1] + (s[1][1] - s[0][1]) * k] }); } });
  marks.sort((a, b) => a.i - b.i || a.t - b.t); const all = [{ i: 0, t: 0, p: q.pts[0], end: 0 }, ...marks, { i: q.pts.length - 2, t: 1, p: q.pts.at(-1), end: 1 }], keep = [];
  for (let k = 1; k < all.length; k++) {
    const a = all[k - 1], b = all[k], pts = [a.p, ...q.pts.slice(a.i + 1, b.i + 1), b.p].filter((p, n, l) => !n || dist(p, l[n - 1]) > 1e-6 * T); if (pts.length < 2) continue;
    const L = lengthOf(pts); if (L < 0.12 * T && all.length > 3) continue; const m = middle(pts);
    if (within(m)) { keep.push(null); continue; }
    const last = keep.at(-1); if (last && last.to === a) { last.pts.push(...pts.slice(1)); last.to = b; } else keep.push({ pts, from: a, to: b });
  }
  const parts = keep.filter(Boolean); if (parts.length === 1 && parts[0].from.end === 0 && parts[0].to.end === 1) return [q];
  return parts.map(({ pts, from, to }) => ({ ...q, pts, b: boxOf(pts), ends: [from.end === 0 ? q.ends[0] : t, to.end === 1 ? q.ends[1] : t] }));
}
