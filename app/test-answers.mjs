// Random plants with tanks, valves, thin pipes and pipes across. Every question is
// answered in every way: the plant still runs, the answer is shown as given, deriving
// again changes nothing, nothing flows without a way, and confirming what was assumed
// leaves every number as it is. Used by test-dependencies.mjs.
import { derive, answer, contradictions, reaches } from './dependencies.js'; import { lint } from './adapter.js'; import { model } from './model.js'; import * as sim from '../src/engine/sim.js';
const KIND = { T: 'tank', P: 'pump', E: 'hx', F: 'filter', R: 'reactor' }, OUT = { tank: 'right', hx: 'ho', reactor: 'drain' }, IN = { tank: ['left', 'front'], hx: ['hi', 'ci'], reactor: ['feed', 'dose', 'air'] };
let seed = 1, done = 0; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); }, pick = (list) => list[rnd(list.length)];
export const answers = () => done;

// Machines in layers, each fed by one of the layer before.
export function randomPlant() {
  const tags = [], lines = [], valves = [], depth = 3 + rnd(3), layers = Array.from({ length: depth }, (_, i) => Array.from({ length: 1 + rnd(3) }, () => { const t = `${i && i < depth - 1 ? pick('TPPFER') : 'T'}${tags.length + 1}${rnd(4) ? '' : 'A'}`; tags.push(t); return t; }));
  const add = (from, to, dn = 100) => { lines.push({ id: `L${lines.length + 1}`, dn, from, to, path: [[from.line ? 10 + rnd(80) : 0, 0], [to.line ? 10 + rnd(80) : 100, 0]] }); if (!rnd(4)) valves.push({ tag: `V${lines.length}`, line: lines.at(-1).id, x: 20 + rnd(60), y: 0, kind: 'control' }); };
  const out = (tag) => ({ tag, port: OUT[KIND[tag[0]]] || 'out' }), into = (tag) => ({ tag, port: pick(IN[KIND[tag[0]]] || ['in']) });
  for (let i = 1; i < depth; i++) {
    for (const t of layers[i]) add(out(pick(layers[i - 1])), into(t), rnd(5) ? 100 : 50);
    for (const t of layers[i - 1]) if (!lines.some((l) => l.from.tag === t)) add(out(t), rnd(2) ? into(pick(layers[i])) : { line: pick(lines.filter((l) => layers[i].includes(l.to.tag))).id });
  }
  for (let k = rnd(3); k > 0; k--) { const a = pick(lines), b = pick(lines); if (a !== b) add({ line: a.id }, { line: b.id }, rnd(2) ? 100 : 50); }
  return { id: 'x', name: 'X', outputName: 'X', lines, valves, equipment: tags.map((t, i) => ({ tag: t, type: KIND[t[0]], name: rnd(2) ? 'Machine' : `Machine ${t}`, x: 100 + i * 60, y: 100 })), goal: layers.at(-1)[0] };
}
export function problems(start, count) {
  seed = start; const bad = [], out = (g, ...down) => sim.solve(model(g), new Set(down)).out, same = (a, b) => a.slice().sort().join() === b.slice().sort().join();
  for (let i = 0; i < count; i++) {
    const { graph: g, questions } = derive(randomPlant()), say = (text) => bad.push(`random plant ${start}/${i}: ${text}`);
    if (out(g) < 0.995) { if (reaches(g, new Set())) say(`runs at ${out(g)}`); continue; }
    const parts = [...g.equipment, ...g.valves].map((x) => x.tag), before = parts.map((t) => out(g, t));
    for (const q of questions) {
      const what = `${q.kind} ${q.tags}`; if (!q.options.some((o) => o.value === q.value)) say(`${what}: no answer is marked`);
      if (q.kind !== 'goal') for (const { value } of q.options) {
        done++; const { graph: a, questions: next } = derive(answer(g, q, value)), shown = next.find((x) => x.kind === q.kind && same(x.tags, q.tags));
        if (out(a) < 0.995) say(`${what}, ${value}: runs at ${out(a)}`);
        if (contradictions(a).length) say(`${what}, ${value}: flow without a way, ${contradictions(a)}`);
        if (JSON.stringify(derive(a).graph) !== JSON.stringify(a)) say(`${what}, ${value}: deriving twice changes the result`);
        for (const p of lint(a)) if (p.level === 'error') say(`${what}, ${value}: ${p.text}`);
        if (!shown || shown.value !== value || shown.assumed) say(`${what}, ${value}: shown as ${shown?.value}, assumed ${shown?.assumed}`);
        if (value === q.value) parts.forEach((t, k) => { const now = out(a, t); if (Math.abs(now - before[k]) > 0.002) say(`${what}: confirming ${value} changes ${t} from ${before[k]} to ${now}`); });
      }
    }
  }
  return bad;
}
