// What Redline decided itself: every plan can be built without an answer, every
// decision can be turned round, and the ones that change the result say so.
import fs from 'fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { prepare, check as points } from './edit.js'; import { derive } from './dependencies.js'; import { model } from './model.js'; import { solve, rank } from '../src/engine/sim.js';
import { dropStandby } from './standby.js'; import { neighbours } from './neighbours.js'; import { decisionsOf, weigh, hangsOn } from './decisions.js';
import { aim } from './files/goal.js'; import { openPdf, readPdf } from './files/pdf.js'; import { readPlan } from './files/plan.js'; import { repair } from './files/repair.js'; import { readSvg } from './files/svg.js'; import { fromJson } from './files/json.js';

let bad = 0, n = 0, heavy = 0, turned = 0, slow = 0; const check = (ok, text) => { if (!ok) { bad++; console.log('  !', text); } };
async function load(file) {
  const bytes = new Uint8Array(fs.readFileSync(`tests/plans/${file}`)); if (file.endsWith('.json')) return aim(fromJson(new TextDecoder().decode(bytes)));
  if (file.endsWith('.svg')) { const { plant, uncertain } = readPlan(readSvg(new TextDecoder().decode(bytes))); return aim(repair(plant, uncertain)); }
  const { page, close } = await openPdf(bytes, pdfjs, { verbosity: 0 }); try { const { plant, uncertain } = readPlan(await readPdf(page, pdfjs)); return aim(repair(plant, uncertain)); } finally { await close(); }
}

const result = (g) => JSON.stringify(rank(model(g)).map((x) => [x.tag, +x.lost.toFixed(6)]));
function look(name, graph, uncertain, options) {
  const from = performance.now(), list = decisionsOf(graph, uncertain, options); for (const d of list) weigh(d, graph); slow = Math.max(slow, performance.now() - from); n += list.length; heavy += list.filter((d) => d.impact).length;
  check(new Set(list.map((d) => d.key)).size === list.length, `${name}: two decisions with one key`);
  const before = JSON.stringify([graph, uncertain]);
  for (const d of list) {
    check(d.text && (d.options.length || d.edit), `${name}: ${d.key} has no way to change it`); check(d.options.filter((o) => o.chosen).length <= 1, `${name}: ${d.key} is decided twice`);
    for (const o of d.options) {
      const r = o.change(), g = derive(r.graph).graph, left = decisionsOf(g, r.uncertain, options), out = solve(model(g)).out; turned++;
      check(!left.some((x) => x.key === d.key), `${name}: ${d.key} is asked again after "${o.label}"`); check(out >= 0 && out <= 1, `${name}: ${d.key}, "${o.label}" cannot be calculated`);
      if (o.chosen) check(result(graph) === result(g), `${name}: confirming ${d.key} changes the result`);
    }
  }
  check(JSON.stringify([graph, uncertain]) === before, `${name}: looking at it changed the plant`);
  if (process.argv.includes('--list')) for (const d of list) console.log(`${name} | ${d.impact === null ? '?' : Math.round(d.impact * 100)} | ${d.about} | ${d.text} | ${d.options.map((o) => (o.chosen ? `[${o.label}]` : o.label)).join(' ')} ${d.edit ? `> ${d.edit.label}` : ''}`);
  return list;
}

for (const id of fs.readdirSync('fixtures').sort()) look(id, derive(dropStandby(JSON.parse(fs.readFileSync(`fixtures/${id}/graph.json`)))).graph, [], { example: true });
let plans = 0;
for (const file of fs.readdirSync('tests/plans').filter((f) => /\.(svg|pdf|json)$/.test(f) && f !== 'expected.json')) {
  let r; try { r = await load(file); } catch (e) { check(['FileError', 'PageChoice'].includes(e.name), `${file}: ${e.stack}`); continue; }
  const g = derive(prepare(r.graph)).graph; plans++;
  check(!points(g, r.uncertain).some((p) => p.level === 'error'), `${file}: cannot be built without a correction`);
  look(file, g, r.uncertain);
}

{ // two pumps side by side: one result hangs on whether one is enough
  const g = derive(dropStandby(JSON.parse(fs.readFileSync('fixtures/cooling/graph.json')))).graph, d = look('cooling', g, [], { example: true }), pl = model(g);
  const tag = rank(pl).find((r) => d.some((x) => x.impact && hangsOn([x], new Set([r.tag]), solve(pl, new Set([r.tag])).out)))?.tag, out = tag && solve(pl, new Set([tag])).out, h = tag && hangsOn(d, new Set([tag]), out);
  check(h && Math.abs(solve(model(derive(h.option.change().graph).graph), new Set([tag])).out - h.would) < 1e-9 && Math.abs(h.would - out) >= 0.05, 'the output after another decision is the promised one');
}
{ // before and after, over branches
  const g = JSON.parse(fs.readFileSync('fixtures/skid/graph.json')), side = (t, k) => neighbours(dropStandby(g), t)[k].map((x) => x.tag ?? x.label).sort().join();
  check(side('P-701', 'before') === 'T-701', `before P-701: ${side('P-701', 'before')}`); check(side('P-701', 'after') === 'F-701A,F-701B', `after P-701: ${side('P-701', 'after')}`); check(side('F-701B', 'after') === 'E-701', `after F-701B: ${side('F-701B', 'after')}`);
}
check(plans > 30, `only ${plans} plans were read`);
console.log(bad ? `${bad} problems with decisions` : `decisions: ${n} on ${plans} plans, ${heavy} change the result, ${turned} answers tried, slowest plan ${slow.toFixed(0)} ms`); process.exit(bad ? 1 : 0);
