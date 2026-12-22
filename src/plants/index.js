import * as THREE from 'three';
import { TYPES } from '../scene/types.js';
import cooling from './cooling.js'; import pharma from './pharma.js'; import distillation from './distillation.js'; import hydrogen from './hydrogen.js';

// Sheet coordinates (1600 x 900) to ground plane metres
export const SHEET = { w: 1600, h: 900, k: 0.0205 };
export const toGround = ([X, Y]) => [(X - 800) * SHEET.k, (Y - 450) * SHEET.k];

const AX = { x: 0, y: 1, z: 2 };
const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
const moves = (start, dsl) => { const pts = [start.slice()]; for (const m of (dsl || '').trim().split(/\s+/).filter(Boolean)) { const p = pts.at(-1).slice(); p[AX[m[0]]] = parseFloat(m.slice(1)); if (!same(p, pts.at(-1))) pts.push(p); } return pts; };

function nozzle3(e, n) {
  const T = TYPES[e.type], q = T.n3(e.o || {})[n]; if (!q) throw new Error(`${e.tag}.${n}`);
  const a = ((e.rot || 0) * Math.PI) / 180, c = Math.round(Math.cos(a) * 1e6) / 1e6, s = Math.round(Math.sin(a) * 1e6) / 1e6; const r = (x, z) => [x * c + z * s, -x * s + z * c];
  const [x, z] = r(q[0], q[2]); const sg = q[3][0] === '-' ? -1 : 1, ax = q[3].at(-1); let d = [ax === 'x' ? sg : 0, ax === 'y' ? sg : 0, ax === 'z' ? sg : 0]; const [dx, dz] = r(d[0], d[2]); d = [dx, d[1], dz];
  const f = (v) => Math.round(v * 1e4) / 1e4; return { p: [f(e.at[0] + x), f(q[1]), f(e.at[1] + z)], d };
}
const nozzle2 = (e, n) => { const q = TYPES[e.type].n2(e.o || {})[n]; if (!q) throw new Error(`2D ${e.tag}.${n}`); return [e.p2[0] + q[0], e.p2[1] + q[1]]; };
const finish = (pts, end, dir) => { // connect the last leg, nozzle direction last
  const n = end.length, order = [...Array(n).keys()]; if (dir) order.sort((a, b) => Math.abs(dir[a]) - Math.abs(dir[b])); else if (n === 2) order.reverse();
  for (const i of order) { const p = pts.at(-1).slice(); if (Math.abs(p[i] - end[i]) > 1e-6) { p[i] = end[i]; pts.push(p); } } return pts; };
const clean = (pts) => pts.filter((p, i) => { if (!i || i === pts.length - 1) return true; const a = pts[i - 1], b = pts[i + 1]; const ax = p.findIndex((v, k) => Math.abs(v - a[k]) > 1e-6), bx = b.findIndex((v, k) => Math.abs(v - p[k]) > 1e-6); return ax !== bx; });

export function resolve(raw) {
  const pl = { ...raw }; const by = {}; pl.eq = raw.eq.map((e) => ({ ...e, o: e.o || {}, cat: TYPES[e.type], label: TYPES[e.type].label })); pl.eq.forEach((e) => (by[e.tag] = e)); pl.by = by;
  pl.pipes = raw.pipes.map((q) => {
    const end = (r, alt) => { if (typeof r !== 'string') return { p: r[0], q: r[1], d: null, tag: null }; const [t, n] = r.split('.'); const N = nozzle3(by[t], n); return { p: N.p, d: N.d, q: nozzle2(by[t], alt || n), tag: t }; };
    const A = end(q.a, q.a2), B = end(q.b, q.to2 || q.b2);
    const p3 = clean(finish(moves(A.p, q.p3), B.p, B.d)), p2 = finish(moves(A.q, q.p2), B.q, null);
    return { ...q, A, B, p3, p2, r: Math.max(0.06, q.dn / 1000 * 0.95), from: A.tag, to: B.tag };
  });
  const pb = {}; pl.pipes.forEach((q) => (pb[q.id] = q)); pl.pb = pb;
  // attach branches to their parent pipe
  const on = (p, pts) => { let s = 0, L = len(pts); for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], d = Math.hypot(...b.map((v, k) => v - a[k])); const t = d ? b.reduce((m, v, k) => m + (p[k] - a[k]) * (v - a[k]), 0) / (d * d) : 0; if (t >= -1e-6 && t <= 1 + 1e-6) { const c = a.map((v, k) => v + (b[k] - v) * t); if (Math.hypot(...c.map((v, k) => v - p[k])) < 0.02) return (s + d * t) / L; } s += d; } return null; };
  pl.pipes.forEach((q) => { q.len = len(q.p3); for (const [k, E] of [['ja', q.A], ['jb', q.B]]) if (!E.tag) { for (const o of pl.pipes) if (o !== q) { const s3 = on(E.p, o.p3), s2 = on(E.q, o.p2); if (s3 !== null) { q[k] = { id: o.id, s: s3, ok2: s2 !== null }; if (s2 !== null) break; } } } });
  pl.valves = raw.valves.map((v, i) => { const q = pb[v.on]; const s3 = on(v.p3, q.p3), s2 = on(v.p2, q.p2); return { ...v, tag: v.tag || `HV-${raw.drawing.slice(-3, -2)}${String(i + 1).padStart(2, '0')}`, listed: !!v.tag, s: s3, s2, bad: s3 === null || s2 === null, dir3: dirAt(v.p3, q.p3), dir2: dirAt(v.p2, q.p2), r: q.r }; });
  return pl;
}
export const len = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(...pts[i].map((v, k) => v - pts[i - 1][k])); return s; };
function dirAt(p, pts) { for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; let ok = true, ax = 0; for (let k = 0; k < p.length; k++) { const lo = Math.min(a[k], b[k]) - 0.02, hi = Math.max(a[k], b[k]) + 0.02; if (p[k] < lo || p[k] > hi) ok = false; if (Math.abs(a[k] - b[k]) > 0.01) ax = k; } if (ok) return ax; } return 0; }
export const PLANTS = [cooling, pharma, distillation, hydrogen].map(resolve);
