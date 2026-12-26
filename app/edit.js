// Every change the editor can make to a drawing graph, without any interface.
// All functions change the graph they get, the editor hands them a copy.
// Dependencies are never touched here, app/dependencies.js derives them again.
import { TYPES } from '../src/scene/types.js';
import { SHEET } from '../src/plants/index.js';
import { lint } from './adapter.js';
import { model } from './model.js';
import { solve } from '../src/engine/sim.js';
import { pathOn, spotOn } from './drawn.js';

// --- 1. Ports -------------------------------------------------------------------
// Which way the flow usually goes through a port, and what to call it. Ports with
// the same number belong to the same side of a machine.
const PORTS = {
  tower: { hot: ['in', 'Hot water in'], cold: ['out', 'Cold water out'] },
  pump: { in: ['in', 'Inlet'], out: ['out', 'Outlet'] },
  chiller: { chi: ['in', 'Chilled water in', 1], cho: ['out', 'Chilled water out', 1], cwi: ['in', 'Cooling water in', 2], cwo: ['out', 'Cooling water out', 2] },
  tank: { left: ['in', 'Left side'], top: ['in', 'Top'], front: ['out', 'Bottom', 0, 'bot'], right: ['out', 'Right side'], gas: ['out', 'Right side, high up'] },
  hx: { hi: ['in', 'Hot side in', 1], ho: ['out', 'Hot side out', 1], ci: ['in', 'Cold side in', 2], co: ['out', 'Cold side out', 2] },
  racks: { in: ['in', 'Cold water in'], out: ['out', 'Warm water out'] },
  reactor: { feed: ['in', 'Feed', 1], dose: ['in', 'Dosing', 1], air: ['in', 'Air', 1], ji: ['in', 'Jacket in', 2], drain: ['out', 'Drain', 1], vent: ['out', 'Vent', 1], jo: ['out', 'Jacket out', 2] },
  compressor: { in: ['in', 'Inlet'], out: ['out', 'Outlet'] },
  filter: { in: ['in', 'Inlet'], out: ['out', 'Outlet'] },
  centrifuge: { in: ['in', 'Inlet'], out: ['out', 'Outlet'] },
  column: { feed: ['in', 'Feed'], reflux: ['in', 'Reflux'], boil: ['in', 'From the reboiler'], bot: ['out', 'Bottom'], vap: ['out', 'Top'] },
  stx: { st: ['any', 'Shell, one end', 1], sb: ['any', 'Shell, other end', 1], ti: ['in', 'Tubes in', 2], to: ['out', 'Tubes out', 2] },
  hdrum: { top: ['in', 'Top'], bot: ['out', 'Bottom'] },
  stack: { power: ['in', 'Power'], lye: ['in', 'Lye'], h2: ['out', 'Hydrogen'], o2: ['out', 'Oxygen'] },
  transformer: { out: ['out', 'Outlet'] },
  demin: { out: ['out', 'Outlet'] },
  dryer: { in: ['in', 'Inlet'], out: ['out', 'Outlet'] },
  bullets: { in: ['in', 'Inlet'] },
  generic: { left: ['in', 'Left side'], right: ['out', 'Right side'], top: ['any', 'Top'] },
};
export const portsOf = (type) => Object.entries(PORTS[type] || {}).map(([port, [way, label]]) => ({ port, way, label }));
export const KINDS = Object.keys(PORTS).map((type) => ({ type, label: type === 'generic' ? 'Not known' : TYPES[type].label })).sort((a, b) => (a.type === 'generic') - (b.type === 'generic') || a.label.localeCompare(b.label));
const PREFIX = { tower: 'CT', chiller: 'CH', tank: 'T', hx: 'E', racks: 'HALL', reactor: 'R', compressor: 'K', filter: 'F', centrifuge: 'S', column: 'C', stx: 'E', hdrum: 'V', stack: 'EL', transformer: 'TR', demin: 'WT', dryer: 'D', bullets: 'T', pump: 'P', generic: 'X' };

const typeOf = (e) => TYPES[e.type] || TYPES.generic;
export const sizeOf = (e) => typeOf(e).size2(e.options || {});
const WAY = { from: 'out', to: 'in' };

// The best free port for a line that starts (from) or ends (to) at a machine.
// near: where the line touched the machine before. After a wrong type that is
// the best hint, because the symbol on the drawing has its ports there.
export function pickPort(g, e, side, me, near) {
  const used = g.lines.flatMap((l) => ['from', 'to'].filter((s) => l[s].tag === e.tag && !(l === me && s === side)).map((s) => l[s].port)), all = Object.entries(PORTS[e.type] || {});
  const worth = ([port, [way, , half]]) => (used.includes(port) ? 0 : 4) + (way === WAY[side] ? 10 : way === 'any' ? 7 : 0) + (half && all.some(([q, x]) => q !== port && x[2] === half && used.includes(q)) ? 1 : 0) - (near ? Math.min(9, gapTo(nozzle(e, endAt(e, port)).p, near) / 20) : 0);
  const best = all.reduce((a, b) => (worth(b) > worth(a) ? b : a), all[0]);
  return best && { tag: e.tag, port: best[0], ...(best[1][3] ? { port2: best[1][3] } : {}) };
}
export function endAt(e, port) { const p2 = PORTS[e.type]?.[port]?.[3]; return { tag: e.tag, port, ...(p2 ? { port2: p2 } : {}) }; }

