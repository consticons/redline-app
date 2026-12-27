// What the app asks about failures, answered by src/failures. The app and the 3D
// plant know a part by its tag and a pipe by its line number, the calculation
// works with the ids of the plant format. This file goes from one to the other.
//
// A standby machine (Redline's proposal, or one that was accepted) only runs when a
// partner is down. So it is left out of the calculation, and a healthy one makes
// its partner count as running again, because it is just as strong.
import { fromGraph } from '../src/model/bridge.js';
import { addGroup } from '../src/model/plant.js';
import { prepare, POWER, AIR } from '../src/failures/index.js';
import { names, assumptions } from '../src/failures/text.js';
import { TYPES } from '../src/scene/types.js';
import { low } from '../src/names.js';
import { solve as carried } from '../src/engine/sim.js';
import { model } from './model.js';

const SHARED = 1.2; // what machines that are all needed carry together, see dependencies.js
const made = new WeakMap(); // a graph is never changed in place, a correction makes a new one

export function calculation(graph) {
  let c = made.get(graph); if (!c) made.set(graph, (c = build(graph)));
  return c;
}

// The red parts of the picture after a second change, made to say what the
// calculation says now: one more failure, or one less, can also leave more or
// less for a branch elsewhere. Whatever turns red here is red from the start.
export function asNow(cascade, sol, plant) {
  const pipes = { ...cascade.pipes }, eq = { ...cascade.eq };
  for (const q of plant.pipes) if (sol.fixed || !q.fix) { if (sol.pipe[q.id] >= 0.05) delete pipes[q.id]; else if (sol.pipe[q.id] < 0.05) pipes[q.id] ??= { s: 0, t: -q.len / 9 }; } // 9: the speed of the red, see failure.js
  for (const e of plant.eq) if (sol.fixed || !e.fix) { if (sol.down.has(e.tag)) continue; if (sol.eq[e.tag] >= 0.05) delete eq[e.tag]; else if (sol.eq[e.tag] < 0.05) eq[e.tag] ??= -0.5; }
  return { ...cascade, pipes, eq };
}

// Standby machines and whom they stand in for. proposed: not accepted yet.
function sparesOf(graph) {
  const spares = new Map(), eq = new Set(graph.equipment.map((e) => e.tag));
  for (const s of Object.values(graph.services ?? {})) for (const q of s.groups ?? []) for (const [list, proposed] of [[Object.keys(q.fix ?? {}), true], [q.spare ?? [], false]]) for (const tag of list) {
    const like = graph.equipment.find((e) => e.tag === tag)?.type;
    const partners = Object.keys(q.m).filter((t) => eq.has(t) && !list.includes(t) && !q.fix?.[t] && !q.spare?.includes(t) && graph.equipment.find((e) => e.tag === t).type === like);
    if (!partners.length || !eq.has(tag)) continue;
    const spare = spares.get(tag) ?? spares.set(tag, { proposed, partners: new Set() }).get(tag);
    for (const p of partners) spare.partners.add(p);
  }
  return spares;
}
function without(graph, spares) {
  if (!spares.size) return graph;
  return { ...graph, equipment: graph.equipment.filter((e) => !spares.has(e.tag)), lines: graph.lines.filter((l) => !spares.has(l.from.tag) && !spares.has(l.to.tag)) };
}

