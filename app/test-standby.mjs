// Takes the hand-made standby machines out, lets the app suggest one for the
// weakest machine and checks that the failure is really gone.
import fs from 'fs'; import { toPlant, lint } from './adapter.js'; import { suggestStandby } from './standby.js'; import * as sim from '../src/engine/sim.js'; let bad = 0;
for (const id of fs.readdirSync('fixtures').sort()) {
  const g = JSON.parse(fs.readFileSync(`fixtures/${id}/graph.json`));
  for (const k of ['equipment', 'lines', 'valves']) g[k] = g[k].filter((x) => !x.standby);
  for (const s of Object.values(g.services)) for (const q of s.groups || []) delete q.fix;
  const weak = sim.rank(toPlant(g).plant).find((r) => g.equipment.some((e) => e.tag === r.tag)).tag, s = suggestStandby(g, weak);
  if (!s) { console.log(id, weak, 'no suggestion'); bad++; continue; }
  const { plant, report } = toPlant(s.graph), errors = lint(s.graph).filter((x) => x.level === 'error'), left = sim.solve(plant, new Set([weak]), true).out;
  const c = sim.cascade(plant, weak, sim.solve(plant, new Set([weak]))), r = sim.revive(plant, weak, c), reached = Object.values(r.pipes).filter((p) => p.t < r.end).length;
  if (left < 0.99 || errors.length) bad++;
  console.log(`${id}: ${weak} fails, ${s.tag} takes over, output ${Math.round(left * 100)}%, flow returns through ${reached} of ${Object.keys(r.pipes).length} lines, touching: ${report.join(', ') || 'none'}`, errors.map((x) => x.text).join(' '));
}
process.exit(bad ? 1 : 0);
