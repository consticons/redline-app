// What Redline decided itself, because the drawing does not say it or was hard to
// read. Nobody has to answer anything, the plant is built with these decisions.
// This file lists them, says which of them change the result, and turns a "no" into
// a new graph. It is the only part of the screens that knows how doubts are stored.
//
// A decision: { key, about, text, note, options, edit, impact }
//   about    tags of the parts it is about, the first one can be shown
//   options  [{ label, chosen, change(on) → { graph, uncertain } }], one of them is chosen.
//            Taking it confirms it: the result stays the same, only the question is gone.
//            on: the graph to confirm it in, if that is not the one the list was made from
//   usual    true if a drawing would normally show it, so it is hardly a doubt
//   edit     { tag, label }: what is wrong can only be put right on the drawing
//   impact   how many points of output it moves at most, if it is wrong. 0 if it makes
//            no difference, null if that is not known before somebody corrects it
import * as edit from './edit.js';
import { derive, answer } from './dependencies.js';
import { calculation } from './outage.js';

const PURPOSE = /what the plant is for/, SMALL = 0.05; // below this the result is the same for people

export function decisionsOf(input, uncertain = [], { example = false } = {}) {
  let graph, questions; try { ({ graph, questions } = derive(input)); } catch (e) { console.warn(e); return []; } // the plant itself says what is wrong
  const out = [], goal = goalOf(graph, uncertain, example); if (goal) out.push(goal);
  // The failure calculation reads the drawing itself where it comes to ways around a machine, small side
  // vessels and flows that meet. It says what it assumes there beside the failure, so these are not asked here.
  for (const q of questions) if (q.assumed && !['goal', 'around', 'side', 'bypass', 'streams'].includes(q.kind)) out.push({
    key: `${q.kind} ${q.tags}`, about: q.tags, text: q.text, note: q.note, edit: null,
    options: q.options.map((o) => ({ label: o.label, chosen: o.value === q.value, change: (on = graph) => settled(graph, { graph: answer(on, q, o.value), uncertain }, o.value === q.value) })),
  });
  for (const p of edit.check(graph, uncertain)) {
    if (p.level === 'error' || p.at?.kind === 'goal' || (goal && PURPOSE.test(p.text))) continue;
    out.push(pointOf(p, graph, uncertain));
  }
  return out;
}

// Works the dependencies out again. What was assumed for a group of machines does not hold for another group.
function settled(before, next, same) {
  if (same) return next;
  let g = derive(next.graph).graph; if (edit.resetShares(before, g).length) g = derive(g).graph; return { ...next, graph: g };
}

// Several places where the product could arrive.
function goalOf(graph, uncertain, example) {
  if (example || graph.goalBy === 'you') return null;
  let ends = []; try { const { goal, ...rest } = graph; ends = derive({ ...rest, product: '' }).questions.find((q) => q.kind === 'goal')?.tags ?? []; } catch { return null; }
  if (!ends.includes(graph.goal)) ends = [graph.goal, ...ends].filter(Boolean); if (ends.length < 2) return null;
  return {
    key: 'goal', about: [graph.goal].filter(Boolean), text: 'Where does the product arrive?', note: 'What does not arrive there counts as lost output.', edit: null,
    options: ends.map((tag) => ({ label: placeName(graph, tag), chosen: tag === graph.goal, change: (on = graph) => settled(graph, { graph: { ...structuredClone(on), goal: tag, goalBy: 'you' }, uncertain: uncertain.filter((u) => !PURPOSE.test(u.text)) }, tag === graph.goal) })),
  };
}
function placeName(g, tag) {
  const e = g.equipment.find((x) => x.tag === tag); if (e) return e.name && e.name !== tag ? `${tag}, ${e.name}` : tag;
  const l = g.lines.find((x) => x.id === tag), label = l?.to.label; return label && label !== 'Open end' ? label : `End of ${tag}`;
}

// A point of the editor's own list. What it can put right with one click is done here, too.
const CHANGES = {
  turn: (g, x) => edit.turnAround(g, x),
  swap: (g, x) => edit.swapStreams(g, x),
  control: (g, x) => { x.kind = 'control'; if (x.name === 'Valve') x.name = 'Control valve'; },
  delete: (g, x) => edit.removeLine(g, x),
};
const LISTS = { machine: 'equipment', line: 'lines', valve: 'valves' };
function pointOf(p, graph, uncertain) {
  const { ok, fix } = edit.answers(p, graph), how = CHANGES[fix?.do], options = [];
  if (ok) options.push({ label: ok, chosen: true, change: (on = graph) => { const g = structuredClone(on), left = edit.accept(g, p, uncertain); return { graph: g, uncertain: left }; } });
  if (how) options.push({ label: fix.label, chosen: false, change: () => {
    const g = structuredClone(graph); how(g, g[LISTS[p.at.kind]][p.at.i]); edit.keepGoal(graph, g);
    return settled(graph, { graph: g, uncertain: edit.doubtsLeft(graph, g, uncertain.filter((u) => u.where !== p.where || u.text !== p.text)) });
  } });
  return { key: `${p.where} ${p.text}`, about: p.at?.i === undefined ? [] : [p.where], text: p.text, note: '', options, edit: how ? null : { tag: p.at?.i === undefined ? '' : p.where, label: fix?.label ?? 'Open the drawing' } };
}

// What the plant would do if a decision was the other way round. Worked out once
// for each option, about 10 ms on a plant with 15 machines.
const other = (o) => (o.other ??= (() => { try { return { graph: o.change().graph }; } catch { return {}; } })()).graph;
const losses = (g) => Object.fromEntries(calculation(g).rank().map((r) => [r.tag, r.lost]));
const output = (g, down) => calculation(g).solve(down).out;

// Fills in impact. A decision with a large one stands on top.
export function weigh(d, graph) {
  const others = d.options.filter((o) => !o.chosen); if (!others.length) return (d.impact = null);
  const had = losses(graph), whole = output(graph); let most = 0;
  for (const o of others) { const g = other(o); if (!g) continue; const l = losses(g); most = Math.max(most, Math.abs(output(g) - whole), ...Object.keys(had).filter((t) => t in l).map((t) => Math.abs(had[t] - l[t]))); }
  return (d.impact = most < SMALL ? 0 : most);
}

// The decision that this result hangs on most, with the option that would change it
// and the output it would give. null if the result stays the same whatever is chosen.
export function hangsOn(list, down, out) {
  let best = null;
  for (const d of list) if (d.impact) for (const o of d.options) { const g = !o.chosen && other(o); if (!g) continue; const would = output(g, down); if (Math.abs(would - out) >= SMALL && Math.abs(would - out) > Math.abs((best?.would ?? out) - out)) best = { decision: d, option: o, would }; }
  return best;
}
