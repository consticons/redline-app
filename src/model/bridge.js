// The way between the drawing graph of version 1 (app/drawing.schema.json) and a
// plant of version 2. It keeps old files and the parts of the app that still use
// the graph alive. When nothing needs the graph any more, this file goes.
//
//   fromGraph(graph, uncertain) -> plant          loses nothing that was read or answered
//   toGraph(plant) -> { graph, uncertain, names, ids }   a graph can hold less, see below
//     names   Map: id of an item, line or pipe -> its tag or line id in the graph
//     ids     Map: the other way round, so that results can be told apart by id again
//
// What a graph cannot hold: instruments that control something, fittings, relief
// valves (the vessel gets `reliefValve`), motors, supplies without a pipe, origins.
// Several sheets are laid side by side.
import { derive } from '../../app/dependencies.js';
import { TYPES } from '../scene/types.js';
import { CATALOG } from './catalog.js';
import { DOUBTS, sentence } from './doubts.js';
import { cut, dist, length, nearest } from './geometry.js';
import { addDoubt, addItem, addLine, addPipe, addSheet, addSignal, addSource, index, nameOf, newId, newPlant, runsOf, setValue, valueOf } from './plant.js';

const W = 1600, H = 900, DN = 80, NEAR = 0.5, OPEN = 'Open end';
const ALONE = 1.1; // one of several that can carry the plant, see app/dependencies.js
// Old type -> new type, and for its ports: old id -> [new id, role, circuit]
const OLD = {
  tower: ['cooling-tower', { hot: ['in', 'in'], cold: ['out', 'out'] }], pump: ['pump', { in: ['in', 'in'], out: ['out', 'out'] }],
  chiller: ['chiller', { chi: ['in1', 'in', 1], cho: ['out1', 'out', 1], cwi: ['in2', 'in', 2], cwo: ['out2', 'out', 2] }],
  tank: ['tank', { left: ['in', 'in'], top: ['top', 'in'], front: ['out', 'out'], right: ['side', 'out'], gas: ['vent', 'out'] }],
  hx: ['exchanger-plate', { hi: ['in1', 'in', 1], ho: ['out1', 'out', 1], ci: ['in2', 'in', 2], co: ['out2', 'out', 2] }],
  stx: ['exchanger', { st: ['in1', 'in', 1], sb: ['out1', 'out', 1], ti: ['in2', 'in', 2], to: ['out2', 'out', 2] }],
  racks: ['consumer', { in: ['in', 'in'], out: ['out', 'out'] }], compressor: ['compressor', { in: ['in', 'in'], out: ['out', 'out'] }], filter: ['filter', { in: ['in', 'in'], out: ['out', 'out'] }],
  reactor: ['reactor', { feed: ['in', 'in', 1], dose: ['dose', 'in', 1], air: ['air', 'in', 1], drain: ['out', 'out', 1], vent: ['vent', 'out', 1], ji: ['in2', 'in', 2], jo: ['out2', 'out', 2] }],
  centrifuge: ['centrifuge', { in: ['in', 'in'], out: ['out', 'out'] }], column: ['column', { feed: ['in', 'in'], reflux: ['reflux', 'in'], boil: ['boil', 'in'], vap: ['top', 'out'], bot: ['bottom', 'out'] }],
  hdrum: ['drum', { top: ['in', 'in'], bot: ['out', 'out'] }], stack: ['electrolyser', { lye: ['in', 'in'], power: ['power', 'in', 2], h2: ['h2', 'out'], o2: ['o2', 'out'] }],
  transformer: ['transformer', { out: ['out', 'out'] }], demin: ['water-treatment', { out: ['out', 'out'] }], dryer: ['dryer', { in: ['in', 'in'], out: ['out', 'out'] }], bullets: ['gas-storage', { in: ['in', 'in'] }],
  generic: ['unknown', { left: ['a', 'in'], right: ['b', 'out'], top: ['c', 'any'] }],
};
// The sentences of the first version and what they mean now. Only here a text is ever read.
const MEANS = [
  [/these tags? stands? in frames/, 'tag-far', 'tag'], [/^No tag was found|has no tag/, 'no-tag', 'tag'], [/was found (twice|more than once)/, 'tag-twice', 'tag'], [/^Its tag stands far away/, 'tag-far', 'tag'], [/symbol was not recognised|is not known here/, 'type-unknown', 'type'], [/^Is this an? |^It is treated as|Redline has no .* yet/, 'type-guess', 'type'], [/^Its tag says control valve/, 'type-guess', 'type'],
  [/Is it really a pipe/, 'pipe-guess'], [/flow direction/, 'direction-guess', 'from'], [/No pipe sizes? (was|were) found|lines? ha(s|ve) no pipe size/, 'size-missing', 'props.dn'], [/^DN .*(not clear which line|belong to this one|Which size)/, 'size-guess', 'props.dn'],
  [/what it is connected to|which is not there|has no connection called|sit at the right connections|which line it sits in/, 'end-guess'], [/^Its (start|end) is open/, 'end-open'], [/Please check the connections/, 'end-guess'], [/belong to a jacket|belong together here/, 'sides-guess'], [/this tag stands on the drawing/, 'text-left'], [/what the plant is for/, 'purpose-guess', 'purpose.at'], [/^Is a machine missing|machine missing here/, 'part-missing'],
];
const ANSWERS = { alone: ['ways-load', 'loads', 'loads'], streams: ['ways-needed', 'roles', 'roles'], outlet: ['ways-outlet', 'value', 'what'] };
const LOOKS = { R: ['diameter', 2], h: ['height', 1] }; // sizes with a meaning, all other options only matter to the old 3D stage
const good = (id) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(id ?? '');
const own = (o, k) => (o && Object.hasOwn(o, k) ? o[k] : undefined);

