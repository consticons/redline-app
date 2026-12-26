// Turns a plant description into vertex buffers.
import * as THREE from 'three';
import { Geo, ROLES, mat } from './geom.js';
import { TYPES } from './types.js';
import { toGround, len } from '../plants/index.js';

const MAIN = ROLES.indexOf('main'), AUX = ROLES.indexOf('aux');
export const FLOOR = { x0: -20, z0: -14, w: 40, d: 28, nx: 320, nz: 224 };

function valve(g, v) {
  const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); if (v.dir3 === 0) q.setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)); if (v.dir3 === 2) q.setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)); m.makeRotationFromQuaternion(q);
  const R = Math.max(v.r, 0.09), L = R * 1.7; const add = (r, geo, M) => g.add(r, geo, new THREE.Matrix4().multiplyMatrices(m, M));
  const y0 = v.p3[1]; g.frame = mat(v.p3[0], y0, v.p3[2]);
  add('steel', new THREE.CylinderGeometry(R * 0.95, R * 1.75, L, 28, 2), mat(0, -L / 2, 0)); add('steel', new THREE.CylinderGeometry(R * 1.75, R * 0.95, L, 28, 2), mat(0, L / 2, 0)); for (const s of [-1, 1]) add('steel', new THREE.CylinderGeometry(R * 1.7, R * 1.7, 0.07, 28), mat(0, s * (L + 0.02), 0));
  if (v.t === 'ctrl') { if (v.dir3 === 1) { g.cz('steel', 0, 0, 0.36, 0.06, 0.5, 14); g.cz('main', 0, 0, 0.66, 0.32, 0.14, 36); g.dome('main', 0, 0, 0.72, 0.32, 0.5, 'z'); } else { g.cy('steel', 0, 0.36, 0, 0.06, 0.55, 14); g.cy('main', 0, 0.66, 0, 0.32, 0.14, 36); g.dome('main', 0, 0.72, 0, 0.32, 0.5); } }
  else if (v.dir3 === 1) { g.cz('steel', 0, 0, 0.36, 0.035, 0.62, 12); g.tor('dark', 0, 0, 0.64, 0.2, 0.03, 'z', 36, 8); g.box('dark', 0, 0, 0.64, 0.38, 0.035, 0.03); g.box('dark', 0, 0, 0.64, 0.035, 0.38, 0.03); }
  else { g.cy('steel', 0, 0.36, 0, 0.035, 0.62, 12); g.tor('dark', 0, 0.64, 0, 0.2, 0.03, 'y', 36, 8); g.box('dark', 0, 0.64, 0, 0.38, 0.03, 0.035); g.box('dark', 0, 0.64, 0, 0.035, 0.03, 0.38); }
}

// Rounded centre line in 3D, with the matching point on the 2D line at the same fraction.
function centreline(q) {
  const P = q.p3.map((p) => new THREE.Vector3(...p)), b = q.r * 2.2, out = [];
  const line = (a, c) => { const n = Math.max(1, Math.ceil(a.distanceTo(c) / 0.55)); for (let i = 0; i <= n; i++) out.push(a.clone().lerp(c, i / n)); };
  let cur = P[0].clone(); for (let i = 1; i < P.length - 1; i++) { const d1 = P[i].clone().sub(P[i - 1]).normalize(), d2 = P[i + 1].clone().sub(P[i]).normalize(); const k = Math.min(b, P[i].distanceTo(P[i - 1]) * 0.49, P[i].distanceTo(P[i + 1]) * 0.49); const a = P[i].clone().addScaledVector(d1, -k), c = P[i].clone().addScaledVector(d2, k); line(cur, a); for (let j = 1; j < 8; j++) { const t = (j / 8) * Math.PI / 2, s = Math.sin(t), co = 1 - Math.cos(t); out.push(a.clone().addScaledVector(d1, k * s).addScaledVector(d2, k * co)); } cur = c; } line(cur, P.at(-1));
  const pts = out.filter((p, i) => !i || p.distanceTo(out[i - 1]) > 1e-4); let L = 0; const s = pts.map((p, i) => (L += i ? p.distanceTo(pts[i - 1]) : 0)); if (!L) pts.push(pts[0].clone()); // a pipe without length, both its ends lie on one spot
  const S = L ? s.map((v) => v / L) : [0, 1];
  // add the corners of the 2D line so it stays crisp when flat
  const l2 = len(q.p2), c2 = []; let a = 0; for (let i = 1; i < q.p2.length - 1; i++) { a += Math.hypot(q.p2[i][0] - q.p2[i - 1][0], q.p2[i][1] - q.p2[i - 1][1]); for (const e of [-3, 0, 3]) c2.push((a + e) / l2); }
  const at3 = (t) => { let i = 1; while (i < S.length - 1 && S[i] < t) i++; const f = (t - S[i - 1]) / (S[i] - S[i - 1] || 1); return pts[i - 1].clone().lerp(pts[i], Math.max(0, Math.min(1, f))); };
  const at2 = (t) => { let d = t * l2; for (let i = 1; i < q.p2.length; i++) { const A = q.p2[i - 1], B = q.p2[i], m = Math.hypot(B[0] - A[0], B[1] - A[1]); if (d <= m || i === q.p2.length - 1) { const f = m ? Math.min(1, d / m) : 0; return [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f]; } d -= m; } };
  const all = [...S.map((v, i) => [v, pts[i]]), ...c2.filter((t) => t > 0.001 && t < 0.999).map((t) => [t, at3(t)])].sort((x, y) => x[0] - y[0]).filter((x, i, r) => !i || x[0] - r[i - 1][0] > 1e-5);
  return all.map(([t, p]) => { const [X, Z] = toGround(at2(t)); return { s: t, a: p, b: new THREE.Vector3(X, 0.03, Z) }; });
}

