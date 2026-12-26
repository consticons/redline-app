// Where the machines stand. A P&ID does not say, so they are set up the way real
// process plants are: along pipe racks. Beside a rack stand the pumps and other low
// machines, behind them the vessels, exchangers and columns. Big plants get several
// racks, joined by a main rack at their left end, like the teeth of a comb.
//
//          back   [ vessels, columns, tanks ]
//                 [ pumps ]
//    main  ====== pipe rack ================
//    rack         [ pumps ]
//         front   [ vessels, columns, tanks ]
//
// So that people find their drawing again, its order is kept: left stays left, the
// upper half of a sheet stands behind the rack, the lower half in front of it, and
// every sheet or area stays together. Within that, connected machines move close.
import { footprint } from './sizes.js';

export const TIERS = [4.9, 6.5], CROSS = [5.7, 7.3], MAIN = [8.5, 10.1]; // heights of the pipes on a rack: along it, across it, and on the main rack
const LOW = 4, ALLEY = 3, SIDE = 1.7, ROAD = 6, ASPECT = 1.8;
const LOWS = new Set(['pump', 'pump-displacement', 'pump-vacuum', 'compressor', 'blower', 'filter', 'ejector', 'mixer', 'heater-electric', 'motor', 'centrifuge']);
const ROOM = { 'column': 3, 'tank': 2.4, 'sphere': 5, 'furnace': 6, 'boiler': 3, 'flare': 12, 'chimney': 4, 'gas-storage': 4, 'cooling-tower': 4, 'pump': 1, 'pump-displacement': 1, 'filter': 0.9 };

// Puts blocks of given widths next to each other, in this order, as close to the wanted places as possible.
export function spread(list, lo = -Infinity, hi = Infinity) { // list: [{ want, w, weight }] -> centres
  const groups = [];
  for (const [i, b] of list.entries()) {
    let g = { from: i, w: b.w, sum: (b.want - b.w / 2) * (b.weight || 1), n: b.weight || 1 }; g.x = g.sum / g.n;
    while (groups.length && groups.at(-1).x + groups.at(-1).w > g.x) { const p = groups.pop(); g = { from: p.from, w: p.w + g.w, sum: p.sum + g.sum - g.n * p.w, n: p.n + g.n }; g.x = g.sum / g.n; }
    groups.push(g);
  }
  const total = list.reduce((s, b) => s + b.w, 0), out = [];
  let x = -Infinity;
  if (hi - lo < total) { const m = (lo + hi) / 2; [lo, hi] = [m - total / 2, m + total / 2]; }
  let left = total;
  for (const [k, g] of groups.entries()) { x = Math.max(x, lo, Math.min(g.x, hi - left)); for (let i = g.from; i < (groups[k + 1]?.from ?? list.length); i++) { out.push(x + list[i].w / 2); x += list[i].w; left -= list[i].w; } }
  return out;
}

