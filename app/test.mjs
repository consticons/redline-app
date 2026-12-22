// graph.json -> plant -> results. Compares with expected.json (where there is one)
// and lists pipes that still touch something.
import fs from 'fs';
import { toPlant, lint } from './adapter.js';
import * as sim from '../src/engine/sim.js';

let bad = 0;
for (const id of fs.readdirSync('fixtures').sort()) {
  const dir = `fixtures/${id}`;
  if (!fs.existsSync(`${dir}/graph.json`)) continue;
  const g = JSON.parse(fs.readFileSync(`${dir}/graph.json`)), issues = lint(g), t = Date.now();
  const { plant, report } = toPlant(g), ms = Date.now() - t, rank = sim.rank(plant), wrong = [];
  if (fs.existsSync(`${dir}/expected.json`)) {
    const X = JSON.parse(fs.readFileSync(`${dir}/expected.json`));
    for (const x of X.rank) { const r = rank.find((q) => q.tag === x.tag); if (!r || Math.abs(r.lost - x.lost) > 0.002) wrong.push(`${x.tag} loses ${r?.lost}, expected ${x.lost}`); }
    if (String(sim.unprotected(plant)) !== String(X.noReliefValve)) wrong.push('missing relief valves differ');
  }
  const c = sim.cascade(plant, rank[0].tag, sim.solve(plant, new Set([rank[0].tag])));
  const loose = plant.pipes.filter((q) => (!q.from && !q.ja && !q.start2) || (!q.to && !q.jb && !q.end2)).map((q) => q.id);
  const off = plant.valves.filter((v) => v.bad).length, errors = issues.filter((x) => x.level === 'error');
  if (wrong.length || loose.length || off || errors.length) bad++;
  console.log(`${id}: ${plant.eq.length} machines, ${plant.pipes.length} lines, ${ms} ms`);
  console.log(`  weakest ${rank[0].tag} (-${Math.round(rank[0].lost * 100)}%), its failure reaches ${Object.keys(c.pipes).length} lines`);
  console.log(`  elements ${plant.eq.length + plant.pipes.length + plant.valves.length} of 127, lines that touch something: ${report.join(', ') || 'none'}`);
  for (const x of [...wrong, ...loose.map((q) => `${q} hangs loose`), ...(off ? [`${off} valves off their line`] : []), ...issues.map((x) => `${x.level} ${x.where}: ${x.text}`)]) console.log('  !', x);
}
{ // more parts than the 3D stage can hold must be refused
  const g = JSON.parse(fs.readFileSync('fixtures/skid/graph.json')); g.lines = Array.from({ length: 130 }, (_, i) => ({ ...g.lines[0], id: `X-${i}` }));
  if (!lint(g).some((x) => x.level === 'error' && x.where === 'Plant')) { bad++; console.log('! a plant with too many parts was accepted'); }
}
console.log(bad ? `${bad} plants with problems` : 'all plants pass');
process.exit(bad ? 1 : 0);
