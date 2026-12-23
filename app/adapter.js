// Turns a drawing graph (what a reader finds on a P&ID: symbols, lines, valves)
// into the plant format the engine and the 3D stage understand. Positions in
// space and pipe routes are worked out here, nobody has to enter them.
import { TYPES } from '../src/scene/types.js';
import { Geo } from '../src/scene/geom.js';
import { contradictions } from './dependencies.js';
import { resolve, toGround, SHEET } from '../src/plants/index.js';

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const near = (a, b, e = 1e-4) => Math.abs(a - b) < e;
const dist = (a, b) => Math.hypot(...a.map((v, k) => v - b[k]));

// --- 1. Where the machines stand ---------------------------------------------
// Start from the place on the drawing, then push machines apart until they fit.
function footprint(e) {
  const g = new Geo().at(1, 0, 0, 0);
  TYPES[e.type].build(g, { ...e.o, use: e.o?.use || [] });
  const b = [9e9, 9e9, 9e9, -9e9, -9e9, -9e9];
  for (let i = 0; i < g.pos.length; i += 3) for (let k = 0; k < 3; k++) {
    b[k] = Math.min(b[k], g.pos[i + k]);
    b[k + 3] = Math.max(b[k + 3], g.pos[i + k]);
  }
  return b;
}

function place(eq, gap) {
  const S = eq.map((e) => ({ e, b: footprint(e), p: toGround(e.p2) }));
  for (let it = 0; it < 400; it++) {
    let moved = false;
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
      const A = S[i], B = S[j];
      const ov = [0, 1].map((k) => Math.min(A.p[k] + A.b[k * 2 + 3], B.p[k] + B.b[k * 2 + 3]) - Math.max(A.p[k] + A.b[k * 2], B.p[k] + B.b[k * 2]) + gap);
      if (ov[0] <= 0 || ov[1] <= 0) continue;
      const k = ov[0] < ov[1] ? 0 : 1, s = A.p[k] <= B.p[k] ? 1 : -1;
      A.p[k] -= (s * ov[k]) / 2 + 0.01;
      B.p[k] += (s * ov[k]) / 2 + 0.01;
      moved = true;
    }
    if (!moved) break;
  }
  const mid = [0, 1].map((k) => (Math.min(...S.map((s) => s.p[k])) + Math.max(...S.map((s) => s.p[k]))) / 2);
  for (const s of S) {
    s.e.at = s.p.map((v, k) => r4(v - mid[k]));
    s.box = [s.b[0] + s.e.at[0], s.b[1], s.b[2] + s.e.at[1], s.b[3] + s.e.at[0], s.b[4], s.b[5] + s.e.at[1]];
  }
  return S;
}

// --- 2. How the pipes run ------------------------------------------------------
const RACK = 5.2, BEND = 1.6; // pipes come down to this height before they cross the plant, in metres. A bend costs as much as this many metres.
const segs = (p) => p.slice(1).map((b, i) => [p[i], b]);

const span3 = (s, m) => [0, 1, 2].map((k) => Math.min(s[0][k], s[1][k]) - m).concat([0, 1, 2].map((k) => Math.max(s[0][k], s[1][k]) + m));
const overlap = (a, b) => a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2];

function tidy(pts) { // drop repeated points and points in the middle of a straight run
  const o = [];
  for (const p of pts) if (!o.length || p.some((v, k) => !near(v, o.at(-1)[k]))) o.push(p.map(r4));
  const axis = (a, b) => a.findIndex((v, k) => !near(v, b[k]));
  return o.filter((p, i) => !i || i === o.length - 1 || axis(o[i - 1], p) !== axis(p, o[i + 1]));
}
function nozzle(e, port) {
  const q = TYPES[e.type].n3(e.o || {})[port];
  if (!q) throw new Error(`${e.tag}: the type "${e.type}" has no port "${port}"`);
  const d = [0, 0, 0];
  d['xyz'.indexOf(q[3].at(-1))] = q[3][0] === '-' ? -1 : 1;
  return { p: [r4(e.at[0] + q[0]), r4(q[1]), r4(e.at[1] + q[2])], d };
}

