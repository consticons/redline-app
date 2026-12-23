// Soft shadows where machines, pipes and floor come close to each other. The four
// plants of the website have them baked (public/ao). For every other plant they are
// worked out here, roughly, in the worker that builds it: the plant becomes a grid
// of small cubes, and every corner looks around how much of it is in the way.
import { assemble, FLOOR } from './build.js';

const CELL = 0.2, FAR = 3.2, RAYS = 40;
const DIRS = Array.from({ length: RAYS }, (_, i) => { const y = 1 - (2 * i + 1) / RAYS, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
const STEPS = []; for (let t = CELL * 0.5; t < FAR; t *= 1.22) STEPS.push(t + CELL * 0.5);

export function shade(pl, solids) {
  const b = assemble(pl, solids), parts = [b.st, b.sp, b.pg], hidden = new Set(b.els.flatMap((e, i) => (e?.fix ? [i] : []))); // a standby that is not there yet throws no shadow
  const lo = [Infinity, 0, Infinity], hi = [-Infinity, 0, -Infinity];
  for (const g of parts) { const p = g.attributes.position.array; for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { if (p[i + k] < lo[k]) lo[k] = p[i + k]; if (p[i + k] > hi[k]) hi[k] = p[i + k]; } }
  const o = [lo[0] - 1, -CELL, lo[2] - 1], [nx, ny, nz] = [0, 1, 2].map((k) => Math.ceil((hi[k] + 1 - o[k]) / CELL)), full = new Float32Array(nx * ny * nz);

  // how much surface runs through every cube
  for (const g of parts) {
    const p = g.attributes.position.array, id = g.attributes.aId.array, x = g.index?.array, n = x ? x.length : p.length / 3;
    for (let i = 0; i < n; i += 3) {
      const [A, B, C] = x ? [x[i], x[i + 1], x[i + 2]] : [i, i + 1, i + 2]; if (hidden.has(id[A * 2])) continue;
      const a = A * 3, ux = p[B * 3] - p[a], uy = p[B * 3 + 1] - p[a + 1], uz = p[B * 3 + 2] - p[a + 2], vx = p[C * 3] - p[a], vy = p[C * 3 + 1] - p[a + 1], vz = p[C * 3 + 2] - p[a + 2];
      const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; if (area < 1e-7) continue;
      const m = Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) / (CELL * 0.6))), part = area / (m * m) / (CELL * CELL);
      for (let s = 0; s < m; s++) for (let t = 0; t < m; t++) {
        let f = (s + 0.5) / m, h = (t + 0.5) / m; if (f + h > 1) { f = 1 - f; h = 1 - h; }
        full[(((p[a] + ux * f + vx * h - o[0]) / CELL | 0) * ny + ((p[a + 1] + uy * f + vy * h - o[1]) / CELL | 0)) * nz + ((p[a + 2] + uz * f + vz * h - o[2]) / CELL | 0)] += part;
      }
    }
  }
  for (let i = 0; i < full.length; i++) full[i] = Math.min(1, full[i] * 0.9);

  // how open the view is from a point, 0 to 255
  const open = (x, y, z, a, b, c) => {
    let sum = 0, all = 0; x += a * CELL * 1.2; y += b * CELL * 1.2; z += c * CELL * 1.2;
    for (const [dx, dy, dz] of DIRS) {
      const w = dx * a + dy * b + dz * c; if (w < 0.12) continue;
      let light = 1; all += w;
      for (const t of STEPS) {
        const Y = y + dy * t; if (Y < 0) { light *= 0.35 + 0.65 * Math.min(1, t / FAR); break; } // the floor is dark, but not black
        const i = Math.floor((x + dx * t - o[0]) / CELL), j = Math.floor((Y - o[1]) / CELL), k = Math.floor((z + dz * t - o[2]) / CELL); if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) break;
        const f = full[(i * ny + j) * nz + k]; if (f) { light *= 1 - f * (1 - 0.7 * t / FAR); if (light < 0.05) break; }
      }
      sum += w * light;
    }
    return Math.round(22 + 233 * (all ? sum / all : 1));
  };
  const count = parts.reduce((s, g) => s + g.attributes.position.count, 0), out = new Uint8Array(count + FLOOR.nx * FLOOR.nz), seen = new Map(); let at = 0;
  for (const g of parts) {
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) { // neighbouring triangles share their corners
      const key = ((Math.round((p[i] + 40) * 50) * 1024 + Math.round(p[i + 1] * 50)) * 4096 + Math.round((p[i + 2] + 40) * 50)) * 27 + Math.round(n[i] * 1.4 + 1) * 9 + Math.round(n[i + 1] * 1.4 + 1) * 3 + Math.round(n[i + 2] * 1.4 + 1);
      let v = seen.get(key); if (v === undefined) seen.set(key, (v = open(p[i], p[i + 1], p[i + 2], n[i], n[i + 1], n[i + 2]))); out[at++] = v;
    }
  }
  // the floor at a quarter of the points, the rest lies between them
  const W = FLOOR.nx / 2, D = FLOOR.nz / 2, rough = new Uint8Array(W * D);
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) rough[z * W + x] = open(FLOOR.x0 + ((x + 0.5) / W) * FLOOR.w, 0.02, FLOOR.z0 + ((z + 0.5) / D) * FLOOR.d, 0, 1, 0);
  for (let z = 0; z < FLOOR.nz; z++) for (let x = 0; x < FLOOR.nx; x++) {
    const X = Math.max(0, Math.min(W - 1.001, (x - 0.5) / 2)), Z = Math.max(0, Math.min(D - 1.001, (z - 0.5) / 2)), i = X | 0, j = Z | 0, f = X - i, h = Z - j, k = j * W + i;
    out[at++] = (rough[k] * (1 - f) + rough[k + 1] * f) * (1 - h) + (rough[k + W] * (1 - f) + rough[k + W + 1] * f) * h;
  }
  return out;
}