// Machines of one kind side by side of which not all are needed, as the graph has
// it from the drawing or from a decision. What is all needed is left to the
// calculation, which shares it out by the pipe sizes, unless it would take two
// machines named A and B for one and its spare.
const stem = (it) => /^(.*\d)[\s.-]?[A-H]$/i.exec(it.tag ?? '')?.[1];
function addGroups(plant, graph, item, spares) {
  const S = graph.services ?? {}, seen = new Set(), byId = new Map(plant.items.map((it) => [it.id, it]));
  // A branch with several machines in a row is a service itself. Its first machine stands for it.
  const first = (k, depth = 0) => item.get(k)?.id ?? (depth < 5 ? Object.keys(S[k]?.groups?.[0]?.m ?? {}).map((x) => first(x, depth + 1)).find(Boolean) : undefined);
  // Several places the product can arrive at: all of them count, or only so many of them are needed.
  const out = (tags, needed) => {
    const items = tags.map((t) => item.get(t)?.id).filter(Boolean); if (items.length < 2) return;
    plant.purpose.at = items; if (needed < items.length) plant.purpose.needed = needed; else delete plant.purpose.needed;
  };
  if (graph.outlets) { // at different places, see dependencies.js
    const tags = graph.outlets.map((t) => (item.has(t) ? t : graph.lines.find((l) => l.id === t)?.to.tag)), answer = graph.answers?.find((a) => a.kind === 'outlet');
    out(tags, answer?.value === 'one' ? 1 : tags.length);
  }
  for (const s of Object.values(S)) for (const q of s.groups ?? []) {
    if (s.name === 'Flow to the outlets') continue;
    const run = Object.keys(q.m).filter((k) => !spares.has(k)), items = [...new Set(run.map((k) => first(k)).filter(Boolean))], key = items.slice().sort().join();
    if (items.length < 2 || seen.has(key) || new Set(items.map((id) => byId.get(id).type)).size > 1) continue;
    const caps = run.map((k) => q.m[k]).sort((a, b) => a - b); let needed = caps.length, sum = 0;
    if (!caps.every((x) => x <= SHARED / caps.length + 1e-6)) for (let i = 0; i < caps.length; i++) if ((sum += caps[i]) >= 0.999) { needed = i + 1; break; }
    needed = Math.max(1, Math.min(needed, items.length));
    if (run.includes(graph.goal) && !graph.outlets) { // machines side by side where the product arrives
      const tags = run.filter((k) => item.has(k) && graph.equipment.find((e) => e.tag === k)?.output !== false);
      out(tags, Math.min(needed, tags.length));
    }
    const named = new Set(items.map((id) => stem(byId.get(id))));
    if (needed === items.length && !(named.size === 1 && !named.has(undefined))) continue;
    seen.add(key);
    addGroup(plant, { items, needed, origin: { needed: { by: 'rule' } } });
  }
}

