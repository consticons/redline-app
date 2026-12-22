// Drawing checks: axis-aligned routes, branches that really touch, no clashes.
import { PLANTS } from '../src/plants/index.js'; import { TYPES } from '../src/scene/types.js'; import { Geo } from '../src/scene/geom.js';
let bad = 0; const say = (...a) => { bad++; console.log(' ', ...a); };
for (const pl of PLANTS) { console.log(pl.name);
  const boxes = {}; for (const e of pl.eq) { const g = new Geo().at(1, e.at[0], e.at[1], e.rot || 0); TYPES[e.type].build(g, { ...e.o, use: e.o.use || [] }); const b = [9e9, 9e9, 9e9, -9e9, -9e9, -9e9]; for (let i = 0; i < g.pos.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], g.pos[i + k]); b[k + 3] = Math.max(b[k + 3], g.pos[i + k]); } boxes[e.tag] = b; e.tris = g.pos.length / 9; }
  const segs = pl.pipes.map((q) => q.p3.slice(1).map((p, i) => [q.p3[i], p]));
  for (const q of pl.pipes) {
    for (const [k, pts] of [['3D', q.p3], ['2D', q.p2]]) for (let i = 1; i < pts.length; i++) { const n = pts[i].filter((v, j) => Math.abs(v - pts[i - 1][j]) > 1e-3).length; if (n !== 1) say(q.id, k, 'not axis aligned', pts[i - 1], pts[i]); }
    if (!q.from && !q.ja && !q.start2) say(q.id, 'start hangs free', q.A.p); if (!q.to && !q.jb && !q.end2) say(q.id, 'end hangs free', q.B.p); for (const j of [q.ja, q.jb]) if (j && !j.ok2) say(q.id, '2D branch misses', j.id);
    for (let i = 1; i < q.p3.length; i++) { const L = Math.hypot(...q.p3[i].map((v, k) => v - q.p3[i - 1][k])); const need = (i > 1 ? 1 : 0) * q.r * 2.2 + (i < q.p3.length - 1 ? 1 : 0) * q.r * 2.2; if (L < need) say(q.id, 'short leg', L.toFixed(2), 'needs', need.toFixed(2), q.p3[i - 1], q.p3[i]); }
    // leave the nozzle in its own direction
    if (q.from) { const d = q.p3[1].map((v, k) => v - q.p3[0][k]); const s = d.reduce((m, v, k) => m + v * q.A.d[k], 0); if (s < 0.05) say(q.id, 'leaves', q.a, 'sideways', q.p3[0], q.p3[1]); }
    if (q.to) { const d = q.p3.at(-2).map((v, k) => v - q.p3.at(-1)[k]); const s = d.reduce((m, v, k) => m + v * q.B.d[k], 0); if (s < 0.05) say(q.id, 'enters', q.b, 'sideways', q.p3.at(-2), q.p3.at(-1)); }
    for (const e of pl.eq) { const b = boxes[e.tag]; if (e.hidden || e.type === 'column') continue; for (let i = 1; i < q.p3.length; i++) { let lo = q.p3[i - 1].slice(), hi = q.p3[i].slice(); const own = e.tag === q.from || e.tag === q.to; if (own) { if ((e.tag === q.from && i === 1) || (e.tag === q.to && i === q.p3.length - 1)) continue; } let hit = true; for (let k = 0; k < 3; k++) { const l = Math.min(lo[k], hi[k]) - q.r, h = Math.max(lo[k], hi[k]) + q.r; if (h < b[k] + 0.06 || l > b[k + 3] - 0.06) hit = false; } if (hit) say(q.id, 'runs through', e.tag, q.p3[i - 1], q.p3[i]); } } }
  for (let a = 0; a < pl.pipes.length; a++) for (let b = a + 1; b < pl.pipes.length; b++) { const A = pl.pipes[a], B = pl.pipes[b]; const linked = [A.ja?.id, A.jb?.id].includes(B.id) || [B.ja?.id, B.jb?.id].includes(A.id); for (const s of segs[a]) for (const t of segs[b]) { let d = 0; for (let k = 0; k < 3; k++) { const g = Math.max(0, Math.max(Math.min(s[0][k], s[1][k]) - Math.max(t[0][k], t[1][k]), Math.min(t[0][k], t[1][k]) - Math.max(s[0][k], s[1][k]))); d += g * g; } if (Math.sqrt(d) < A.r + B.r + 0.02) { const shared = [A.A.p, A.B.p].some((p) => [B.A.p, B.B.p].some((q) => Math.hypot(...p.map((v, k) => v - q[k])) < 0.4)); if (!linked && !shared) say(A.id, 'clashes with', B.id, JSON.stringify(s), JSON.stringify(t)); } } }
  for (const v of pl.valves) if (v.bad) say('valve', v.tag, 'off its line', v.on, v.p3, v.p2);
  // 2D symbols crossed by foreign lines
  for (const e of pl.eq) if (e.p2 && TYPES[e.type].size2) { const [w, h] = TYPES[e.type].size2(e.o); for (const q of pl.pipes) for (let i = 1; i < q.p2.length; i++) { const a = q.p2[i - 1], b = q.p2[i]; if ((q.from === e.tag && i === 1) || (q.to === e.tag && i === q.p2.length - 1)) continue; if (Math.max(a[0], b[0]) > e.p2[0] - w / 2 + 3 && Math.min(a[0], b[0]) < e.p2[0] + w / 2 - 3 && Math.max(a[1], b[1]) > e.p2[1] - h / 2 + 3 && Math.min(a[1], b[1]) < e.p2[1] + h / 2 - 3) say('2D', q.id, 'crosses symbol', e.tag, a, b); } }
  console.log('  triangles', pl.eq.reduce((s, e) => s + e.tris, 0), 'equipment', pl.eq.length, 'pipes', pl.pipes.length);
}
console.log(bad ? `${bad} findings` : 'all clean');
if (bad) process.exit(1);