// Where a port lies on the sheet, and which way a line leaves it.
function nozzle(e, E) {
  const all = typeOf(e).n2(e.options || {}), q = all[E.port2 || E.port] || all[E.port]; if (!q) return null;
  const [w, h] = sizeOf(e), flat = Math.abs(q[0]) / w >= Math.abs(q[1]) / h;
  return { p: [e.x + q[0], e.y + q[1]], d: flat ? [Math.sign(q[0]), 0] : [0, Math.sign(q[1])] };
}

// --- 2. Paths -------------------------------------------------------------------
const segs = (p) => p.slice(1).map((b, i) => [p[i], b]);
const gapTo = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const same = (a, b) => gapTo(a, b) < 0.01;
export function nearest(path, p, margin = 0) { // the point on a path that is closest to p
  let best = null;
  for (const [a, b] of segs(path)) {
    const L = gapTo(a, b), m = Math.min(margin, L / 2), t = L ? Math.min(L - m, Math.max(m, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / L)) / L : 0;
    const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d = gapTo(p, q);
    if (!best || d < best.d - 1e-9) best = { p: q, d };
  }
  return best;
}
function tidy(path) { // no repeated points, none in the middle of a straight piece
  const o = path.filter((p, i) => !i || !same(p, path[i - 1]));
  const way = (a, b) => (Math.abs(a[0] - b[0]) > 0.01 ? 0 : 1);
  const r = o.filter((p, i) => !i || i === o.length - 1 || way(o[i - 1], p) !== way(p, o[i + 1]));
  return r.length > 1 ? r : [path[0], path.at(-1)];
}
const square = (path) => tidy(path.flatMap((p, i) => (i && Math.abs(p[0] - path[i - 1][0]) > 0.01 && Math.abs(p[1] - path[i - 1][1]) > 0.01 ? [[p[0], path[i - 1][1]], p] : [p])));
const turnsBack = (path) => segs(path).some(([a, b], i, all) => i && (b[0] - a[0]) * (all[i - 1][1][0] - all[i - 1][0][0]) + (b[1] - a[1]) * (all[i - 1][1][1] - all[i - 1][0][1]) < -0.01);
const leaves = (path, d) => !d || (path[1][0] - path[0][0]) * d[0] + (path[1][1] - path[0][1]) * d[1] > 0;

// A new way between two points: few corners, around machines, not on top of other lines.
function route(g, A, B, me) {
  const boxes = g.equipment.filter((e) => !e.standby).map((e) => { const [w, h] = sizeOf(e); return [e.x - w / 2 - 6, e.y - h / 2 - 6, e.x + w / 2 + 6, e.y + h / 2 + 6]; });
  const others = g.lines.filter((l) => l !== me).flatMap((l) => segs(l.path));
  const span = (a, b, k) => [Math.min(a[k], b[k]), Math.max(a[k], b[k])], shared = (s, t, k) => { const [a, b] = span(...s, k), [c, d] = span(...t, k); return Math.min(b, d) - Math.max(a, c); };
  let best = null;
  const consider = (path, inner) => {
    let cost = 0; const p = tidy(path);
    if (turnsBack(path)) cost += 3000;
    for (const [x, y] of p) if (x < 25 || x > SHEET.w - 25 || y < 25 || y > SHEET.h - 25) cost += 2000;
    for (const s of segs(inner)) for (const [x0, y0, x1, y1] of boxes) if (Math.max(...span(...s, 0)) > x0 && Math.min(...span(...s, 0)) < x1 && Math.max(...span(...s, 1)) > y0 && Math.min(...span(...s, 1)) < y1) cost += 900;
    for (const s of segs(p)) {
      cost += gapTo(...s) + 60;
      const k = Math.abs(s[0][0] - s[1][0]) > 0.01 ? 0 : 1;
      for (const t of others) if (Math.abs(t[0][1 - k] - t[1][1 - k]) < 0.01 && Math.abs(t[0][1 - k] - s[0][1 - k]) < 9 && shared(s, t, k) > 3) cost += 500;
    }
    if (!best || cost < best.cost - 1e-9) best = { cost, path: p };
  };
  for (const out of [30, 12]) {
    const step = ({ p, d }) => (d ? [p[0] + d[0] * out, p[1] + d[1] * out] : p), a = step(A), b = step(B);
    const at = (k) => [a[k], b[k], (a[k] + b[k]) / 2, ...Array.from({ length: k ? 21 : 38 }, (_, i) => 40 + i * 40)];
    for (const x of at(0)) { const inner = [a, [x, a[1]], [x, b[1]], b]; consider([A.p, ...inner, B.p], inner); }
    for (const y of at(1)) { const inner = [a, [a[0], y], [b[0], y], b]; consider([A.p, ...inner, B.p], inner); }
  }
  return best.path;
}

const lineOf = (g, id) => g.lines.find((l) => l.id === id);
const machineOf = (g, tag, p) => { // two machines can carry the same tag by mistake: then the closer one is meant
  const all = g.equipment.filter((e) => e.tag === tag);
  return all.length < 2 || !p ? all[0] : all.reduce((a, b) => (gapTo([b.x, b.y], p) < gapTo([a.x, a.y], p) ? b : a));
};
const tip = (l, side) => (side === 'from' ? l.path[0] : l.path.at(-1));