// Shortest way on a grid of possible pipe runs. The grid contains both nozzles
// exactly, so nothing has to be snapped. Every bend and every contact costs
// extra: a route is always found, and it only touches something if it must.
function route(A, B, r, done, boxes, own, world, limit = Infinity) {
  const leg = Math.max(0.55, r * 4.6);
  const axis = (k) => { // possible positions along one axis
    const keep = [];
    for (const v of [A.p[k], B.p[k]]) if (!keep.some((o) => near(o, v))) keep.push(v);
    for (const E of [A, B]) if (E.d[k]) { const v = r4(E.p[k] + E.d[k] * (leg + 0.05)); if (!keep.some((o) => Math.abs(o - v) < 0.3)) keep.push(v); }
    const step = k === 1 ? 0.6 : 0.8;
    for (let v = k === 1 ? 2.6 : world[k][0]; v <= world[k][1]; v += step) if (!keep.some((o) => Math.abs(o - v) < Math.min(leg, 0.6))) keep.push(r4(v));
    return keep.sort((a, b) => a - b);
  };
  const G = [axis(0), axis(1), axis(2)], n = G.map((g) => g.length);
  const [X, Y, Z] = G, ny = n[1], nz = n[2], at = (i) => [Math.floor(i / (ny * nz)), Math.floor(i / nz) % ny, i % nz], id = (c) => (c[0] * ny + c[1]) * nz + c[2];
  const find = (p) => id(p.map((v, k) => G[k].findIndex((g) => near(g, v, 1e-3))));
  const walls = [];
  for (const q of done) for (const t of q.S) walls.push({ b: span3(t, r + q.r + 0.05), soft: q.id === A.on || q.id === B.on });
  for (const x of boxes) walls.push({ b: [x.box[0] - r, x.box[1] - r, x.box[2] - r, x.box[3] + r, x.box[4] + r, x.box[5] + r], soft: own.includes(x.tag) });

  // What every step on the grid touches, worked out once: step i * 3 + k leads from
  // point i to the next one along axis k. This is much faster than asking every wall at every step.
  const size = n[0] * ny * nz, touch = new Float32Array(size * 3);
  for (const { b, soft } of walls) {
    const on = G.map((g, k) => { let a = 0, z = g.length; while (a < z && g[a] <= b[k]) a++; while (z > a && g[z - 1] >= b[k + 3]) z--; return [a, z]; }); // points inside
    const by = G.map((g, k) => { let a = 0, z = g.length - 1; while (a < z && g[a + 1] <= b[k]) a++; while (z > a && g[z - 1] >= b[k + 3]) z--; return [a, z]; }); // steps that reach inside
    for (let k = 0; k < 3; k++) {
      const [x, y, z] = [0, 1, 2].map((o) => (o === k ? by[o] : on[o]));
      for (let i = x[0]; i < x[1]; i++) for (let j = y[0]; j < y[1]; j++) for (let m = z[0]; m < z[1]; m++) touch[((i * ny + j) * nz + m) * 3 + k] += soft ? 6 : 200;
    }
  }
  const atTip = (p, q) => { const box = span3([p, q], 0); let hit = 0; for (const x of walls) if (!x.soft && overlap(box, x.b)) hit += 200; return hit; };

  const start = find(A.p), goal = find(B.p), D = new Float64Array(size * 6).fill(1e9), from = new Int32Array(size * 6).fill(-1), shut = new Uint8Array(size * 6), hc = [], hs = [];
  const push = (c, s) => { let i = hc.length; hc.push(c); hs.push(s); while (i) { const u = (i - 1) >> 1; if (hc[u] <= c) break; hc[i] = hc[u]; hs[i] = hs[u]; i = u; } hc[i] = c; hs[i] = s; };
  const pop = () => { // the caller has read the top, hc[0] and hs[0]
    const c = hc.pop(), s = hs.pop(), len = hc.length; if (!len) return;
    let i = 0; for (;;) { let m = 2 * i + 1; if (m >= len) break; if (m + 1 < len && hc[m + 1] < hc[m]) m++; if (hc[m] >= c) break; hc[i] = hc[m]; hs[i] = hs[m]; i = m; } hc[i] = c; hs[i] = s;
  };
  const dirOf = (d) => { const k = d.findIndex((v) => v); return k * 2 + (d[k] > 0 ? 1 : 0); }, out = dirOf(A.d), into = dirOf(B.d.map((v) => -v));
  const guess = (x, y, z) => Math.abs(X[x] - B.p[0]) + Math.abs(Y[y] - B.p[1]) + Math.abs(Z[z] - B.p[2]), hop = [ny * nz, nz, 1], c = [0, 0, 0];
  D[start * 6 + out] = 0; push(guess(...at(start)), start * 6 + out);
  let end = -1;
  while (hc.length) {
    const f = hc[0], s = hs[0]; if (f >= limit) return null; // another route is already as good
    pop();
    const i = Math.floor(s / 6), dir = s % 6, cost = D[s];
    if (i === goal && dir === into) { end = s; break; }
    if (shut[s]) continue;
    shut[s] = 1; c[2] = i % nz; c[1] = Math.floor(i / nz) % ny; c[0] = Math.floor(i / (ny * nz));
    for (let d = 0; d < 6; d++) {
      const k = d >> 1, sg = d & 1 ? 1 : -1, to = c[k] + sg;
      if ((dir >> 1) === k && dir !== d) continue; // no turning back
      if (i === start && d !== out) continue; // leave the nozzle straight
      if (to < 0 || to >= n[k]) continue;
      const j = i + sg * hop[k]; if (j === goal && d !== into) continue;
      const L = Math.abs(G[k][to] - G[k][c[k]]);
      let hit;
      if (i === start || j === goal) { const p = [X[c[0]], Y[c[1]], Z[c[2]]], q = p.slice(); q[k] = G[k][to]; hit = atTip(p, q); } else hit = touch[(sg > 0 ? i : j) * 3 + k];
      const w = L * (k !== 1 ? (Y[c[1]] < 2.2 ? 1.5 : 1 + Math.max(0, Y[c[1]] - RACK) * 0.3) : 1) + (d !== dir ? BEND : 0) + (d !== dir && L < leg - 1e-6 ? 25 : 0);
      const key = j * 6 + d, sum = cost + w + hit;
      if (sum < D[key] - 1e-9) { D[key] = sum; from[key] = s; push(sum + guess(k === 0 ? to : c[0], k === 1 ? to : c[1], k === 2 ? to : c[2]), key); }
    }
  }
  if (end < 0) return null;
  const cost = D[end], pts = [];
  for (let s = end; s >= 0; s = from[s]) { const c = at(Math.floor(s / 6)); pts.unshift([G[0][c[0]], G[1][c[1]], G[2][c[2]]]); }
  return { pts: tidy(pts), cost, bad: Math.floor(cost / 200) };
}

