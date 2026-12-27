// Small geometry for reading drawings. Points are [x, y], boxes [left, top, right, bottom].
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const unit = (a, b) => { const L = dist(a, b) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
export const dot = (u, v) => u[0] * v[0] + u[1] * v[1];
export const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const lengthOf = (pts) => { let L = 0; for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]); return L; };
export const median = (list) => list.slice().sort((a, b) => a - b)[Math.floor(list.length / 2)];

export function boxOf(pts) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
}
export const join = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
export const grow = (b, d) => [b[0] - d, b[1] - d, b[2] + d, b[3] + d];
export const has = (b, p) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
export const holds = (a, b) => b[0] >= a[0] && b[1] >= a[1] && b[2] <= a[2] && b[3] <= a[3];
export const centre = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
export const wide = (b) => b[2] - b[0], tall = (b) => b[3] - b[1];
export const sizeOf = (b) => Math.max(b[2] - b[0], b[3] - b[1]);
export const gapOf = (a, b) => Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
export const meets = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

export const segments = (pts, closed) => { const out = []; for (let i = 1; i < pts.length; i++) out.push([pts[i - 1], pts[i]]); if (closed && pts.length > 2 && dist(pts[0], pts.at(-1)) > 1e-6) out.push([pts.at(-1), pts[0]]); return out; };
// The closest point of a stroke: { p, d, i, t }, i is the piece and t the place on it.
export function nearest(pts, p, closed = false) {
  let best = { p: pts[0], d: Infinity, i: 0, t: 0 };
  const n = pts.length + (closed ? 1 : 0);
  for (let i = 1; i < n; i++) {
    const a = pts[i - 1], b = pts[i % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    const t = L ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0, q = [a[0] + dx * t, a[1] + dy * t], d = dist(p, q);
    if (d < best.d) best = { p: q, d, i: i - 1, t };
  }
  return best;
}
// Where the piece ab meets cd: the place on ab from 0 to 1, or null.
export function crossing([a, b], [c, d]) {
  const D = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]); if (Math.abs(D) < 1e-9) return null;
  const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / D, u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / D;
  return t >= -1e-6 && t <= 1 + 1e-6 && u >= -1e-6 && u <= 1 + 1e-6 ? t : null;
}
export function inside(poly, [x, y]) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [c, d] = poly[j]; if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) r = !r; }
  return r;
}
export const area = (p) => Math.abs(p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y; }, 0)) / 2;
// The points where a closed shape really turns.
export function corners(pts) {
  const p = pts.filter((q, i) => dist(q, pts[(i + 1) % pts.length]) > 1e-3), n = p.length;
  return n < 3 ? p : p.filter((q, i) => { const a = p[(i + n - 1) % n], b = p[(i + 1) % n], c = (q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0]); return Math.abs(c) > 0.03 * dist(a, q) * dist(q, b); });
}
export const flat = ([a, b], tol = 0.02) => Math.abs(a[1] - b[1]) <= tol * Math.abs(a[0] - b[0]) + 1e-6;
export const upright = ([a, b], tol = 0.02) => Math.abs(a[0] - b[0]) <= tol * Math.abs(a[1] - b[1]) + 1e-6;
export const square = (s, tol) => flat(s, tol) || upright(s, tol); // runs along an axis

// Finds things by place, so that large drawings stay fast.
const CELLS = 10_000; // what covers more cells than this is kept aside, a file may hold any number
export class Grid {
  constructor(size) { this.size = size; this.cells = new Map(); this.big = []; this.all = []; }
  wide(b) { const s = this.size; return !((Math.floor(b[2] / s) - Math.floor(b[0] / s) + 1) * (Math.floor(b[3] / s) - Math.floor(b[1] / s) + 1) <= CELLS); }
  each(b, f) { const s = this.size; for (let i = Math.floor(b[0] / s); i <= Math.floor(b[2] / s); i++) for (let j = Math.floor(b[1] / s); j <= Math.floor(b[3] / s); j++) f(`${i},${j}`); }
  add(b, item) {
    const e = { b, item }; this.all.push(e);
    if (this.wide(b)) this.big.push(e); else this.each(b, (k) => { let c = this.cells.get(k); if (!c) this.cells.set(k, (c = [])); c.push(e); });
    return this;
  }
  near(b) {
    const out = new Set(), take = (list) => { for (const e of list) if (meets(e.b, b)) out.add(e.item); };
    if (this.wide(b)) take(this.all); else { take(this.big); this.each(b, (k) => take(this.cells.get(k) ?? [])); }
    return out;
  }
}