// Where an end has to be. `old` is where it was, a branch stays there if it can.
function place(g, l, side, old, other) {
  const E = l[side], e = E.tag && machineOf(g, E.tag, old), on = E.line && lineOf(g, E.line);
  if (e) return nozzle(e, E) || { p: old };
  if (on && on !== l) { const n = nearest(on.path, old); return n.d < 0.5 ? { p: old } : { p: nearest(on.path, other || old, 20).p }; }
  return { p: old };
}
// Pulls the last piece of a path along when only its end has moved a little.
function stretch(path, q) {
  if (path.length < 3) return null;
  const [p, n, ...rest] = path, level = Math.abs(p[1] - n[1]) < 0.01, moved = level ? [n[0], q[1]] : [q[0], n[1]];
  return [q, moved, ...rest];
}

// Brings a line back to its two ends, then everything that sits on it.
export function settle(g, l, { fresh = false } = {}, seen = new Set()) {
  if (seen.has(l)) return; seen.add(l);
  const before = l.path, a = place(g, l, 'from', before[0], before.at(-1)), b = place(g, l, 'to', before.at(-1), before[0]);
  if (!fresh && same(a.p, before[0]) && same(b.p, before.at(-1))) return;
  let path = fresh ? null : before;
  if (path && !same(a.p, path[0])) path = stretch(path, a.p);
  if (path && !same(b.p, path.at(-1))) path = stretch(path.slice().reverse(), b.p)?.reverse();
  if (path) { path = tidy(path); if (path.length < 2 || turnsBack(path) || !leaves(path, a.d) || !leaves(path.slice().reverse(), b.d)) path = null; }
  l.path = path || route(g, a, b, l);
  seat(g, l);
  for (const x of g.lines) if (x !== l && (x.from.line === l.id || x.to.line === l.id)) settle(g, x, {}, seen);
}
function seat(g, l) { // valves stay on their line
  for (const v of g.valves) if (v.line === l.id && nearest(l.path, [v.x, v.y]).d > 0.5) [v.x, v.y] = nearest(l.path, [v.x, v.y], 25).p;
}

// A line can be drawn by hand: one straight piece is pulled to the side, the
// pieces beside it follow, both ends stay where they are connected.
const along = (a, b) => (Math.abs(a[1] - b[1]) < 0.01 ? 1 : 0); // which coordinate a straight piece keeps: 1 if it is level
// The path whose pieces can be pulled. null: it is printed in a way that our machine
// has no connection for, so it can only be pulled on the corrected drawing.
export function bendable(g, l, printed) {
  const p = printed ? pathOn(l) : l.path; if (p === l.path) return p;
  const flat = tidy(p), straight = segs(flat).every(([a, b]) => Math.abs(a[0] - b[0]) < 0.5 || Math.abs(a[1] - b[1]) < 0.5), dir = (side) => place(g, l, side, tip(l, side)).d;
  const fits = (d, a, b) => !d || (b[0] - a[0]) * d[0] + (b[1] - a[1]) * d[1] > 0.5;
  return straight && flat.length > 1 && fits(dir('from'), flat[0], flat[1]) && fits(dir('to'), flat.at(-1), flat.at(-2)) ? flat : null;
}
// Pulls piece i to where p is. Returns false, and changes nothing, if there is no way.
export function bend(g, l, i, p, printed) {
  const shown = bendable(g, l, printed), all = segs(shown || []), k = all[i] && along(...all[i]); if (k === undefined) return false;
  const ends = [place(g, l, 'from', l.path[0]), place(g, l, 'to', l.path.at(-1))], n = all.length;
  const at = all.map(([a, b]) => [along(a, b), a[along(a, b)]]); // each piece: its direction and where it lies
  for (const [j, e] of [[0, ends[0]], [n - 1, ends[1]]]) if (e.d && j !== i) at[j][1] = e.p[at[j][0]]; // printed symbols can be larger or smaller than ours
  const max = k ? SHEET.h : SHEET.w; let to = Math.min(max - 30, Math.max(30, Math.round(p[k] / 5) * 5));
  for (const c of [at[i - 2]?.[1], at[i + 2]?.[1], ...(i < 1 ? [ends[0].p[k]] : []), ...(i > n - 2 ? [ends[1].p[k]] : [])]) if (c !== undefined && Math.abs(c - to) < 9) to = c; // back into line
  at[i][1] = to;
  const corners = at.slice(1).map((b, j) => { const a = at[j]; return a[0] ? [b[1], a[1]] : [a[1], b[1]]; });
  const start = (e, side, [dir, c], next) => { // from the connection to the first piece
    if (Math.abs(e.p[dir] - c) < 0.01) return [e.p];
    const q = dir ? [e.p[0], c] : [c, e.p[1]]; // straight from the connection to the level of the piece
    if (e.d) return e.d[dir] ? [e.p, q] : [e.p, [e.p[0] + e.d[0] * 25, e.p[1] + e.d[1] * 25], dir ? [e.p[0] + e.d[0] * 25, c] : [c, e.p[1] + e.d[1] * 25]];
    const on = l[side].line && lineOf(g, l[side].line); if (!on) return [q]; // an open end moves along
    const hit = segs(on.path).filter(([a, b]) => along(a, b) !== dir && Math.min(a[dir], b[dir]) <= c && Math.max(a[dir], b[dir]) >= c).map(([a]) => (dir ? [a[0], c] : [c, a[1]])).sort((a, b) => gapTo(a, next ?? q) - gapTo(b, next ?? q))[0];
    return hit ? [hit] : [e.p, q]; // a branch slides along its line
  };
  const path = tidy([...start(ends[0], 'from', at[0], corners[0]), ...corners, ...start(ends[1], 'to', at[n - 1], corners.at(-1)).reverse()]);
  if (path.length < 2 || turnsBack(path) || segs(path).some(([a, b]) => Math.abs(a[0] - b[0]) > 0.01 && Math.abs(a[1] - b[1]) > 0.01) || !leaves(path, ends[0].d) || !leaves(path.slice().reverse(), ends[1].d) || path.some(([x, y]) => x < 1 || y < 1 || x > SHEET.w - 1 || y > SHEET.h - 1)) return false;
  if (same(path[0], path.at(-1))) return false;
  l.path = path; seat(g, l);
  for (const x of g.lines) if (x !== l && (x.from.line === l.id || x.to.line === l.id)) settle(g, x, {}, new Set([l]));
  return true;
}
// Another type or another connection does not move what is printed: the marks stay on the drawing.
function onPaper(g, fn) {
  const was = g.lines.map((l) => [l, pathOn(l), String(l.path)]), valves = g.valves.map((v) => [v, spotOn(v), `${v.x},${v.y}`]), out = fn();
  for (const [l, path, old] of was) if (String(l.path) !== old) { if (String(path) === String(l.path)) delete l.drawn; else l.drawn = { path, now: String(l.path) }; }
  for (const [v, at, old] of valves) if (`${v.x},${v.y}` !== old) { if (`${at}` === `${v.x},${v.y}`) delete v.drawn; else v.drawn = { at, now: `${v.x},${v.y}` }; }
  return out;
}

