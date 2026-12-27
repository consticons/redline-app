// What stops when something fails.
//
//   fail(plant, causes)   one failure, or several at the same time
//   rank(plant)           every single failure, the worst first
//   pairs(plant)          two failures that are only bad together
//
// causes: [{ on: id, mode, left }]. mode is one of
//   stops    the part does nothing any more. A valve without its drive goes to its
//            position without air or power. An instrument switches off what it guards
//   closed   a valve or pipe is shut
//   open     a valve cannot be closed, or opens although it should be shut
//   blocked  half of the flow still passes, or `left` of it
//   leaks    it has to be taken out, and what is inside gets out
// `on` can also be POWER or AIR: everything that needs it, if the drawing does not
// show where it comes from.
//
// It says what no longer gets through. It does not know how long that takes, if a
// temperature or pressure becomes dangerous, or if a safety device works.
import { build, originOf, STORES, ELECTRIC } from './net.js';
import { solve, DEAD } from './solve.js';

export const POWER = 'power', AIR = 'instrument-air';
const SAME = 0.005, HALF = 0.5;
const OFTEN = new Set(['pump', 'pump-displacement', 'pump-vacuum', 'compressor', 'blower', 'chiller', 'centrifuge', 'mill', 'conveyor', 'electrolyser', 'turbine', 'dryer']);
const SELDOM = new Set(['tank', 'vessel', 'drum', 'sphere', 'gas-storage', 'silo', 'column', 'scrubber', 'cyclone', 'separator', 'chimney', 'flare']);

export const fail = (plant, causes, options) => prepare(plant, options).fail(causes);
export const rank = (plant, options) => prepare(plant, options).rank();
export const pairs = (plant, options) => prepare(plant, options).pairs(options);

// For many questions about the same plant. Call it again after a change.
export function prepare(plant, { standby = false, streams = [] } = {}) {
  const make = (more) => { const net = build(plant, { standby, streams, ...more }); net.base = solve(net); return net; };
  const usual = make();
  // quick: only the numbers, what is left of the output and of every item and pipe
  const quick = (causes) => { const { sol, output } = run(usual, causes), left = leftOf(usual, sol); for (const c of causes) left.set(c.on, 0); return { output, left }; };
  return { net: usual, fail: (causes) => explain(usual, make, causes), quick, rank: () => rankOf(usual, make), pairs: (options) => pairsOf(usual, make, options) };
}

// --- one calculation ---

// Causes become limits in the network.
function limits(net, causes) {
  const cut = new Map(), pipes = new Map(), leaks = new Map(), gone = new Set(), failed = new Set(), control = new Set(), opened = [], fails = new Set();
  const lower = (id, v) => { for (const n of net.nodesOf(id)) cut.set(n.i, Math.min(v, cut.get(n.i) ?? 1)); };
  const position = (id) => { fails.add(id); if (net.failsTo(id) === 'closed') lower(id, 0); else control.add(id); };
  for (const { on, mode = 'stops', left } of causes) {
    failed.add(on); if ((on === POWER || on === AIR) && !net.items.has(on)) { gone.add(on); continue; }
    const it = net.items.get(on), edge = it ? null : net.edges.find((e) => e.id === on);
    if (edge) { if (mode !== 'open') pipes.set(edge.i, mode === 'blocked' ? left ?? HALF : 0); continue; }
    if (!it) continue;
    if (mode === 'blocked') lower(on, left ?? HALF);
    else if (it.kind === 'instrument') { for (const id of net.trips.get(on) ?? []) { failed.add(on); if (net.items.has(id)) lower(id, 0); else { const e = net.edges.find((x) => x.id === id); if (e) pipes.set(e.i, 0); } } for (const [id, by] of net.controlledBy) if (by.includes(on)) control.add(id); }
    else if (mode === 'open') { control.add(on); if (net.shut.has(on)) opened.push(open(net, on, leaks)); }
    else if (mode === 'stops' && it.kind === 'valve' && net.moves(on)) position(on);
    else lower(on, 0);
  }
  return { cut, pipes, leaks, gone, failed, control: [...control], opened: opened.filter(Boolean), fails };
}
// A shut valve opens. Where its pipe leads into nothing useful, part of the flow is lost.
function open(net, id, leaks) {
  const way = net.ways.get(id); if (!way?.from || !way.to) return null; const { from, to } = way;
  if (to.level === 0) return { on: id, from: from.item, to: to.item, kind: reaches(from, to) ? 'around' : 'into' };
  const dn = net.edges.find((e) => e.to.item === net.rep(id))?.dn ?? 50, main = Math.max(...from.out.map((e) => e.dn ?? 50), 0), lost = main ? dn ** 2 / (dn ** 2 + main ** 2) : 0;
  for (const e of from.out) leaks.set(e.i, 1 - lost); return { on: id, from: from.item, to: to.item, kind: 'away', lost };
}
function reaches(from, to) { const seen = new Set(), todo = [from]; while (todo.length) { const n = todo.pop(); if (n === to) return true; if (seen.has(n)) continue; seen.add(n); if (n === from || !STORES.has(n.type)) for (const e of n.out) todo.push(e.to); } return false; }