function tees(q, r) { // places on a finished pipe where a branch can start
  const o = [], longest = Math.max(...q.S.map(([a, b]) => dist(a, b)));
  for (const [a, b] of q.S) {
    const k = a.findIndex((v, i) => !near(v, b[i])), L = Math.abs(b[k] - a[k]);
    for (const f of [0.5, 0.3, 0.7, 0.15, 0.85]) {
      if (Math.min(f, 1 - f) * L < q.r * 2.4 + r + 0.05 && !(f === 0.5 && L > longest - 1e-6)) continue;
      const p = a.map((v, i) => r4(v + (b[i] - v) * f));
      for (const d of [[0, 1, 0], [0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]]) if (!d[k]) o.push({ p, d, on: q.id });
    }
  }
  return o;
}

function dsl(pts, names) { // the engine writes routes as "y3.6 z.9 x-2.1"
  const o = [];
  for (let i = 1; i < pts.length; i++) {
    const k = pts[i].findIndex((v, j) => !near(v, pts[i - 1][j]));
    if (k >= 0) o.push(names[k] + pts[i][k]);
  }
  return o.join(' ');
}

// The side the plant is first seen from. Usually -32 degrees, but not where a tall
// machine would hide another one: then a pipe between them folds up into a knot.
const VIEWS = [-32, -38, -26, -44, -20, -50, -14];
function sideView(boxes) {
  const rad = Math.PI / 180, tilt = Math.cos(60 * rad), flat = Math.sin(60 * rad);
  const hidden = (az) => { // how much of the machines lies behind others, seen from there
    const c = Math.cos(az * rad), s = Math.sin(az * rad);
    const seen = boxes.map(({ box: b }) => {
      const x = (b[0] + b[3]) / 2, z = (b[2] + b[5]) / 2, w = (Math.abs(c) * (b[3] - b[0]) + Math.abs(s) * (b[5] - b[2])) / 2, d = x * s + z * c;
      return { l: x * c - z * s - w, r: x * c - z * s + w, lo: -d * tilt, hi: -d * tilt + b[4] * flat, d };
    });
    return seen.reduce((sum, a) => sum + Math.min(1, seen.reduce((n, o) => {
      if (o.d <= a.d) return n;
      const w = Math.min(a.r, o.r) - Math.max(a.l, o.l), h = Math.min(a.hi, o.hi) - Math.max(a.lo, o.lo);
      return w > 0 && h > 0 ? n + (w * h) / ((a.r - a.l) * (a.hi - a.lo)) : n;
    }, 0)), 0);
  };
  return VIEWS.map((az, i) => ({ az, cost: hidden(az) + i * 0.04 })).reduce((a, b) => (b.cost < a.cost ? b : a)).az;
}