// --- 3. Names ---------------------------------------------------------------------
const names = (g) => new Set([...g.equipment.map((e) => e.tag), ...g.lines.map((l) => l.id), ...g.valves.map((v) => v.tag).filter(Boolean)]);
// Doubts about parts that a change has removed, such as the valves of a deleted line, go with them.
export function doubtsLeft(before, g, uncertain) { const was = names(before), now = names(g); return uncertain.filter((u) => !was.has(u.where) || now.has(u.where)); }
// A new tag settles what was open about the tag. Every other doubt about the part goes along.
const ABOUT_TAG = /made up\.$|appears twice|found twice|more than once|[Ii]ts tag |^No tag|It was called |another tag/;
export const renameDoubts = (uncertain, old, now) => uncertain.flatMap((u) => (u.where !== old ? [u] : ABOUT_TAG.test(u.text ?? '') ? [] : [{ ...u, where: now ?? '' }]));
function freeName(g, prefix) { // continues the numbers of the drawing: P-701, P-702 …
  const used = names(g), count = {};
  for (const e of g.equipment) { const n = Math.floor((/\d{3,}/.exec(e.tag)?.[0] ?? 100) / 100) * 100; count[n] = (count[n] || 0) + 1; }
  let n = Number(Object.keys(count).sort((a, b) => count[b] - count[a])[0] ?? 100) + 1;
  while (used.has(`${prefix}-${n}`) || used.has(`${prefix}-${n}A`)) n++;
  return `${prefix}-${n}`;
}
// Says what is wrong with a new tag, or nothing.
export function badName(g, name, old) {
  if (name === old) return '';
  if (!name) return 'It needs a tag.';
  if (name.includes('.')) return 'A tag cannot contain a dot.';
  if (name in Object.prototype) return 'Please choose another tag.';
  return names(g).has(name) ? `${name} is already taken.` : '';
}

// --- 4. The changes ---------------------------------------------------------------
const connected = (g, e) => g.lines.flatMap((l) => ['from', 'to'].filter((s) => l[s].tag === e.tag && machineOf(g, e.tag, tip(l, s)) === e).map((side) => ({ l, side })));
export const linesAt = connected;
const again = (l) => { delete l.main; delete l.medium; }; // blue or grey is decided anew
const changed = (g) => { delete g.why; }; // prepared explanations no longer fit another plant