function run(net, causes) { const lim = limits(net, causes), sol = solve(net, { ...lim, base: net.base }); return { lim, sol, output: outputOf(net, sol) }; }

const area = (n) => Math.max(1, ...n.in.map((e) => (e.dn ?? 50) ** 2));
// purpose.needed: so many of the places the product arrives at are enough, the others can take its share.
function outputOf(net, sol) {
  let sum = 0, all = 0; const places = []; for (const n of net.purpose) { const b = net.base.through[n.i]; if (!b) continue; const v = Math.min(1, sol.through[n.i] / b); places.push(v); sum += area(n) * v; all += area(n); }
  const needed = net.plant.purpose?.needed; if (needed && needed < places.length) return round(places.sort((a, b) => b - a).slice(0, needed).reduce((s, v) => s + v, 0) / needed);
  return all ? round(sum / all) : 0;
}
const round = (v) => (v < 1e-3 ? 0 : v > 0.999 ? 1 : Math.round(v * 1000) / 1000);
const relative = (now, before) => (before > 1e-6 ? now / before : 1);
const stateOf = (left) => (left < DEAD ? 'stopped' : left < 1 - SAME ? 'reduced' : 'runs');

// What is left of every item and pipe, compared with how it usually runs.
function leftOf(net, sol) {
  const left = new Map();
  for (const n of net.nodes) if (!n.idle) left.set(n.item, Math.min(left.get(n.item) ?? 9, relative(sol.through[n.i], net.base.through[n.i])));
  for (const e of net.edges) if (!e.from.idle && !e.to.idle && e.from.out.includes(e)) left.set(e.id, relative(sol.flow[e.i], net.base.flow[e.i]));
  return left;
}

// --- the full answer for one failure ---
function explain(net, make, causes) {
  const { lim, sol, output } = run(net, causes), left = leftOf(net, sol), { why, order } = trace(net, lim, sol);
  const states = {}; for (const [id, v] of left) states[id] = stateOf(v);
  for (const it of net.items.values()) if (it.id !== net.rep(it.id) && states[net.rep(it.id)]) { states[it.id] = states[net.rep(it.id)]; for (const map of [why, order]) if (net.rep(it.id) in map) map[it.id] = map[net.rep(it.id)]; }
  for (const id of lim.failed) if (net.items.has(id) || net.edges.some((e) => e.id === id)) { states[id] = 'failed'; order[id] = 0; delete why[id]; }
  let last = Math.max(0, ...Object.values(order)); for (const id in states) if (states[id] !== 'runs' && !(id in order)) order[id] = last + 1; // not reached one by one
  const kept = (id) => (states[id] ?? 'runs') !== 'runs' || id === POWER || id === AIR || lim.failed.has(id);
  for (const id in why) while (!kept(why[id].from) && why[why[id].from]) why[id].from = why[why[id].from].from; // name only what the reader can see
  for (const id in order) if (!kept(id)) { delete order[id]; delete why[id]; }
  for (const id in why) why[id].left = round(Math.min(1, left.get(net.rep(id)) ?? left.get(id) ?? 1));
  const result = { output, states, why, order, assumed: [] };
  if (net.purpose.length > 1) result.outputs = Object.fromEntries(net.purpose.map((n) => [n.item, round(Math.min(1, relative(sol.through[n.i], net.base.through[n.i])))]));
  if (lim.control.length) result.control = lim.control.map((on) => ({ on, by: (net.controlledBy.get(on) ?? []).filter((id) => net.items.has(id)) }));
  if (lim.opened.length) result.opened = lim.opened;
  if (output < 1 - SAME) { const byHand = around(net, make, causes, output); if (byHand.length) result.byHand = byHand; }
  result.assumed = assumptions(net, make, causes, { lim, left, output, sol });
  buffers(net, why, result.assumed);
  return result;
}

