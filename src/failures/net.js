// Turns a plant into the network the failures are calculated on.
//
//   node  one fluid side of an item: a heat exchanger has two, a pump one
//   edge  one pipe in which something flows while the plant runs
//
// Only the drawing decides who depends on whom. What it does not say is taken as
// usual here and noted in `net.guesses`, so the result can say what it rests on.
import { CATALOG } from '../model/catalog.js';

export const STORES = new Set(['tank', 'vessel', 'drum', 'sphere', 'gas-storage', 'silo']);
// Needs everything that runs into it. All others take what they get.
const NEEDS_ALL = new Set(['reactor', 'column', 'scrubber', 'mixer', 'ejector', 'dryer', 'electrolyser', 'package', 'unknown', 'turbine']);
// Has to stop when one of its products cannot leave.
const EMPTIES_ALL = new Set(['reactor', 'column', 'scrubber', 'separator', 'cyclone', 'centrifuge', 'filter', 'membrane', 'package', 'unknown', 'evaporator', 'electrolyser']);
// Runs on electricity unless the drawing shows another drive.
export const ELECTRIC = new Set(['pump', 'pump-displacement', 'pump-vacuum', 'compressor', 'blower', 'conveyor', 'exchanger-air', 'heater-electric', 'cooling-tower', 'chiller', 'centrifuge', 'mill', 'electrolyser', 'motor']);
// Gives heat or cold to what runs through its side 1.
const SOURCES = new Set(['cooling-tower', 'chiller', 'boiler', 'furnace', 'heater-electric', 'exchanger-air']);
const ALWAYS_SHUT = new Set(['valve-relief', 'rupture-disc', 'blind']);
const ASIDE = new Set(['vent', 'drain', 'blowdown']);
const MINOR = 0.2;
const DOSE = 0.005; // a dosing pump adds little, whatever the size of its pipe
const DOSING = /dosing|metering|dosier/i;
const SPARED = new Set(['pump', 'pump-displacement', 'pump-vacuum', 'compressor', 'blower', 'filter']);
export const CERTAIN = new Set(['drawing', 'legend', 'file', 'user']);
const DN = 50;

export const originOf = (thing, field) => thing.origin?.[field] ?? thing.origin?.['*'];
const push = (map, key, value) => { const list = map.get(key); if (list) list.push(value); else map.set(key, [value]); };