export function addMachine(g, type, x, y) {
  const e = { tag: freeName(g, PREFIX[type]), type, name: TYPES[type].label, x, y };
  g.equipment.push(e); keepOnSheet(e); changed(g); return e;
}
function keepOnSheet(e) {
  const [w, h] = sizeOf(e), T = typeOf(e), [dx, dy, side] = typeof T.tag2 === 'function' ? T.tag2(e.options || {}) : T.tag2, text = (e.tag || '').length * 10; // the tag stands beside or below
  const fit = (v, lo, hi, max) => Math.round(lo + hi + 50 > max ? (max - hi + lo) / 2 : Math.min(max - hi - 25, Math.max(lo + 25, v)));
  e.x = fit(e.x, Math.max(w / 2, side === 'right' ? text - dx : side === 'center' ? text / 2 - dx : 0), Math.max(w / 2, side === 'left' ? dx + text : side === 'center' ? dx + text / 2 : 0), SHEET.w);
  e.y = fit(e.y, Math.max(h / 2, 10 - dy), Math.max(h / 2, dy + 10), SHEET.h);
}
export function freeSpot(g, type) { // for placing a machine without a mouse
  const [w, h] = TYPES[type].size2({}), hits = (x, y) => g.equipment.some((e) => { const [a, b] = sizeOf(e); return Math.abs(e.x - x) < (w + a) / 2 + 30 && Math.abs(e.y - y) < (h + b) / 2 + 40; }) || g.lines.some((l) => nearest(l.path, [x, y]).d < Math.max(w, h) / 2 + 40);
  let best = null;
  for (let y = h / 2 + 50; y < SHEET.h - h / 2 - 40; y += 40) for (let x = w / 2 + 50; x < SHEET.w - w / 2 - 40; x += 40) { const d = Math.hypot(x - 800, y - 450); if (!hits(x, y) && (!best || d < best.d)) best = { d, x, y }; }
  return best || { x: 800, y: 450 };
}
export function moveMachine(g, e, x, y) {
  const mine = connected(g, e); e.x = x; e.y = y; keepOnSheet(e);
  for (const { l } of mine) settle(g, l);
}
// Returns true if the lines of a machine with two circuits had to be guessed.
export const setType = (g, e, type) => onPaper(g, () => retype(g, e, type));
function retype(g, e, type) {
  const mine = connected(g, e).map((x) => ({ ...x, tip: tip(x.l, x.side), old: x.l[x.side] })), from = e.type;
  // what belongs to the old type is remembered, so that trying another one does no harm
  const { [type]: back, ...before } = { ...e.before, [from]: { ...(e.options ? { options: e.options } : {}), ...(e.reliefValve !== undefined ? { reliefValve: e.reliefValve } : {}) } };
  e.type = type; e.before = before; delete e.options; if (!TYPES[type].vessel) delete e.reliefValve; Object.assign(e, back);
  keepOnSheet(e);
  const ways = PORTS[type], fits = (port, side) => ways[port] && [WAY[side], 'any'].includes(ways[port][0]), alike = Object.keys(PORTS[from] || {}).length < 3; // "in" stays "in", but a side of a box says nothing about a chiller
  for (const x of mine) { const known = x.old.before?.[type]; x.end = known && ways[known.port] ? known : alike && fits(x.old.port, x.side) ? endAt(e, x.old.port) : null; x.l[x.side] = x.end || { tag: e.tag, port: '' }; }
  const rest = mine.filter((x) => !x.end); for (const x of rest) x.l[x.side] = pickPort(g, e, x.side, x.l, x.tip);
  for (const { l, side, old } of mine) { const { tag, before: b, ...port } = old; l[side] = { ...l[side], tag: e.tag, before: { ...b, ...(PORTS[from] ? { [from]: port } : {}) } }; }
  for (const { l } of mine) { again(l); settle(g, l); }
  changed(g);
  return rest.length > 0 && mine.length > 2 && Object.values(ways).some(([, , half]) => half === 2);
}
// Answers name the machines or valves they are about.
const renameAnswers = (g, old, tag) => { for (const a of g.answers || []) a.tags = a.tags.map((t) => (t === old ? tag : t)); };
const dropAnswers = (g, tag) => { if (g.answers) g.answers = g.answers.filter((a) => !a.tags.includes(tag)); };
export function renameMachine(g, e, tag) {
  const old = e.tag, mine = connected(g, e), only = g.equipment.filter((x) => x.tag === old).length === 1;
  e.tag = tag; for (const { l, side } of mine) l[side].tag = tag;
  if (only) { renameAnswers(g, old, tag); if (g.goal === old) g.goal = tag; if (g.why?.[old]) { g.why[tag] = g.why[old]; delete g.why[old]; } }
}
export function removeMachine(g, e) { // its lines stay, with an open end
  for (const { l, side } of connected(g, e)) { l[side] = {}; again(l); }
  g.equipment.splice(g.equipment.indexOf(e), 1); if (g.goal === e.tag) delete g.goal; dropAnswers(g, e.tag); changed(g);
}

// How much a machine carries was assumed for the group it stood in. When machines
// beside it come or go, that no longer holds. Returns the tags that were reset.
export function resetShares(before, g) {
  const sizes = (x) => { const o = new Map(); for (const s of Object.values(x.services || {})) for (const q of s.groups || []) for (const t in q.m) o.set(t, Object.keys(q.m).length); return o; };
  const was = sizes(before), now = sizes(g), reset = [];
  for (const e of g.equipment) if (e.capacity !== undefined && now.has(e.tag) && was.has(e.tag) && now.get(e.tag) !== was.get(e.tag)) { delete e.capacity; reset.push(e.tag); }
  return reset;
}