// How long a tank lasts until it runs empty or full, only where its size and the
// flow are both written down. Half full is taken, nobody knows the level.
const LEVEL = 0.5;
function buffers(net, why, assumed) {
  for (const id in why) { if (!why[id].slow) continue; const volume = net.items.get(id)?.props?.volume, flow = volume > 0 && flowPast(net, id, why[id].kind === 'supply' ? 'out' : 'in');
    if (!flow) continue; why[id].hours = Math.round((volume * LEVEL * 100) / flow) / 100; assumed.push({ on: id, field: 'level', value: LEVEL, by: 'typical' }); }
}
// The flow of what draws from a tank (`out`) or fills it (`in`): the first pump or
// line on the way that says it.
function flowPast(net, id, dir) {
  const seen = new Set(), todo = net.nodesOf(id).flatMap((n) => n[dir]); let sum = 0;
  while (todo.length) { const e = todo.pop(); if (seen.has(e)) continue; seen.add(e); const n = dir === 'out' ? e.to : e.from;
    const flow = e.pipe.props?.flow ?? net.lines.get(e.pipe.line)?.props?.flow ?? net.items.get(n.item)?.props?.flow;
    if (flow > 0) sum += flow; else if (!STORES.has(n.type) && (n.kind !== 'equipment' || n[dir].length === 1)) todo.push(...n[dir]); }
  return sum;
}

// Follow the failure from part to part. Each one names the part it was hit from,
// always one that was hit before it, so the story never runs in a circle.
//   supply  nothing arrives         room   it cannot get rid of it
//   side    the other side of a heat exchanger or jacket is missing
//   power, air, drive               a store is marked `slow`: first it runs empty or full
function trace(net, lim, sol) {
  const why = {}, order = {}, base = net.base, seen = new Set(), queue = []; /* by step, so that the first time is the earliest one */ const less = (a, b, i) => a[i] < b[i] - SAME;
  const hit = (key, thing, id, step, because) => { if (seen.has(key)) return; seen.add(key); if (!(id in order)) { order[id] = step; if (because) why[id] = because; } (queue[step] ??= []).push([key[0], thing, id, step]); };
  for (const [i] of lim.cut) hit(`c${i}`, net.nodes[i], net.nodes[i].item, 0); for (const [i] of [...lim.pipes, ...lim.leaks]) { const e = net.edges[i]; hit(`o${i}`, e, e.id, 0); hit(`r${i}`, e, e.id, 0); }
  const linked = (n, step) => { // what hangs on this item without a pipe
    for (const m of net.nodes) { const b = sol.by[m.i]; if (!b || !less(sol.cap, base.cap, m.i)) continue; const from = b.kind === 'side' ? b.from.item : b.supply ?? b.drive; if (n ? net.rep(from) === n.item && !(b.kind === 'side' && b.from !== n) : lim.gone.has(from)) hit(`c${m.i}`, m, m.item, step + (b.kind === 'side' ? 0 : 1), { kind: b.kind, from: b.kind === 'side' ? feeder(net, b.from, why) : from }); }
  };
  if (lim.gone.size) linked(null, 0);
  for (const id of lim.failed) if (net.nodesOf(id).length) linked(net.nodesOf(id)[0], 0);
  for (let at = 0; at < queue.length; at++) for (let q = 0; q < (queue[at]?.length ?? 0); q++) {
    const [what, x, id, step] = queue[at][q], slow = (n, dir) => (STORES.has(n.type) && n[dir].length ? { slow: true } : {}); // only a tank that something still draws from or fills
    if (what === 'o') { if (less(sol.got, base.got, x.to.i)) hit(`g${x.to.i}`, x.to, x.to.item, step + 1, { kind: 'supply', from: id, ...slow(x.to, 'out') }); continue; }
    if (what === 'r') { if (less(sol.out, base.out, x.from.i)) hit(`t${x.from.i}`, x.from, x.from.item, step + 1, { kind: 'room', from: id, ...slow(x.from, 'in') }); continue; }
    if (what === 'c' || what === 'g' || x.allOut) for (const e of x.out) if (less(sol.offer, base.offer, e.i)) hit(`o${e.i}`, e, e.id, step + 1, { kind: 'supply', from: id });
    if (what === 'c' || what === 't') for (const e of x.in) if (less(sol.room, base.room, e.i)) hit(`r${e.i}`, e, e.id, step + 1, { kind: 'room', from: id });
    linked(x, step);
  }
  return { why, order };
}
// The pipe through which the missing side was hit, or the item itself.
const feeder = (net, n, why) => why[n.item]?.from ?? n.item;

