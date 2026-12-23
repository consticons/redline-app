// Works out what depends on what, from the drawing alone: which machines stand
// in a row, which stand side by side, what a machine needs and what stops with it.
//
// derive(graph) -> { graph, questions }. The graph comes back with services,
// needs, stops and product filled in. The rest of the drawing stays the same.
//
// The idea: pipes that hang together are a net. Machines and valves lie between
// two nets. What lies in a row carries the same flow and becomes one service.
// What lies side by side between the same two nets becomes one group.
//
// Some things are not on a drawing, so they are assumed and asked about. Each
// question brings its possible answers, answer(graph, question, value) writes
// the chosen one into the graph:
//   how much a machine can carry (equipment.capacity)
//   whether the plant runs without a part that has a way around it (bypass)
//   whether streams or ways that meet are all needed (graph.answers, by their machines)
//   whether a small vessel on the side is needed (equipment.needed)
//   whether a second tank at the outlet takes the output too (equipment.output)
//   what the plant is for (graph.goal)
import { TYPES } from '../src/scene/types.js';
import { LIMIT, solve } from '../src/engine/sim.js';
import { low } from '../src/names.js';
import { model } from './model.js';

const ALONE = 1.1; // carries the plant alone, with a little to spare
const SHARED = 1.2; // what machines that are all needed carry together
const GAS = /^(gas|h2|o2|air|vent|vap)$/;
const SHEET = /sheet|page|drawing|dwg|p&?id|area|unit|blatt|seite|zeichnung|bereich|anlage|^\W*\w{1,2}\s+\d+$/i; // a pipe from another place, or a gas like "CO 2": the number is no count
// Two media flow through these machines without mixing. The first one listed is
// the product side if the drawing does not decide it.
const SIDES = {
  hx: [['hi', 'ho'], ['ci', 'co']],
  stx: [['st', 'sb'], ['ti', 'to']],
  chiller: [['chi', 'cho'], ['cwi', 'cwo']],
  reactor: [['feed', 'dose', 'air', 'drain', 'vent'], ['ji', 'jo']],
};
const vessel = (e) => !!TYPES[e.type]?.vessel;
const plain = (pairs) => Object.assign(Object.create(null), Object.fromEntries(pairs)); // a machine may be called "constructor"
const YES = [{ value: true, label: 'Yes' }, { value: false, label: 'No' }];
const PARTLY = [YES[0], { value: 'half', label: 'Only partly' }, YES[1]], partly = (x) => (x >= 0.995 ? true : x < 0.05 ? false : x); // what a way around a machine carries
const words = (list) => (list.length < 2 ? list.join() : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const add = (list, x) => { if (!list.includes(x)) list.push(x); };

// --- 1. Nets: pipes that hang together -----------------------------------------
// How far along its line a point lies. Points from a reader are only roughly right.
function along(path, [x, y] = [0, 0]) {
  let best = [Infinity, 0], run = 0;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1], [bx, by] = path[i], L = Math.hypot(bx - ax, by - ay);
    const f = L ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (L * L))) : 0;
    const d = Math.hypot(ax + (bx - ax) * f - x, ay + (by - ay) * f - y);
    if (d < best[0] - 1e-9) best = [d, run + f * L];
    run += L;
  }
  return best[1];
}

// Cuts the pipes at the given valves and joins everything else that touches.
function netsOf(g, valves) {
  const up = new Map(), root = (a) => { while (up.get(a) !== a) a = up.get(a); return a; };
  const cuts = Object.fromEntries(g.lines.map((l) => [l.id, valves.filter((v) => v.line === l.id).map((v) => ({ v, at: along(l.path, [v.x, v.y]) })).sort((a, b) => a.at - b.at)]));
  const piece = (id, at) => `${id}#${cuts[id].filter((c) => c.at < at).length}`;
  for (const l of g.lines) for (let i = 0; i <= cuts[l.id].length; i++) up.set(`${l.id}#${i}`, `${l.id}#${i}`);
  for (const l of g.lines) for (const [E, mine, p] of [[l.from, `${l.id}#0`, l.path[0]], [l.to, `${l.id}#${cuts[l.id].length}`, l.path.at(-1)]]) {
    const on = E.line && g.lines.find((x) => x.id === E.line);
    if (on && !(E === l.to && g.recycles?.has(l))) up.set(root(mine), root(piece(on.id, along(on.path, p))));
  }
  const port = new Map(); // two pipes at the same port of a machine hang together too
  for (const l of g.lines) for (const [E, mine, way] of [[l.from, `${l.id}#0`, 'out'], [l.to, `${l.id}#${cuts[l.id].length}`, 'in']]) if (E.tag && !(way === 'in' && g.recycles?.has(l))) {
    const key = `${way} ${E.port} ${E.tag}`; if (port.has(key)) up.set(root(mine), root(port.get(key))); else port.set(key, mine);
  }
  const at = {}; // valve tag -> [net before, net after]
  for (const l of g.lines) cuts[l.id].forEach((c, i) => (at[c.v.tag] = [root(`${l.id}#${i}`), root(`${l.id}#${i + 1}`)]));
  return { at, start: (l) => root(`${l.id}#0`), end: (l) => root(`${l.id}#${cuts[l.id].length}`) };
}

// Every place where a line meets a machine. out: the flow leaves the machine there.
function portsOf(g, nets) {
  const known = new Set(g.equipment.map((e) => e.tag));
  return g.lines.flatMap((l) => [
    ...(known.has(l.from.tag) ? [{ tag: l.from.tag, port: l.from.port, out: true, net: nets.start(l), l }] : []),
    ...(known.has(l.to.tag) && !g.recycles?.has(l) ? [{ tag: l.to.tag, port: l.to.port, out: false, net: nets.end(l), l }] : []),
  ]);
}

// A pump often has a pipe that leads part of its flow back to its own inlet. That
// is no way around the pump: without it nothing flows there. Such a pipe joins what
// lies before and behind the machine, so its end must not count as a connection.
// Returns these lines. A pipe the other way, from inlet to outlet, is a real bypass.
function recyclesOf(g) {
  const nets = netsOf(g, []), ports = portsOf(g, nets), found = new Set(), type = new Map(g.equipment.map((e) => [e.tag, e.type]));
  const sideOf = (tag, port) => (SIDES[type.get(tag)] || []).findIndex((names) => names.includes(port));
  const loops = new Map(); // machines whose inlet and outlet hang together: "tag side" -> { tag, side, net }
  for (const p of ports) if (p.out) for (const q of ports) if (!q.out && q.tag === p.tag && q.net === p.net && sideOf(q.tag, q.port) === sideOf(p.tag, p.port)) { const side = sideOf(p.tag, p.port); loops.set(`${p.tag} ${side}`, { tag: p.tag, side, net: p.net }); }
  if (!loops.size) return found;
  const lineOf = new Map(g.lines.map((l) => [l.id, l])), key = (E) => (type.has(E.tag) ? `${E.tag} ${sideOf(E.tag, E.port)}` : null);
  // Everything the flow reaches without passing a machine. from: [line, how far along it].
  const walk = (from) => {
    const seen = new Map(), joins = [], reached = new Set(), todo = [...from];
    while (todo.length) {
      const [l, at] = todo.pop(); if (seen.has(l) && seen.get(l) <= at) continue; seen.set(l, at);
      for (const c of g.lines) if (c !== l && c.from.line && c.from.line === l.id && along(l.path, c.path[0]) >= at - 0.5) todo.push([c, 0]);
      if (found.has(l)) continue;
      joins.push(l); todo.push(...next(l)); if (key(l.to)) reached.add(key(l.to)); else if (!l.to.line && !l.to.tag) reached.add('open');
    }
    return { seen, joins, reached };
  };
  const next = (l) => { const on = lineOf.get(l.to.line); return on && on !== l ? [[on, along(on.path, l.path.at(-1))]] : []; };
  const outOf = (k) => ports.filter((p) => p.out && `${p.tag} ${sideOf(p.tag, p.port)}` === k).map((p) => p.l), into = (k) => ports.filter((p) => !p.out && `${p.tag} ${sideOf(p.tag, p.port)}` === k).map((p) => p.l);
  // Lines that get something without the machines in own, and from which point on.
  const supplied = (own, net) => {
    const near = (k) => loops.get(k)?.net === net, passed = new Set();
    let from = g.lines.filter((l) => (key(l.from) ? !near(key(l.from)) : !l.from.tag && !l.from.line)), all;
    for (;;) { all = walk(from.map((l) => [l, 0])); const more = [...all.reached].filter((k) => near(k) && !own.includes(k) && !passed.has(k)); if (!more.length) return all.seen; for (const k of more) { passed.add(k); from = [...from, ...outOf(k)]; } }
  };
  // Machines on their own, spare ones together, and all that hang together.
  const nearby = [...new Set([...loops.values()].map((x) => x.net))].map((net) => [...loops].filter(([, x]) => x.net === net).map(([k]) => k));
  const alike = twins(g, ports).map((c) => [...loops].filter(([, x]) => c.some((e) => e.tag === x.tag)).map(([k]) => k)).filter((c) => c.length > 1);
  for (const own of [...[...loops.keys()].map((k) => [k]), ...alike, ...nearby.filter((c) => c.length > 1)]) {
    const { net } = loops.get(own[0]), start = own.flatMap(outOf).map((l) => [l, 0]);
    const back = (l, got) => {
      if (got.has(l)) return false; // it also brings something else
      const [on] = next(l), k = key(l.to); // what it runs into must have a supply of its own
      if (on ? !(got.get(on[0]) <= on[1] + 0.5) : !own.includes(k) || !into(k).some((x) => x !== l && got.has(x))) return false;
      const to = on ? walk([on]).reached : new Set([k]); if (!own.some((x) => to.has(x)) || [...to].some((x) => loops.get(x)?.net !== net)) return false; // if it also leads on, it is the way out
      found.add(l); const out = [...walk(start).reached].some((x) => !own.includes(x)); found.delete(l); return out; // unless it is the only way out
    };
    for (let l; (l = walk(start).joins.find(((got) => (x) => back(x, got))(supplied(own, net))));) found.add(l);
  }
  return found;
}