// Building a plant has two halves. The heavy one (hundreds of thousands of
// corners) is plain numbers, so a worker can do it while the page stays usable.
// It hands over control after every machine, for browsers without the worker.
export function* solids(pl) {
  const st = new Geo(), sp = new Geo(), boxes = []; let id = 1;
  for (const e of pl.eq) { const g = new Geo().at(id++, e.at[0], e.at[1], e.rot || 0); TYPES[e.type].build(g, { ...e.o, use: e.o.use || [] }); boxes.push(split(g, st, sp)); yield; }
  for (const v of pl.valves) { const g = new Geo(); g.id = id++; valve(g, v); boxes.push(split(g, st, sp)); yield; }
  for (const e of pl.props || []) { const g = new Geo().at(id++, e.at[0], e.at[1]); TYPES[e.type].build(g, e.o); boxes.push(split(g, st, sp)); yield; }
  const pack = (g) => { const n = g.role.length, m = new Float32Array(n * 2); for (let i = 0; i < n; i++) { m[i * 2] = g.eid[i]; m[i * 2 + 1] = g.role[i]; } return { position: new Float32Array(g.pos), normal: new Float32Array(g.nor), aId: m }; };
  const a = pack(st); yield; return { st: a, sp: { ...pack(sp), aSpin: new Float32Array(sp.spin) }, boxes };
}

// The light half: names, pipes and buffers, on the page itself.
export function assemble(pl, data) {
  const ids = {}, els = [null]; const reg = (tag, rec) => { ids[tag] = els.length; els.push({ tag, ...rec }); return ids[tag]; }; const box = () => { const b = data.boxes[els.length - 1]; return new THREE.Box3(new THREE.Vector3(...b.slice(0, 3)), new THREE.Vector3(...b.slice(3))); };
  for (const e of pl.eq) reg(e.tag, { kind: 'eq', at: e.at, c2: e.p2 ? toGround(e.p2) : e.at, fix: e.fix, hidden: e.hidden, e, box: box() });
  for (const v of pl.valves) reg(v.tag, { kind: 'valve', at: [v.p3[0], v.p3[2]], c2: toGround(v.p2), fix: v.fix, listed: v.listed, v, box: box() });
  for (const e of pl.props || []) reg(e.tag, { kind: 'eq', at: e.at, c2: e.at, hidden: true, e, box: box() }); // things that only stand there
  const pipes = pl.pipes.map((q) => { const id = reg(q.id, { kind: 'pipe', q, at: [0, 0], c2: [0, 0], fix: q.fix }); return { id, q, line: centreline(q), n: q.r > 0.13 ? 22 : 14, role: q.main ? MAIN : AUX }; });
  const mk = (d) => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(d.position, 3)); b.setAttribute('normal', new THREE.BufferAttribute(d.normal, 3)); b.setAttribute('aId', new THREE.BufferAttribute(d.aId, 2)); b.setAttribute('aAo', new THREE.BufferAttribute(new Uint8Array(d.position.length / 3).fill(255), 1, true)); return b; };
  const G = mk(data.st), S = mk(data.sp); S.setAttribute('aSpin', new THREE.BufferAttribute(data.sp.aSpin, 4));
  // pipes: one indexed, updatable buffer
  let nv = 0, ni = 0; for (const p of pipes) { p.o = nv; nv += p.line.length * (p.n + 1); ni += (p.line.length - 1) * p.n * 6; }
  const PG = new THREE.BufferGeometry(), idx = new Uint32Array(ni), aId = new Float32Array(nv * 2), aS = new Float32Array(nv); let k = 0;
  for (const p of pipes) { const w = p.n + 1; p.line.forEach((l, i) => { for (let j = 0; j < w; j++) { const v = p.o + i * w + j; aId[v * 2] = p.id; aId[v * 2 + 1] = p.role; aS[v] = l.s; if (i && j < p.n) { const a = v - w, b = v; idx.set([a, b, a + 1, b, b + 1, a + 1], k); k += 6; } } }); }
  PG.setIndex(new THREE.BufferAttribute(idx, 1)); PG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage)); PG.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage)); PG.setAttribute('aId', new THREE.BufferAttribute(aId, 2)); PG.setAttribute('aS', new THREE.BufferAttribute(aS, 1)); PG.setAttribute('aAo', new THREE.BufferAttribute(new Uint8Array(nv).fill(255), 1, true));
  const out = { pl, ids, els, st: G, sp: S, pg: PG, pipes }; morphPipes(out, () => 1); return out;
}
export function buildPlant(pl) { const g = solids(pl); let r = g.next(); while (!r.done) r = g.next(); return assemble(pl, r.value); }