// Shut valves that would bring the output back if somebody opened them.
function around(net, make, causes, output) {
  if (causes.length !== 1) return []; const id = causes[0].on, list = [], own = net.nodesOf(id); if (!own.length) return [];
  const before = new Set(), after = new Set(); for (const [set, dir, end] of [[before, 'in', 'from'], [after, 'out', 'to']]) { const todo = [...own]; while (todo.length) { const n = todo.pop(); if (set.has(n)) continue; set.add(n); if (own.includes(n) || !STORES.has(n.type)) for (const e of n[dir]) todo.push(e[end]); } }
  for (const [valve, way] of net.ways) {
    if (list.length >= 5 || valve === id || !before.has(way.from) || !after.has(way.to) || own.includes(way.from) || own.includes(way.to) || net.items.get(valve).type === 'valve-relief' || net.items.get(valve).kind !== 'valve') continue;
    const now = run(make({ set: { [`${valve}.normal`]: 'open' }, instead: [valve, id] }), causes).output; if (now > output + 0.01) list.push({ on: valve, output: now });
  }
  return list;
}

// The values nobody knows, and what would come out with the other one.
function assumptions(net, make, causes, { lim, left, output, sol }) {
  const list = [], hit = (id) => lim.failed.has(id) || Math.abs((left.get(net.rep(id)) ?? 1) - 1) > SAME; let tries = 0;
  const add = ({ on, field, value, by, other }, check) => {
    const entry = { on, field, value, by: by ?? 'typical' };
    if (other !== undefined && check) { if (tries++ > 30) return; const then = run(make({ set: { [`${on}.${field}`]: other } }), causes).output; if (Math.abs(then - output) <= 0.01) return; entry.otherwise = { value: other, output: then }; }
    list.push(entry);
  };
  for (const g of net.guesses) {
    if (g.field === 'needed') { const group = net.groups.find((x) => x.id === g.on); if (group.items.some(hit)) add(g, true); }
    else if (g.field === 'normal') { const w = net.ways.get(g.on); if (g.other && w && (hit(g.on) || (w.from && w.to && hit(w.from.item) && hit(w.to.item)))) add(g, true); }
    else if (g.field === 'actuator') { if (lim.failed.has(g.on) || lim.gone.size) add(g); }
    else if (g.field === 'ports') { if (hit(g.on)) add(g); }
    else if (output < 1 - SAME || g.field === 'operation') add(g);
  }
  const moved = new Set([...lim.fails, ...net.nodes.filter((n) => sol.by[n.i]?.kind === 'air' || (n.kind === 'valve' && sol.by[n.i]?.kind === 'power')).map((n) => n.item)]);
  for (const id of moved) { const it = net.items.get(id), origin = originOf(it, 'fail'); if (!it.fail || !['drawing', 'legend', 'file', 'user'].includes(origin?.by)) add({ on: id, field: 'fail', value: net.failsTo(id), by: it.fail ? origin?.by : 'typical', other: net.failsTo(id) === 'closed' ? 'open' : 'closed' }, true); }
  for (const c of causes) if (c.mode === 'blocked' && c.left === undefined) list.push({ on: c.on, field: 'left', value: HALF, by: 'typical' });
  for (const o of lim.opened) if (o.lost) list.push({ on: o.on, field: 'lost', value: round(o.lost), by: 'typical' });
  if (output > DEAD && output < 1 - SAME) for (const n of net.nodes) { // how a flow is divided is taken from the pipe sizes
    if (list.length > 40) break; const parts = [n.needs, n.empties].filter((b) => b.length > 1).flat(); if (n.level || !parts.length || !hit(n.item)) continue;
    const values = parts.flatMap((b) => b.parts.map(({ e }) => left.get(e.id) ?? 1)); if (Math.max(...values) - Math.min(...values) > SAME) list.push({ on: n.item, field: 'share', value: 'by pipe size', by: 'typical' });
  }
  return list;
}

// --- all failures of a plant ---

