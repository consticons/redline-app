// A failure in short sentences, written by code from the result of `fail`. Nothing
// here is guessed: every sentence says one thing the calculation found.
import { CATALOG } from '../model/catalog.js';

// What to call an item: its tag, its name, or its type with a number.
export function names(plant) {
  const all = new Map(), used = new Set(), count = new Map();
  for (const it of plant.items) {
    if (it.kind === 'junction') continue;
    let name = it.tag || (it.kind === 'connector' ? it.label || it.name : it.name);
    if (!name || used.has(name)) { const type = name || (CATALOG[it.type]?.label ?? it.type); let n = count.get(type) ?? 0; do name = `${type} ${++n}`; while (used.has(name)); count.set(type, n); }
    used.add(name); all.set(it.id, name);
  }
  all.set('power', 'Power'); all.set('instrument-air', 'Instrument air');
  return all;
}
const percent = (v) => `${Math.round(v * 100)} %`;
export const headline = (output) => (output > 0.995 ? 'The output is not affected.' : output < 0.005 ? 'The plant stops.' : `The plant loses ${percent(1 - output)} of its output.`);

// Each sentence belongs to an item, in the order the failure reaches them.
export function describe(plant, result) {
  const name = names(plant), lines = [];
  // The next part with a name on the way back, as long as the reason stays the same.
  const source = (id, kind) => { let at = id; for (let k = 0; !name.has(at) && result.why[at] && k < 500; k++) { if (result.why[at].kind !== kind) return null; at = result.why[at].from; } return name.get(at)?.replace(/^from /i, ''); };
  const ids = Object.keys(result.why).filter((id) => name.has(id)).sort((a, b) => result.order[a] - result.order[b]);
  for (const id of ids) {
    const why = result.why[id], who = name.get(id), from = source(why.from, why.kind), stops = result.states[id] === 'stopped', it = plant.items.find((x) => x.id === id);
    let text;
    if (why.kind === 'power') text = `${who} has no power.`;
    else if (why.kind === 'air') text = `${who} has no instrument air.`;
    else if (why.kind === 'drive') text = `The drive of ${who} stopped.`;
    else if (why.kind === 'side') text = `${who} has lost its other side${from && from !== who ? ` from ${from}` : ''}.`;
    else if (why.kind === 'supply' && result.why[why.from]?.kind === 'supply' && result.why[result.why[why.from].from]?.kind === 'side') text = `${who} gets nothing usable${from ? ` from ${from}` : ''}, which has lost its other side.`;
    else if (why.kind === 'supply') text = stops ? `${who} gets nothing${from ? ` from ${from}` : ''}.` : `${who} gets less${from ? ` from ${from}` : ''}.`;
    else text = stops ? `${who} has to stop because ${from ?? 'what follows'} cannot take it.` : `${who} has to slow down because ${from ?? 'what follows'} cannot take it all.`;
    if (why.slow && why.hours !== undefined) text += ` It runs ${why.kind === 'supply' ? 'empty' : 'full'} after about ${why.hours} h.`;
    else if (why.slow) text += why.kind === 'supply' ? ' First it runs empty.' : ' First it fills up.';
    if (it && it.kind !== 'connector') lines.push({ on: id, text });
  }
  const failed = Object.keys(result.states).filter((id) => result.states[id] === 'failed' && name.has(id)).map((id) => name.get(id));
  return { headline: headline(result.output), failed, lines, byHand: (result.byHand ?? []).map((b) => ({ on: b.on, text: `Opening ${name.get(b.on) ?? 'a valve'} by hand would bring the output back to ${percent(b.output)}.` })), assumed: assumptions(plant, result.assumed, name) };
}

const WORDS = {
  'purpose.at': (a, n) => `the output arrives at ${[a.value].flat().map((id) => n(id)).join(', ')}`,
  needed: (a, n, beside) => {
    const all = beside(a.on).map(n), list = all.length > 3 ? `${all[0]} and the ${all.length - 1} machines beside it` : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
    return a.value >= all.length ? `${all.length === 2 ? 'both' : 'all'} of ${list} are needed` : `${a.value} of ${list} ${a.value === 1 ? 'is' : 'are'} needed`;
  },
  normal: (a, n) => `${n(a.on)} is ${a.value} while the plant runs`,
  fail: (a, n) => `${n(a.on)} goes ${a.value === 'hold' ? 'nowhere and holds its position' : a.value} without air or power`,
  actuator: (a, n) => `${n(a.on)} is moved by air`,
  operation: () => 'the plant runs in batches',
  left: (a, n) => `half of the flow still passes the blocked ${n(a.on)}`,
  lost: (a, n) => `about ${percent(a.value)} of the flow gets out through ${n(a.on)}`,
  level: (a, n) => `${n(a.on)} is half full`,
  share: (a, n) => `how the flow is divided at ${n(a.on)} follows the pipe sizes`,
  ports: (a, n) => `the sides of ${n(a.on)} are paired by line and size`,
};
const stem = (it) => /^(.*\d)[\s.-]?[A-H]$/i.exec(it.tag ?? '')?.[1];
function twins(plant, id) {
  const one = plant.items.find((it) => it.id === id), like = one && stem(one);
  return plant.items.filter((it) => it === one || (like && it.type === one.type && stem(it) === like)).map((it) => it.id);
}
export function assumptions(plant, assumed, name = names(plant)) {
  const n = (id) => name.get(id) ?? 'a branch', seen = new Set(), out = [];
  // The machines of a group. Two named A and B make one without being written down, under the first one's id.
  const beside = (id) => plant.groups.find((g) => g.id === id)?.items ?? twins(plant, id);
  for (const a of assumed) { const words = WORDS[a.field]?.(a, n, beside); if (!words || seen.has(words)) continue; seen.add(words);
    out.push({ on: a.on, field: a.field, text: `Assumed: ${words}.`, ...(a.otherwise ? { otherwise: `Otherwise ${headline(a.otherwise.output).replace(/^The/, 'the')}` } : {}) }); }
  return out;
}
