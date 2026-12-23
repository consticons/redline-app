// Files that people bring along: JSON, SVG and PDF become a drawing graph.
import fs from 'fs';
import { toJson, fromJson } from './files/json.js';
import { derive } from './dependencies.js';
import { check, prepare } from './edit.js';
import { layout, lint } from './adapter.js';
import { model } from './model.js';
import { rank, solve } from '../src/engine/sim.js';

let bad = 0;
const say = (ok, text) => { if (!ok) { bad++; console.log('  !', text); } }, same = (a, b, text) => say(JSON.stringify(a) === JSON.stringify(b), `${text}: ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`);
const refuses = (fn, part, text) => { try { fn(); say(false, `${text} was accepted`); } catch (e) { say(e.name === 'FileError' && e.message.includes(part), `${text}: "${e.message}"`); } };
const read = (f) => fs.readFileSync(f, 'utf8'), clone = structuredClone;
const ranks = (g) => rank(model(derive(g).graph)).map((r) => [r.tag, Math.round(r.lost * 1000)]);
const errors = (g) => lint(derive(g).graph).filter((p) => p.level === 'error').map((p) => `${p.where}: ${p.text}`);

console.log('JSON');
for (const id of fs.readdirSync('fixtures')) {
  const g = JSON.parse(read(`fixtures/${id}/graph.json`)), { graph, uncertain } = fromJson(JSON.stringify(g));
  same(uncertain, [], `${id} uncertain`); same(ranks(graph), ranks({ ...g, equipment: g.equipment.filter((e) => !e.standby), lines: g.lines.filter((l) => !l.standby), valves: g.valves.filter((v) => !v.standby) }), `${id} ranking`);
  for (const l of graph.lines) same(l.path, g.lines.find((x) => x.id === l.id).path, `${id} path of ${l.id}`);
  const done = derive(graph).graph, again = fromJson(toJson(done)); // saved and opened again
  same(again.uncertain, [], `${id} saved, uncertain`); same(ranks(again.graph), ranks(graph), `${id} saved, ranking`); same(again.graph.lines.map((l) => [l.from, l.to, l.path]), graph.lines.map((l) => [l.from, l.to, l.path]), `${id} saved, lines`);
  say(again.graph.id !== graph.id && graph.id !== g.id, `${id} keeps its id`);
}
{
  const { graph, uncertain } = fromJson(read('tests/plans/well.json')), g = derive(prepare(graph)).graph;
  same(errors(graph), [], 'well'); same(uncertain, [{ where: 'UV-13', text: 'The machine type "uv lamp" is not known here.' }, { where: 'W-6', text: 'No pipe size was found. DN 80 is assumed.' }], 'well, uncertain');
  same(graph.lines.at(-1).to, { label: 'To the village' }, 'well, open end'); same([graph.valves[1].x, graph.valves[1].y], [1400, 700], 'well, valve on its line');
  for (const t of ['F-12', 'UV-13', 'T-10']) say(solve(model(g), new Set([t])).out === 0, `well runs without ${t}`);
  say(solve(model(g), new Set(['P-11A'])).out > 0.99, 'well: the second pump does not take over');
  say(!check(g, uncertain).some((p) => p.level === 'error'), 'well: the editor finds errors'); say(layout(g, { gaps: [2.3] }).raw.eq.length === 6, 'well: no plant');
}
refuses(() => fromJson('{"equipment": ['), 'damaged', 'half a file'); refuses(() => fromJson('[1,2]'), 'no plant', 'a list'); refuses(() => fromJson('null'), 'no plant', 'null');
refuses(() => fromJson('{"equipment":[]}'), 'No machines', 'an empty plant'); refuses(() => fromJson('{"equipment":[{"tag":"P-1","type":"pump"}]}'), 'P-1 has no position', 'a machine without a place');
refuses(() => fromJson('{"equipment":[1]}'), 'not a list', 'numbers as machines');
refuses(() => fromJson(JSON.stringify({ equipment: Array.from({ length: 200 }, (_, i) => ({ tag: `P-${i}`, type: 'pump', x: 1, y: 1 })) })), '127', 'too many parts');
{ // names that could do harm, double tags, lines in a circle
  const pump = (tag, x) => ({ tag, type: 'pump', name: '<img src=x onerror=alert(1)>', x, y: 300 }), { graph, uncertain } = fromJson(JSON.stringify({ equipment: [pump('P-1', 200), pump('P-1', 500), pump('constructor', 800), pump('P.4', 1100), { ...pump('T-9', 1400), type: 'tank', options: { n: 1e9, R: 1e9, evil: 1 } }],
    lines: [{ id: 'A', from: { line: 'B' }, to: { line: 'C' } }, { id: 'B', from: { line: 'C' }, to: { tag: 'P-1' } }, { id: 'C', from: { line: 'A' }, to: { tag: 'P.4', port: 'nose' } }, { id: 'D', from: 'P-1', to: 'P.4', path: [[1, 'x'], null, [NaN, 2]] }], valves: [{ line: 'nowhere', x: 700, y: 300, tag: 'P-1' }, {}] }));
  same(graph.equipment.map((e) => e.tag), ['P-1', 'P-1 (2)', 'M-3', 'P-4', 'T-9'], 'names'); same(graph.equipment[4].options, { n: 12, R: 4 }, 'sizes'); same(errors(graph), [], 'odd names'); say(uncertain.length >= 6, 'odd names are reported');
}
{ // damaged files: a clear message or a graph without errors, nothing else
  let s = 7, refused = 0; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647), pick = (a) => a[Math.floor(rnd() * a.length)], junk = [null, 0, -1, 1e12, '', 'x', 'P-701', [], {}, true, [[1, 2]], { tag: 'E-701' }, { line: 'W-702' }];
  const paths = (x, at = []) => (x && typeof x === 'object' ? Object.keys(x).flatMap((k) => [[...at, k], ...paths(x[k], [...at, k])]) : []);
  for (let i = 0; i < 1500; i++) {
    const g = JSON.parse(read(`fixtures/${pick(['skid', 'pharma'])}/graph.json`));
    for (let k = 0; k <= i % 4; k++) { const p = pick(paths(g)), last = p.at(-1), o = p.slice(0, -1).reduce((x, y) => x?.[y], g); if (o && typeof o === 'object') { if (rnd() < 0.3) delete o[last]; else o[last] = clone(pick(junk)); } }
    try { const r = fromJson(JSON.stringify(g)), e = errors(prepare(r.graph)).filter((t) => !/^Output/.test(t)); say(!e.length, `damaged ${i}: ${e}`); } catch (e) { refused++; say(e.name === 'FileError', `damaged ${i}: ${e.stack}`); }
    if (bad > 12) break;
  }
  console.log(`  1500 damaged files, ${refused} refused`);
}

console.log(bad ? `${bad} problems with files` : 'all files pass');
process.exit(bad ? 1 : 0);