// Pipes high above the floor stand on posts: at least every few metres, where nothing
// is in the way. Pipes that run side by side share a post.
function supports(done, boxes, skip) {
  const posts = [], free = (x, z, y0, y1, own) => { // is there room for a post
    const w = 0.12, b = [x - w, y0, z - w, x + w, y1, z + w];
    return !boxes.some((o) => overlap(b, [o.box[0] - 0.08, -1, o.box[2] - 0.08, o.box[3] + 0.08, o.box[4], o.box[5] + 0.08])) && !done.some((q) => q.S.some((s) => s !== own && overlap(b, span3(s, q.r + 0.04))));
  };
  for (const q of done.filter((x) => !skip.has(x.id)).sort((a, b) => b.r - a.r)) for (const s of q.S) {
    const k = s[0].findIndex((v, i) => !near(v, s[1][i])), y = s[0][1], L = dist(...s), o = k === 0 ? 2 : 0; if (k === 1 || y < 1.9 || L < 1.8) continue;
    const from = Math.min(s[0][k], s[1][k]), n = Math.max(1, Math.round(L / 4.2)), edge = Math.min(0.7, L / 3), step = n > 1 ? (L - 2 * edge) / (n - 1) : 0;
    for (let i = 0; i < n; i++) {
      const want = from + (n > 1 ? edge + i * step : L / 2), reach = Math.min(1.6, step ? step / 2 : L / 2 - 0.3), foot = y - q.r;
      let hold = null, least = Infinity;
      for (const p of posts) { // a post that is there already
        const along = Math.abs((k ? p.z : p.x) - want), aside = Math.abs((k ? p.x : p.z) - s[0][o]), here = k ? p.z : p.x;
        if (along > reach || here < from + 0.2 || here > from + L - 0.2 || aside > 1.1 || aside + along >= least || (foot > p.top && !free(p.x, p.z, p.top + 0.05, foot - 0.02, s))) continue;
        if (aside > 0.05 && done.some((r) => r.S.some((t) => t !== s && overlap([Math.min(p.x, k ? s[0][0] : here) - 0.04, foot - 0.12, Math.min(p.z, k ? here : s[0][2]) - 0.04, Math.max(p.x, k ? s[0][0] : here) + 0.04, foot - 0.02, Math.max(p.z, k ? here : s[0][2]) + 0.04], span3(t, r.r))))) continue;
        least = aside + along; hold = p;
      }
      if (hold) { hold.arms.push([k, r4(k ? s[0][0] - hold.x : s[0][2] - hold.z), r4(foot), q.r]); hold.top = Math.max(hold.top, foot); continue; }
      for (const d of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6]) {
        const v = want + d; if (Math.abs(d) > reach || v < from + 0.3 || v > from + L - 0.3) continue;
        const [x, z] = k ? [s[0][0], v] : [v, s[0][2]]; if (!free(x, z, 0, foot - 0.02, s)) continue;
        posts.push({ x: r4(x), z: r4(z), top: r4(foot), arms: [[k, 0, r4(foot), q.r]] }); break;
      }
    }
  }
  return posts;
}