// --- 1. Graph -> plant --------------------------------------------------------------
export function fromGraph(input, uncertain = []) {
  // Results that were prepared by hand say things about the machines. derive() puts them there.
  const g = !input.derived && Object.values(input.services ?? {}).some((s) => s.groups?.length) ? derive(input).graph : input;
  const p = newPlant({ name: g.name, ...(good(g.id) ? { id: g.id } : {}) }), source = addSource(p, { kind: 'json' }), sheet = addSheet(p, { source: source.id, size: [g.sheet?.w ?? W, g.sheet?.h ?? H], ...(g.drawing ? { number: g.drawing } : {}) }).id;
  const file = { '*': { by: 'file' } }, user = { by: 'user' }, part = new Map(), lineBy = new Map(), first = (k, x) => { if (k !== undefined && !part.has(k)) part.set(k, x); };

  for (const e of g.equipment) {
    const [type] = OLD[e.type] ?? OLD.generic, o = e.options ?? {}, T = TYPES[e.type], size = T?.size2?.(o);
    const item = addItem(p, { type, tag: e.tag, name: e.name, sheet, at: [e.x, e.y], ...(size ? { box: [e.x - size[0] / 2, e.y - size[1] / 2, ...size] } : {}), ...(e.standby ? { standby: true } : {}), origin: structuredClone(file) });
    for (const [k, v] of Object.entries(o)) { const [name, by] = own(LOOKS, k) ?? [`look-${k}`, 1]; setValue(item, name, by === 1 ? v : v * by, { by: 'typical' }); }
    for (const k of ['capacity', 'mtbf', 'bypass', 'needed', 'output', 'reserve']) if (e[k] !== undefined) setValue(item, k, e[k], user);
    if (own(g.why, e.tag)) setValue(item, 'why', g.why[e.tag], user);
    if (e.reliefValve) { const v = addItem(p, { type: 'valve-relief', normal: 'closed', actuator: 'spring', origin: structuredClone(file) }); addPipe(p, { from: { item, port: 'relief' }, to: { item: v, port: 'in' } }); }
    first(e.tag, item);
  }

  // Everything that sits on a line, in the order of the flow. A branch counts as in
  // front of a valve at the same place, app/dependencies.js reads it like that.
  const stops = new Map(g.lines.map((l) => [l, []])), ends = new Map(), branchOf = (l, side) => { const E = l[side], on = E.line !== undefined && g.lines.find((x) => x.id === E.line); return on && on !== l ? on : null; };
  const drawn = (l) => (l.drawn?.now === String(l.path) ? l.drawn.path : l.path), spot = (v) => (v.drawn?.now === `${v.x},${v.y}` ? v.drawn.at : [v.x, v.y]);
  const valves = (g.valves ?? []).map((v) => {
    const l = g.lines.find((x) => x.id === v.line); if (!l) return null;
    const item = addItem(p, { type: 'valve', tag: v.tag, ...(v.name && v.name !== v.tag ? { name: v.name } : {}), sheet, at: spot(v), actuator: v.kind === 'control' ? 'pneumatic' : 'hand', ...(v.standby ? { standby: true } : {}), origin: { ...structuredClone(file), ...(v.kind === 'control' ? { actuator: { by: 'typical', sure: 0.8 } } : {}) } });
    for (const k of ['capacity', 'bypass']) if (v[k] !== undefined) setValue(item, k, v[k], user);
    if (v.tag && own(g.why, v.tag)) setValue(item, 'why', g.why[v.tag], user);
    stops.get(l).push({ item, along: nearest(l.path, [v.x, v.y]).along, last: 1 }); first(v.tag, item); return item;
  });
  for (const l of g.lines) for (const side of ['from', 'to']) {
    const on = branchOf(l, side); if (!on) continue;
    const { at, along } = nearest(on.path, side === 'from' ? l.path[0] : l.path.at(-1)), list = stops.get(on);
    let stop = list.find((x) => !x.last && Math.abs(x.along - along) < 1e-6); if (!stop) list.push((stop = { item: addItem(p, { type: 'junction', sheet, at, ...(l.standby && on.standby ? { standby: true } : {}) }), along, last: 0 }));
    if (!(l.standby && on.standby)) delete stop.item.standby; // a tee in the main pipe is there without the standby branch too
    ends.set(`${g.lines.indexOf(l)} ${side}`, stop.item);
  }
  g.lines.forEach((l, i) => {
    const line = addLine(p, { number: l.id, origin: structuredClone(file) }), medium = own(g.media, l.medium), assumed = uncertain.some((u) => ((u.where === l.id || u.where === 'Plant') && /No pipe sizes? (was|were) found/.test(u.text)) || (l.dn === DN && /lines? ha(s|ve) no pipe size/.test(u.text)));
    if (l.dn) setValue(line, 'dn', l.dn, assumed ? { by: 'typical', sure: 0.3 } : { by: 'file' });
    if (l.medium) setValue(line, 'fluidCode', l.medium, { by: 'file' });
    if (medium?.name) setValue(line, 'fluid', medium.name, { by: 'file' }); if (medium?.flow) setValue(line, 'flow', medium.flow, { by: 'file' }); if (medium?.medium) setValue(line, 'phase', medium.medium === 'gas' ? 'gas' : 'liquid', { by: 'file' });
    if (l.main !== undefined) setValue(line, 'look-main', l.main, { by: 'rule' });
    lineBy.set(l.id, lineBy.get(l.id) ?? line);
    const end = (side) => {
      const E = l[side], at = side === 'from' ? drawn(l)[0] : drawn(l).at(-1), e = E.tag !== undefined && part.get(E.tag), hang = ends.get(`${i} ${side}`), [, ports] = OLD[g.equipment.find((x) => x.tag === E.tag)?.type] ?? OLD.generic;
      if (hang) return hang;
      if (e) return { item: e, port: own(ports, E.port)?.[0] ?? (good(E.port) ? E.port : side === 'from' ? 'out' : 'in'), at };
      return { item: addItem(p, { ...connector(E.label, side), sheet, at, ...(l.standby ? { standby: true } : {}), origin: structuredClone(file) }), port: 'a' };
    };
    // Lines that start at the same port hang together there. A short piece without a
    // path leads from the port to that place.
    const share = (E, side) => {
      if (!E.port || E.item.kind !== 'equipment') return E;
      const all = p.pipes.filter((x) => x[side].item === E.item.id && x[side].port === E.port); if (!all.length) return E;
      const [there] = all, far = side === 'from' ? 'to' : 'from', hub = p.items.find((x) => x.id === there[far].item); if (!there.path && hub.kind === 'junction') return hub;
      const j = addItem(p, { type: 'junction', sheet, at: E.at }), stub = { id: newId('pipes'), ...(there.line ? { line: there.line } : {}), from: { item: j.id }, to: { item: j.id }, sheet };
      stub[side] = there[side]; there[side] = { item: j.id }; p.pipes.splice(p.pipes.indexOf(there) + (side === 'to' ? 1 : 0), 0, stub); return j;
    };
    const row = stops.get(l).sort((a, b) => a.along - b.along || a.last - b.last), a = share(end('from'), 'from'), b = share(end('to'), 'to');
    let rest = drawn(l), before = a, gone = 0;
    for (const s of [...row, null]) {
      let piece = rest; if (s) { const d = s.along - gone; [piece, rest] = drawn(l) === l.path ? at(rest, d) : cut(rest, s.item.at); gone = s.along; }
      const pipe = addPipe(p, { from: before, to: s ? (s.item.kind === 'valve' ? { item: s.item, port: 'a' } : s.item) : b, line, sheet, path: piece.map((q) => q.slice()), ...(l.standby ? { standby: true } : {}), origin: structuredClone(file) });
      for (const E of [pipe.from, pipe.to]) { const q = p.items.find((x) => x.id === E.item).ports?.find((x) => x.id === E.port); if (q && pipe.path) q.at ??= (E === pipe.from ? pipe.path[0] : pipe.path.at(-1)).slice(); }
      before = s?.item.kind === 'valve' ? { item: s.item, port: 'b' } : s?.item;
    }
  });

  for (const n of g.instruments ?? []) {
    const item = addItem(p, { type: 'instrument', letters: n.letters, loop: n.number, tag: `${n.letters}-${n.number}`, sheet, at: [n.x, n.y], origin: structuredClone(file) }), tip = [n.tx, n.ty];
    const box = (e) => e.box && Math.hypot(Math.max(0, e.box[0] - tip[0], tip[0] - e.box[0] - e.box[2]), Math.max(0, e.box[1] - tip[1], tip[1] - e.box[1] - e.box[3]));
    const near = [...p.items.filter((e) => e.kind === 'equipment').map((e) => [box(e) ?? dist(e.at, tip), e]), ...p.items.filter((e) => e.kind === 'valve' && e.at && e.actuator !== 'hand').map((e) => [dist(e.at, tip) - 8, e]), ...p.pipes.filter((q) => q.path).map((q) => [nearest(q.path, tip).d + 1e-3, q])].sort((a, b) => a[0] - b[0])[0]?.[1];
    if (!near) continue;
    if (near.kind === 'valve') addSignal(p, { from: item, to: near, kind: 'controls', path: [item.at.slice(), tip], origin: { '*': { by: 'rule' } } }); else addSignal(p, { from: near, to: item, kind: 'measures', path: [tip, item.at.slice()], origin: { '*': { by: 'rule' } } });
  }

  const target = part.get(g.goal) ?? (lineBy.has(g.goal) ? p.items.find((x) => x.id === p.pipes.findLast((q) => q.line === lineBy.get(g.goal).id).to.item) : null);
  p.purpose = { ...(target ? { at: [target.id] } : {}), ...(g.outputName ? { name: g.outputName } : {}), origin: { at: user, name: { by: 'file' } } };
  const idOfName = (t) => (part.get(t) ?? lineBy.get(t))?.id;
  for (const a of g.answers ?? []) { const [code, k, name] = ANSWERS[a.kind] ?? [], items = a.tags.map(idOfName); if (code && items.every(Boolean)) addDoubt(p, { on: items[0], code, state: 'confirmed', options: [{ value: { items, [name]: structuredClone(a[k]) } }] }); }
  for (const u of uncertain) { const [, code, field] = MEANS.find(([r]) => r.test(u.text)) ?? [0, 'other'], on = idOfName(u.where); addDoubt(p, { on: on ?? p.id, ...(field ? { field } : {}), code, text: on || u.where === 'Plant' ? u.text : `${u.where}: ${u.text}` }); }
  return p;
}
// Cuts a path after a way of d.
function at(path, d) {
  for (let i = 1, run = 0; i < path.length; i++) { const L = dist(path[i - 1], path[i]); if (run + L >= d - 1e-9) { const t = L ? Math.min(1, Math.max(0, (d - run) / L)) : 0, q = [0, 1].map((k) => path[i - 1][k] + (path[i][k] - path[i - 1][k]) * t), tidy = (l) => { const o = l.filter((x, k) => !k || dist(x, l[k - 1]) > 1e-9); return o.length > 1 ? o : [l[0], l[0]]; }; return [tidy([...path.slice(0, i), q]), tidy([q, ...path.slice(i)])]; } run += L; }
  return [path, [path.at(-1), path.at(-1)]];
}
export function connector(label = OPEN, side = 'to') { // what an arrow at the end of a pipe means, by its text
  if (!label || label === OPEN) return { type: 'connector-open' };
  const sheet = /\b(?:sheet|dwg|drawing|page|blatt|zeichnung)\b[\s.:#]*(?:no\.?\s*)?([\w-]*\d[\w-]*)?/i.exec(label); if (sheet) return { type: 'connector-sheet', label, ...(sheet[1] ? { to: sheet[1] } : {}) };
  if (side === 'to' && /\b(drain|vent|flare|sewer|waste|blow ?down|atmosphere|effluent)/i.test(label)) return { type: 'connector-waste', label };
  return { type: side === 'from' ? 'connector-supply' : 'connector-delivery', label };
}

// --- 2. Plant -> graph --------------------------------------------------------------
export function toGraph(p) {
  const ix = index(p), names = new Map(), ids = new Map(), taken = new Set(), place = layout(p), out = [];
  const name = (thing, wish, fallback) => { // a graph needs a name for everything, only once, and without dots
    const base = (wish ?? '').replaceAll('.', '-').trim(), start = base && !(base in Object.prototype) ? base : fallback; let t = start; for (let n = 2; taken.has(t); n++) t = `${start} (${n})`;
    taken.add(t); names.set(thing.id, t); ids.set(t, thing.id); return t;
  };
  const val = (x, k) => valueOf(p, x, k, ix)?.value, tidy = (path) => path.filter((q, i) => !i || i === path.length - 1 || !between(path[i - 1], q, path[i + 1]));
  const relief = (id) => ['valve-relief', 'rupture-disc'].includes(ix.item(id).type);

  // Machines. What has a parent and no pipe is only a part of another one.
  const machines = p.items.filter((e) => e.kind === 'equipment' && CATALOG[e.type].old && (!e.parent || ix.pipesAt(e.id).length)), group = new Map(p.groups.flatMap((r) => r.items.map((id) => [id, r])));
  let row = 0;
  const equipment = machines.map((e) => {
    const type = CATALOG[e.type].old, tip = ix.pipesAt(e.id).map((q) => q.path && (q.from.item === e.id ? q.path[0] : q.path.at(-1))).find(Boolean), here = e.at ?? (e.box ? [e.box[0] + e.box[2] / 2, e.box[1] + e.box[3] / 2] : tip), [x, y] = here ? place(e.sheet, here) : [80 + (row % 12) * 130, 820 - Math.floor(row++ / 12) * 120];
    const o = { tag: name(e, e.tag, `${CATALOG[e.type].letters[0] ?? 'M'}-${machines.indexOf(e) + 1}`), type, name: e.name || (e.tag ? CATALOG[e.type].label : nameOf(e)), x, y }, options = {};
    for (const [k, v] of Object.entries(e.props ?? {})) if (k.startsWith('look-')) options[k.slice(5)] = v;
    for (const [k, [n, by]] of Object.entries(LOOKS)) if (val(e, n) !== undefined && typeof val(e, n) === 'number') options[k] = val(e, n) / by;
    if (Object.keys(options).length) o.options = options;
    for (const k of ['capacity', 'mtbf', 'bypass', 'needed', 'output', 'reserve']) if (val(e, k) !== undefined) o[k] = val(e, k);
    if (o.capacity === undefined && group.has(e.id)) o.capacity = ALONE / group.get(e.id).needed;
    if (TYPES[type].vessel) o.reliefValve = protectedBy(ix, e.id, relief);
    if (e.standby) o.standby = true;
    return o;
  });
  const typeAt = new Map(machines.map((e, i) => [e.id, equipment[i].type]));

  // Lines. One run is one line, but a way that ends at a relief valve carries nothing.
  const all = runsOf(p, ix), dead = new Set(all.filter((r) => r.on.some((x) => relief(x.item)) || relief(r.from.item) || relief(r.to.item)).map((r) => r.id));
  const runs = all.filter((r) => !dead.has(r.id)), byRun = new Map(), hangs = new Map(); let count = 0;
  for (const r of runs) { const number = r.line && ix.line(r.line).number; do count++; while (!number && taken.has(`L-${count}`)); const id = name(ix.pipe(r.id), number, `L-${count}`); byRun.set(r.id, id); if (r.line && !names.has(r.line)) names.set(r.line, id); for (const q of r.pipes) names.set(q.id, id); }
  for (const r of runs) for (const b of r.branches) if (byRun.has(b.run) && !hangs.has(`${b.run} ${b.end}`)) hangs.set(`${b.run} ${b.end}`, { on: r, t: b.t });
  const used = new Map(), portOf = (E, side, other) => {
    const type = typeAt.get(E.item), item = ix.item(E.item), port = item.ports?.find((q) => q.id === E.port), all = Object.entries(OLD[type][1]), taken = used.get(E.item) ?? [], free = (k) => !taken.some((x) => x.endsWith(` ${k}`)), base = (id) => all.find(([, [x]]) => x === id)?.[0], key = `${E.item} ${E.port}`;
    let old = base(E.port), like = base(E.port?.replace(/-\d+$/, ''));
    if (!old && like && !taken.includes(`${side} ${like}`)) old = like; // one pipe goes in there and one comes out, a graph keeps those apart
    if (!old) { // the closest one of the few connections that this type had
      const twin = other && group.get(other) && [...used.keys()].find((k) => k.startsWith(`${E.item} twin `) && k.endsWith(group.get(other).id)); if (twin && TYPES[type].vessel) return used.get(twin);
      const sides = new Set(all.map(([, x]) => x[2] ?? 1)), circuit = sides.has(port?.circuit ?? 1) ? port?.circuit ?? 1 : 1, role = side === 'from' ? 'out' : 'in', worth = ([k, [, r, c]]) => (r === role ? 10 : r === 'any' ? 7 : 0) + ((c ?? 1) === circuit ? 6 : 0) + (free(k) ? 4 : 0);
      old = all.reduce((a, b) => (worth(b) > worth(a) ? b : a))[0]; if (other && group.has(other)) used.set(`${E.item} twin ${key} ${group.get(other).id}`, old);
    }
    used.set(E.item, [...taken, `${side} ${old}`]); return old;
  };
  // Connections with a known name come first, so that the others do not take their place.
  const at = (r, side) => { const E = r[side]; if (typeAt.has(E.item)) return E; const h = hangs.get(`${r.id} ${side}`); if (!h) return E; const [end, q] = h.t < 1e-4 ? [h.on.from, h.on.pipes[0]] : h.t > 1 - 1e-4 ? [h.on.to, h.on.pipes.at(-1)] : [], stub = q && ix.pipe(q.id); return end && typeAt.has(end.item) && !stub.path && [stub.from.item, stub.to.item].includes(E.item) ? end : E; };
  const known = (E) => typeAt.has(E.item) && Object.values(OLD[typeAt.get(E.item)][1]).some(([id]) => id === E.port), chosen = new Map();
  for (const sure of [true, false]) for (const r of runs) for (const side of ['from', 'to']) { const E = at(r, side); if (typeAt.has(E.item) && known(E) === sure) { const k = `${E.item} ${E.port ?? `${r.id} ${side}`}`; if (!chosen.has(k)) chosen.set(k, portOf(E, side, r[side === 'from' ? 'to' : 'from'].item)); } }
  const media = {}, lines = runs.map((r) => {
    const flat = (r.path ?? []).flatMap((q) => q.points.map((x) => place(q.sheet, x))), spots = [r.from.item, ...r.on.map((x) => x.item), r.to.item].map((id) => ix.item(id)).filter((e) => e.at).map((e) => place(e.sheet, e.at)), path = tidy((flat.length ? flat : spots).filter((q, i, l) => !i || dist(q, l[i - 1]) > 1e-9));
    const l = { id: byRun.get(r.id), dn: DN, service: '', from: null, to: null, path: path.length > 1 ? path : [path[0] ?? [40, 40], [(path[0] ?? [40, 40])[0] + 60, (path[0] ?? [40, 40])[1]]] };
    const get = (k) => r.pipes.map((q) => val(q.id, k)).find((x) => x !== undefined), dn = get('dn'), main = get('look-main'), key = get('fluidCode') ?? get('fluid');
    if (dn) l.dn = dn; else if (!p.doubts.some((d) => d.code === 'size-missing' && (d.on === p.id || d.on === r.line || r.pipes.some((q) => q.id === d.on)))) out.push({ where: l.id, text: `No pipe size was found. DN ${DN} is assumed.` });
    if (main !== undefined) l.main = main;
    if (key && !(key in Object.prototype)) { l.medium = key; const flow = get('flow'), phase = get('phase'), fluid = get('fluid'); if (fluid) media[key] ??= { name: fluid, ...(flow ? { flow } : {}), ...(phase ? { medium: ['gas', 'steam'].includes(phase) ? 'gas' : 'water' } : {}) }; }
    if (r.pipes.every((q) => ix.pipe(q.id).standby)) l.standby = true;
    for (const [side, i] of [['from', 0], ['to', -1]]) {
      const E = at(r, side), item = ix.item(E.item), h = hangs.get(`${r.id} ${side}`);
      if (typeAt.has(E.item)) { const port = chosen.get(`${E.item} ${E.port ?? `${r.id} ${side}`}`), e = equipment[machines.indexOf(item)]; l[side] = { tag: names.get(E.item), port, ...port2(e, port, l.path.at(i)) }; }
      else if (h && (h.on !== r || (h.t > 1e-4 && h.t < 1 - 1e-4))) l[side] = { line: byRun.get(h.on.id) };
      else l[side] = { label: item.label || (item.kind === 'connector' && item.to ? `Sheet ${item.to}` : (item.kind === 'equipment' && item.tag) || OPEN) };
    }
    return l;
  });
  for (const r of runs) for (const [side, i] of [['from', 0], ['to', -1]]) { const h = hangs.get(`${r.id} ${side}`), l = lines[runs.indexOf(r)]; if (l[side].line && !r.path) { const on = lines[runs.indexOf(h.on)]; l.path[l.path.length + i < l.path.length && i ? l.path.length - 1 : 0] = point(on.path, h.t); } }

  // A graph cannot hold lines that only branch off each other in a circle. The end that closes it is left open.
  const lineAt = new Map(lines.map((l) => [l.id, l])), walking = new Set(), walked = new Set();
  const walk = (l) => { walking.add(l); for (const side of ['to', 'from']) { const up = lineAt.get(l[side].line); if (!up) continue; if (walking.has(up)) l[side] = { label: OPEN }; else if (!walked.has(up)) walk(up); } walking.delete(l); walked.add(l); };
  for (const l of lines) if (!walked.has(l)) walk(l);

  const runOf = new Map(runs.flatMap((r) => r.on.map((x) => [x.item, [r, x.t]])));
  for (const r of runs) for (const [side, t] of [['from', 0], ['to', 1]]) if (ix.item(r[side].item).kind === 'valve' && !runOf.has(r[side].item)) runOf.set(r[side].item, [r, t]); // a valve at an open end
  const valves = p.items.filter((v) => v.kind === 'valve' && runOf.has(v.id)).map((v) => {
    const [r, t] = runOf.get(v.id), l = lines[runs.indexOf(r)], [x, y] = v.at ? place(v.sheet, v.at) : point(l.path, t), control = (v.actuator && !['hand', 'spring', 'self'].includes(v.actuator)) || ix.signalsAt(v.id).some((s) => s.to === v.id && s.kind === 'controls');
    const o = { line: l.id, x, y, kind: control ? 'control' : 'hand', ...(v.tag ? { tag: name(v, v.tag), name: v.name || names.get(v.id) } : {}) };
    for (const k of ['capacity', 'bypass']) if (val(v, k) !== undefined) o[k] = val(v, k);
    if (v.standby) o.standby = true; return o;
  });
  const instruments = p.items.filter((e) => e.kind === 'instrument' && e.at).flatMap((e) => {
    const s = ix.signalsAt(e.id).find((q) => q.to === e.id && q.kind === 'measures') ?? ix.signalsAt(e.id)[0]; if (!s) return [];
    const far = ix.any(s.from === e.id ? s.to : s.from), tip = s.path?.length ? (s.from === e.id ? s.path.at(-1) : s.path[0]) : far.at ?? (far.path && nearest(far.path, e.at).at); if (!tip) return [];
    const [x, y] = place(e.sheet, e.at), [tx, ty] = place(far.sheet ?? e.sheet, tip), letters = e.letters ?? /^[A-Z]+/.exec(e.tag ?? '')?.[0] ?? '';
    return [{ letters, number: e.loop ?? (e.tag ?? '').replace(letters, '').replace(/^[\s-]+/, ''), x, y, tx, ty }];
  });

  const goalOf = (id) => names.get(id) ?? byRun.get(runs.find((r) => r.to.item === id || r.from.item === id)?.id), goal = p.purpose?.at?.map(goalOf).find(Boolean), why = p.items.filter((e) => names.has(e.id) && val(e, 'why')).map((e) => [names.get(e.id), val(e, 'why')]);
  const answers = [], uncertain = [];
  for (const d of p.doubts) {
    const kind = Object.keys(ANSWERS).find((k) => ANSWERS[k][0] === d.code), v = d.options?.[0]?.value;
    if (kind) { const tags = v?.items?.map((id) => names.get(id)); if (['confirmed', 'corrected'].includes(d.state) && tags?.every(Boolean)) answers.push({ kind, tags, [ANSWERS[kind][1]]: structuredClone(v[ANSWERS[kind][2]]) }); continue; }
    if (d.state !== 'decided' && d.state !== 'open') continue;
    const text = sentence(d, { tag: names.get(d.on), value: typeof v === 'object' ? '' : v }) || DOUBTS[d.code]; if (text) uncertain.push({ where: names.get(d.on) ?? goalOf(d.on) ?? 'Plant', text });
  }
  const graph = {
    id: p.id, name: p.name, ...(p.sheets[0]?.number ? { drawing: p.sheets[0].number } : {}), outputName: p.purpose?.name || 'Output', sheet: { w: W, h: H }, equipment, lines, valves, instruments, services: {}, needs: {}, product: '',
    ...(goal ? { goal } : {}), ...(answers.length ? { answers } : {}), ...(Object.keys(media).length ? { media } : {}), ...(why.length ? { why: Object.fromEntries(why) } : {}),
  };
  return { graph, uncertain: [...uncertain, ...out], names, ids };
}

const between = (a, b, c) => Math.abs(dist(a, b) + dist(b, c) - dist(a, c)) < 1e-6; // in the middle of a straight piece
const point = (path, t) => at(path, length(path) * t)[0].at(-1);
// Where the sheets lie on the one sheet of the graph: in a grid, as large as they fit.
function layout(p) {
  const n = Math.max(1, p.sheets.length), cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols), w = W / cols, h = H / rows;
  const spots = new Map(p.sheets.map((s, i) => { const f = Math.min(w / s.size[0], h / s.size[1]) || 1; return [s.id, { f, x: (i % cols) * w + (w - s.size[0] * f) / 2, y: Math.floor(i / cols) * h + (h - s.size[1] * f) / 2 }]; }));
  return (sheet, q) => { const s = spots.get(sheet) ?? spots.values().next().value; return s ? [s.x + q[0] * s.f, s.y + q[1] * s.f] : q.slice(); };
}
// Is a relief valve or rupture disc on this vessel, or on a pipe right at it?
function protectedBy(ix, id, relief) {
  const seen = new Set([id]), todo = [id];
  while (todo.length) for (const q of ix.pipesAt(todo.pop())) for (const E of [q.from, q.to]) { if (seen.has(E.item)) continue; seen.add(E.item); if (relief(E.item)) return true; if (['junction', 'fitting'].includes(ix.item(E.item).kind)) todo.push(E.item); }
  return false;
}
// The symbol of a tank has more connections than the tank in space. The closest one is meant.
function port2(e, port, tip) {
  if (e.type !== 'tank') return {};
  const marks = TYPES[e.type].n2(e.options ?? {}), spots = Object.entries(marks), d = ([, q]) => dist([e.x + q[0], e.y + q[1]], tip), best = spots.length && spots.reduce((a, b) => (d(b) < d(a) - 1e-6 ? b : a));
  if (own(marks, port) && d([port, marks[port]]) < NEAR) return {};
  if (best && d(best) < NEAR) return { port2: best[0] };
  return port === 'front' ? { port2: 'bot' } : {};
}