// set: values to calculate with instead of the ones in the plant, as
// `<id>.<field>` -> value. standby: with the machines Redline suggests. instead:
// two items that can do each other's work, such as a valve and the way around it.
// streams: what somebody said about flows that meet, [{ items, roles }] with one
// role for each item that stands for a flow: `one` of them is enough, `extra` is
// not needed. Every other flow counts by its pipe size.
export function build(plant, { set = {}, standby = false, instead = [], streams = [] } = {}) {
  const items = new Map(), lines = new Map(plant.lines.map((l) => [l.id, l])), guesses = [];
  for (const it of plant.items) if (standby || !it.standby || it.kind === 'junction') items.set(it.id, it); // a junction stays, the pipes say what is real
  const given = (id, field, value) => (`${id}.${field}` in set ? set[`${id}.${field}`] : value);
  const guess = (on, field, value, other, by = 'rule') => guesses.push({ on, field, value, by, ...(other === undefined ? {} : { other }) });

  // Two connectors on different sheets are one place.
  const joined = new Map(), rep = (id) => { while (joined.has(id)) id = joined.get(id); return id; };
  for (const l of plant.links) if (items.has(l.from) && items.has(l.to) && rep(l.from) !== rep(l.to)) joined.set(rep(l.to), rep(l.from));

  // A pipe with nothing on it between two branches is the same header on both sides: it flows
  // towards wherever it is taken, whatever way it is drawn. So the two branches are one place.
  const header = (p) => items.get(p.from.item)?.kind === 'junction' && items.get(p.to.item)?.kind === 'junction';
  for (const p of plant.pipes) if ((standby || !p.standby) && header(p) && rep(p.from.item) !== rep(p.to.item)) joined.set(rep(p.to.item), rep(p.from.item));

  // --- nodes and edges ---
  const nodes = [], nodeAt = new Map(), byItem = new Map();
  const node = (id, circuit) => {
    const at = rep(id), key = `${at}#${circuit}`;
    if (!nodeAt.has(key)) { const it = items.get(at), n = { i: nodes.length, item: at, circuit, kind: it.kind, type: it.type, in: [], out: [] }; nodes.push(n); nodeAt.set(key, n); push(byItem, at, n); }
    return nodeAt.get(key);
  };
  const ends = plant.pipes.filter((p) => (standby || !p.standby) && items.has(p.from.item) && items.has(p.to.item) && p.from.item !== p.to.item && !header(p));
  const sides = sidesOf(ends, items, lines, guess);
  const edges = ends.map((p, i) => {
    const e = { i, id: p.id, pipe: p, dn: p.props?.dn ?? lines.get(p.line)?.props?.dn, from: node(p.from.item, sides.get(`${p.id}<`)), to: node(p.to.item, sides.get(`${p.id}>`)) };
    e.from.out.push(e); e.to.in.push(e); return e;
  });
  for (const it of items.values()) if (!byItem.has(rep(it.id)) && it.kind !== 'instrument') node(it.id, 1);
  const nodesOf = (id) => byItem.get(rep(id)) ?? [];

  // --- signals: control, trips, drives, power and air ---
  const controlledBy = new Map(), trips = new Map(), drivenBy = new Map(), feeds = new Map();
  for (const s of plant.signals) {
    if (!items.has(s.to)) continue;
    if (s.kind === 'controls') push(controlledBy, s.to, s.from);
    if (s.kind === 'trips') push(trips, s.from, s.to);
    if (s.kind === 'drives') push(drivenBy, s.to, s.from);
    if (s.kind === 'supplies' && items.has(s.from)) push(feeds, s.to, s.from);
  }
  for (const it of items.values()) if (it.parent && items.has(it.parent) && !(drivenBy.get(it.parent) ?? []).includes(it.id)) push(drivenBy, it.parent, it.id);
  const moves = (it) => (it.actuator ? !['hand', 'spring', 'self'].includes(it.actuator) : controlledBy.has(it.id));

  // --- which valves are shut while the plant runs ---
  // Along a pipe through everything with one way in and one way out.
  const along = (e, dir) => { const seen = new Set(), on = []; let n = e[dir]; while (n && !seen.has(n) && n.in.length === 1 && n.out.length === 1 && n.kind !== 'equipment') { seen.add(n); on.push(n); n = dir === 'to' ? n.out[0].to : n.in[0].from; } return { end: n, on }; };
  const shut = new Set(), asked = [];
  for (const it of items.values()) {
    if (it.kind !== 'valve' && it.type !== 'blind') continue;
    const value = given(it.id, 'normal', it.normal ?? (ALWAYS_SHUT.has(it.type) ? 'closed' : undefined));
    if (value === 'closed') shut.add(it.id); else if (!value && !moves(it) && it.type !== 'valve-check' && it.type !== 'valve-regulator') asked.push(it);
    if (it.normal && !(`${it.id}.normal` in set) && !CERTAIN.has(originOf(it, 'normal')?.by ?? 'rule') && !ALWAYS_SHUT.has(it.type)) guess(it.id, 'normal', it.normal, it.normal === 'closed' ? 'open' : undefined, originOf(it, 'normal')?.by);
  }
  for (const it of asked) {
    const n = nodesOf(it.id)[0]; if (n.in.length !== 1 || n.out.length !== 1) continue;
    const up = along(n.in[0], 'from'), down = along(n.out[0], 'to'), U = up.end, D = down.end; if (!U || !D) continue;
    const toWaste = ['connector-waste', 'connector-open'].includes(D.type) && U.out.length > 1 && !moving([...up.on, ...down.on]);
    const around = U.out.some((e) => { const w = along(e, 'to'); return !w.on.includes(n) && w.end === D && moving(w.on); }) && !moving([...up.on, ...down.on]);
    if (toWaste || around) { shut.add(it.id); guess(it.id, 'normal', 'closed', 'open'); }
  }
  function moving(list) { return list.some((n) => n.kind === 'valve' && moves(items.get(n.item))); }

  // Where each shut valve would lead, if somebody opened it.
  const ways = new Map(); for (const id of shut) { const n = nodesOf(id)[0]; if (n?.in.length === 1 && n.out.length === 1) ways.set(id, { from: along(n.in[0], 'from').end, to: along(n.out[0], 'to').end }); }

  // --- what the plant is for ---
  const purpose = purposeOf(plant, items, nodes, rep, guess);

  // --- where something flows ---
  const flowing = () => {
    const on = edges.map((e) => !shut.has(e.from.item) && !shut.has(e.to.item)); let again = true;
    while (again) { again = false;
      for (const n of nodes) { if (STORES.has(n.type)) continue; const all = [...n.in, ...n.out], dead = (list) => list.length && list.every((e) => !on[e.i]); if ((dead(n.in) || dead(n.out)) && all.some((e) => on[e.i])) { for (const e of all) on[e.i] = false; again = true; } } }
    return on;
  };
  let on = flowing(); const reached = () => purpose.some((n) => !n.in.length || n.in.some((e) => on[e.i]));
  if (!reached()) { // a batch plant is drawn with its valves shut, they open one after the other
    const kept = [...shut]; for (const id of kept) if (!ALWAYS_SHUT.has(items.get(id).type) && !guesses.some((g) => g.on === id)) shut.delete(id);
    on = flowing(); if (reached()) guess(plant.id, 'operation', 'batch');
  }
  for (const n of nodes) { n.in = n.in.filter((e) => on[e.i]); n.out = n.out.filter((e) => on[e.i]); n.idle = !n.in.length && !n.out.length; }

  // --- machines side by side ---
  const groups = groupsOf(plant, items, nodesOf, given, guess); if (instead.length) groups.unshift({ id: instead[0], items: instead, needed: 1 });
  const member = groups.map((g) => { // which members lie behind an edge, downstream and upstream, up to the next tank
    const walk = (dir) => { const at = new Map(); for (const id of g.items) { const seen = new Set(), todo = nodesOf(id).flatMap((n) => n[dir]); while (todo.length) { const e = todo.pop(); if (seen.has(e)) continue; seen.add(e); if (!at.has(e)) at.set(e, new Set()); at.get(e).add(id); const n = dir === 'in' ? e.from : e.to; if (!STORES.has(n.type) && !g.items.includes(n.item)) todo.push(...n[dir]); } } return at; };
    return { g, out: walk('in'), in: walk('out') };
  });
  for (const n of nodes) {
    n.needs = joinsOf(n.in, n, 'in'); n.empties = joinsOf(n.out, n, 'out');
    n.all = NEEDS_ALL.has(n.type) && n.kind === 'equipment'; n.allOut = EMPTIES_ALL.has(n.type) && n.kind === 'equipment';
    if (n.allOut && n.empties.length > 1) { // vents and drains do not hold it up
      const main = n.empties.filter((c) => !c.parts.every(({ e }) => ASIDE.has(e.pipe.from.port) || along(e, 'to').end?.type === 'connector-waste')); if (main.length) for (const c of n.empties) c.aside = !main.includes(c);
    }
  }
  // Which of the named flows a pipe brings: the places in `ids` that lie behind it.
  function fedBy(edge, ids) {
    const found = [], seen = new Set(), todo = [edge.from];
    while (todo.length) { const n = todo.pop(); if (seen.has(n)) continue; seen.add(n); const at = ids.indexOf(n.item); if (at >= 0) found.push(at); else for (const e of n.in) todo.push(e.from); }
    return found;
  }
  function downstream(start) { const seen = new Set(), todo = [start]; while (todo.length) for (const e of todo.pop().out) if (!seen.has(e.to)) { seen.add(e.to); todo.push(e.to); } return seen; }
  // Edges at one node, taken together where they lead to machines of one group.
  // share: how much of the whole a bundle carries, by the area of the pipes.
  // What a pipe carries, as the area of the branches behind it: a header behind
  // two machines carries twice what the branch of one does, whatever its size.
  function behind(edge, dir) {
    const far = dir === 'in' ? 'from' : 'to', seen = new Set(), todo = [edge]; let sum = 0;
    while (todo.length) { const e = todo.pop(), n = e[far], next = n.kind === 'junction' || n.kind === 'valve' || n.kind === 'fitting' ? n[dir] : [];
      if (!next.length) sum += (e.dn ?? DN) ** 2; else if (!seen.has(n)) { seen.add(n); todo.push(...next); } }
    return sum || (edge.dn ?? DN) ** 2;
  }
  function joinsOf(list, n, dir) {
    let rest = [...list]; const bundles = [];
    if (list.length > 1) for (const m of member) {
      const sets = rest.map((e) => [e, m[dir].get(e)]).filter(([, s]) => s?.size); if (sets.length < 2) continue;
      const all = new Set(sets.flatMap(([, s]) => [...s])); if (all.size !== sets.reduce((k, [, s]) => k + s.size, 0)) continue;
      const whole = Math.min(all.size, m.g.needed); bundles.push({ group: m.g, parts: sets.map(([e, s]) => ({ e, w: Math.min(s.size, m.g.needed) / whole })) });
      rest = rest.filter((e) => !sets.some(([x]) => x === e));
    }
    for (const e of rest) bundles.push({ parts: [{ e, w: 1 }] });
    const dosed = (e) => { for (let n = e.from, k = 0; n && k < 20; n = n.in[0]?.from, k++) { if (n.type === 'pump-displacement' || (n.type === 'pump' && DOSING.test(items.get(n.item).name ?? ''))) return true; if (n.kind === 'equipment') return false; } return false; };
    const area = (b) => Math.max(...b.parts.map(({ e }) => behind(e, dir))) * (dir === 'in' && b.parts.every(({ e }) => dosed(e)) ? DOSE : 1), sum = bundles.reduce((s, b) => s + area(b), 0);
    for (const b of bundles) b.share = area(b) / sum;
    // A thin branch beside a thick one does not hold up the thick one. Without this,
    // a ring main loses a little on each turn and ends at nothing.
    const thick = Math.max(0, ...bundles.map((b) => b.share)) >= 0.4; let ignored = 0;
    for (const b of [...bundles].sort((a, b) => a.share - b.share)) b.minor = thick && (ignored += b.share) < MINOR;
    // What has been through this item already and comes back is no supply of its own: where a
    // fresh feed joins it, the plant lives on the feed.
    if (dir === 'in' && bundles.length > 1) {
      const after = downstream(n), back = bundles.filter((b) => b.parts.every(({ e }) => after.has(e.from)));
      if (back.length && bundles.reduce((s, b) => s + (back.includes(b) ? 0 : b.share), 0) >= 0.4) for (const b of back) b.minor = b.aside = true;
    }
    if (dir === 'in' && bundles.length > 1) for (const said of streams) {
      const role = new Map(bundles.map((b) => { const found = new Set(b.parts.flatMap(({ e }) => fedBy(e, said.items))); return [b, found.size === 1 ? said.roles[[...found][0]] : undefined]; }));
      if (new Set(role.values()).size > 1) for (const b of bundles) if (role.get(b) === 'extra') b.minor = b.aside = true;
      const any = bundles.filter((b) => role.get(b) === 'one'); if (any.length < 2) continue;
      bundles.splice(0, bundles.length, ...bundles.filter((b) => !any.includes(b)), { parts: any.flatMap((b) => b.parts), share: any.reduce((s, b) => s + b.share, 0) }); // together they carry it, each of them alone does too
    }
    return bundles;
  }

  // --- which side of an item serves the other ---
  // Cooling water does not stop because the product does. In a chiller, a boiler or
  // a jacket side 2 always serves side 1. In a heat exchanger it depends: both sides
  // that lead to the product need each other. A water ring needs the other side only
  // if it has no source of heat or cold of its own.
  // level: 0 leads to the product, 1 serves it, 2 serves what serves it, and so on.
  const net = netsOf(nodes), alone = (n) => { const own = net.get(n); return own.some((m) => SOURCES.has(m.type) && m.circuit === 1) || (own.some((m) => m.type === 'connector-supply') && !onRing(n)); };
  for (const n of nodes) { n.level = Infinity; n.servedBy = []; }
  let front = purpose, level = 0;
  while (front.length) {
    const now = [], todo = [...front]; while (todo.length) { const n = todo.pop(); if (n.level <= level) continue; n.level = level; now.push(n); for (const e of n.in) todo.push(e.from); }
    level++; front = now.flatMap((n) => others(n).filter((m) => m.level === Infinity && serves(m, n)));
  }
  for (const n of nodes) n.servedBy = others(n).filter((m) => serves(m, n));
  function others(n) { return n.idle ? [] : byItem.get(n.item).filter((m) => m !== n && !m.idle); }
  function serves(m, n) { if (!n.type.startsWith('exchanger')) return n.circuit === 1; if (n.level === 0) return true; return m.level !== 0 && !(m.level < n.level && n.level < Infinity) && !alone(n); }

  // --- power and air ---
  const util = (id) => items.get(id)?.utility, supply = new Map(); // item -> [{ kind, from: [ids] }]
  const isTurbine = (id) => ['turbine'].includes(items.get(id)?.type);
  for (const it of items.values()) {
    const kinds = new Map(); for (const f of feeds.get(it.id) ?? []) push(kinds, util(f) ?? 'power', f);
    const driven = (drivenBy.get(it.id) ?? []).some(isTurbine);
    if (ELECTRIC.has(it.type) && !kinds.has('power') && !driven) kinds.set('power', ['power']);
    if (it.kind === 'valve' && moves(it)) { const by = it.actuator ?? 'pneumatic', air = by === 'pneumatic'; if (!it.actuator) guess(it.id, 'actuator', 'pneumatic'); if (air && !kinds.has('instrument-air')) kinds.set('instrument-air', ['instrument-air']); if ((by === 'motor' || by === 'solenoid') && !kinds.has('power')) kinds.set('power', ['power']); }
    if (kinds.size) supply.set(it.id, [...kinds].map(([kind, from]) => ({ kind, from })));
  }
  const failsTo = (id) => { const it = items.get(id), v = given(id, 'fail', it.fail); if (v) return v; if (it.actuator === 'motor') return 'hold'; return 'closed'; };

  return { plant, items, lines, nodes, edges, nodesOf, rep, shut, ways, groups, guesses, purpose, controlledBy, trips, drivenBy, supply, failsTo, moves: (id) => moves(items.get(id)) };
}