// Lines that hang on this one, directly or over others: it must not end on them.
export function hangingOn(g, l) {
  const all = new Set([l]);
  for (let n = 0; n !== all.size;) { n = all.size; for (const x of g.lines) if ([x.from.line, x.to.line].some((id) => id && all.has(lineOf(g, id)))) all.add(x); }
  return all;
}
const neighbour = (g, E, me) => (E.line ? lineOf(g, E.line) : g.lines.find((l) => l !== me && (l.from.tag === E.tag || l.to.tag === E.tag) && E.tag));
// from and to: { tag }, { line } or { label }. at: where the free or branching ends lie.
export function addLine(g, from, to, at = {}) {
  const l = { id: freeName(g, 'L'), service: '', from, to, path: [] };
  l.dn = (neighbour(g, from) || neighbour(g, to))?.dn ?? 80;
  g.lines.push(l);
  for (const side of ['from', 'to']) if (l[side].tag && !l[side].port) l[side] = pickPort(g, machineOf(g, l[side].tag), side, l);
  const first = l.from.tag || l.from.line ? 'from' : 'to', second = first === 'from' ? 'to' : 'from';
  const spot = (side, other) => { const E = l[side]; if (E.tag) return nozzle(machineOf(g, E.tag), E); if (E.line) return { p: nearest(lineOf(g, E.line).path, at[side] || other || [800, 450], 20).p }; return at[side] && { p: at[side] }; };
  const centre = (E) => { const e = E.tag && machineOf(g, E.tag); return e && [e.x, e.y]; };
  const A = spot(first, at[second] || centre(l[second])), B = spot(second, A.p) || { p: freeEnd(g, l, A, l[first]) };
  l.path = first === 'from' ? route(g, A, B, l) : route(g, B, A, l);
  changed(g); return l;
}
function freeEnd(g, me, { p, d }, E) { // a short piece into the open
  const on = E.line && lineOf(g, E.line), along = on && segs(on.path).find((s) => nearest(s, p).d < 0.5), level = along && Math.abs(along[0][1] - along[1][1]) < 0.01;
  const ways = d ? [d] : level ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]], inside = ([x, y]) => x > 40 && x < SHEET.w - 40 && y > 40 && y < SHEET.h - 40;
  const all = [140, 90, 50].flatMap((n) => ways.map((w) => [p[0] + w[0] * n, p[1] + w[1] * n])).filter(inside);
  return all.find((q) => !g.equipment.some((e) => { const [w, h] = sizeOf(e); return Math.abs(e.x - q[0]) < w / 2 + 10 && Math.abs(e.y - q[1]) < h / 2 + 10; })) || all[0] || [p[0] + ways[0][0] * 30, p[1] + ways[0][1] * 30];
}
// The product arrived at an open end that is connected now, or at a part that is gone.
export function keepGoal(before, g) {
  const open = (x) => { const l = !x.equipment.some((e) => e.tag === x.goal) && lineOf(x, x.goal); return l && !l.to.tag && !l.to.line; };
  if (before.goal === g.goal && open(before) && !open(g)) { const l = lineOf(g, g.goal); if (l?.to.tag) g.goal = l.to.tag; else delete g.goal; }
  if (!g.goal) delete g.goalBy; // the app chooses again
}
export function setEnd(g, l, side, E) { return E.tag && E.tag === l[side].tag ? onPaper(g, () => connect(g, l, side, E)) : connect(g, l, side, E); }
function connect(g, l, side, E) {
  if (E.tag && !E.port) E = pickPort(g, machineOf(g, E.tag), side, l);
  const was = l[side], other = l.path.at(side === 'from' ? -1 : 0); l[side] = E;
  if (E.tag || E.line) {
    if (E.line) { const p = nearest(lineOf(g, E.line).path, other, 20).p; l.path = side === 'from' ? [p, ...l.path.slice(1)] : [...l.path.slice(0, -1), p]; }
    settle(g, l, { fresh: true });
  }
  if (was.tag !== E.tag || was.line !== E.line) again(l);
  changed(g);
}
export function turnAround(g, l) {
  const printed = pathOn(l).slice().reverse(), valves = g.valves.filter((v) => v.line === l.id).map((v) => [v, spotOn(v)]);
  [l.from, l.to] = [l.to, l.from]; delete l.from.before; delete l.to.before; l.path.reverse(); again(l); changed(g);
  for (const side of ['from', 'to']) { const E = l[side], e = E.tag && machineOf(g, E.tag, tip(l, side)), way = e && PORTS[e.type]?.[E.port]?.[0]; if (way && way !== 'any' && way !== WAY[side]) l[side] = pickPort(g, e, side, l); }
  settle(g, l);
  if (String(printed) === String(l.path)) delete l.drawn; else l.drawn = { path: printed, now: String(l.path) }; // it runs the other way, but in the same place
  for (const [v, at] of valves) if (`${at}` === `${v.x},${v.y}`) delete v.drawn; else v.drawn = { at, now: `${v.x},${v.y}` };
}

// The two streams that pass each other in a heat exchanger, as pairs of a line in and a line out.
export function streamsOf(g, e) {
  if (!['hx', 'stx', 'chiller'].includes(e.type)) return null;
  const at = connected(g, e), pair = (half) => ['to', 'from'].map((side) => at.filter((x) => x.side === side && PORTS[e.type][x.l[side].port]?.[2] === half));
  const all = [pair(1), pair(2)]; return at.length === 4 && all.flat().every((x) => x.length === 1) ? all.map((p) => p.map(([x]) => x.l)) : null;
}
export function swapStreams(g, e) { // each inlet gets the other outlet
  const s = streamsOf(g, e); if (!s) return;
  const [[, a], [, b]] = s, [p, q] = [a.from.port, b.from.port];
  onPaper(g, () => { for (const [l, port] of [[a, q], [b, p]]) { l.from = endAt(e, port); again(l); } for (const l of [a, b]) settle(g, l, { fresh: true }); }); changed(g);
}
export function renameLine(g, l, id) {
  const old = l.id, twin = g.lines.find((x) => x !== l && x.id === old), mine = (p) => !twin || nearest(l.path, p).d <= nearest(twin.path, p).d;
  for (const v of g.valves) if (v.line === old && mine([v.x, v.y])) v.line = id;
  for (const x of g.lines) for (const side of ['from', 'to']) if (x[side].line === old && mine(tip(x, side))) x[side].line = id;
  l.id = id; if (!twin) { renameAnswers(g, old, id); if (g.goal === old) g.goal = id; }
}
export function removeLine(g, l) { // its valves go with it, branches stay with an open end
  if (g.lines.filter((x) => x.id === l.id).length === 1) {
    g.valves = g.valves.filter((v) => v.line !== l.id);
    for (const x of g.lines) for (const side of ['from', 'to']) if (x[side].line === l.id) { x[side] = {}; again(x); }
    if (g.goal === l.id) delete g.goal;
  }
  g.lines.splice(g.lines.indexOf(l), 1); changed(g);
}
export function addValve(g, l) {
  const free = (p) => Math.min(...g.valves.filter((v) => v.line === l.id).map((v) => gapTo([v.x, v.y], p)), 200);
  const spots = segs(l.path).flatMap(([a, b]) => [0.5, 0.25, 0.75].map((t) => ({ p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], room: gapTo(a, b) * Math.min(t, 1 - t) })));
  const { p } = spots.sort((a, b) => Math.min(b.room, free(b.p)) - Math.min(a.room, free(a.p)))[0], v = { line: l.id, x: p[0], y: p[1], kind: 'hand', tag: freeName(g, 'HV'), name: 'Valve' };
  g.valves.push(v); changed(g); return v;
}
export function moveValve(g, v, l) { const all = segs(l.path).sort((a, b) => gapTo(...b) - gapTo(...a))[0]; v.line = l.id; v.x = (all[0][0] + all[1][0]) / 2; v.y = (all[0][1] + all[1][1]) / 2; changed(g); }
export function renameValve(g, v, tag) { const old = v.tag; if (tag) v.tag = tag; else delete v.tag; if (old && tag) renameAnswers(g, old, tag); if (old && tag && g.why?.[old]) { g.why[tag] = g.why[old]; delete g.why[old]; } }
export function removeValve(g, v) { g.valves.splice(g.valves.indexOf(v), 1); changed(g); }

