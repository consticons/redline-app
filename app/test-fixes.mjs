// Every single machine that costs output must get a standby that brings it all
// back, also one after the other. Nothing is built in 3D here, so this is quick.
import fs from 'fs'; import { lint } from './adapter.js'; import { model } from './model.js'; import * as sim from '../src/engine/sim.js';
import { derive } from './dependencies.js'; import { suggestStandby, dropStandby, keepStandby, withStandby, hasStandby } from './standby.js';
const NONE = ['C-401', 'T-403']; // no room for a second one on the sheet, the app says so
const FULL = ['V-502']; // fits, but not beside the standby of V-501 above it
let bad = 0; const check = (ok, text) => { if (!ok) { bad++; console.log('  !', text); } };
for (const id of fs.readdirSync('fixtures').sort()) for (const derived of [false, true]) { // the prepared dependencies, and the ones the app derives itself
  const raw = JSON.parse(fs.readFileSync(`fixtures/${id}/graph.json`)), full = derived ? derive(raw).graph : raw, X = JSON.parse(fs.readFileSync(`fixtures/${id}/expected.json`)), g = dropStandby(full);
  check(!hasStandby(g) && hasStandby(withStandby(g)), `${id}: the weakest machine gets a standby`);
  if (!derived) check(JSON.stringify(sim.rank(model(full)).map((r) => r.tag)) === JSON.stringify(X.rank.map((r) => r.tag)), `${id}: ranking differs from expected.json`);
  const costly = sim.rank(model(g)).filter((r) => r.lost > 0.005 && g.equipment.some((e) => e.tag === r.tag)); let all = g, n = 0;
  for (const r of costly) {
    const s = suggestStandby(g, r.tag); if (!s) { check(NONE.includes(r.tag), `${id} ${r.tag}: no suggestion`); continue; }
    check(!lint(s.graph).some((p) => p.level === 'error'), `${id} ${r.tag}: ${lint(s.graph).filter((p) => p.level === 'error').map((p) => p.text)}`);
    const m = model(s.graph), out = sim.solve(m, new Set([r.tag]), true).out; check(out > 0.995, `${id} ${r.tag}: only ${out} with ${s.tag}`);
    const kept = model(keepStandby(s.graph)); check(!kept.eq.some((e) => e.fix) && sim.solve(kept, new Set([r.tag])).out > 0.995, `${id} ${r.tag}: lost after keeping ${s.tag}`);
    const next = suggestStandby(all, r.tag); if (next) { all = keepStandby(next.graph); n++; }
  }
  const left = sim.rank(model(all)).filter((r) => r.lost > 0.005 && all.equipment.some((e) => e.tag === r.tag) && ![...NONE, ...FULL].includes(r.tag)).map((r) => r.tag);
  check(!left.length, `${id}: still weak after ${n} standbys: ${left}`);
  console.log(`${id}${derived ? ' derived' : ''}: ${costly.length} machines cost output, ${n} standbys one after the other`);
}
{ // a plant that fills the view gets no proposal, a proposal must never make it too large to show
  const g = dropStandby(JSON.parse(fs.readFileSync('fixtures/skid/graph.json')));
  g.valves ??= []; while (g.equipment.length + g.lines.length + g.valves.length < 127) g.valves.push({ tag: `HV-${900 + g.valves.length}`, kind: 'hand', line: g.lines[0].id, x: 100, y: 100 });
  check(!hasStandby(withStandby(g)), 'a full plant was given a standby');
}
process.exit(bad ? 1 : 0);