// Everything that shares its fluid: node -> all nodes of the same water ring or line.
function netsOf(nodes) {
  const net = new Map(); for (const start of nodes) { if (net.has(start)) continue; const own = [], todo = [start]; while (todo.length) { const n = todo.pop(); if (net.has(n)) continue; net.set(n, own); own.push(n); for (const e of n.in) todo.push(e.from); for (const e of n.out) todo.push(e.to); } } return net;
}
function onRing(start) { const seen = new Set(), todo = start.out.map((e) => e.to); while (todo.length) { const n = todo.pop(); if (n === start) return true; if (seen.has(n)) continue; seen.add(n); for (const e of n.out) todo.push(e.to); } return false; }

// Which side of an item a pipe belongs to. Where the drawing says nothing, the way
// in and the way out with the same line, fluid or size are taken as one side.
function sidesOf(pipes, items, lines, guess) {
  const side = new Map(), open = new Map();
  for (const p of pipes) for (const [mark, end] of [['<', p.from], ['>', p.to]]) {
    const it = items.get(end.item), port = it.ports?.find((q) => q.id === end.port), circuits = new Set(Object.values(CATALOG[it.type]?.ports ?? {}).map((q) => q[1]));
    const known = port?.circuit ?? CATALOG[it.type]?.ports?.[end.port]?.[1];
    if (known || circuits.size < 2) side.set(p.id + mark, known ?? 1); else push(open, it.id, { p, mark });
  }
  // A side that only takes in and one that only lets out are the same side.
  const ways = new Map(); for (const p of pipes) for (const [mark, end, dir] of [['<', p.from, 'out'], ['>', p.to, 'in']]) { if (!side.has(p.id + mark)) continue; const own = ways.get(end.item) ?? ways.set(end.item, new Map()).get(end.item), c = side.get(p.id + mark); (own.get(c) ?? own.set(c, { in: [], out: [] }).get(c))[dir].push(p.id + mark); }
  for (const own of ways.values()) { const onlyIn = [...own].filter(([, w]) => w.in.length && !w.out.length), onlyOut = [...own].filter(([, w]) => w.out.length && !w.in.length); if (onlyIn.length !== 1 || onlyOut.length !== 1) continue; for (const key of onlyOut[0][1].out) side.set(key, onlyIn[0][0]); }
  for (const [id, list] of open) {
    guess(id, 'ports', 'sides'); const ins = list.filter((x) => x.mark === '>'), outs = list.filter((x) => x.mark === '<'); let next = 1;
    const line = (x) => lines.get(x.p.line), same = [(a, b) => a.p.line && a.p.line === b.p.line, (a, b) => line(a)?.props?.fluidCode && line(a).props.fluidCode === line(b)?.props?.fluidCode, (a, b) => line(a)?.props?.fluid && line(a).props.fluid === line(b)?.props?.fluid, (a, b) => line(a)?.props?.dn && line(a).props.dn === line(b)?.props?.dn, () => true];
    const pairs = []; for (const test of same) for (const a of ins) if (!a.c) { const b = outs.find((x) => !x.c && test(a, x)); if (b) { a.c = b.c = next++; pairs.push(a); } }
    for (const x of list) side.set(x.p.id + x.mark, x.c ?? Math.min(next, 2));
  }
  return side;
}

