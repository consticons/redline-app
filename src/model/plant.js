// Building and asking a plant, see docs/ARCHITECTURE.md. The plant itself is plain
// data. Everything here changes the plant it is given, or only reads it.
import { CATALOG } from './catalog.js';
import { cut, dist, length, middle, nearest } from './geometry.js';

const LISTS = ['sources', 'sheets', 'items', 'lines', 'pipes', 'signals', 'links', 'groups', 'doubts'];
const SHORT = { sources: 'src', sheets: 's', items: 'i', lines: 'l', pipes: 'p', signals: 'g', links: 'k', groups: 'r', doubts: 'd' };
const bare = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

// Ids are random, so that one is never used again after its part was deleted.
export const newId = (list) => `${SHORT[list] ?? list}-${crypto.randomUUID().replaceAll('-', '').slice(0, 10)}`;
export function newPlant({ name = 'My plant', id = newId('plant'), ...rest } = {}) {
  return { format: 'redline', version: 2, id, name, ...Object.fromEntries(LISTS.map((k) => [k, []])), ...bare(rest) };
}
const put = (plant, list, x) => { const made = { id: x.id ?? newId(list), ...bare(x) }; plant[list].push(made); return made; };

// --- 1. Adding ------------------------------------------------------------------
export const addSource = (plant, x) => put(plant, 'sources', x);
export const addSheet = (plant, x) => put(plant, 'sheets', x);
export const addLine = (plant, x = {}) => put(plant, 'lines', x);
export const addSignal = (plant, x) => put(plant, 'signals', { ...x, from: idOf(x.from), to: idOf(x.to) });
export const addLink = (plant, x) => put(plant, 'links', { ...x, from: idOf(x.from), to: idOf(x.to) });
export const addGroup = (plant, x) => put(plant, 'groups', { ...x, items: x.items.map(idOf) });
export const addDoubt = (plant, x) => put(plant, 'doubts', { state: 'decided', ...x, on: idOf(x.on) });

// A type that is not in the catalogue becomes `unknown`, with a doubt.
export function addItem(plant, { type, ...rest }) {
  const known = Object.hasOwn(CATALOG, type ?? ''), t = known ? type : 'unknown', item = put(plant, 'items', { ...rest, kind: CATALOG[t].kind, type: t });
  if (!known) addDoubt(plant, { on: item, field: 'type', code: 'type-unknown', ...(type ? { text: `The type "${type}" is not known here.` } : {}) });
  return item;
}
// from and to: an item, its id, or { item, port }. A port that is not there yet is
// added to the item. One that is taken gets a neighbour, two pipes never share one.
export function addPipe(plant, { from, to, line, ...rest }) {
  const a = connect(plant, from, 'out'), ends = [a, connect(plant, to, 'in', undefined, a)];
  return put(plant, 'pipes', { ...rest, from: ends[0], to: ends[1], ...(line ? { line: idOf(line) } : {}) });
}
export function connect(plant, E, role, at, also) { // also: an end that is not in the plant yet
  const id = idOf(E?.item ?? E), item = plant.items.find((x) => x.id === id), wish = E?.item ? E.port : undefined;
  if (!item) throw new Error(`There is no item "${id}".`);
  if (item.kind === 'junction' || !wish) return { item: id };
  const taken = new Set([...plant.pipes.flatMap((p) => [p.from, p.to]), ...(also ? [also] : [])].filter((e) => e.item === id).map((e) => e.port)), ports = (item.ports ??= []);
  let port = wish; for (let n = 2; taken.has(port); n++) port = `${wish}-${n}`;
  if (!ports.some((p) => p.id === port)) {
    const like = ports.find((p) => p.id === wish), [usual, circuit] = CATALOG[item.type]?.ports[wish] ?? [];
    ports.push(bare({ id: port, role: like?.role ?? usual ?? role, circuit: (like?.circuit ?? circuit ?? 1) > 1 ? like?.circuit ?? circuit : undefined, at }));
  }
  return { item: id, port };
}