// --- 5. What to look at --------------------------------------------------------------
// Fills gaps that would stop the editor. The rest is reported by check().
export function prepare(input) {
  const g = structuredClone(input);
  for (const k of ['equipment', 'lines', 'valves', 'instruments']) g[k] ??= [];
  for (const k of ['services', 'needs']) g[k] ??= {};
  for (const l of g.lines) { l.from ??= {}; l.to ??= {}; const e = [l.from, l.to].map((E) => E.tag && machineOf(g, E.tag)).find(Boolean), p = e ? [e.x, e.y] : [800, 450]; if (!(l.path?.length > 1)) l.path = [p, [p[0] + 60, p[1]]]; l.path = square(l.path); }
  for (const l of g.lines) seat(g, l);
  return g;
}

const NAMELESS = /not known here\.$|not recognised/; // what a reader says about a symbol it has no type for
const THROUGH = ['pump', 'compressor', 'filter', 'centrifuge', 'dryer'];
// lint() plus what it does not see. Each: { level, where, text, at: { kind, i } }
export function check(g, uncertain = []) {
  const out = lint(g), say = (level, where, text, at) => out.push({ level, where, text, at });
  const count = {}; for (const n of [...g.equipment.map((e) => e.tag), ...g.lines.map((l) => l.id), ...g.valves.map((v) => v.tag).filter(Boolean)]) count[n] = (count[n] || 0) + 1;
  const find = (where) => { for (const [kind, list, key] of [['machine', g.equipment, 'tag'], ['line', g.lines, 'id'], ['valve', g.valves, 'tag']]) { const i = list.findIndex((x) => x[key] === where); if (i >= 0) return { kind, i }; } return null; };
  if (!g.equipment.length) return [{ level: 'error', where: 'Plant', text: 'Add at least one machine.', at: undefined }];
  g.equipment.forEach((e, i) => {
    const at = { kind: 'machine', i };
    if (!e.tag || e.tag.includes('.') || e.tag in Object.prototype) say('error', e.tag || e.name || 'Machine', badName(g, e.tag), at);
    if (e.type === 'generic' && !uncertain.some((u) => u.where === e.tag && NAMELESS.test(u.text))) say('warn', e.tag, 'Unknown symbol. Which machine is it?', at);
    const mine = connected(g, e); // a compressor may draw air from the room
    if (THROUGH.includes(e.type) && mine.length) for (const [side, text] of [['to', 'Nothing flows in.'], ['from', 'Nothing flows out.']]) if (!mine.some((x) => x.side === side) && !(side === 'to' && e.type === 'compressor')) say('warn', e.tag, text, at);
  });
  g.lines.forEach((l, i) => {
    const at = { kind: 'line', i }, open = (E) => !E.tag && !E.line;
    if (count[l.id] > 1 && g.lines.findIndex((x) => x.id === l.id) !== i) say('error', l.id, 'This name appears twice.', at);
    else if (g.equipment.some((e) => e.tag === l.id)) say('error', l.id, 'A machine has the same name.', at);
    if (open(l.from) && open(l.to)) say('error', l.id, 'Connect at least one end.', at);
    if (l.from.tag && l.from.tag === l.to.tag && l.from.port === l.to.port) say('error', l.id, 'Starts and ends at the same place.', at);
    const own = (E) => E.line === l.id, up = (x, seen = new Set()) => [x.from, x.to].some((E) => { const p = E.line && lineOf(g, E.line); return p && (p === l || (!seen.has(p) && seen.add(p) && up(p, seen))); });
    if (own(l.from) || own(l.to) || up(l)) say('error', l.id, 'Hangs on itself. Connect one end to a machine.', at);
  });
  g.valves.forEach((v, i) => {
    const at = { kind: 'valve', i };
    if (v.tag && count[v.tag] > 1) say('error', v.tag, 'This tag appears twice.', at);
    if (!v.tag && !lineOf(g, v.line)) { const p = out.find((x) => x.where === 'Valve' && !x.at); if (p) p.at = at; }
  });
  for (const u of uncertain) say('unsure', u.where, u.text || 'Not sure about this one.');
  if (!out.some((p) => p.level === 'error')) try { // too weak even while everything runs
    const have = solve(model(g)).out;
    if (have < 0.995) for (const s of Object.values(g.services)) for (const q of s.groups) { const tags = Object.keys(q.m), sum = tags.reduce((a, t) => a + q.m[t], 0); if (sum < 0.995 && !q.bypass) say('warn', tags.find((t) => names(g).has(t)) ?? 'Plant', `${tags.length > 1 ? 'Together with the ones beside it, this' : 'This'} can carry only ${Math.round(sum * 100)}% of what the plant needs.`); }
  } catch { /* the editor says so itself */ }
  const seen = {}; // the second of two equal tags is the one to change
  for (const p of out) {
    if (/tag appears twice/.test(p.text) && !p.at) { const all = g.equipment.flatMap((e, i) => (e.tag === p.where ? [i] : [])), n = (seen[p.where] = (seen[p.where] || 0) + 1); p.at = { kind: 'machine', i: all[n] ?? all[0] }; }
    p.at ??= p.where === 'Output' ? { kind: 'goal' } : find(p.where);
    if (/^The (start|end) is open\.$/.test(p.text)) p.text += ' Redline assumes that it goes on outside this drawing.'; // so nothing stops because of it
    if (p.where === 'Output') p.text = 'Nothing arrives there yet. Connect a line to the machine that gets the product.';
  }
  const rank = { error: 0, unsure: 1, warn: 2 }, key = (p) => `${p.level} ${p.where} ${p.text}`;
  return out.filter((p, i) => out.findIndex((q) => key(q) === key(p)) === i).sort((a, b) => rank[a.level] - rank[b.level]);
}