// --- 2. What the plant is for -------------------------------------------------
function findGoal(g, ports) {
  const by = Object.fromEntries(g.equipment.map((e) => [e.tag, e]));
  if (g.goal && (by[g.goal] || g.lines.some((l) => l.id === g.goal))) return { goal: g.goal, options: [] };
  const ends = g.equipment.filter((e) => !e.standby && ports.some((p) => p.tag === e.tag && !p.out) && (e.type === 'racks' || !ports.some((p) => p.tag === e.tag && p.out)));
  const dn = (e) => Math.max(...ports.filter((p) => p.tag === e.tag && !p.out).map((p) => p.l.dn));
  const worth = (e) => (e.type === 'racks' ? 4000 : 0) + (/product|storage|output/i.test(e.name) ? 2000 : 0) + (vessel(e) ? 1000 : 0) + dn(e) / 10;
  const list = ends.sort((a, b) => worth(b) - worth(a)).map((e) => e.tag);
  const open = g.lines.filter((l) => l.to.label).sort((a, b) => b.dn - a.dn).map((l) => l.id);
  const options = [...list, ...(list.length ? [] : open)];
  return { goal: options[0] ?? null, options };
}

// Hand-made results say things a drawing does not. They are kept on the machines
// and valves, everything else in them is thrown away and derived again.
function adopt(g) {
  const groups = Object.values(g.services || {}).flatMap((s) => s.groups || []), of = (t) => groups.find((q) => t in q.m || t in (q.fix || {}));
  if (!groups.length) return;
  g.media = {}; // names and flows, by the key that the lines of the prepared result carry
  for (const [k, { name, flow, medium }] of Object.entries(g.services)) g.media[k] = { name, ...(flow ? { flow } : {}), ...(medium ? { medium } : {}) };
  for (const l of g.lines) if (g.media[l.service]) l.medium = l.service;
  for (const e of g.equipment) { const q = of(e.tag), c = q?.m[e.tag] ?? q?.fix?.[e.tag]; if (c) e.capacity ??= c; }
  for (const v of g.valves || []) if (v.tag) { const q = of(v.tag); if (q) v.capacity ??= q.m[v.tag]; v.bypass ??= !q || !!q.bypass; } // one left out was counted as harmless
  if (g.goal || !g.product) return;
  const ends = g.lines.filter((l) => l.to.tag && g.equipment.some((e) => e.tag === l.to.tag && (e.type === 'racks' || !g.lines.some((x) => x.from.tag === e.tag))));
  const end = ends.find((l) => l.service === g.product);
  if (end) g.goal = end.to.tag;
}

// --- 3. Machines side by side --------------------------------------------------
const base = (t) => t.replace(/[A-H]$/, '');
const sort = (e) => (e.name || e.tag).replace(/[\s\d]+$/, '').replace(/ [A-H]$/, ''); // "Water tank 2" is a "Water tank"
function twins(g, ports) { // same type, connected to the same nets
  const sets = new Map();
  for (const e of g.equipment) {
    const mine = ports.filter((p) => p.tag === e.tag); if (!mine.length) continue;
    const oneWay = mine.every((p) => p.out) || mine.every((p) => !p.out);
    const key = [e.type, ...new Set(mine.map((p) => `${SIDES[e.type] ? p.port : ''}${p.out ? '>' : '<'}${p.net}`).sort()),
      ...(vessel(e) && oneWay ? [sort(g.equipment.find((x) => x.type === e.type && base(x.tag) === base(e.tag)))] : [])].join('|'); // two tanks at one pipe can hold different things
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push(e);
  }
  // The answer "only this tank is the output" parts it from its twins.
  return [...sets.values()].flatMap((c) => { const off = c.some((e) => e.tag === g.goal) ? c.filter((e) => e.output === false && e.tag !== g.goal) : []; return off.length ? [c.filter((e) => !off.includes(e)), off] : [c]; });
}

// How much each of several parallel machines can carry. 1 is what the plant needs.
// P-101A and P-101B: one is there in case the other fails. Electrolyser stacks
// carry letters too, but all of them are needed.
// sizes: their pipes. Of different ones each carries what its pipe can, and there is nothing to spare.
const uneven = (sizes) => sizes.length > 1 && sizes.every(Number.isFinite) && new Set(sizes).size > 1;
function bySize(sizes) { const area = sizes.map((x) => (uneven(sizes) ? x * x : 1)), sum = area.reduce((a, b) => a + b, 0); return area.map((x) => ((uneven(sizes) ? 1 : SHARED) * x) / sum); }
function share(list, type, sizes = []) {
  const names = list.map((t) => (type === 'stack' ? t : base(t))), kinds = [...new Set(names)], spare = (t) => Math.max(1, names.filter((x) => x === t).length - 1);
  if (kinds.length < 2) return list.map(() => ALONE / (list.length > 1 ? list.length - 1 : 1));
  const part = bySize(kinds.map((k) => Math.max(...names.map((x, i) => (x === k ? sizes[i] ?? 1 : 0)))));
  return names.map((t) => part[kinds.indexOf(t)] / spare(t));
}