// Where the output arrives. If the plant does not say it: what leaves the plant,
// then a tank or consumer nothing leaves.
function purposeOf(plant, items, nodes, rep, guess) {
  const said = (plant.purpose?.at ?? []).filter((id) => items.has(id)).map(rep), by = plant.purpose && originOf(plant.purpose, 'at')?.by;
  const at = (ids) => nodes.filter((n) => ids.includes(n.item) && (n.in.length || !nodes.some((m) => m.item === n.item && m.in.length)));
  if (said.length) { if (!CERTAIN.has(by)) guess(plant.id, 'purpose.at', plant.purpose.at, undefined, by); return at(said); }
  const end = nodes.filter((n) => n.in.length && !n.out.length), area = (n) => Math.max(...n.in.map((e) => e.dn ?? DN));
  const pick = [(n) => n.type === 'connector-delivery' && !leftover(n, items) && madeHere(n, items), (n) => n.type === 'connector-delivery' && !leftover(n, items), (n) => n.type === 'consumer', (n) => STORES.has(n.type), (n) => n.kind === 'equipment' && !['flare', 'chimney'].includes(n.type), (n) => ['connector-sheet', 'connector-open'].includes(n.type)];
  for (const test of pick) { let found = end.filter(test); if (test === pick[0] || test === pick[1]) found = [...found, ...consumers(nodes, items, found)]; if (test === pick[1] && !found.length) found = nodes.filter((n) => n.type === 'consumer' && n.in.length); if (found.length) { const big = Math.max(...found.map(area)); found = found.filter((n) => area(n) === big); guess(plant.id, 'purpose.at', found.map((n) => n.item)); return found; } }
  let any = nodes.filter((n) => n.in.length && n.kind === 'equipment').slice(-1); if (!any.length) any = nodes.filter((n) => n.in.length).slice(-1); guess(plant.id, 'purpose.at', any.map((n) => n.item)); return any;
}