// --- 2. Splitting and joining ------------------------------------------------------
const NEAR = 1e-6;
// Puts something into a pipe. The part in front keeps the id of the pipe. Returns the item.
export function insert(plant, pipe, spec) {
  const p = pipeOf(plant, pipe), at = spec.at ?? (p.path ? middle(p.path) : undefined), [a, b] = p.path && at ? cut(p.path, at) : [];
  const item = addItem(plant, { sheet: p.sheet, ...spec, ...(a ? { at: spec.at ?? a.at(-1) } : {}) }), names = Object.keys(CATALOG[item.type].ports), [first, second] = names.includes('in') && names.includes('out') ? ['in', 'out'] : [names[0] ?? 'a', names[1] ?? 'b'];
  const after = put(plant, 'pipes', { ...structuredClone(p), id: undefined, from: { item: item.id }, path: b });
  p.to = { item: item.id }; if (a) p.path = a;
  p.to = connect(plant, { item: item.id, port: first }, 'in', a?.at(-1)); after.from = connect(plant, { item: item.id, port: second }, 'out', b?.[0]);
  // What was measured on the pipe is measured on the nearer part now.
  if (a) for (const s of plant.signals) for (const side of ['from', 'to']) if (s[side] === p.id) { const tip = side === 'from' ? s.path?.[0] : s.path?.at(-1); if (tip && nearest(b, tip).d < nearest(a, tip).d) s[side] = after.id; }
  return item;
}
// A place where another pipe can start or end. One that is there already is used again.
export function branch(plant, pipe, at) {
  const p = pipeOf(plant, pipe);
  if (p.path && at) for (const [side, tip] of [['from', p.path[0]], ['to', p.path.at(-1)]]) { const end = plant.items.find((x) => x.id === p[side].item); if (end.kind === 'junction' && dist(nearest(p.path, at).at, tip) < NEAR) return end; }
  return insert(plant, p, { type: 'junction', ...(at && p.path ? { at: nearest(p.path, at).at } : {}) });
}
// Takes something out again. What sits in a pipe leaves one pipe behind, everything
// else leaves open ends. Signals, links, groups and doubts about it go with it.
export function remove(plant, thing) {
  const id = idOf(thing), item = plant.items.find((x) => x.id === id), ends = endsOf(plant, id);
  const gone = new Set([id]);
  if (item) {
    const [a, b] = ends, inRow = item.kind !== 'equipment' && item.kind !== 'connector' && ends.length === 2 && a.p !== b.p;
    if (inRow) gone.add(merge(plant, a, b));
    else for (const { p, side } of ends) {
      if (item.kind === 'connector') { gone.add(p.id); continue; }
      const open = addItem(plant, { type: 'connector-open', sheet: p.sheet, at: side === 'from' ? p.path?.[0] : p.path?.at(-1) }); p[side] = connect(plant, { item: open.id, port: 'a' }, side === 'from' ? 'out' : 'in');
    }
    for (const x of plant.items) if (x.parent === id) delete x.parent;
  }
  const meet = new Set(plant.pipes.filter((p) => gone.has(p.id)).flatMap((p) => [p.from.item, p.to.item]));
  for (const pipe of plant.pipes.filter((p) => gone.has(p.id))) for (const side of ['from', 'to']) { // ports and loose ends of deleted pipes
    const x = plant.items.find((y) => y.id === pipe[side].item); if (!x || gone.has(x.id) || pipe[side].item === id) continue;
    if (item?.kind !== 'equipment' && plant.pipes.some((p) => !gone.has(p.id) && ['from', 'to'].some((s) => p[s].item === x.id && p[s].port === pipe[side].port))) continue;
    if (x.ports) x.ports = x.ports.filter((q) => q.id !== pipe[side].port);
    if (x.kind === 'connector') gone.add(x.id);
  }
  plant.items = plant.items.filter((x) => !gone.has(x.id)); plant.lines = plant.lines.filter((x) => !gone.has(x.id)); plant.pipes = plant.pipes.filter((x) => !gone.has(x.id));
  for (const p of plant.pipes) if (gone.has(p.line)) delete p.line;
  for (const list of ['signals', 'links']) plant[list] = plant[list].filter((x) => { const stays = !gone.has(x.id) && !gone.has(x.from) && !gone.has(x.to); if (!stays) gone.add(x.id); return stays; });
  plant.groups = plant.groups.map((r) => ({ ...r, items: r.items.filter((x) => !gone.has(x)) })).filter((r) => { const stays = r.items.length > 1 && !gone.has(r.id); if (!stays) gone.add(r.id); return stays; });
  for (const r of plant.groups) r.needed = Math.min(r.needed, r.items.length);
  if (plant.purpose?.at) { plant.purpose.at = plant.purpose.at.filter((x) => !gone.has(x)); if (!plant.purpose.at.length) delete plant.purpose.at; }
  plant.doubts = plant.doubts.filter((d) => !gone.has(d.on) && !gone.has(d.id));
  // Where pipes went away: a junction with two left is none, one with a single pipe is an open end.
  for (const j of plant.items.filter((x) => x.type === 'junction' && x.id !== id && meet.has(x.id))) {
    const left = endsOf(plant, j.id);
    if (!left.length || (left.length === 2 && left[0].p !== left[1].p)) remove(plant, j);
    else if (left.length === 1) { Object.assign(j, { type: 'connector-open', kind: 'connector', ports: [{ id: 'a', role: 'any' }] }); left[0].p[left[0].side] = { item: j.id, port: 'a' }; }
  }
}
const endsOf = (plant, id) => plant.pipes.flatMap((p) => ['from', 'to'].filter((s) => p[s].item === id).map((side) => ({ p, side })));
// Two pipes that now meet become one. a and b are their ends at that place. Returns
// the id of the one that goes. The flow of the first one counts, and so do its
// values. What only the second one says is kept.
function merge(plant, a, b) {
  const [one, two] = a.side === 'to' ? [a, b] : [b, a], tail = two.side === 'from' ? two.p : turned(two.p);
  const head = one.side === 'to' ? one.p : Object.assign(one.p, turned(one.p)), old = two.p.line, ix = index(plant);
  head.line ??= old; if (head.line === undefined) delete head.line;
  for (const name of Object.keys({ ...ix.line(old)?.props, ...two.p.props })) if (!valueOf(plant, head, name, ix)) { const { value, ...from } = valueOf(plant, two.p, name, ix); setValue(head, name, value, from.by ? from : { by: 'rule' }); }
  head.to = tail.to; if (head.path && tail.path) head.path = [...head.path, ...tail.path.slice(1)]; if (tail.both) head.both = true; if (!two.p.standby) delete head.standby;
  const moved = { [two.p.id]: head.id };
  if (old && old !== head.line && !plant.pipes.some((p) => p !== two.p && p.line === old)) { moved[old] = head.line ?? head.id; plant.lines = plant.lines.filter((l) => l.id !== old); }
  for (const s of plant.signals) for (const side of ['from', 'to']) if (s[side] === two.p.id) s[side] = head.id;
  for (const d of plant.doubts) if (Object.hasOwn(moved, d.on)) d.on = moved[d.on];
  return two.p.id;
}
const turned = (p) => ({ ...p, from: p.to, to: p.from, ...(p.path ? { path: p.path.slice().reverse() } : {}) });