// --- 4. All together ----------------------------------------------------------
export function derive(input) {
  let lone = []; // second outlets that cannot be told apart from the first
  const run = (must) => { let r; while ((r = work(input, must, lone)).again) lone = [...lone, ...r.again]; return r; };
  const r = run([]), must = contradictions(r.graph).filter((t) => Object.values(r.graph.services).some((s) => (s.side || s.between) && s.groups.some((q) => t in q.m)));
  const out = must.length ? run(must) : r; // a small vessel on the side that turns out to be the only source
  // Drawings with odd connections can still slip through: without a way to the goal the output is zero, always.
  const S = out.graph.services;
  for (const t of contradictions(out.graph)) S[out.graph.product].groups.push({ name: [...out.graph.equipment, ...(out.graph.valves || [])].find((x) => x.tag === t).name || t, m: { [t]: ALONE } });
  return out;
}
function work(input, must, lone) {
  const g = structuredClone(input), questions = [];
  const prepared = !g.derived && Object.values(g.services || {}).some((s) => s.groups?.length); if (prepared) adopt(g);
  g.recycles = recyclesOf(g);
  const by = plain(g.equipment.map((e) => [e.tag, e])), listed = (g.valves || []).filter((v) => v.tag && !v.standby), valve = plain(listed.map((v) => [v.tag, v]));
  const whole = netsOf(g, []), classes = twins(g, portsOf(g, whole));

  // A valve either sits in the common pipe, or belongs to one of several twins.
  const own = plain([]), inRow = [], around = new Set(), between = new Set();
  for (const v of listed) {
    if (!g.lines.some((l) => l.id === v.line)) continue;
    const cut = netsOf(g, [v]), [a, b] = cut.at[v.tag];
    if (a === b) { around.add(v.tag); continue; } // the drawing shows a pipe around it
    const ports = portsOf(g, cut), side = (n) => ports.filter((p) => p.net === n);
    const both = must.includes(v.tag) ? [] : classes.filter((c) => c.length > 1 && [a, b].every((n) => side(n).some((p) => c.includes(by[p.tag]))));
    if (!both.length) { inRow.push(v); continue; }
    const split = both.find((c) => [a, b].some((n) => side(n).every((p) => c.includes(by[p.tag]))));
    if (!split) { between.add(v.tag); continue; } // links two trains that also run apart
    const pure = [a, b].filter((n) => side(n).every((p) => split.includes(by[p.tag]))).sort((m, n) => side(m).length - side(n).length)[0];
    for (const p of side(pure)) (own[p.tag] ??= []).push(v);
  }
  const nets = netsOf(g, inRow), ports = portsOf(g, nets), { goal, options } = findGoal(g, ports);
  if (options.length > 1) questions.push({ kind: 'goal', tags: options, text: 'What is the output of the plant?', options: options.map((t) => ({ value: t, label: t })), value: goal, assumed: true });
  const goalLine = g.lines.find((l) => l.id === goal);

  const said = (kind, tags) => g.answers?.find((a) => a.kind === kind && a.tags.length === tags.length && tags.every((t) => a.tags.includes(t)));
  // Elements: a set of twins, or one side of them, or a valve. in and out are nets.
  let els = [];
  const uniq = (a) => [...new Set(a)];
  for (const c of classes) {
    const tags = c.map((e) => e.tag), mine = ports.filter((p) => tags.includes(p.tag)), type = c[0].type;
    let sides = (SIDES[type] || []).map((names) => mine.filter((p) => names.includes(p.port))).filter((s) => s.length);
    const loose = mine.filter((p) => !sides.flat().includes(p));
    const fed = (s) => s.some((p) => !p.out && ports.some((q) => q.out && q.net === p.net)), through = sides.find((s) => s.some((p) => p.out) && s.some((p) => !p.out));
    const oneOut = uniq(mine.filter((p) => p.out).map((p) => p.net)).length < 2;
    const crossed = !through && mine.some((p) => p.out) && mine.some((p) => !p.out);
    if (sides.length < 2 || crossed || (oneOut && sides.every((s) => s.some((p) => !p.out)) && !(through && fed(through)))) sides = [mine]; // the outlet was drawn on the other side
    else sides[0].push(...loose);
    for (const s of sides) els.push({ items: [{ tags, type, lines: s.map((p) => p.l) }], in: uniq(s.filter((p) => !p.out).map((p) => p.net)), out: uniq(s.filter((p) => p.out).map((p) => p.net)), sides: sides.length });
  }
  for (const v of inRow) els.push({ items: [{ valve: v, tags: [v.tag] }], in: [nets.at[v.tag][0]], out: [nets.at[v.tag][1]], sides: 1 });

  // Which side of an exchanger does the product take? The one that leads to the goal.
  const leads = new Set(goalLine ? [nets.end(goalLine)] : []);
  for (const e of els) if (e.items[0].tags.includes(goal)) { e.goal = true; e.in.forEach((n) => leads.add(n)); }
  const follow = () => { for (let more = true; more;) { more = false; for (const e of els) if (e.out.some((n) => leads.has(n)) && !e.on) { e.on = more = true; e.in.forEach((n) => leads.add(n)); } } };
  follow();
  // "Product tank 1" and "Product tank 2" in different places can both be the output, "Truck 1" and "Truck 2" too.
  const plainName = (t) => (t || '').replace(/\s+(\d+|[A-H])$/, '').trim().toLowerCase(), more = [];
  if (goalLine) { const n = nets.end(goalLine), name = plainName(goalLine.to.label); for (const l of g.lines) if (name && l !== goalLine && !l.to.tag && !l.to.line && plainName(l.to.label) === name && !leads.has(nets.end(l)) && !more.some((x) => nets.end(x) === nets.end(l)) && nets.end(l) !== n) more.push(l); }
  else if (by[goal] && classes.find((c) => c.includes(by[goal]))?.length === 1) {
    const past = new Set(els.filter((e) => e.goal).flatMap((e) => e.out)), ends = (t) => !ports.some((p) => p.tag === t && p.out), named = (e) => plainName(e.name) && plainName(e.name) !== plainName(TYPES[e.type].label);
    for (let on = true; on;) { on = false; for (const e of els) if (e.in.some((n) => past.has(n))) for (const n of e.out) if (!past.has(n)) { past.add(n); on = true; } }
    for (const e of els) { const x = by[e.items[0].tags[0]]; if (!x || x.type !== by[goal].type || e.goal || e.on || !e.in.length || e.in.some((n) => past.has(n)) || ends(x.tag) !== ends(goal) || x.output === false) continue;
      const like = named(x) && plainName(x.name) === plainName(by[goal].name); if (like || (vessel(x) && ends(goal) && [x, by[goal]].every((y) => /product|storage|output/i.test(y.name)))) { more.push(x); more.like = (more.like ?? true) && like; } }
  }
  for (const x of [...more]) if (lone.includes(x.tag ?? x.id)) more.splice(more.indexOf(x), 1);
  const outlets = [goal, ...more.map((x) => x.tag ?? x.id)], outletSaid = more.length ? said('outlet', outlets) : null, counts = more.length ? outletSaid?.value ?? (more.like === false ? 'only' : 'share') : 'only';
  if (counts !== 'only') { for (const x of more) if (x.tag) els.find((e) => e.items[0].tags.includes(x.tag)).in.forEach((n) => leads.add(n)); else leads.add(nets.end(x)); follow(); }
  const alive = (n, me) => els.some((e) => e !== me && (e.in.includes(n) || e.out.includes(n)));
  for (const e of els) if (e.sides > 1 && !e.on && !e.goal) {
    const other = els.find((x) => x !== e && x.items[0].tags === e.items[0].tags), links = (x) => [...x.in, ...x.out].filter((n) => alive(n, x)).length;
    if (other.on || other.goal || links(other) > links(e) || (links(other) === links(e) && els.indexOf(other) < els.indexOf(e))) e.items[0].aux = true; // only cools or heats
  }
  // Several ways that meet in the pipe that is the goal, or something that branches off there: the end of this pipe takes what they bring.
  const last = goalLine && !goalLine.to.tag && !goalLine.to.line ? nets.end(goalLine) : null;
  if (last && els.some((e) => e.out.includes(last)) && els.filter((e) => e.out.includes(last) || e.in.includes(last)).length > 1) els.push({ items: [{ end: true, tags: [] }], in: [last], out: [], sides: 1, goal: true });
  // A machine that takes its flow straight from outside: remember from where. Two wells are one kind of source, two tanks can hold different things.
  const sourceOf = (n) => g.lines.filter((l) => !l.from.tag && !l.from.line && nets.start(l) === n).map((l) => (SHEET.test(l.from.label) ? l.from.label : (l.from.label || '').replace(/\s+\d{1,2}$/, '')).trim().toLowerCase()).sort().join('+');
  const isOpen = (n) => g.lines.some((l) => !l.from.tag && !l.from.line && nets.start(l) === n) && !els.some((x) => x.out.includes(n));
  for (const e of els) if (e.in.length && e.in.every(isOpen) && !(e.items[0].type && vessel(e.items[0]))) e.source = uniq(e.in.map(sourceOf)).sort().join('|');
  for (const e of els) e.open = e.in.some(isOpen);
  // Nets that end in the open need nobody and stop nobody.
  for (const e of els) { e.in = e.in.filter((n) => els.some((x) => x.out.includes(n))); e.out = e.out.filter((n) => els.some((x) => x.in.includes(n))); }
  els = els.filter((e) => !(e.items[0].aux && !e.in.length && !e.out.length));

  // A pipe around a machine, and small vessels that only hang on the side.
  const lineAt = (n) => g.lines.filter((l) => nets.start(l) === n || nets.end(l) === n), dnAt = (n) => Math.max(0, ...lineAt(n).map((l) => l.dn));
  const dnOf = (e) => Math.min(...e.items.flatMap((i) => (i.branches ? [{ dn: Math.max(...i.branches.map(dnOf)) }] : i.valve ? [g.lines.find((l) => l.id === i.valve.line)] : ports.filter((p) => i.tags?.includes(p.tag) && (e.in.includes(p.net) || e.out.includes(p.net))).map((p) => p.l))).map((l) => l.dn));
  const apart = [];
  for (const e of [...els]) {
    if (!e.goal && !e.items[0].aux && e.in.length === 1 && e.in[0] === e.out[0]) {
      const t = e.items[0].tags, n = e.in[0], own = e.items[0].type ? by[t[0]].bypass : true; // valves with a pipe around them never get here
      const pipes = lineAt(n).filter((l) => l.from.line && l.to.line).map((l) => l.dn), fits = pipes.length ? ALONE * Math.min(1, (Math.max(...pipes) / dnOf(e)) ** 2) : ALONE, way = own ?? partly(fits), part = fits < 0.995 && fits >= 0.05 ? fits : 0.5;
      if (way !== true) e.around = n; if (way !== false) e.items[0].bypass = way;
      apart.push(e); if (e.items[0].type) questions.push({ kind: 'around', tags: [...t], text: `Can the plant run without ${words(t)}?`, note: 'The drawing shows a pipe around it.', options: PARTLY, value: typeof way === 'number' ? 'half' : way, part, assumed: own === undefined });
    }
    else if (!e.in.length && e.out.length === 1 && !e.goal && e.items[0].type && vessel(e.items[0]) && !e.items[0].tags.some((t) => must.includes(t))) {
      const n = e.out[0], main = Math.max(dnAt(n), ...els.filter((x) => x.in.includes(n) && !x.items[0].valve).flatMap((x) => x.in.map(dnAt)));
      const others = els.some((x) => x !== e && x.out.includes(n)) || els.some((x) => x.in.includes(n) && x.in.length > 1);
      if (others && dnOf(e) <= main / 2) {
        const t = e.items[0].tags, needed = by[t[0]].needed; if (!needed) { e.side = true; apart.push(e); }
        questions.push({ kind: 'side', tags: [...t], text: `Does the plant stop without ${words(t)}?`, note: 'It only adds something through a thin pipe.', options: YES, value: !!needed, assumed: needed === undefined });
      }
    }
  }
  els = els.filter((e) => !apart.includes(e));
  for (const e of els) e.in = e.in.filter((n) => els.some((x) => x.out.includes(n)));

  // What comes after the goal depends on it, but not the other way round.
  const after = [];
  for (const e of els) if (e.goal) { after.push(...e.out.filter((n) => !leads.has(n)).map((n) => [e, n])); e.out = e.out.filter((n) => leads.has(n)); }

  // A valve with a pipe around it: does all of the flow fit through?
  const held = new Set(), round = plain([]);
  for (const v of listed) if (around.has(v.tag)) {
    const l = g.lines.find((x) => x.id === v.line), x = along(l.path, [v.x, v.y]), before = inRow.filter((w) => w.line === l.id && along(l.path, [w.x, w.y]) < x).sort((a, b) => along(l.path, [b.x, b.y]) - along(l.path, [a.x, a.y]))[0], n = before ? nets.at[before.tag][1] : nets.start(l);
    const pipes = lineAt(n).filter((p) => p.from.line && p.to.line).map((p) => p.dn), fits = pipes.length ? partly(ALONE * Math.min(1, (Math.max(...pipes) / l.dn) ** 2)) : true, way = v.bypass ?? fits;
    round[v.tag] = { n, way }; if (way !== true) held.add(n);
    if (fits !== true) questions.push({ kind: 'around', tags: [v.tag], text: `Can the plant run without ${v.tag}?`, note: 'The drawing shows a thin pipe around it.', options: PARTLY, value: typeof way === 'number' ? 'half' : way, part: typeof fits === 'number' ? fits : 0.5, assumed: v.bypass === undefined });
  }

  const makers = (n) => els.filter((e) => e.out.includes(n)), takers = (n) => els.filter((e) => e.in.includes(n));
  // An inlet of a tank that only brings back what the tank itself gave. Without it
  // the tank still has what it holds, unless the output lies on that way: then the
  // circle is the plant. With another tank on that way that one may be the source.
  const comesBack = (e, n) => {
    const all = makers(n), seen = new Set(); if (e.items[0].type !== 'tank' || e.goal || !e.on || !all.length) return null;
    for (const todo = [...all]; todo.length;) { const m = todo.pop(); if (m === e || seen.has(m)) continue; seen.add(m); if (m.goal || !m.in.length || m.open || (m.items[0].type && vessel(m.items[0]))) return null; todo.push(...m.in.flatMap(makers)); }
    const used = new Set(), way = els.filter((x) => x.goal).flatMap((x) => x.in); // what the goal lives off, without going back through the tank
    for (let k; (k = way.pop()) !== undefined;) for (const m of makers(k)) if (!used.has(m)) { used.add(m); if (m !== e) way.push(...m.in); }
    return used.has(e) ? [...seen].filter((m) => !used.has(m)).flatMap((m) => m.items[0].tags).filter((t) => by[t] && !by[t].standby) : null;
  };
  const starts = [], kept = new Set();
  for (const e of [...els]) for (const n of [...e.in]) {
    const t = comesBack(e, n); if (!t) continue;
    const needed = t.length > 0 && by[t[0]].needed; if (needed) kept.add(n); else { e.in = e.in.filter((k) => k !== n); if (!e.in.length) starts.push(...e.items[0].tags); }
    if (t.length) questions.push({ kind: 'side', tags: t, text: `Does the plant stop without ${words(t)}?`, note: `The flow only goes back to ${e.items[0].tags[0]}.`, options: YES, value: !!needed, assumed: by[t[0]].needed === undefined });
  }

  // Shorten: what lies in a row becomes one element, what lies side by side too.
  const opens = (n) => g.lines.some((l) => !l.to.tag && !l.to.line && nets.end(l) === n && l.dn > dnAt(n) / 2);
  const single = (e) => e.in.length <= 1 && e.out.length <= 1;
  // Does the flow get past a row of machines? Follows the pipes of this net in their direction.
  const passes = (n, row) => {
    const seen = new Map(), cut = (l, a, b) => inRow.some((v) => v.line === l.id && ((x) => x > a && x < b)(along(l.path, [v.x, v.y]))), mine = tagsOf(row.items), others = takers(n).filter((e) => e !== row).flatMap((e) => tagsOf(e.items));
    const start = g.lines.filter((l) => nets.start(l) === n && !mine.includes(l.from.tag) && !l.from.line).map((l) => [l, 0]); for (const v of inRow) if (nets.at[v.tag][1] === n && !mine.includes(v.tag)) { const l = g.lines.find((x) => x.id === v.line); start.push([l, along(l.path, [v.x, v.y])]); }
    for (const todo = start; todo.length;) {
      const [l, at] = todo.pop(); if (seen.get(l) <= at) continue; seen.set(l, at);
      for (const c of g.lines) if (c.from.line === l.id) { const x = along(l.path, c.path[0]); if (x >= at - 0.5 && !cut(l, at, x)) todo.push([c, 0]); }
      const next = inRow.filter((v) => v.line === l.id && along(l.path, [v.x, v.y]) > at).sort((a, b) => along(l.path, [a.x, a.y]) - along(l.path, [b.x, b.y]))[0];
      if (next) { if (others.includes(next.tag)) return true; continue; }
      if (others.includes(l.to.tag) || (!l.to.tag && !l.to.line && opens(n))) return true;
      const on = g.lines.find((x) => x.id === l.to.line); if (on) todo.push([on, along(on.path, l.path.at(-1))]);
    }
    return false;
  };
  for (let more = true; more;) {
    more = false;
    // A row whose two ends hang together, while others feed that pipe and others live off it: a way around it, or a pipe that leads back.
    for (const e of [...els]) if (e.items.length > 1 && single(e) && e.in[0] !== undefined && e.in[0] === e.out[0] && !e.goal && !e.items.some((i) => i.aux)) {
      const n = e.in[0]; if (makers(n).length < 2 || takers(n).length < 2) continue;
      const t = tagsOf(e.items).filter((x) => by[x] && !by[x].standby); if (!t.length) continue;
      if (passes(n, e)) {
        const own = by[t[0]].bypass, pipes = lineAt(n).filter((l) => l.from.line && l.to.line).map((l) => l.dn), fits = partly(pipes.length ? ALONE * Math.min(1, (Math.max(...pipes) / dnOf(e)) ** 2) : ALONE), way = own ?? fits, part = typeof fits === 'number' ? fits : 0.5;
        if (way !== true) e.around = n; if (way !== false) for (const i of e.items) i.bypass = way;
        questions.push({ kind: 'around', tags: t, text: `Can the plant run without ${words(t)}?`, note: 'The drawing shows a pipe around them.', options: PARTLY, value: typeof way === 'number' ? 'half' : way, part, assumed: own === undefined });
      } else e.around = n;
      apart.push(e); els = els.filter((x) => x !== e); more = true;
    }
    for (const n of uniq(els.flatMap((e) => e.out))) {
      const [a, ...a2] = makers(n), [b, ...b2] = takers(n);
      if (!a || !b || a === b || a2.length || b2.length || !single(a) || !single(b) || opens(n) || held.has(n) || apart.some((e) => e.around === n)) continue;
      els.splice(els.indexOf(a), 1, { items: [...a.items, ...b.items], source: a.source, in: a.in, out: b.out, inner: [...(a.inner || []), n, ...(b.inner || [])], goal: a.goal || b.goal }); els.splice(els.indexOf(b), 1); more = true;
    }
    for (const a of els) {
      const same = els.filter((b) => a.in.length === 1 && a.out.length === 1 && b.in.length === 1 && b.out.length === 1 && b.in[0] === a.in[0] && b.out[0] === a.out[0] && a.in[0] !== a.out[0]);
      if (same.length < 2 || same.some((b) => b.goal || b.items.some((i) => i.aux))) continue;
      els = els.filter((e) => !same.includes(e)); els.push({ items: [{ branches: same.flatMap((b) => (b.items.length === 1 && b.items[0].branches) || [b]) }], in: a.in, out: a.out }); more = true; break;
    }
  }

  // Elements become services.
  const S = {}, needs = plain([]), stops = plain([]), lineService = {}, lines = (list) => uniq(list.flatMap(lineAt));
  const describe = (ls, tags) => { // name and flow: from the hand-made result, or from the machine
    const votes = {}; for (const l of ls) if (g.media?.[l.medium]) votes[l.medium] = (votes[l.medium] || 0) + 1;
    const best = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0], s = g.media?.[best], first = tags.map((t) => by[t] || valve[t]).find(Boolean);
    if (s) return { ...s };
    const medium = ls.some((l) => GAS.test(l.from.port) || GAS.test(l.to.port) || [l.from, l.to].some((E) => ['compressor', 'dryer'].includes(by[E.tag]?.type))) ? 'gas' : 'water', dn = Math.min(...ls.map((l) => l.dn));
    return { name: `Flow from ${tags.length > 1 && first?.name ? low(first.name.replace(/ (\d+|[A-H])$/, '')) : first?.name ? low(first.name) : first?.tag || 'the inlet'}`, ...(ls.length ? { medium, flow: Math.round(0.6 * LIMIT[medium] * 3600 * (Math.PI / 4) * (dn / 1000) ** 2 * 10) / 10 } : {}) }; // the tightest pipe runs at 60 % of its limit
  };
  const machines = (i) => tagsOf([i]).filter((x) => by[x] && !by[x].standby), named = (m) => m.items.filter((i) => machines(i).length);
  const nameOf = (m) => machines(named(m).at(-1) ?? { tags: [] })[0] ?? tagsOf(m.items).at(-1); // the last machine of a way stands for it
  let count = 0; const keyOf = new Map();
  const service = (s) => { let k; do k = `s${++count}`; while (by[k] || valve[k]); S[k] = s; return k; };
  function tagsOf(items) { return items.flatMap((i) => i.tags || i.branches.flatMap((b) => tagsOf(b.items))); }
  const typesOf = (items) => items.flatMap((i) => (i.branches ? i.branches.flatMap((b) => typesOf(b.items)) : i.type || []));
  // loads: what each of them carries in the calculation, 1 is the whole plant
  // ways: each tag stands for a whole way, so the answer cannot stand at the machine
  const ask = (tags, list, loads, ways, sizes = [], usual = loads) => { // usual: what they carry as long as nobody has said anything
    const n = tags.length, few = [...loads].sort((a, b) => a - b); let need = 1, sum = few[0];
    while (need < n && sum < 0.995) sum += few[need++]; // any so many of them are enough, also the weakest
    const two = n === 2, strong = tags.filter((_, i) => loads[i] >= 0.995), odd = uneven(sizes), which = two && (odd || strong.length === 1), parts = bySize(sizes.length ? sizes : tags.map(() => 1));
    const small = !two && odd ? parts.indexOf(Math.min(...parts)) : -1, rest = loads.reduce((a, x, i) => a + (i === small ? 0 : x), 0); // the smallest one can be left out
    const assumed = (!ways || !said('alone', tags)) && list.some((x) => x.capacity === undefined);
    questions.push({ kind: 'alone', tags, ...(ways ? { ways: true } : {}), loads, parts, usual, text: which ? `Which of ${words(tags)} can run the plant alone?` : two ? `Can ${tags[0]} run the plant alone?` : `How many of these ${n} does the plant need?`, note: which ? '' : two ? `Beside it: ${tags[1]}` : '',
      options: which ? [{ value: true, label: 'Each of them' }, ...tags.map((t) => ({ value: `only ${t}`, label: `Only ${t}` })), { value: false, label: 'None' }] : two ? YES : [...tags.map((_, i) => ({ value: i + 1, label: i + 1 === n ? `All ${n}` : `${i + 1}` })), ...(small < 0 ? [] : [{ value: `not ${tags[small]}`, label: `All but ${tags[small]}` }])],
      value: !two ? (small >= 0 && need === n && rest >= 0.995 ? `not ${tags[small]}` : need) : strong.length === 1 ? `only ${strong[0]}` : need === 1, yes: need === 1, assumed });
  };

  const sizeAt = (t) => Math.min(...ports.filter((p) => p.tag === t).map((p) => p.l.dn));
  // What a machine that stands for a whole way carries. More than all of it says nothing about the ways beside it.
  const carries = (t, told) => { const twin = classes.find((c) => c.some((e) => e.tag === t))?.filter((e) => !e.standby && !e.reserve).length > 1, own = twin ? undefined : (by[t] || valve[t])?.capacity, i = told ? told.tags.indexOf(t) : -1; return own < 1 || i < 0 ? own : told.loads[i]; }; // what a machine carries among its twins is another matter
  // Several tanks of one kind at the outlet. rest: the others, off: they do not count as output.
  const askOutlet = (tags, loads, off) => {
    const rest = tags.filter((t) => t !== goal), one = rest.length === 1;
    const parts = bySize([goal, ...rest].map(sizeAt)); questions.push({ kind: 'outlet', tags: [goal, ...rest], parts, loads: [goal, ...rest].map((t) => loads[tags.indexOf(t)]), text: `What is lost without ${goal}?`, note: `${words(rest)} ${one ? 'stands' : 'stand'} at the same pipe.`, options: [{ value: 'one', label: `Nothing, ${one ? `${rest[0]} takes it` : 'the others take it'}` }, { value: 'share', label: 'A part' }, { value: 'only', label: 'Everything' }], value: off ? 'only' : loads.every((x) => x >= 0.995) ? 'one' : 'share', assumed: !off && tags.some((t) => by[t].capacity === undefined) });
  };
  const group = (item, inside) => {
    if (item.valve) {
      const v = item.valve;
      if (item.bypass === undefined) questions.push({ kind: 'bypass', tags: [v.tag], text: `Is there a way around ${v.tag}?`, options: YES, value: !!v.bypass, assumed: v.bypass === undefined });
      return { name: v.name || v.tag, m: { [v.tag]: Math.max(v.capacity ?? ALONE, 1) }, ...(v.bypass ? { bypass: true } : {}) };
    }
    if (item.branches) {
      // A branch is one machine, or a service of its own if there is more in it.
      const kinds = item.branches.map((b) => typesOf(b.items)), pipe = kinds.map((k) => !k.length), real = kinds.filter((k) => k.length), kind = real[0]?.find((t) => real.every((k) => k.includes(t))); // pipe: nothing but valves
      const reps = item.branches.map((b) => { const t = tagsOf(b.items).filter((x) => by[x] && !by[x].standby); return t.find((x) => by[x].type === kind) || t[0] || tagsOf(b.items)[0]; });
      const sizes = item.branches.map(dnOf), widest = (list) => Math.max(...list.map((i) => sizes[i]).filter(Number.isFinite)), m = {}, free = [], sole = item.branches.map((b) => tagsOf(b.items).length === 1), told = said('alone', reps.filter((_, i) => !pipe[i]));
      const idx = [...pipe.keys()], round = idx.filter((i) => pipe[i]), work = idx.filter((i) => !pipe[i]), usual = kind && share(work.map((i) => reps[i]), kind, work.map((i) => sizes[i]));
      item.branches.forEach((b, i) => {
        const wide = widest(pipe[i] ? idx : work), thin = ALONE * (sizes[i] < wide ? (sizes[i] / wide) ** 2 : 1); // a thin pipe carries less
        free[i] = kind && !pipe[i] ? usual[work.indexOf(i)] : thin; m[sole[i] ? reps[i] : build({ ...b, in: [], out: [] }, reps[i])] = carries(reps[i], pipe[i] ? null : told) ?? free[i];
      });
      // A way with nothing but valves leads around the machines beside it. Whether that is of any use, nobody can see on a drawing.
      const keys = Object.keys(m), load = (list) => list.map((i) => m[keys[i]]), all = (i) => tagsOf(item.branches[i].items).filter((t) => by[t] && !by[t].standby), part = (list) => list.map((i) => reps[i]);
      if (round.length && work.length) {
        const known = by[reps[work[0]]].bypass, way = known === false ? false : partly(load(round).reduce((a, b) => a + b, 0));
        questions.push({ kind: 'around', tags: part([...work, ...round]), loads: load([...work, ...round]), usual: [...work, ...round].map((i) => free[i]), text: `Can the plant run without ${words(work.flatMap(all))}?`, note: `There is a way around it through ${words(part(round))}.`, options: PARTLY, value: typeof way === 'number' ? 'half' : way, assumed: known === undefined });
        if (work.length > 1) ask(part(work), part(work).map((t) => by[t]), load(work), true, work.map((i) => sizes[i]), work.map((i) => free[i]));
        else if (by[reps[work[0]]].capacity === undefined) m[keys[work[0]]] = ALONE;
        if (known === false) return [{ name: part(work).map((t) => by[t].name || t).join(' or '), m: Object.fromEntries(work.map((i) => [keys[i], m[keys[i]]])) }, { name: words(part(round)), m: Object.fromEntries(round.map((i) => [keys[i], ALONE])), bypass: true }];
      } else ask(reps, reps.map((t) => by[t] || valve[t]), load(idx), true, sizes, free);
      return { name: reps.map((t) => (by[t] || valve[t]).name || t).join(' or '), m };
    }
    const all = item.tags.map((t) => by[t]), real = all.filter((e) => !e.standby).map((e) => e.tag), sizes = real.map(sizeAt), shares = share(real, item.type, sizes), m = {}, fix = {}, load = (e) => (real.length === 1 || real.includes(inside) ? null : e.capacity) ?? (inside ? null : e.capacity) ?? shares[real.indexOf(e.tag)] ?? Math.max(...shares); // inside a branch 1 is the share of the branch
    for (const e of all) if (!e.standby) m[e.tag] = load(e);
    for (const e of all) if (e.standby) fix[e.tag] = load(e);
    if (real.length > 1 && !real.includes(inside)) { if (real.includes(goal)) askOutlet(real, Object.values(m)); else ask(real, all.filter((e) => !e.standby), Object.values(m), undefined, sizes, shares); }
    const spare = real.filter((t) => by[t].reserve), only = spare.length === real.length; // a standby whose partner was deleted is a normal machine
    return { name: sort(all[0]), m, ...(spare.length && !only ? { spare } : {}), ...(Object.keys(fix).length ? { fix } : {}), ...(item.bypass ? { bypass: item.bypass } : {}) };
  };
  function build(e, inside) {
    const mine = lines(e.inner || []), tags = tagsOf(e.items), k = service({}), touching = mine.length ? mine : lines([...e.out, ...e.in]);
    const groups = e.items.filter((i) => !i.aux && !i.end).flatMap((i) => [group(i, inside)].flat().map((q) => (i.bypass && !q.bypass ? { ...q, bypass: i.bypass } : q)));
    S[k] = { ...describe(touching.length ? touching : ports.filter((p) => tags.includes(p.tag)).map((p) => p.l), tags), groups, ...(e.side ? { side: true } : {}) };
    if (!tags.length) S[k].name = 'Flow to the outlet';
    for (const n of e.inner || []) lineService[n] = k;
    for (const i of e.items) if (!i.aux && !i.valve && !i.bypass) for (const t of tagsOf([i])) if (by[t]) add((stops[t] ??= []), k); // no flow, nothing to do
    e.key = k; keyOf.set(e.items, k); return k;
  }
  for (const e of [...els, ...apart]) build(e);
  const beside = twins({ ...g, equipment: g.equipment.map(({ output, ...e }) => e) }, portsOf(g, whole)).find((c) => c.some((e) => e.tag === goal)) || [];
  if (beside.some((e) => by[e.tag].output === false && e.tag !== goal)) askOutlet(beside.map((e) => e.tag), [], true);
  for (const e of apart) if (e.around) { for (const x of takers(e.around)) add((S[x.key].upstream ??= []), e.key); if (e.items.length > 1) S[e.key].upstream = uniq([...(S[e.key].upstream || []), ...makers(e.around).map((m) => m.key)]); } // all of it has to go through this one
  const inner = (items, k) => { for (const i of items) for (const b of i.branches || []) { const s = keyOf.get(b.items); if (s) S[s].into = [k]; inner(b.items, s || k); } }; // a branch stands still with the whole
  for (const e of els) inner(e.items, e.key);

  // A machine with several ways out gets one service for each of them.
  const outlet = new Map(), at = (e, n) => outlet.get(`${e.key} ${n}`) || e.key;
  for (const e of els) if (e.out.length > 1) for (const n of e.out) outlet.set(`${e.key} ${n}`, service({ ...describe(ports.filter((p) => p.out && p.net === n).map((p) => p.l), tagsOf(e.items)), groups: [], upstream: [e.key] }));
  // Follow a pipe back to the machine with several connections that it started from.
  const origin = (e) => { const seen = new Set(); while (single(e) && e.in.length && !seen.has(e)) { seen.add(e); const m = makers(e.in[0]); if (m.length !== 1) return null; e = m[0]; } return single(e) ? null : e; };
  const home = (t) => Object.keys(S).filter((k) => !S[k].share && S[k].groups.some((q) => t in q.m));
  // Ways that part at a pipe and meet again can replace each other. Streams from
  // different places, or from different outlets of one machine, cannot.
  const back = (e, n, stop = [], end = n) => { // the nets behind an element, and the outlets passed on the way
    const seen = new Set(), exits = new Map(), walk = (x) => { for (const k of x.in) if (k !== end && !seen.has(k)) { seen.add(k); for (const m of makers(k)) { if (!exits.has(m)) exits.set(m, new Set()); exits.get(m).add(k); if (!stop.includes(m)) walk(m); } } };
    walk(e); return { seen, exits };
  };
  const sortOf = (e) => { const t = typesOf(e.items); return t.find((x) => x === 'pump' || x === 'compressor') || t.sort().join(); }; // what moves the flow, else all of it
  const alike = (a, b, n, n2 = n) => {
    if (a === b) return n === n2; // two outlets of one machine carry different things
    if (a.source !== undefined && a.source === b.source && sortOf(a) === sortOf(b) && !typesOf([...a.items, ...b.items]).some((t) => TYPES[t]?.vessel)) return true; // the same machines, each with its own inlet from outside
    const [x, y] = [back(a, n), back(b, n2)], split = [...x.exits.keys()].filter((m) => y.exits.has(m) && ![...x.exits.get(m)].some((k) => y.exits.get(m).has(k)));
    const [p, q] = split.length ? [back(a, n, split), back(b, n2, split)] : [x, y];
    return [...p.seen].some((k) => q.seen.has(k));
  };
  // Where ways meet. list: [element, net]. Equal ways replace each other or share
  // the work and become one service. What is left are different streams.
  const merge = (list) => {
    const sets = [];
    for (const x of list) { const like = sets.filter((s) => s.some((o) => alike(o[0], x[0], o[1], x[1]))); sets.splice(0, sets.length, ...sets.filter((s) => !like.includes(s)), [...like.flat(), x]); }
    return sets.map((s) => {
      // A way that ends with nothing but a valve: what counts is the machine before it, unless the other ways come from there too.
      const before = (m) => (!machines({ tags: tagsOf(m.items) }).length && m.in.length === 1 && makers(m.in[0]).length === 1 ? makers(m.in[0])[0] : null), last = s.map(([m]) => before(m)), body = s.map(([m], i) => (last[i] && !vessel(last[i].items[0]) && !s.some(([x], j) => j !== i && (x === last[i] || last[j] === last[i])) ? last[i] : m));
      const names = body.map(nameOf).filter(Boolean), from = uniq(s.flatMap(([m]) => { const l = named(m).at(-1), t = l ? machines(l) : []; return t.length ? t.filter((x) => by[x].type === by[t[0]].type) : tagsOf(m.items).slice(-1); })).join('/');
      if (s.length === 1) return { key: at(...s[0]), names, from, ways: s };
      const kinds = body.map((m) => typesOf(m.items)), kind = kinds[0].find((t) => kinds.every((k) => k.includes(t))), reps = body.map((m) => tagsOf(m.items).find((t) => kind && by[t]?.type === kind && !by[t].standby) ?? nameOf(m));
      const loop = circles(s), m = {}, told = said('alone', reps), sizes = s.map(([m]) => dnOf(m)), usual = kind && share(reps, kind, sizes), loads = []
      s.forEach(([e, n], i) => {
        const x = by[reps[i]], load = carries(reps[i], told) ?? (kind ? usual[i] : ALONE); loads.push(load); Object.assign(m, bring(at(e, n), reps[i], load, loop));
        if (x?.capacity < 1) for (const k of home(reps[i])) for (const q of S[k].groups) if (reps[i] in q.m && Object.keys(q.m).every((t) => t === reps[i] || q.spare?.includes(t))) for (const t in q.m) q.m[t] = ALONE; // the share counts once, where the ways meet
      });
      if (reps.every(Boolean) && uniq(reps).length === reps.length) ask(reps, reps.map((t) => by[t] || valve[t]), loads, true, sizes, usual || loads);
      return { key: service({ ...describe(uniq(s.flatMap(([, n]) => lineAt(n))), tagsOf(s[0][0].items)), groups: [{ name: 'Ways that meet', m }] }), names, from, ways: s };
    });
  };
  // In a loop every way lives off what all of them bring. There a way is held to
  // its share by a service of its own, otherwise less flow would mean less and less.
  const bring = (key, tag, load, loop) => (loop && load < 0.995 && (by[tag] || valve[tag]) ? { [service({ ...describe([], [tag]), groups: [{ name: (by[tag] || valve[tag]).name || tag, m: { [tag]: load } }], upstream: [key], share: true })]: 1 } : { [key]: load });
  const circles = (list) => list.some(([m, n]) => back(m, n, [], null).seen.has(n));
  // Different streams: is each of them needed?
  // Without one all are needed, so that no loss is missed.
  const asked = new Set();
  // Two outlets of one machine that only runs while both are open: neither can be missing.
  const bound = (x, y) => x.ways.some(([a, n]) => y.ways.some(([b, k]) => { const p = back(a, n).exits, q = back(b, k).exits; return (a === b && !buffer(a)) || [...p.keys()].some((m) => q.has(m) && m.out.length > 1 && !buffer(m) && ![...p.get(m)].some((z) => q.get(m).has(z))); }));
  const streams = (all, note, loop) => {
    const list = [];
    for (const x of all) { const mine = list.filter((y) => bound(x, y)); if (!mine.length) { list.push(x); continue; }
      const parts = [...mine, x]; list.splice(list.indexOf(mine[0]), 1, { key: service({ ...describe([], x.names), groups: [], upstream: parts.map((y) => y.key) }), names: parts.flatMap((y) => y.names), from: parts.map((y) => y.from).join('/'), ways: parts.flatMap((y) => y.ways) }); for (const y of mine.slice(1)) list.splice(list.indexOf(y), 1); }
    if (list.length < 2) return list.map((x) => x.key);
    const names = list.map((x) => x.names[0]), told = said('streams', names), roles = names.map((t) => told?.roles[told.tags.indexOf(t)]), pick = (...r) => list.filter((_, i) => r.includes(roles[i])), every = (r) => roles.every((x) => (x ?? 'must') === r);
    let must = pick(undefined, 'must'); const any = pick('one', 'share'), none = !must.length && !any.length;
    if (none) must = list; // those that were needed are gone
    if (names.every(Boolean) && uniq(names).length === names.length && !asked.has(names.slice().sort().join())) {
      asked.add(names.slice().sort().join());
      const two = list.length === 2, lone = roles.filter((r) => r === 'extra').length === list.length - 1 && must.length === 1 ? names[list.indexOf(must[0])] : null, value = none ? 'must' : ['must', 'one', 'share'].find(every) ?? (lone ? `only ${lone}` : null);
      questions.push({ kind: 'streams', tags: names, text: `Does the plant need ${two ? 'both' : 'all'} flows, ${words(list.map((x) => `from ${x.from}`))}?`, note,
        options: [{ value: 'must', label: two ? 'Both' : 'All' }, { value: 'one', label: 'One is enough' }, { value: 'share', label: 'Each brings a part' }, ...list.map((x, i) => ({ value: `only ${names[i]}`, label: `Only from ${x.from}` }))],
        value, assumed: none || value === null || roles.includes(undefined) });
    }
    if (any.length === 1) return [...must, ...any].map((x) => x.key);
    const wide = any.map((x) => (roles[list.indexOf(x)] === 'share' ? Math.max(...x.ways.map(([m]) => dnOf(m))) : 0)), area = wide.map((x) => (wide.every(Number.isFinite) ? x * x : x ? 1 : 0)), sum = area.reduce((a, b) => a + b, 0); // a thin pipe brings less
    const m = Object.assign({}, ...any.map((x, i) => bring(x.key, x.names[0], area[i] ? area[i] / sum : ALONE, loop)));
    return [...must.map((x) => x.key), ...(any.length ? [service({ ...describe([], any.map((x) => x.names[0])), groups: [{ name: 'Streams that meet', m }] })] : [])];
  };
  const joined = new Map(), first = (n) => takers(n).map((e) => named(e)[0]).filter(Boolean).map((i) => machines(i)[0])[0];
  const feeds = (n, me) => {
    const all = makers(n); if (!all.some((m) => m !== me)) return []; if (all.length < 2) return all.map((m) => at(m, n)); // a closed loop also feeds itself
    if (!joined.has(n)) { const list = all.map((m) => [m, n]); joined.set(n, streams(merge(list), first(n) ? `They meet before ${first(n)}.` : 'They meet at the outlet.', circles(list))); }
    return joined.get(n);
  };
  // Everything that flows into a machine. A tank is a place where ways meet, like a
  // pipe. Other machines have an inlet for each thing they need.
  const intake = (e, list) => {
    const name = machines(named(e)[0] ?? { tags: [] })[0]; if (list.length < 2) return list.flatMap((n) => feeds(n, e));
    if (e.items[0].type === 'tank') { const ways = list.flatMap((n) => makers(n).map((m) => [m, n])); return streams(merge(ways), `They flow into ${name}.`, circles(ways)); }
    const ways = list.map((n) => { const keys = feeds(n, e); return { key: keys.length > 1 ? service({ ...describe(lineAt(n), makers(n).flatMap((m) => tagsOf(m.items))), groups: [], upstream: keys }) : keys[0], names: makers(n).map(nameOf).filter(Boolean), from: makers(n).map(nameOf).filter(Boolean).join('/'), ways: makers(n).map((m) => [m, n]) }; }).filter((x) => x.key);
    return streams(ways, `They flow into ${name}.`, circles(list.flatMap((n) => makers(n).map((m) => [m, n]))));
  };
  const returns = (c, to) => c === to || (single(c) && c.out.length === 1 && takers(c.out[0]).every((x) => x === to));
  for (const e of els) {
    const circle = (n) => e.items[0].type === 'tank' && !kept.has(n) && !(!e.goal && e.out.length && e.out.every((o) => takers(o).every((m) => m.goal || (single(m) && e.in.includes(m.out[0]))))) && makers(n).every((m) => single(m) && e.out.includes(m.in[0])), needed = e.in.some((n) => !circle(n)) ? e.in.filter((n) => !circle(n)) : e.in; // a tank that is only stirred by a pump can do without it. If all it gives comes back, the circle is the plant itself
    for (const k of [...intake(e, needed.filter((n) => !kept.has(n))), ...needed.filter((n) => kept.has(n)).flatMap((n) => feeds(n, e))]) { add((S[e.key].upstream ??= []), k); if (!single(e)) for (const t of tagsOf(e.items)) if (by[t]) add((stops[t] ??= []), k); }
    for (const n of e.out) {
      const from = origin(e), next = takers(n).filter((c) => c !== e && !(from && returns(c, from))); // what only runs back into the same machine is no way out
      if (next.length && !opens(n) && !takers(n).includes(e)) S[at(e, n)].into = uniq(next.map((c) => c.key));
      if (e.out.length > 1 && !buffer(e)) for (const t of tagsOf(e.items)) add((stops[t] ??= []), at(e, n)); // nowhere to go with it
    }
  }
  for (const [e, n] of after) for (const c of takers(n)) add((S[c.key].upstream ??= []), els.find((x) => x.goal).key);
  // A tank with several outlets keeps going while one of them is open. A separator does not.
  function buffer(e) { return e.items[0].type === 'tank' && !ports.some((p) => e.items[0].tags.includes(p.tag) && p.out && GAS.test(p.port)); }

  // Cooling, heating: the machine slows down with it.
  const behind = (k, seen = new Set()) => { if (!seen.has(k)) { seen.add(k); for (const u of S[k].upstream || []) behind(u, seen); for (const q of S[k].groups) for (const t in q.m) for (const n of S[t] ? [t] : needs[t] || []) behind(n, seen); } return seen; };
  for (const e of els) for (const i of e.items) if (i.aux) for (const t of i.tags) {
    const loop = home(t).some((k) => behind(e.key).has(k)); // it lives off its own product: only a full stop counts
    const list = ((loop ? stops : needs)[t] ??= []); if (!list.includes(e.key)) list.unshift(e.key);
  }
  // Valves that belong to one of several twins.
  for (const v of listed) {
    const users = Object.keys(own).filter((t) => own[t].includes(v)); if (!users.length && !around.has(v.tag) && !between.has(v.tag)) continue;
    const line = g.lines.find((l) => l.id === v.line), k = service({ ...describe([line], [v.tag]), groups: [group({ valve: v })], ...(between.has(v.tag) ? { side: true, between: true } : {}) });
    if (around.has(v.tag) || between.has(v.tag)) questions.pop();
    if (around.has(v.tag)) { const { n, way } = round[v.tag]; for (const q of S[k].groups) if (way === false) delete q.bypass; else q.bypass = way; if (way !== true) for (const x of takers(n)) add((S[x.key].upstream ??= []), k); }
    for (const t of users) add((needs[t] ??= []), k);
  }

  // Every pipe gets the service whose failure turns it red.
  for (const l of g.lines) {
    const n = nets.start(l), last = nets.end(l), into = takers(last), from = makers(n), of = (list, tag) => list.find((e) => tagsOf(e.items).includes(tag));
    const a = of(from, l.from.tag), b = of(into, l.to.tag), one = into.length === 1 && single(into[0]) ? into[0] : null;
    const only = [...els, ...apart].find((e) => e.items.some((i) => !i.aux && i.tags?.includes(l.from.tag) && i.lines?.includes(l))) ?? [...els, ...apart].find((e) => tagsOf(e.items).includes(l.from.tag) && !(e.items.length === 1 && e.items[0].aux)), elsewhere = (e) => els.some((x) => x !== e && x.items.some((i) => !i.aux && i.tags?.includes(l.from.tag) && i.lines?.includes(l))), // the pipe of the other side, which has no way around it
      aside = apart.find((e) => (tagsOf(e.items).includes(l.from.tag) && !elsewhere(e)) || (e.items[0].bypass && tagsOf(e.items).includes(l.to.tag)));
    l.service = aside?.key ?? lineService[n] ?? lineService[last] ?? (b && single(b) ? b.key : one ? one.key : a ? at(a, n) : from[0] ? at(from[0], n) : makers(last)[0] ? at(makers(last)[0], last) : l.from.tag && only && !auxPort(l) ? only.key : takers(n)[0]?.key ?? '');
    l.main = !!l.service && (l.main ?? !S[l.service].side);
  }
  function auxPort(l) { const own = [...els, ...apart].flatMap((x) => x.items).filter((i) => !i.aux && i.lines && i.tags.includes(l.from.tag)); return own.length > 0 && !own.some((i) => i.lines.includes(l)); } // the side that only cools or heats

  const target = goalLine ? els.find((e) => e.items.some((i) => i.end))?.key ?? endOf(goalLine) : home(goal)[0];
  // The last valve in the pipe of an outlet belongs to it.
  function endOf(l) { const v = inRow.find((v) => v.line === l.id && nets.at[v.tag][1] === nets.end(l)); return (v && home(v.tag)[0]) || l.service; }
  let product = target ?? '', both = null;
  const keys = more.length && product ? [product, ...more.map((x) => (x.tag ? home(x.tag)[0] : endOf(x)))] : [];
  const same = keys.length ? more.filter((x, i) => !keys[i + 1] || keys.indexOf(keys[i + 1]) <= i || !separate([keys[0], keys[i + 1]])).map((x) => x.tag ?? x.id) : [];
  if (same.length && counts !== 'only') return { again: same };
  if (keys.length && (!same.length || outletSaid)) {
    const n = keys.length, called = outlets.map((t) => by[t]?.tag ?? g.lines.find((l) => l.id === t).to.label);
    questions.push({ kind: 'outlet', tags: outlets, ways: true, text: `What is lost without ${called[0]}?`, note: `${words(called.slice(1))} can be an output too.`, options: [{ value: 'one', label: `Nothing, ${n === 2 ? `${called[1]} takes it` : 'the others take it'}` }, { value: 'share', label: 'A part' }, { value: 'only', label: 'Everything' }], value: counts, assumed: !outletSaid });
    if (counts !== 'only') { product = service({ ...describe([], [goal]), groups: [{ name: called.join(' or '), m: Object.fromEntries(keys.map((k) => [k, counts === 'one' ? ALONE : 1 / n])) }] }); S[product].name = 'Flow to the outlets'; both = outlets; }
  }
  // Can one of these outlets stop without the others?
  function separate(keys) { const m = model({ ...g, services: S, needs, stops, product: keys[0] }); return [...g.equipment, ...listed].some((x) => { const { svc } = solve(m, new Set([x.tag])), runs = keys.filter((k) => svc[k] > 0.05).length; return runs && runs < keys.length; }); }
  delete g.recycles; for (const [k, list] of [['outlets', both], ['starts', starts]]) if (list?.length) g[k] = list; else delete g[k];
  // A prepared result has settled which streams count.
  if (prepared) for (const q of questions) if (q.kind === 'streams') { (g.answers ??= []).push({ kind: q.kind, tags: q.tags, roles: q.tags.map(() => 'must') }); q.assumed = false; } else if (q.kind === 'side') { for (const t of q.tags) by[t].needed = false; q.assumed = false; }
  Object.assign(g, { services: S, needs: { ...needs }, stops: { ...stops }, product, derived: true, ...(goal ? { goal } : {}) });
  return { graph: g, questions };
}

