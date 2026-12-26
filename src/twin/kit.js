// Building blocks for the shapes: boxes, cylinders, domes and pipes, written straight
// into arrays the graphics card can read. No three.js, so it runs in a worker.
export const ROLES = ['body', 'base', 'steel', 'dark', 'main', 'aux', 'light', 'sign'];
const ROLE = Object.fromEntries(ROLES.map((r, i) => [r, i]));
const AXIS = { x: [[0, 1, 0], [0, 0, 1], [1, 0, 0]], y: [[0, 0, 1], [1, 0, 0], [0, 1, 0]], z: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }; // two directions around it, and along it

// A growing list of corners and triangles. aInfo holds role and how dark a corner is, aId the element.
export class Mesh {
  constructor() { this.n = 0; this.pos = new Float32Array(3000); this.nor = new Int8Array(4000); this.info = new Uint8Array(4000); this.id = new Float32Array(1000); this.index = []; }
  room(more) {
    if ((this.n + more) * 3 <= this.pos.length) return; const cap = Math.max(this.n + more, (this.pos.length / 3) * 2), big = (T, a, k) => { const b = new T(cap * k); b.set(a); return b; };
    this.pos = big(Float32Array, this.pos, 3); this.nor = big(Int8Array, this.nor, 4); this.info = big(Uint8Array, this.info, 4); this.id = big(Float32Array, this.id, 1);
  }
  done() { const n = this.n; return { position: this.pos.slice(0, n * 3), normal: this.nor.slice(0, n * 4), info: this.info.slice(0, n * 4), id: this.id.slice(0, n), index: n > 65535 ? new Uint32Array(this.index) : new Uint16Array(this.index) }; }
}