// --- 3. Asking ---------------------------------------------------------------------
export const idOf = (x) => (typeof x === 'string' ? x : x?.id);
const pipeOf = (plant, x) => (typeof x === 'string' ? plant.pipes.find((p) => p.id === x) : x);

// Quick look-ups. Make a new one after every change.
export function index(plant) {
  const maps = Object.fromEntries(LISTS.map((k) => [k, new Map(plant[k].map((x) => [x.id, x]))])), pipesAt = new Map(), signalsAt = new Map(), over = new Map();
  const add = (map, key, x) => { if (!map.has(key)) map.set(key, []); if (!map.get(key).includes(x)) map.get(key).push(x); };
  for (const p of plant.pipes) { add(pipesAt, p.from.item, p); add(pipesAt, p.to.item, p); }
  for (const s of plant.signals) { add(signalsAt, s.from, s); add(signalsAt, s.to, s); }
  for (const k of plant.links) { over.set(k.from, k.to); over.set(k.to, k.from); }
  return {
    item: (id) => maps.items.get(id), pipe: (id) => maps.pipes.get(id), line: (id) => maps.lines.get(id), sheet: (id) => maps.sheets.get(id), any: (id) => LISTS.map((k) => maps[k].get(id)).find(Boolean),
    pipesAt: (id) => pipesAt.get(id) ?? [], signalsAt: (id) => signalsAt.get(id) ?? [],
    across: (id) => maps.items.get(over.get(id)), // the connector on the other sheet
  };
}
export const originOf = (thing, field) => thing.origin?.[field] ?? thing.origin?.['*'] ?? null;