// Writes the answer to one of the questions into a copy of the graph. value is one
// of question.options. The question must come from derive() of this graph.
export function answer(graph, q, value) {
  const g = structuredClone(graph), n = q.tags.length, parts = q.tags.map((t) => g.equipment.find((x) => x.tag === t) || (g.valves || []).find((x) => x.tag === t)).filter(Boolean);
  const tell = (what) => { g.answers = [...(g.answers || []).filter((a) => a.kind !== q.kind || a.tags.slice().sort().join() !== q.tags.slice().sort().join()), { kind: q.kind, tags: [...q.tags], ...what }]; };
  if (q.kind === 'goal') { g.goal = value; g.goalBy = 'you'; }
  else if (q.kind === 'bypass') parts[0].bypass = value;
  else if (q.kind === 'side') for (const x of parts) x.needed = value;
  else if (q.kind === 'around') { // a pipe has no valve to write to, there the machine says how much gets past it
    const plain = 'part' in q, half = q.part;
    parts.forEach((x, i) => { if (plain || g.equipment.includes(x)) x.bypass = value === false ? false : plain && value === 'half' ? half : true; else if (value === true) x.capacity = Math.max(q.loads[i], ALONE); else if (value === 'half') x.capacity = q.usual[i] < 0.995 ? q.usual[i] : 0.5; });
  } else if (q.kind === 'alone') { // the marked answer keeps the numbers as they are
    const need = value === true ? 1 : value === false ? n : value, [how, one] = typeof value === 'string' ? [value.slice(0, value.indexOf(' ')), value.slice(value.indexOf(' ') + 1)] : [], others = q.tags.reduce((sum, t, i) => sum + (t === one ? 0 : q.parts[i]), 0);
    const loads = q.tags.map((t, i) => (value === q.value ? q.loads[i] : how === 'only' ? (t === one ? ALONE : q.usual[i] < 0.995 ? q.usual[i] : Math.min(q.parts[i], 0.9)) : how === 'not' ? (t === one ? q.parts[i] : q.parts[i] / others) : need < n ? ALONE / need : q.parts[i]));
    for (const x of parts) if (!q.ways) x.capacity = loads[q.tags.indexOf(x.tag)]; else if (x.capacity < 1) delete x.capacity;
    if (q.ways) tell({ loads });
  }
  else if (q.kind === 'outlet' && q.ways) { g.goal = q.tags[0]; g.goalBy = 'you'; tell({ value }); }
  else if (q.kind === 'outlet') {
    g.goal = q.tags[0]; g.goalBy = 'you';
    for (const x of parts) { if (value === 'only' && x.tag !== g.goal) x.output = false; else delete x.output; if (value === 'only') delete x.capacity; else x.capacity = value === 'one' ? ALONE : value === q.value ? q.loads[q.tags.indexOf(x.tag)] : q.parts[q.tags.indexOf(x.tag)]; }
  } else if (q.kind === 'streams') tell({ roles: q.tags.map((t) => (value.startsWith('only ') ? (value === `only ${t}` ? 'must' : 'extra') : value)) });
  return g;
}