// machines: [{ id, type, size, block, sx, sy, ends }], sx and sy from 0 to 1 on its sheet, ends: how many pipes.
// links: [{ a, b, weight, flow }] between machines. racks: width of every rack so far.
export function place(machines, links, { racks = [], main = 0 } = {}) {
  const M = new Map(machines.map((m) => {
    const foot = footprint(m.size), wide = Math.max(foot.w, m.ends * 0.42 + 0.3), low = LOWS.has(m.type) && foot.h <= LOW && foot.l <= 4.5 && foot.w <= 4;
    return [m.id, { ...m, foot, low, room: wide + (ROOM[m.type] ?? 1.9) }];
  }));
  const all = [...M.values()];
  if (all.every((m) => m.low)) for (const m of all) m.low = false; // nothing big to stand behind them
  const near = new Map(all.map((m) => [m.id, []]));
  for (const l of links) if (l.a !== l.b && M.has(l.a) && M.has(l.b)) { near.get(l.a).push({ m: M.get(l.b), weight: l.weight, before: false }); near.get(l.b).push({ m: M.get(l.a), weight: l.weight, before: true }); }

  // A low machine stands in front of the big one it draws from, or else the one it feeds.
  for (const m of all) if (m.low) {
    const seen = new Set([m.id]); let ring = [m];
    for (let hop = 0; hop < 3 && ring.length && !m.host; hop++) {
      const next = ring.flatMap((x) => near.get(x.id)).filter((n) => !seen.has(n.m.id) && seen.add(n.m.id));
      m.host = next.filter((n) => !n.m.low && n.m.block === m.block).sort((a, b) => b.before - a.before || b.weight - a.weight)[0]?.m; ring = next.filter((n) => n.m.low).map((n) => n.m);
    }
  }

  // How many rows of machines: so that the whole ground is somewhat wider than deep.
  const big = all.filter((m) => !m.low), lows = all.filter((m) => m.low), wide = (list) => list.reduce((s, m) => s + m.room, 0);
  const length = Math.max(wide(big), wide(lows)) / 2, depth = 14 + 2 * (big.reduce((s, m) => s + m.foot.l, 0) / big.length + 3); let rows = 1;
  while (length / rows / (rows * depth) > ASPECT * 1.45 && rows < 40) rows++;
  const target = rows === 1 ? Infinity : length / rows;

  // Sheets and areas become blocks, big ones over several rows, small ones side by side in one.
  const order = [...new Set(all.map((m) => m.block))], parts = [];
  const half = (b) => Math.max(wide(big.filter((m) => m.block === b)), wide(lows.filter((m) => m.block === b))) / 2;
  let row = -1, filled = 0;
  for (const b of order) {
    const mine = all.filter((m) => m.block === b), own = mine.filter((m) => !m.low), need = half(b), n = Math.max(1, Math.round(need / target));
    if (!own.length) for (const m of mine) { m.low = false; m.host = undefined; own.push(m); }
    if (row < 0 || n > 1 || filled + need > target * 1.25) { row++; filled = 0; }
    const part = { block: b, row, n, bands: Array.from({ length: n * 2 }, () => []) }; parts.push(part);
    own.sort((a, c) => a.sy - c.sy || a.sx - c.sx); // upper half behind, lower half in front, and so on row by row
    const total = wide(own); let sum = 0;
    for (const m of own) { const k = Math.min(n * 2 - 1, Math.floor(((sum + m.room / 2) / total) * n * 2)); part.bands[k].push(m); m.band = k; m.part = part; sum += m.room; }
    for (const band of part.bands) band.sort((a, c) => a.sx - c.sx || a.sy - c.sy);
    if (n > 1) { row += n - 1; filled = Infinity; } else filled += need + 4;
  }
  rows = row + 1;

  settle(parts, near, wide);

  // From the order to places. Every row starts at x = 0, right beside the main rack.
  const R = Array.from({ length: rows }, (_, i) => ({ i, x0: 0, x1: 0, sides: [[], []], rack: Math.max(2.4, racks[i] || 0) }));
  for (const p of parts) for (let k = 0; k < p.n; k++) {
    const r = R[p.row + k], span = Math.max(...[0, 1].map((s) => Math.max(wide(p.bands[k * 2 + s]), wide(lows.filter((m) => m.host && m.host.part === p && m.host.band === k * 2 + s)))), 8);
    const x0 = r.x1 ? r.x1 + 4 : 0; r.x1 = x0 + span;
    p.spans ??= []; p.spans[k] = [x0, r.x1];
    for (const s of [0, 1]) { const band = p.bands[k * 2 + s]; const free = span - wide(band); let x = x0; for (const m of band) { x += (m.room * (1 + free / Math.max(wide(band), 1))) / 2; m.x = x; x += (m.room * (1 + free / Math.max(wide(band), 1))) / 2; m.row = p.row + k; m.side = s; } }
  }
  for (let pass = 0; pass < 3; pass++) for (const p of parts) for (let k = 0; k < p.n; k++) for (const s of [0, 1]) { // line up with what they are connected to
    const band = p.bands[k * 2 + s]; if (!band.length) continue;
    const xs = spread(band.map((m) => { const n = near.get(m.id).map((e) => (e.m.low ? e.m.host ?? e.m : e.m)).filter((o) => o !== m && o.x !== undefined && o.part === p); return { want: n.length ? (n.reduce((t, o) => t + o.x, 0) / n.length + m.x) / 2 : m.x, w: m.room }; }), ...p.spans[k]);
    band.forEach((m, i) => { m.x = xs[i]; });
  }
  for (const m of lows) { // the low ones in front of theirs
    const h = m.host; if (h) { m.row = h.row; m.side = h.side; m.x = h.x; continue; }
    const p = parts.find((q) => q.block === m.block), k = Math.min(p.n * 2 - 1, Math.floor(m.sy * p.n * 2)); m.row = p.row + (k >> 1); m.side = k & 1; const [a, b] = p.spans[k >> 1]; m.x = a + (b - a) * m.sx;
  }
  for (const r of R) for (const s of [0, 1]) {
    const list = lows.filter((m) => m.low && m.row === r.i && m.side === s).sort((a, b) => a.x - b.x || a.sx - b.sx || a.sy - b.sy); if (!list.length) continue;
    const xs = spread(list.map((m) => ({ want: m.x, w: m.room })), 0, Math.max(r.x1, wide(list))); list.forEach((m, i) => { m.x = xs[i]; }); r.x1 = Math.max(r.x1, wide(list));
  }

  // Depth: rack, low machines, alley, big machines, road, next row.
  let z = 0;
  for (const r of R) {
    const mine = all.filter((m) => m.row === r.i), deep = (s, low) => Math.max(0, ...mine.filter((m) => m.side === s && !!m.low === low).map((m) => m.foot.l));
    r.front = [0, 1].map((s) => { const d = deep(s, true); return r.rack / 2 + SIDE + (d ? d + ALLEY : 1.2); }); // where the big ones begin, seen from the rack
    r.deep = [0, 1].map((s) => r.front[s] + deep(s, false));
    r.z = z + (r.i ? ROAD + r.deep[0] : 0); z = r.z + r.deep[1];
    for (const m of mine) { const dir = m.side ? 1 : -1; m.z = r.z + dir * (m.low ? r.rack / 2 + SIDE + m.foot.l / 2 : r.front[m.side] + m.foot.l / 2); m.face = -dir; } // face: which way along z the rack lies
  }
  const mid = (R[0].z - R[0].deep[0] + z) / 2; for (const r of R) r.z -= mid; for (const m of all) m.z -= mid;
  const zones = parts.flatMap((p) => p.spans.map(([a, b], k) => { const r = R[p.row + k]; return { block: p.block, x0: a - 0.5, x1: b + 0.5, z0: r.z - r.deep[0] - 1, z1: r.z + r.deep[1] + 1 }; }));
  return { machines: M, rows: R, zones, main: rows > 1 ? { x1: -3.5, x0: -3.5 - Math.max(2.4, main) } : null };
}