// Users of heat or water are what a plant is for, even where the water goes back
// and nothing leaves. One is enough for each item, its side 1.
const USER = /heizkreis|heating circuit|verbraucher|consumer|^HK ?\d/i;
function consumers(nodes, items, have) {
  const has = new Set(have.map((n) => n.item));
  return nodes.filter((n) => { const it = items.get(n.item); return n.circuit === 1 && n.in.length && !has.has(n.item) && (it.type === 'consumer' || (it.kind === 'equipment' && USER.test(`${it.tag ?? ''} ${it.name ?? ''}`))); });
}

// Leaves the plant, but is not what it is there for: waste, or a utility on its
// way back, by the text at the arrow or because it only ran through one side of an
// exchanger.
const WASTE = /sample|probe|free air|atmosph|flare|drain|sewer|vent|waste|exhaust|condensate|return|ins freie|fackel|kanal|abwasser|entlüft|abluft|kondensat|rücklauf/i;
function leftover(node, items) {
  const it = items.get(node.item); if (WASTE.test(`${it.label ?? ''} ${it.name ?? ''}`)) return true;
  const seen = new Set(), todo = [node]; let side = false;
  while (todo.length) {
    const n = todo.pop(); if (seen.has(n)) continue; seen.add(n);
    if (n.type.startsWith('exchanger') && n.circuit > 1) side = true;
    else if (n !== node && !(['junction', 'valve', 'fitting'].includes(n.kind) || ['connector-supply', 'pump', 'pump-displacement'].includes(n.type))) return false;
    for (const e of n.in) todo.push(e.from);
  }
  return side;
}