// What can fail by itself. Hand valves and pipes hardly ever do.
function parts(net) {
  const list = [];
  for (const it of net.items.values()) {
    const live = net.nodesOf(it.id).some((n) => !n.idle);
    if (it.kind === 'equipment') { if (!it.parent && live) list.push({ on: it.id, mode: 'stops' }); }
    else if (it.kind === 'valve') { if (live && net.moves(it.id)) list.push({ on: it.id, mode: 'closed' }); }
    else if (it.type === 'strainer') { if (live) list.push({ on: it.id, mode: 'blocked', left: 0 }); }
    else if (it.type === 'connector-supply') list.push({ on: it.id, mode: 'stops' });
    else if (it.kind === 'instrument' && net.trips.has(it.id)) list.push({ on: it.id, mode: 'stops' });
  }
  for (const id of [POWER, AIR]) if ([...net.supply.values()].some((l) => l.some((s) => s.from.includes(id)))) list.push({ on: id, mode: 'stops' });
  return list;
}
const PRONE = ['seldom', 'sometimes', 'often'];
const proneness = (it) => (!it ? 1 : OFTEN.has(it.type) || it.kind === 'valve' ? 2 : SELDOM.has(it.type) ? 0 : 1);

function singles(net) {
  return parts(net).map((cause) => { const r = run(net, [cause]), left = leftOf(net, r.sol), hit = new Set(), more = new Set(); let stops = 0;
    for (const n of net.nodes) { if (n.idle) continue; const v = relative(r.sol.through[n.i], net.base.through[n.i]); if (v < 1 - SAME) hit.add(n); else if (v > 1 + SAME) more.add(n); }
    for (const [id, v] of left) if (v < DEAD && id !== cause.on && net.items.get(id)?.kind === 'equipment') stops++;
    return { cause, output: r.output, stops, hit, more }; });
}

// lost   share of the output that is missing, 0 to 1
// stops  how many other machines stop
// prone  how often such a part fails, roughly by its type. Only used to sort
// hours  output lost in a year, only where years between failures and repair time are known
function rankOf(net, make) {
  return singles(net).map(({ cause, output, stops }) => {
    const it = net.items.get(cause.on), { mtbf, repairTime } = it?.props ?? {}, row = { on: cause.on, mode: cause.mode, lost: round(1 - output), stops, prone: PRONE[proneness(it)] };
    if (row.lost > SAME) { const byHand = around(net, make, [cause], output); if (byHand.length) row.byHand = byHand; }
    if (mtbf > 0 && repairTime > 0) row.hours = Math.round((row.lost * repairTime * 10) / mtbf) / 10;
    return row;
  }).sort((a, b) => Math.round(b.lost * 20) - Math.round(a.lost * 20) || (b.hours ?? -1) - (a.hours ?? -1) || PRONE.indexOf(b.prone) - PRONE.indexOf(a.prone) || b.stops - a.stops || (a.on < b.on ? -1 : 1));
}

// Two parts that together cost more than both alone. Only pairs are tried in which
// the second one carries more than usual once the first is gone, or keeps such a
// part running, or that both take something from machines standing side by side.
// All others add nothing. time: milliseconds it may take.
function pairsOf(net, make, { time = 2000, all = false } = {}) {
  const until = now() + time, list = singles(net).filter((s) => s.output > DEAD), found = []; let complete = true;
  const spares = [...net.groups.map((g) => g.items), ...[...net.supply.values()].flat().filter((s) => s.from.length > 1).map((s) => s.from)], touches = (s, ids) => ids.some((id) => id === s.cause.on || net.nodesOf(id).some((n) => s.hit.has(n)));
  for (let i = 0; i < list.length && complete; i++) for (let k = i + 1; k < list.length; k++) {
    const a = list[i], b = list[k]; if (!all && !meets(a.more, b.hit) && !meets(b.more, a.hit) && !spares.some((s) => touches(a, s) && touches(b, s))) continue; if (now() > until) { complete = false; break; }
    const { output } = run(net, [a.cause, b.cause]), lost = 1 - output; if (lost > 2 - a.output - b.output + 0.1) found.push({ on: [a.cause.on, b.cause.on], causes: [a.cause, b.cause], lost: round(lost), alone: [round(1 - a.output), round(1 - b.output)] });
  }
  found.sort((a, b) => b.lost - a.lost); return Object.assign(found, { complete });
}
const now = () => globalThis.performance?.now() ?? Date.now();
const meets = (a, b) => { if (a.size > b.size) [a, b] = [b, a]; for (const x of a) if (b.has(x)) return true; return false; };
export { ELECTRIC };