// --- 5. The check ----------------------------------------------------------------
// Walks the drawing itself, without services: does anything still reach the goal
// when these parts are gone? Deliberately simple and separate from derive().
export function reaches(graph, down, circle = true) { // circle: does a flow that runs in a circle count?
  const g = { ...graph, recycles: recyclesOf(graph) };
  const nets = netsOf(g, (g.valves || []).filter((v) => down.has(v.tag) && !v.bypass)), real = { ...g, lines: g.lines.filter((l) => !l.standby) }, ports = portsOf(real, nets).filter((p) => !down.has(p.tag));
  const wanted = g.outlets || [g.goal];
  const goals = (twins(real, portsOf(real, netsOf(g, []))).filter((c) => c.some((e) => wanted.includes(e.tag)))).flat().map((e) => e.tag).filter((t) => !down.has(t));
  const goalLines = real.lines.filter((l) => wanted.includes(l.id)), seen = new Set();
  const sideOf = (p) => { const s = SIDES[g.equipment.find((e) => e.tag === p.tag)?.type], outs = new Set(ports.filter((q) => q.tag === p.tag && q.out).map((q) => q.net)); return s && outs.size > 1 ? s.findIndex((names) => names.includes(p.port)) : 0; };
  const back = (net, trail) => { // true: comes from a source, or runs in a circle
    if (trail.has(net)) return circle;
    if (seen.has(net)) return false;
    seen.add(net); trail = new Set(trail).add(net);
    if (real.lines.some((l) => !l.from.tag && !l.from.line && nets.start(l) === net)) return true;
    return ports.some((p) => { if (!p.out || p.net !== net) return false; const ins = ports.filter((q) => q.tag === p.tag && !q.out && sideOf(q) === sideOf(p)); return !real.lines.some((l) => l.to.tag === p.tag) || g.starts?.includes(p.tag) || ins.some((q) => back(q.net, trail)); });
  };
  return goalLines.length ? goalLines.some((l) => back(nets.end(l), new Set())) : ports.some((p) => goals.includes(p.tag) && !p.out && back(p.net, new Set()));
}