function build(graph) {
  const spares = sparesOf(graph), plant = fromGraph(without(graph, spares)), item = new Map(), known = new Map(), told = new Map();
  for (const it of plant.items) if (it.tag && (it.kind === 'equipment' || it.kind === 'valve') && !item.has(it.tag)) item.set(it.tag, it);
  addGroups(plant, graph, item, spares);
  const number = new Map(plant.lines.map((l) => [l.id, l.number])), pipe = new Map(plant.pipes.map((p) => [p.id, p])), tags = new Map([...item].map(([tag, it]) => [it.id, tag])), label = names(plant);
  // What was said in the editor about flows that meet, see dependencies.js.
  const streams = (graph.answers ?? []).filter((a) => a.kind === 'streams' && a.roles).map((a) => ({ items: a.tags.map((t) => item.get(t)?.id), roles: a.roles }));
  let engine_; const engine = () => (engine_ ??= prepare(plant, { streams }));
  // The calculation measures against the plant as it usually runs. A machine that is too weak for its task,
  // by the capacity it is given, limits that usual output already.
  const whole = graph.services && graph.product ? carried(model(graph)).out : 1;
  const causes = (down) => [...down].map((tag) => item.get(tag)).filter(Boolean).map((it) => ({ on: it.id, mode: it.kind === 'valve' ? 'closed' : 'stops' }));
  // Which partner a standby takes over from depends on the order, so it is part of the key then.
  const key = (down, fixed) => `${+fixed} ${JSON.stringify(spares.size ? [...down] : [...down].sort())}`;

  // Which failed machines a standby takes over from: the one that failed first.
  function standIns(down, fixed) {
    const left = new Set(down), by = new Map();
    for (const [tag, s] of spares) {
      if (s.proposed && !fixed) continue;
      if (down.has(tag)) { left.delete(tag); continue; }
      const partner = [...left].find((t) => s.partners.has(t));
      if (partner) { left.delete(partner); by.set(tag, partner); }
    }
    return { left, by };
  }

  // What is left, 0 to 1: of the output, of every machine and valve, and of every line.
  function solve(down = new Set(), fixed = false) {
    const k = key(down, fixed); if (known.has(k)) return known.get(k);
    const { left: out, by } = standIns(down, fixed), E = engine(), { output, left } = E.quick(causes(out)), eq = {}, lines = {};
    for (const [tag, it] of item) eq[tag] = down.has(tag) ? 0 : it.kind === 'valve' ? 1 : Math.min(1, left.get(E.net.rep(it.id)) ?? left.get(it.id) ?? 1);
    // A line is cut into pipes at valves and branches. It only counts as dry when all of it is.
    for (const p of plant.pipes) if (p.line && left.has(p.id)) { const n = number.get(p.line); lines[n] = Math.max(lines[n] ?? 0, Math.min(1, left.get(p.id))); }
    // A standby runs like the machine it stands in for, and the same goes for its own pipes.
    // An idle one gets what a partner that has not failed gets: nothing, if their supply is gone.
    const like = {};
    for (const [tag, s] of spares) {
      const partner = by.get(tag) ?? [...s.partners].filter((t) => !down.has(t) && item.has(t)).sort((a, b) => eq[b] - eq[a])[0] ?? [...s.partners].find((t) => item.has(t));
      like[tag] = partner;
      const gets = partner ? Math.min(1, left.get(E.net.rep(item.get(partner).id)) ?? 1) : 1;
      eq[tag] = down.has(tag) || (s.proposed && !fixed) ? (down.has(tag) ? 0 : 1) : gets;
      for (const l of graph.lines) if (l.from.tag === tag || l.to.tag === tag) { const base = l.id.endsWith(`-${tag}`) ? l.id.slice(0, -tag.length - 1) : null; lines[l.id] = down.has(tag) ? 0 : base in lines ? (by.has(tag) || !down.has(partner) ? lines[base] : 1) : eq[tag] < 0.05 ? 0 : 1; }
    }
    const sol = { out: Math.min(output, whole), eq, pipe: lines, svc: {}, fixed, down: new Set(down), counted: out, like };
    known.set(k, sol); return sol;
  }
  // The same with the reasons, what the result rests on and what would help by hand.
  function explain(down, fixed = false) {
    const { left } = standIns(down, fixed), k = key(left, false); if (!told.has(k)) told.set(k, engine().fail(causes(left)));
    return told.get(k);
  }

  const fluid = (id) => { const p = pipe.get(id); return p && (p.props?.fluid ?? plant.lines.find((l) => l.id === p.line)?.props?.fluid); };
  const names_ = [...item.keys()];
  // Why a part stands still in a solution, in a few words.
  function reason(sol, tag, name = (t) => item.get(t)?.name ?? t) {
    if (sol.down.has(tag)) return 'Failed';
    if (spares.has(tag) && sol.like[tag]) tag = sol.like[tag]; // an idle standby stands still for the same reason
    const waits = (part) => { const said = name(part), twice = names_.filter((t) => name(t) === said).length > 1; return `Waits for ${twice ? part : low(said)}`; }; // only the tag tells two machines of one name apart
    const { why } = explain(sol.down, sol.fixed), it = item.get(tag), w = it && why[it.id], cause = [...sol.counted][0] ?? [...sol.down][0];
    if (!w) return cause && cause !== tag ? waits(cause) : 'Stopped';
    if (w.kind === 'room') return w.slow ? 'Fills up over time' : 'Nothing takes its flow';
    if (w.slow) return 'Runs empty over time';
    if (w.kind === 'power') return 'No power';
    if (w.kind === 'air') return 'No instrument air';
    if (w.kind === 'drive') return 'Its drive stopped';
    if (w.kind === 'supply' && fluid(w.from)) return `No ${low(fluid(w.from))}`;
    let at = w.from; for (let k = 0; why[at] && k < 500; k++) at = why[at].from;
    if (at === POWER) return 'No power';
    if (at === AIR) return 'No instrument air';
    const part = tags.get(at) ?? cause;
    return part && part !== tag ? waits(part) : 'Stopped';
  }

  // Every part that can fail by itself. First those that cost the most and fail the
  // most often, by the typical years between failures of their type.
  const years = new Map(graph.equipment.map((e) => [e.tag, e.mtbf ?? TYPES[e.type]?.mtbf ?? 0]));
  const score = (r) => (1 - Math.exp(-1 / (years.get(r.tag) ?? 8))) * r.lost;
  const ranked = [];
  function rank(fixed = false) {
    return (ranked[+fixed] ??= (() => {
      const E = engine(), rows = E.rank().filter((r) => tags.has(r.on)).map((r) => ({ tag: tags.get(r.on), lost: r.lost })), listed = new Set(rows.map((r) => r.tag));
      for (const e of graph.equipment) if (item.has(e.tag) && !listed.has(e.tag) && E.net.nodesOf(item.get(e.tag).id).every((n) => n.idle)) rows.push({ tag: e.tag, lost: 0 }); // nothing flows through it
      for (const [tag, s] of spares) if (fixed || !s.proposed) rows.push({ tag, lost: 0 });
      for (const r of rows) if ([...spares].some(([, s]) => s.partners.has(r.tag) && (fixed || !s.proposed))) r.lost = Math.round((1 - solve(new Set([r.tag]), fixed).out) * 1000) / 1000;
      return rows.filter((r) => years.get(r.tag) !== 0).sort((a, b) => score(b) - score(a) || b.lost - a.lost || a.tag.localeCompare(b.tag, undefined, { numeric: true }));
    })());
  }

  return {
    solve, explain, reason, rank,
    // Does anything flow through this part while the plant runs?
    flows: (tag) => spares.has(tag) || (!!item.get(tag) && engine().net.nodesOf(item.get(tag).id).some((n) => !n.idle)),
    // What a result rests on and what would change it, in sentences.
    assumed: (result) => assumptions(plant, result.assumed, label),
    name: (id) => label.get(id),
  };
}