// --- 3. Put together -------------------------------------------------------------
// Machines standing further apart leave more room for pipes, so try a few
// spacings and keep the tidiest result.
// onProgress gets a number from 0 to 1, it jumps to the end if an early try is clean.
export function toPlant(g, opt) { const { raw, report } = layout(g, opt); return { plant: resolve(raw), report }; }

// The same result as plain data, so that a worker can send it to the page.
export function layout(g, { gaps = [1.7, 2.3, 3], onProgress } = {}) {
  let best = null;
  for (const [i, gap] of gaps.entries()) { const r = build(g, gap, (laid) => onProgress?.((i + laid) / gaps.length)); if (!best || r.report.length < best.report.length) best = r; if (!r.report.length) break; }
  return best;
}

function build(g, gap, step) {
  const eq = g.equipment.map((e) => ({
    tag: e.tag, type: e.type, name: e.name, p2: [e.x, e.y], ...(e.mtbf ? { mtbf: e.mtbf } : {}), ...(e.standby ? { fix: true } : {}),
    o: { ...(e.options || {}), ...(TYPES[e.type].vessel ? { psv: !!e.reliefValve } : {}) },
  }));
  const by = Object.fromEntries(eq.map((e) => [e.tag, e]));
  for (const l of g.lines) for (const E of [l.from, l.to]) if (E.tag && by[E.tag].type === 'tank') (by[E.tag].o.use ??= []).push(E.port);

  const boxes = place(eq, gap).map((s) => ({ tag: s.e.tag, box: s.box }));
  const edge = r4(Math.max(...boxes.map((b) => b.box[3])) + 1.5);
  const ext = (k, i) => boxes.map((b) => b.box[i]).reduce((a, v) => (i < 3 ? Math.min(a, v) : Math.max(a, v))), world = [[ext(0, 0) - 2, edge], [2.6, Math.min(16, ext(1, 4) + 2)], [ext(2, 2) - 2, ext(2, 5) + 2]];
  const done = [], P = {}, openAt = {};
  const lay = (l) => { // find the best route for one line, next to everything already laid
    const r = Math.max(0.06, (l.dn / 1000) * 0.95), known = (E) => (E.tag ? [nozzle(by[E.tag], E.port)] : E.line ? tees(P[E.line], r) : null);
    const ends = [known(l.from), known(l.to)];
    ends.forEach((c, i) => { if (!c) ends[i] = [{ p: [edge, r4(3.4 + ((openAt[l.id] ??= Object.keys(openAt).length) % 6) * 0.6), r4(ends[1 - i]?.[0]?.p[2] ?? 0)], d: [-1, 0, 0] }]; });
    let best = null;
    const pairs = ends[0].flatMap((A) => ends[1].map((B) => ({ A, B, d: dist(A.p, B.p) }))).sort((a, b) => a.d - b.d).slice(0, 10);
    for (const { A, B } of pairs) {
      if (best && !best.bad) break;
      const c = route(A, B, r, done, boxes, [l.from.tag, l.to.tag], world, best?.cost);
      if (c && (!best || c.cost < best.cost)) best = c;
    }
    if (!best) throw new Error(`${l.id}: no route found`);
    step(Object.keys(P).length / g.lines.length);
    done.push((P[l.id] = { id: l.id, r, S: segs(best.pts), pts: best.pts, bad: best.bad }));
  };
  const queue = g.lines.slice().sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0) || b.dn - a.dn);
  for (let turns = 0; queue.length; turns++) {
    if (turns > 1000) throw new Error('These lines only hang on each other: ' + queue.map((l) => l.id).join(', '));
    const l = queue.shift();
    if ([l.from, l.to].some((E) => E.line && !P[E.line])) queue.push(l); else lay(l);
  }
  // Second look: take up lines that touch something and carry no branch, lay them again.
  const parents = new Set(g.lines.flatMap((l) => [l.from.line, l.to.line]));
  for (let pass = 0; pass < 2; pass++) for (const q of done.filter((x) => x.bad && !parents.has(x.id))) { done.splice(done.indexOf(q), 1); lay(g.lines.find((l) => l.id === q.id)); }
  const report = done.filter((q) => q.bad).map((q) => q.id);

  const pipes = g.lines.map((l) => {
    const q = P[l.id], end = (E, i) => (E.tag ? `${E.tag}.${E.port}` : [q.pts.at(i), l.path.at(i)]);
    return {
      id: l.id, dn: l.dn, svc: l.service, ...(l.main ? { main: 1 } : {}), ...(l.standby ? { fix: true } : {}),
      a: end(l.from, 0), b: end(l.to, -1), ...(l.from.port2 ? { a2: l.from.port2 } : {}), ...(l.to.port2 ? { to2: l.to.port2 } : {}),
      p3: dsl(q.pts, 'xyz'), p2: dsl(l.path, 'xy'), ...(l.from.label ? { start2: l.from.label } : {}), ...(l.to.label ? { end2: l.to.label } : {}),
    };
  });

  // Valves keep their line but move onto a straight piece of it in space.
  const taken = {};
  const valves = (g.valves || []).map((v) => {
    const spots = [];
    for (const [a, b] of P[v.line].S) if (dist(a, b) > 1.1) for (const f of [0.5, 0.3, 0.7]) spots.push(a.map((w, k) => r4(w + (b[k] - w) * f)));
    const used = (taken[v.line] ??= []), p = spots.find((s) => !used.some((o) => dist(o, s) < 1)) || spots[0] || P[v.line].pts[0];
    used.push(p);
    return { on: v.line, p3: p, p2: [v.x, v.y], t: v.kind === 'control' ? 'ctrl' : 'hand', ...(v.tag ? { tag: v.tag, name: v.name || v.tag } : {}), ...(v.standby ? { fix: true } : {}) };
  });

  const span = Math.max(...boxes.map(({ box: b }) => Math.max(-b[0], b[3], -b[2] * 1.6, b[5] * 1.6))), top = Math.max(...boxes.map((b) => b.box[4]));
  const raw = {
    id: g.id, name: g.name, drawing: g.drawing || 'IMPORT-100', outputName: g.outputName || 'Output',
    view: { az: sideView(boxes), pol: 60, dist: Math.max(40, span * 4.1), t: [0, Math.min(6, top * 0.35), 0] },
    eq, pipes, valves, inst: (g.instruments || []).map((i) => [i.letters, i.number, i.x, i.y, i.tx, i.ty]), notes: [],
    props: stands(supports(done, boxes, new Set(g.lines.filter((l) => l.standby).map((l) => l.id))), MAX_PARTS - eq.length - pipes.length - valves.length),
    services: g.services, needs: g.needs || {}, ...(g.stops ? { stops: g.stops } : {}), product: g.product, why: g.why || {},
  };
  return { raw, report };
}