function split(g, st, sp) { // sorts corners into still and turning parts, returns the box around them
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], n = g.role.length;
  for (let i = 0; i < n; i++) { const t = g.spin[i * 4 + 3] ? sp : st; for (let k = 0; k < 3; k++) { const v = g.pos[i * 3 + k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; t.pos.push(v); t.nor.push(g.nor[i * 3 + k]); } t.role.push(g.role[i]); t.eid.push(g.eid[i]); if (t === sp) for (let k = 0; k < 4; k++) t.spin.push(g.spin[i * 4 + k]); }
  return b;
}

const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), C = [], RAD = [];
// m(x) gives how far a point at plan position x has risen: 0 = drawing, 1 = plant
export function morphPipes(b, m) {
  const P = b.pg.attributes.position.array, Q = b.pg.attributes.normal.array;
  for (const p of b.pipes) { const l = p.line, n = l.length, w = p.n + 1, r2 = p.q.main ? 0.046 : 0.03;
    for (let i = 0; i < n; i++) { const t = m(l[i].a.x), e = l[i]; (C[i] ??= new THREE.Vector3()).lerpVectors(e.b, e.a, t); const lift = Math.sin(t * Math.PI) * 0.8; C[i].y += lift; RAD[i] = r2 + (p.q.r - r2) * t * t; }
    N.set(0, 1, 0); T.subVectors(C[1], C[0]).normalize(); if (Math.abs(T.y) > 0.9) N.set(1, 0, 0); N.addScaledVector(T, -N.dot(T)).normalize();
    for (let i = 0; i < n; i++) { const a = C[Math.max(0, i - 1)], c = C[Math.min(n - 1, i + 1)]; T.subVectors(c, a); if (T.lengthSq() < 1e-10) T.set(1, 0, 0); T.normalize(); N.addScaledVector(T, -N.dot(T)); if (N.lengthSq() < 1e-6) N.set(T.y, T.z, T.x).addScaledVector(T, -(T.y * T.x + T.z * T.y + T.x * T.z)); N.normalize(); B.crossVectors(T, N);
      for (let j = 0; j < w; j++) { const an = (j / p.n) * Math.PI * 2, co = Math.cos(an), s = Math.sin(an), v = (p.o + i * w + j) * 3, nx = N.x * co + B.x * s, ny = N.y * co + B.y * s, nz = N.z * co + B.z * s; Q[v] = nx; Q[v + 1] = ny; Q[v + 2] = nz; P[v] = C[i].x + nx * RAD[i]; P[v + 1] = C[i].y + ny * RAD[i]; P[v + 2] = C[i].z + nz * RAD[i]; } } }
  b.pg.attributes.position.needsUpdate = b.pg.attributes.normal.needsUpdate = true;
}
export function applyAO(b, buf) { const u = new Uint8Array(buf), a = b.st.attributes.aAo, s = b.sp.attributes.aAo, p = b.pg.attributes.aAo; const need = a.count + s.count + p.count + FLOOR.nx * FLOOR.nz; if (u.length !== need) { console.warn('ao size', u.length, need); return null; } a.array.set(u.subarray(0, a.count)); s.array.set(u.subarray(a.count, a.count + s.count)); p.array.set(u.subarray(a.count + s.count, a.count + s.count + p.count)); a.needsUpdate = s.needsUpdate = p.needsUpdate = true; return u.slice(a.count + s.count + p.count); }