// Swaps neighbours and changes sides as long as that makes the pipes shorter. The order on the
// sheet counts as well, otherwise nobody would find the drawing again.
function settle(parts, near, wide) {
  const X = new Map(), where = (m) => (m.low ? m.host : m);
  const line = (p, k) => { const band = p.bands[k], span = Math.max(wide(p.bands[k]), wide(p.bands[k ^ 1])), free = (span - wide(band)) / Math.max(1, band.length); let x = 0; for (const m of band) { x += (m.room + free) / 2; X.set(m.id, x); x += (m.room + free) / 2; } p.span = Math.max(p.span || 0, span); };
  const cost = (p, m) => {
    let c = Math.abs(X.get(m.id) - m.sx * p.span) * 0.35 + (Math.abs((m.band + 0.5) / p.bands.length - m.sy) * 14);
    for (const e of m.kin) if (e.m.part === p) c += e.weight * (Math.abs(X.get(e.m.id) - X.get(m.id)) + (e.m.band === m.band ? 0 : (e.m.band >> 1) === (m.band >> 1) ? 5 : 30));
    return c;
  };
  for (const p of parts) {
    const all = p.bands.flat(); p.span = 0; p.bands.forEach((_, k) => line(p, k));
    for (const m of all) { m.kin = []; const reach = (x, seen, w, hop) => { for (const e of near.get(x.id)) { const t = where(e.m); if (e.m.low && hop < 2 && !seen.has(e.m.id)) { seen.add(e.m.id); reach(e.m, seen, w * e.weight, hop + 1); } if (t && t !== m) m.kin.push({ m: t, weight: Math.min(2, w * e.weight) }); } }; reach(m, new Set([m.id]), 1, 0); }
    for (let pass = 0, better = true; pass < 12 && better; pass++) {
      better = false;
      for (let k = 0; k < p.bands.length; k++) for (let i = 0; i + 1 < p.bands[k].length; i++) {
        const band = p.bands[k], a = band[i], b = band[i + 1], old = cost(p, a) + cost(p, b), [xa, xb] = [X.get(a.id), X.get(b.id)];
        X.set(b.id, xa + (b.room - a.room) / 2); X.set(a.id, xb + (b.room - a.room) / 2);
        if (cost(p, a) + cost(p, b) < old - 0.05) { band[i] = b; band[i + 1] = a; better = true; } else { X.set(a.id, xa); X.set(b.id, xb); }
      }
      if (pass % 2 === 0) for (const m of all) { // to the other side of the rack, or to another row
        const from = m.band, old = cost(p, m), x = X.get(m.id); let best = null, least = old - 1.5;
        for (let k = 0; k < p.bands.length; k++) if (k !== from && Math.abs(wide(p.bands[k]) + m.room - (wide(p.bands[from]) - m.room)) < Math.max(12, p.span * 0.5) && p.bands[from].length > 1) { m.band = k; const c = cost(p, m) + Math.max(0, wide(p.bands[k]) + m.room - p.span) * 1.5; if (c < least) { least = c; best = k; } }
        m.band = from; if (best === null) continue;
        p.bands[from].splice(p.bands[from].indexOf(m), 1); const to = p.bands[best]; let i = to.findIndex((o) => X.get(o.id) > x); if (i < 0) i = to.length; to.splice(i, 0, m); m.band = best; line(p, from); line(p, best); better = true;
      }
    }
  }
}