// Posts as parts of the 3D stage that nobody can stop. They rise with the pipes from
// left to right, so neighbours form one part, as many as there is room for.
function stands(posts, room) {
  const n = Math.min(6, room, posts.length), out = []; if (n < 1) return out;
  posts.sort((a, b) => a.x - b.x);
  for (let i = 0; i < n; i++) { const some = posts.slice(Math.round((i * posts.length) / n), Math.round(((i + 1) * posts.length) / n)), x = r4(some.reduce((s, p) => s + p.x, 0) / some.length); out.push({ tag: `posts ${i}`, type: 'posts', at: [x, 0], o: { posts: some.map((p) => ({ ...p, x: r4(p.x - x) })) }, hidden: true }); }
  return out;
}

// --- 4. What is wrong with a graph, in words a person can act on ------------------
export const MAX_PARTS = 127; // columns of the state texture in src/scene/stage.js, minus the empty first one
export function lint(g) {
  const out = [], say = (level, where, text) => out.push({ level, where, text });
  const tags = new Set(), lines = new Set(g.lines.map((l) => l.id)), S = g.services || {};
  for (const t of [...g.equipment, ...(g.valves || [])].map((x) => x.tag)) if (t && t in {}) say('error', t, 'This tag cannot be used, please change it.');
  for (const e of g.equipment) {
    if (tags.has(e.tag)) say('error', e.tag, 'This tag appears twice.');
    tags.add(e.tag);
    if (!TYPES[e.type]) say('error', e.tag, `Unknown machine type "${e.type}".`);
    if (e.x < 0 || e.x > SHEET.w || e.y < 0 || e.y > SHEET.h) say('error', e.tag, 'Lies outside the sheet.');
    if (!g.lines.some((l) => l.from.tag === e.tag || l.to.tag === e.tag)) say('warn', e.tag, 'No line is connected.');
  }
  for (const l of g.lines) {
    for (const [k, E] of [['start', l.from], ['end', l.to]]) {
      const e = E.tag && g.equipment.find((x) => x.tag === E.tag);
      if (E.tag && !e) say('error', l.id, `The ${k} points at ${E.tag}, which is not on the drawing.`);
      else if (e && TYPES[e.type] && !TYPES[e.type].n3(e.options || {})[E.port]) say('error', l.id, `${E.tag} has no port "${E.port}".`);
      else if (E.line && !lines.has(E.line)) say('error', l.id, `The ${k} branches off ${E.line}, which is not on the drawing.`);
      else if (!E.tag && !E.line && !E.label) say('warn', l.id, `The ${k} is open.`);
    }
    if (!S[l.service] && l.main) say('error', l.id, `Unknown service "${l.service}".`); // side lines may have none
    if (!l.dn) say('error', l.id, 'No pipe size.');
  }
  for (const v of g.valves || []) if (!lines.has(v.line)) say('error', v.tag || 'Valve', `Sits on ${v.line}, which is not on the drawing.`);
  const parts = g.equipment.length + g.lines.length + (g.valves || []).length;
  if (parts > MAX_PARTS) say('error', 'Plant', `Has ${parts} machines, lines and valves. Redline can show at most ${MAX_PARTS}.`);
  const known = new Set([...tags, ...(g.valves || []).map((v) => v.tag)]);
  for (const [k, s] of Object.entries(S)) for (const q of s.groups || []) for (const t of [...Object.keys(q.m), ...Object.keys(q.fix || {})]) if (!known.has(t) && !S[t]) say('error', `Service ${k}`, `${t} is not on the drawing.`);
  for (const [t, n] of Object.entries(g.needs || {})) for (const k of n) if (!S[k]) say('error', t, `Needs the unknown service "${k}".`);
  for (const [t, n] of Object.entries(g.stops || {})) for (const k of n) if (!S[k]) say('error', t, `Stops with the unknown service "${k}".`);
  for (const [k, s] of Object.entries(S)) for (const u of [s.upstream || [], s.into || [], s.follows || []].flat()) if (!S[u]) say('error', `Service ${k}`, `Is connected to the unknown service "${u}".`);
  if (!S[g.product]) say('error', 'Output', 'Which service is the output of the plant?');
  if (!out.some((p) => p.level === 'error')) for (const t of contradictions(g)) say('warn', t, 'Without it nothing reaches the output, but the calculation says otherwise.');
  return out;
}