// Parts whose loss cuts the way to the goal although the model still delivers.
export function contradictions(g) {
  if (!g.goal || !g.services?.[g.product]) return [];
  const m = model(g), tags = [...g.equipment, ...(g.valves || [])].filter((x) => x.tag && !x.standby).map((x) => x.tag);
  if (!reaches(g, new Set())) return [];
  // A closed loop needs no source. But where the output is not part of a circle, a circle on the way does not feed it.
  const circle = !reaches(g, new Set(), false) || turns(g);
  return tags.filter((t) => !reaches(g, new Set([t]), circle) && solve(m, new Set([t])).out > 0.005);
}
// Does what leaves the goal come back to it?
function turns(graph) {
  const g = { ...graph, recycles: recyclesOf(graph) }, nets = netsOf(g, []), ports = portsOf(g, nets), wanted = g.outlets || [g.goal], seen = new Set(), todo = ports.filter((p) => p.out && wanted.includes(p.tag)).map((p) => p.net);
  while (todo.length) { const n = todo.pop(); if (seen.has(n)) continue; seen.add(n); for (const p of ports) if (!p.out && p.net === n) { if (wanted.includes(p.tag)) return true; todo.push(...ports.filter((q) => q.out && q.tag === p.tag).map((q) => q.net)); } }
  return false;
}
