// How the pipes run. As in a real plant: a short pipe goes the direct way, every other
// one rises to the pipe rack, runs along it on a track of its own and comes down again.
// Pipes along the rack and pipes across it have different heights, so they pass each
// other without touching. Every way is tested against everything that is there already.
import { TIERS, CROSS, MAIN } from './place.js';

const GAP = 0.05, LEG = 6; // air between two pipes, and between two frames of a rack, in metres
const near = (a, b) => Math.abs(a - b) < 1e-4;
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const length = (p) => { let s = 0; for (let i = 1; i < p.length; i++) s += dist(p[i - 1], p[i]); return s; };
export function tidy(points) { // no point twice, none in the middle of a straight run
  const o = [];
  for (const p of points) {
    if (o.length && p.every((v, k) => near(v, o.at(-1)[k]))) continue;
    if (o.length > 1) { const a = o.at(-2), b = o.at(-1), k = [0, 1, 2].filter((i) => !near(a[i], b[i])), j = [0, 1, 2].filter((i) => !near(b[i], p[i])); if (k.length === 1 && j.length === 1 && k[0] === j[0] && (b[k[0]] - a[k[0]]) * (p[k[0]] - b[k[0]]) > 0) o.pop(); }
    o.push(p);
  }
  return o;
}
const turnsBack = (p) => { for (let i = 2; i < p.length; i++) { let dot = 0, a = 0, b = 0; for (let k = 0; k < 3; k++) { const u = p[i - 1][k] - p[i - 2][k], v = p[i][k] - p[i - 1][k]; dot += u * v; a += u * u; b += v * v; } if (dot < -0.99 * Math.sqrt(a * b)) return true; } return false; };
const tube = (a, b, r) => [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.min(a[2], b[2]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r, Math.max(a[2], b[2]) + r];

// Everything that takes up room, sorted into squares on the ground.
export class Space {
  constructor(cell = 3) { this.cell = cell; this.squares = new Map(); }
  each(b, fn) { const c = this.cell; for (let i = Math.floor(b[0] / c); i <= Math.floor(b[3] / c); i++) for (let j = Math.floor(b[2] / c); j <= Math.floor(b[5] / c); j++) if (fn(i * 65536 + j)) return true; return false; }
  add(box, id) { const o = { box, id }; this.each(box, (k) => { const s = this.squares.get(k); if (s) s.push(o); else this.squares.set(k, [o]); }); }
  hit(b, skip) { return this.each(b, (k) => this.squares.get(k)?.some(({ box: o, id }) => !skip.has(id) && b[0] < o[3] && b[3] > o[0] && b[1] < o[4] && b[4] > o[1] && b[2] < o[5] && b[5] > o[2])); }
}

export class Router {
  constructor(space, rows, main) { Object.assign(this, { space, rows, main }); this.tracks = rows.map(() => []); this.mainTracks = []; this.none = new Set(); }
  clear(points, r, skip) { for (let i = 1; i < points.length; i++) if (this.space.hit(tube(points[i - 1], points[i], r + GAP), skip)) return false; return true; }
  lay(points, r, id) { for (let i = 1; i < points.length; i++) this.space.add(tube(points[i - 1], points[i], r), id); }

  // A track along a rack that is free from a to b. want: on which side it would be best.
  track(list, heights, a, b, r, want) {
    if (a > b) [a, b] = [b, a]; a -= 0.6; b += 0.6; let best = null, least = Infinity;
    const free = (t) => t.r >= r - 0.02 && !t.spans.some(([u, v]) => u < b && v > a);
    heights.forEach((h, tier) => {
      const mine = list.filter((t) => t.tier === tier); for (const t of mine) { const c = tier * 1.4 + Math.abs(t.at - want) * 0.5 + (t.r - r) * 4; if (c < least && free(t)) { least = c; best = t; } }
      const lo = Math.min(tier * 0.17, ...mine.map((t) => t.at - t.r)), hi = Math.max(tier * 0.17, ...mine.map((t) => t.at + t.r));
      for (const at of mine.length ? [hi + 0.13 + r, lo - 0.13 - r] : [tier * 0.17]) { const c = 1.2 + tier * 1.4 + Math.abs(at - want) * 0.5 + Math.max(0, Math.abs(at) - 2.5) * 1.5; if (c < least) { least = c; best = { tier, at, r, spans: [] }; } }
    });
    return best;
  }
  take(list, t, a, b) { if (!list.includes(t)) list.push(t); t.spans.push([Math.min(a, b) - 0.15, Math.max(a, b) + 0.15]); }

  book(way) { for (const [list, t, a, b] of way.take || []) this.take(list, t, a, b); }

  // The ways from the end of a pipe to a place across the rack, the shortest first.
  *rises(T, y, z) {
    const { s, face = 0 } = T, over = T.front !== undefined && s[1] > y - 0.3 && T.top;
    for (const out of face && (over || !T.top) ? [0, 0.35, 0.7, 1.05, 1.4] : [0]) for (let k = 0; k < 41; k++) {
      const x = s[0] + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.3, zf = over ? T.front + face * (0.5 + out) : s[2] + face * out;
      const p = over ? [s, [s[0], s[1], zf], [x, s[1], zf], [x, y, zf], [x, y, z]] : [s, [s[0], s[1], zf], [x, s[1], zf], [x, y, zf], [x, y, z]];
      yield { x, points: tidy(p) };
    }
  }

  // The direct way for two ends that are close to each other.
  direct(A, B, r, reach = 16) {
    const a = A.s, b = B.s, dx = Math.abs(a[0] - b[0]), dz = Math.abs(a[2] - b[2]);
    if (dx > reach || dz > 24) return null;
    const heights = [...new Set([a[1], b[1], 0.45, 2.5, 3.2, CROSS[0], CROSS[1], Math.max(a[1], b[1]) + 0.6])], ways = [];
    const add = (...mid) => { const p = tidy([...A.lead, ...mid, ...B.lead.slice().reverse()]); if (turnsBack(p)) return; let c = length(p) + p.length * 0.9; for (let i = 1; i < p.length; i++) if (near(p[i][1], p[i - 1][1]) && p[i][1] < 2.1) c += Math.max(0, dist(p[i], p[i - 1]) - 3) * 0.8; ways.push({ p, c }); };
    for (const h of heights) {
      add([a[0], h, a[2]], [b[0], h, a[2]], [b[0], h, b[2]]); add([a[0], h, a[2]], [a[0], h, b[2]], [b[0], h, b[2]]);
      for (const f of [0.5, 0.25, 0.75]) { const z = a[2] + (b[2] - a[2]) * f, x = a[0] + (b[0] - a[0]) * f; if (dz > 1) add([a[0], h, a[2]], [a[0], h, z], [b[0], h, z], [b[0], h, b[2]]); if (dx > 1) add([a[0], h, a[2]], [x, h, a[2]], [x, h, b[2]], [b[0], h, b[2]]); }
      for (const [T, o] of [[A, 0.6], [A, 1.2], [B, 0.6], [B, 1.2]]) if (T.face) { const z = T.s[2] + T.face * o; add([a[0], a[1], z === undefined ? a[2] : (T === A ? z : a[2])], [a[0], h, T === A ? z : a[2]], [a[0], h, z], [b[0], h, z], [b[0], h, T === B ? z : b[2]], [b[0], b[1], T === B ? z : b[2]]); }
    }
    ways.sort((p, q) => p.c - q.c);
    const bare = (T) => T.lead.length; // the first pieces touch their own machine or pipe
    for (const w of ways.slice(0, 60)) if (this.free(w.p, r, A, B)) return { points: w.p, cost: w.c };
    return null;
  }
  // Next to its own machine or the pipe it branches off, a pipe may touch only that.
  free(p, r, A, B) {
    const n = p.length - 1;
    for (let i = 1; i <= n; i++) { const skip = n === 1 ? new Set([...A.skip, ...B.skip]) : i === 1 ? A.skip : i === n ? B.skip : A.own; if (this.space.hit(tube(p[i - 1], p[i], r + GAP), skip)) return false; }
    return true;
  }

  // Over the pipe rack. Always finds a way. clean says whether it touches nothing. The track
  // is only taken once the way is chosen, see book().
  rack(A, B, r) {
    const ra = A.row ?? B.row ?? 0, rb = B.row ?? A.row ?? 0;
    if (ra === rb || !this.main) return this.along(A, B, r, this.rows[ra]);
    const list = this.mainTracks, Ra = this.rows[ra], Rb = this.rows[rb], x0 = (this.main.x0 + this.main.x1) / 2, t = this.track(list, MAIN, Ra.z, Rb.z, r, 1), y = MAIN[t.tier], skip = new Set([...A.own, ...B.own]);
    let first = null;
    for (let k = 0; k < 9; k++) { // beside its track if the way up to it is taken
      const x = x0 + t.at + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.17, one = this.along(A, { edge: x }, r, Ra), two = this.along(B, { edge: x }, r, Rb);
      const p = one.points, q = two.points.reverse(), up = [p.at(-1), [x, y, p.at(-1)[2]], [x, y, q[0][2]], q[0]], clean = one.clean && two.clean && this.clear(up, r, skip);
      const way = { points: tidy([...p, up[1], up[2], ...q]), clean, take: [...one.take, ...two.take, [list, { ...t, at: x - x0, spans: t.spans }, Ra.z, Rb.z]] };
      if (k === 0) way.take.at(-1)[1] = t;
      if (clean) return way; first ??= way;
    }
    return first;
  }
  along(A, B, r, row) {
    const list = this.tracks[row.i], xa = A.edge ?? A.s[0], xb = B.edge ?? B.s[0], side = (T) => (T.edge !== undefined ? 0 : Math.sign(T.s[2] - row.z)), want = (side(A) + side(B)) * 0.8;
    const t = this.track(list, TIERS, Math.min(xa, xb) - 1.5, Math.max(xa, xb) + 1.5, r, want), z = row.z + t.at, y = TIERS[t.tier];
    const come = (T, taken) => {
      if (T.edge !== undefined) return { x: T.edge, points: [[T.edge, y, z]], clean: true };
      let first = null;
      for (const c of t.tier ? CROSS : [CROSS[0], CROSS[1]]) for (const w of this.rises(T, c, z)) {
        const p = tidy([...T.lead, ...w.points, [w.x, y, z]]); if (turnsBack(p)) continue; first ??= { x: w.x, points: p, clean: false };
        if (taken !== undefined && Math.abs(w.x - taken) < 0.5) continue;
        if (this.free(p, r, T, { skip: T.own })) return { x: w.x, points: p, clean: true };
      }
      return first ?? { x: T.s[0], points: tidy([...T.lead, [T.s[0], CROSS[0], T.s[2]], [T.s[0], CROSS[0], z], [T.s[0], y, z]]), clean: false };
    };
    const a = come(A), b = come(B, a.x);
    return { points: tidy([...a.points, ...b.points.slice().reverse()]), clean: a.clean && b.clean, take: [[list, t, a.x, b.x]] };
  }
  // How wide the racks have to be for the pipes they carry.
  widths() { const w = (l) => 2 * Math.max(0.9, ...l.map((t) => Math.abs(t.at) + t.r)) + 0.7; return { racks: this.tracks.map(w), main: w(this.mainTracks) }; }
}
export { LEG };