// Has something been done to it on the way, more than pumping it on?
function madeHere(node, items) {
  const seen = new Set(), todo = [node];
  while (todo.length) { const n = todo.pop(); if (seen.has(n)) continue; seen.add(n); if (n.kind === 'equipment' && !['pump', 'pump-displacement'].includes(items.get(n.item).type)) return true; for (const e of n.in) todo.push(e.from); }
  return false;
}

// Groups of the plant, and machines named A and B that stand side by side.
function groupsOf(plant, items, nodesOf, given, guess) {
  const groups = [], taken = new Set();
  for (const g of plant.groups) {
    const list = g.items.filter((id) => items.has(id)); if (list.length < 2) continue; const doubt = plant.doubts.find((d) => d.on === g.id && d.field === 'needed');
    const needed = Math.min(list.length, given(g.id, 'needed', g.needed)); for (const id of list) taken.add(id); groups.push({ id: g.id, items: list, needed });
    if (!CERTAIN.has(originOf(g, 'needed')?.by) || ['decided', 'open'].includes(doubt?.state)) guess(g.id, 'needed', needed, doubt?.options?.map((o) => o.value).find((v) => v !== needed) ?? (needed < list.length ? list.length : list.length - 1), originOf(g, 'needed')?.by);
  }
  const twins = new Map();
  for (const it of items.values()) { const m = SPARED.has(it.type) && !taken.has(it.id) && /^(.*\d)[\s.-]?([A-H])$/i.exec(it.tag ?? ''); if (m) push(twins, `${it.type} ${m[1]}`, it.id); }
  for (const list of twins.values()) {
    if (list.length < 2 || list.some((id) => list.some((x) => x !== id && leads(nodesOf(id), x)))) continue;
    const id = list[0], needed = Math.max(1, Math.min(list.length, given(id, 'needed', list.length - 1))); groups.push({ id, items: list, needed }); guess(id, 'needed', needed, needed < list.length ? list.length : list.length - 1);
  }
  return groups;
}
// Does the way from here run straight into another one? Then they stand in a row.
function leads(from, id) { const seen = new Set(), todo = from.flatMap((n) => n.out); while (todo.length) { const n = todo.pop().to; if (n.item === id) return true; if (seen.has(n) || STORES.has(n.type) || n.kind === 'equipment') continue; seen.add(n); todo.push(...n.out); } return false; }