// What somebody can answer to a point of check(). ok: what "leave it as it is" is
// called, missing if that is not possible. fix: the way to change it, with
//   do     'turn', 'swap', 'control', 'delete', 'in', 'out', 'add', 'goal', or nothing: just open it
//   field  which field to go to
export function answers(p, g) {
  const T = p.text, fix = (label, how, field) => ({ label, do: how, field }), ok = p.level === 'unsure' ? 'It is right' : null, machine = p.at?.kind === 'machine';
  const r = (yes, f) => ({ ok: ok && yes, fix: p.at?.i === undefined && !['goal', 'add'].includes(f?.do) ? null : f });
  if (p.at?.kind === 'goal' || /what the plant is for/.test(T)) return r('It is right', fix('Choose another', 'goal'));
  if (/ missing( here)?\?$/.test(T)) return r('Nothing is missing', fix('Add a machine', 'add'));
  if (p.at?.i === undefined) return r('That is fine', null);
  if (/flow direction is a guess/.test(T)) return r('It is right', fix('Turn it around', 'turn'));
  if (/^Please check which two lines belong together/.test(T) && machine && streamsOf(g, g.equipment[p.at.i])) return r('It is right', fix('Pair them the other way', 'swap'));
  if (/Is it a hand valve\?$/.test(T)) return r('It is a hand valve', fix('A control valve', 'control'));
  if (/Is it really a pipe\?$/.test(T)) return r('It is a pipe', fix('Delete it', 'delete'));
  const open = /^(?:The|Its) (start|end) is open\./.exec(T); if (open) return { ok: 'It goes on outside', fix: fix('Connect it', null, open[1] === 'start' ? 'from' : 'to') };
  const flows = /^Nothing flows (in|out)\.$/.exec(T); if (flows) return r(null, fix('Connect it', flows[1]));
  if (/^No line is connected/.test(T)) return r(null, fix('Connect it', (PORTS[g.equipment[p.at.i]?.type] && Object.values(PORTS[g.equipment[p.at.i].type]).some(([way]) => way === 'in')) ? 'in' : 'out'));
  if (/made up\.$|appears twice|found twice|more than once|needs a tag|cannot (be used|contain)|another tag/.test(T)) return r('Keep it', fix(p.at.kind === 'line' ? 'Change the name' : 'Change the tag', null, p.at.kind === 'line' ? 'id' : 'tag'));
  if (/^Unknown symbol|Unknown machine type/.test(T) || (NAMELESS.test(T) && machine && g.equipment[p.at.i].type === 'generic')) return r(null, fix('Choose the type', null, 'type'));
  if (machine && /treated as|not known here|not recognised|^Is this a /.test(T)) return r('It is right', fix('Choose another type', null, 'type'));
  if (p.at.kind === 'line' && /DN \d|pipe size/.test(T)) return r('It is right', fix('Change the size', null, 'dn'));
  if (/can carry only/.test(T)) return r(null, fix('Change it', null, 'capacity'));
  return r('It is right', fix('Change it', null));
}
// Leaves a point as it is. Returns the doubts that remain.
export function accept(g, p, uncertain) {
  const open = /^(?:The|Its) (start|end) is open\./.exec(p.text), l = open && g.lines[p.at?.i], side = open?.[1] === 'start' ? 'from' : 'to';
  if (l && !l[side].tag && !l[side].line) l[side] = { ...l[side], label: l[side].label || 'Open end' };
  return uncertain.filter((u) => !(u.where === p.where && ((u.text || 'Not sure about this one.') === p.text || (open && /is open\.$/.test(u.text)))));
}