export class Kit {
  // Everything goes into `mesh`, small things that nobody sees from far away into `small`.
  constructor(mesh, small = mesh) { this.mesh = this.big = mesh; this.small = small; this.at(0, 0, 0, 1); }
  at(id, x, z, face) { this.id = id; this.x = x; this.z = z; this.f = face; return this; } // face -1 turns it around
  fine(fn) { this.mesh = this.small; fn(); this.mesh = this.big; }
  point(role, x, y, z, a, b, c) {
    const m = this.mesh, i = m.n++, f = this.f; m.pos[i * 3] = this.x + f * x; m.pos[i * 3 + 1] = y; m.pos[i * 3 + 2] = this.z + f * z;
    m.nor[i * 4] = f * a * 127; m.nor[i * 4 + 1] = b * 127; m.nor[i * 4 + 2] = f * c * 127; m.info[i * 4] = ROLE[role]; m.info[i * 4 + 1] = 255 * (0.45 + 0.55 * Math.min(1, y / 1.6)); m.id[i] = this.id; return i; // darker close to the ground
  }
  box(role, x, y, z, w, h, d) { // around its centre
    const m = this.mesh; m.room(24);
    for (let k = 0; k < 3; k++) for (const s of [-1, 1]) {
      const n = [0, 0, 0], c = [], u = (k + 1) % 3, v = (k + 2) % 3, half = [w / 2, h / 2, d / 2]; n[k] = s;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [x, y, z]; p[k] += s * half[k]; p[u] += a * half[u]; p[v] += b * half[v]; c.push(this.point(role, ...p, ...n)); }
      if (s > 0) m.index.push(c[0], c[1], c[2], c[0], c[2], c[3]); else m.index.push(c[0], c[2], c[1], c[0], c[3], c[2]);
    }
  }
  // A cylinder or cone around its centre. r1: radius at the far end. open: without lids.
  tube(role, axis, x, y, z, r0, len, { r1 = r0, open = false, n = Math.round(Math.min(40, Math.max(8, 9 + Math.max(r0, r1) * 12))) } = {}) {
    const m = this.mesh, [U, V, W] = AXIS[axis], slope = (r0 - r1) / len, k = 1 / Math.hypot(1, slope); m.room(n * 4 + 8);
    const ring = (t, r, flat) => { const c = []; for (let i = 0; i <= n; i++) { const a = (i / n) * 6.283185, co = Math.cos(a), si = Math.sin(a), d = [0, 1, 2].map((q) => U[q] * co + V[q] * si); c.push(this.point(role, x + d[0] * r + W[0] * t, y + d[1] * r + W[1] * t, z + d[2] * r + W[2] * t, ...(flat ? W.map((w) => w * flat) : d.map((v, q) => (v + W[q] * slope) * k)))); } return c; };
    const a = ring(-len / 2, r0), b = ring(len / 2, r1); for (let i = 0; i < n; i++) m.index.push(a[i], a[i + 1], b[i + 1], a[i], b[i + 1], b[i]);
    if (!open) for (const [t, r, s] of [[-len / 2, r0, -1], [len / 2, r1, 1]]) if (r > 0.01) { const c = ring(t, r, s); for (let i = 1; i < n - 1; i++) s > 0 ? m.index.push(c[0], c[i], c[i + 1]) : m.index.push(c[0], c[i + 1], c[i]); }
  }
  // Half an ellipsoid on a flat face, dir: 1 or -1 along the axis, k: how high for its radius.
  dome(role, axis, x, y, z, r, k = 0.35, dir = 1) {
    const m = this.mesh, [U, V, W] = AXIS[axis], n = Math.round(Math.min(40, Math.max(8, 9 + r * 12))), rows = 5; m.room((n + 1) * (rows + 1)); let last = null;
    for (let j = 0; j <= rows; j++) {
      const b = (j / rows) * 1.5708, cb = Math.cos(b), sb = Math.sin(b), c = [], q = Math.hypot(cb, sb / k);
      for (let i = 0; i <= n; i++) { const a = (i / n) * 6.283185, d = [0, 1, 2].map((t) => U[t] * Math.cos(a) + V[t] * Math.sin(a)); c.push(this.point(role, ...[x, y, z].map((v, t) => v + d[t] * r * cb + W[t] * dir * r * k * sb), ...d.map((v, t) => (v * cb + (W[t] * dir * sb) / k) / q))); }
      if (last) for (let i = 0; i < n; i++) dir > 0 ? m.index.push(last[i], last[i + 1], c[i + 1], last[i], c[i + 1], c[i]) : m.index.push(last[i], c[i + 1], last[i + 1], last[i], c[i], c[i + 1]);
      last = c;
    }
  }
  bar(role, a, b, t = 0.05) { const d = [0, 1, 2].map((k) => Math.abs(b[k] - a[k])); this.box(role, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, d[0] + t, d[1] + t, d[2] + t); } // along one axis
  rail(points, y, h = 1.05) { this.fine(() => { for (let i = 1; i < points.length; i++) { const [a, b] = [points[i - 1], points[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 1.3)); for (const k of [1, 0.52]) this.bar('steel', [a[0], y + h * k, a[1]], [b[0], y + h * k, b[1]], 0.045); for (let j = 0; j < n + (i === points.length - 1 ? 1 : 0); j++) { const f = j / n, x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f; this.bar('steel', [x, y, z], [x, y + h, z], 0.045); } } }); }
  ringRail(x, z, r, y, h = 1.05) { this.fine(() => { const n = Math.max(8, Math.round(r * 5)); for (let i = 0; i < n; i++) { const a = (i / n) * 6.283185; this.box('steel', x + Math.cos(a) * r, y + h / 2, z + Math.sin(a) * r, 0.045, h, 0.045); } for (const k of [1, 0.52]) this.hoop('steel', x, y + h * k, z, r, 0.05); }); }
  hoop(role, x, y, z, r, t = 0.06, axis = 'y') { this.tube(role, axis, x, y, z, r, t, { open: true }); }
  ladder(x, z, y0, y1, along = 'x') { this.fine(() => { const [a, b] = along === 'x' ? [0.22, 0] : [0, 0.22]; for (const s of [-1, 1]) this.bar('steel', [x + s * a, y0, z + s * b], [x + s * a, y1, z + s * b], 0.045); for (let y = y0 + 0.3; y < y1; y += 0.32) this.bar('steel', [x - a, y, z - b], [x + a, y, z + b], 0.03); }); }
  flange(axis, x, y, z, r) { this.tube('steel', axis, x, y, z, r * 1.75, Math.max(0.03, r * 0.4), { n: 14 }); }
}