// A value from `props` with its origin, or null if nobody knows it. A pipe without
// an own value has that of its line. ix = index(plant), if you have one.
export function valueOf(plant, thing, name, ix) {
  const x = typeof thing === 'string' ? (ix ?? index(plant)).any(thing) : thing, line = x?.line && (ix ? ix.line(x.line) : plant.lines.find((l) => l.id === x.line));
  for (const from of [x, line]) if (from?.props?.[name] !== undefined) return { value: from.props[name], ...originOf(from, `props.${name}`) };
  return null;
}
// Writes a value and where it comes from, in one step.
export function setValue(thing, name, value, origin) {
  (thing.props ??= {})[name] = value; (thing.origin ??= {})[`props.${name}`] = origin; return thing;
}
export const nameOf = (item) => item.tag || item.name || item.label || CATALOG[item.type]?.label || item.type;

// --- 4. Runs ------------------------------------------------------------------------
// Pipes joined to runs, the way a person sees them: on through valves, past branches
// and over to the next sheet, until a machine or an open end. Every pipe is in one run.
//   id, line        of its first pipe
//   pipes           [{ id, back }] in order. back: this one is drawn against the run
//   from, to        its two ends, as { item, port }. A run can start or end on another one
//   path            [{ sheet, points }], one entry per sheet, missing if nothing is drawn
//   on              [{ item, t }] valves and fittings in it, t from 0 to 1 along the way
//   branches        [{ item, t, run, end }] other runs that start or end here
export function runsOf(plant, ix = index(plant)) {
  const next = new Map(), key = (p, side) => `${p.id} ${side}`, passes = new Set(); // which end goes on in which other end
  const pair = (a, b) => { next.set(key(a.p, a.side), b); next.set(key(b.p, b.side), a); };
  const endsAt = (id) => ix.pipesAt(id).flatMap((p) => ['from', 'to'].filter((s) => p[s].item === id).map((side) => ({ p, side })));
  const other = { from: 'to', to: 'from' };
  const aside = ({ p, side }) => { // does it only lead to a relief valve or a blind end?
    for (let n = 0; n < 50; n++) {
      const x = ix.item(p[other[side]].item); if (['valve-relief', 'rupture-disc', 'blind'].includes(x?.type)) return true;
      const on = (x?.kind === 'valve' || x?.kind === 'fitting') && endsAt(x.id).find((q) => q.p !== p); if (!on) return false;
      ({ p, side } = on);
    }
    return false;
  };
  const away = ({ p, side }) => { if (!p.path) return null; const q = side === 'from' ? p.path : p.path.slice().reverse(), b = q.find((x) => dist(x, q[0]) > NEAR); return b ? [(b[0] - q[0][0]) / dist(b, q[0]), (b[1] - q[0][1]) / dist(b, q[0])] : null; };
  const suits = (a, b) => { // how well one goes on in the other
    const u = away(a), v = away(b), dn = [a, b].map((e) => valueOf(plant, e.p, 'dn', ix)?.value);
    return -20 * (aside(a) + aside(b)) + (a.side !== b.side || a.p.both || b.p.both ? 10 : 0) + (a.p.line && a.p.line === b.p.line ? 4 : 0) + (dn[0] && dn[0] === dn[1] ? 2 : 0) + (u && v ? -(u[0] * v[0] + u[1] * v[1]) * 1.5 : 0);
  };
  for (const item of plant.items) {
    const ends = endsAt(item.id);
    if (['equipment', 'instrument'].includes(item.kind)) continue;
    if (item.kind === 'connector') { const other = ix.across(item.id), far = other && endsAt(other.id); if (other && item.id < other.id && ends.length === 1 && far.length === 1 && far[0].p !== ends[0].p) pair(ends[0], far[0]); continue; }
    if (ends.length < 2) continue;
    let best = null; for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) { if (ends[i].p === ends[j].p) continue; const s = suits(ends[i], ends[j]); if (!best || s > best.s) best = { s, a: ends[i], b: ends[j] }; }
    if (best) { pair(best.a, best.b); passes.add(item.id); }
  }
  // A circle without an end is opened where something flows into it, so that the run starts there.
  const round = new Set();
  for (const first of plant.pipes) {
    if (round.has(first)) continue;
    const circle = new Map(); let e = { p: first, side: 'from' };
    while (e && !circle.has(e.p)) { circle.set(e.p, e.side); round.add(e.p); e = next.get(key(e.p, other[e.side])); }
    if (e?.p !== first) continue;
    for (const [p, side] of circle) {
      const exit = { p, side: other[side] }, back = next.get(key(exit.p, exit.side)), out = [exit, back].find((x) => x.side === 'from'), stays = out === exit ? back : exit;
      const feed = out && endsAt(p[exit.side].item).find((f) => f.side === 'to' && !circle.has(f.p) && !next.has(key(f.p, f.side)));
      if (!feed) continue;
      next.delete(key(stays.p, stays.side)); pair(feed, out);
      // It also leaves the circle at the last place where something flows out, so that no run hangs on itself.
      let leave = null;
      for (let e = out; e;) {
        const far = { p: e.p, side: other[e.side] }, at = far.p[far.side].item, on = next.get(key(far.p, far.side));
        const way = on && at !== p[exit.side].item && endsAt(at).find((f) => f.side === 'from' && !circle.has(f.p) && !next.has(key(f.p, f.side)) && !aside(f));
        if (way) leave = { far, on, way };
        e = on;
      }
      if (leave) { next.delete(key(leave.on.p, leave.on.side)); pair(leave.far, leave.way); }
      break;
    }
  }
  const runs = [], runAt = new Map(), seen = new Set(), closed = new Set();
  const walk = (p, enter) => { // enter: the side of p where the run begins
    const list = []; let e = { p, side: enter };
    while (e && !seen.has(e.p)) { seen.add(e.p); list.push({ id: e.p.id, back: e.side === 'to' }); e = next.get(key(e.p, other[e.side])); }
    return list;
  };
  const make = (list) => {
    if (list.filter((x) => x.back).length * 2 > list.length) list = list.reverse().map((x) => ({ ...x, back: !x.back }));
    const pipes = list.map((x) => ({ ...x, p: ix.pipe(x.id) })), start = pipes[0], stop = pipes.at(-1), size = (s) => (ix.sheet(s)?.size[0] || 1000);
    const lengths = pipes.map(({ p }) => (p.path ? length(p.path) / size(p.sheet) : 0) || 1e-6), all = lengths.reduce((a, b) => a + b, 0), path = [];
    for (const { p, back } of pipes) if (p.path) { const points = back ? p.path.slice().reverse() : p.path, last = path.at(-1); if (last && last.sheet === p.sheet) last.points.push(...points.filter((q, i) => i || dist(q, last.points.at(-1)) > NEAR)); else path.push({ sheet: p.sheet, points: points.slice() }); }
    const run = { id: start.id, line: pipes.find(({ p }) => p.line)?.p.line, pipes: list.map(({ id, back }) => (back ? { id, back } : { id })), from: start.p[start.back ? 'to' : 'from'], to: stop.p[stop.back ? 'from' : 'to'], ...(path.length ? { path } : {}), on: [], branches: [] };
    if (next.has(key(stop.p, stop.back ? 'from' : 'to'))) closed.add(run); // a circle: its last end is one more place in it
    let way = 0; pipes.slice(0, closed.has(run) ? pipes.length : -1).forEach(({ p, back }, i) => { way += lengths[i]; const item = ix.item(p[back ? 'from' : 'to'].item), t = way / all; if (item.kind === 'valve' || item.kind === 'fitting') run.on.push({ item: item.id, t }); if (passes.has(item.id)) runAt.set(item.id, { run, t }); });
    if (!run.line) delete run.line; runs.push(run);
  };
  for (const p of plant.pipes) for (const side of ['from', 'to']) if (!seen.has(p) && !next.has(key(p, side))) make(walk(p, side));
  for (const p of plant.pipes) if (!seen.has(p)) make(walk(p, 'from')); // circles without an end
  for (const run of runs) for (const end of ['from', 'to']) { const on = runAt.get(run[end].item); if (on && !(on.run === run && closed.has(run)) && !(on.run === run && run.from.item === run.to.item && run.pipes.length > 1 && !passes.has(run.from.item))) on.run.branches.push({ item: run[end].item, t: on.t, run: run.id, end }); }
  for (const run of runs) run.branches.sort((a, b) => a.t - b.t);
  return runs;
}
