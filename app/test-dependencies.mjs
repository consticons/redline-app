// The derived dependencies against expected.json, against the drawing itself, and
// on small plants made up here. Nothing is built in 3D, so this is quick.
import fs from 'fs';
import { lint } from './adapter.js'; import { derive, answer, contradictions, reaches } from './dependencies.js'; import { model } from './model.js'; import { suggestStandby, keepStandby, dropStandby } from './standby.js';
import { removeLine, removeMachine, renameMachine } from './edit.js'; import { TYPES } from '../src/scene/types.js'; import { reasons } from '../src/failure.js'; import * as sim from '../src/engine/sim.js';

let bad = 0; const check = (ok, text) => { if (!ok) { bad++; console.log('  !', text); } };
const lost = (g, ...tags) => 1 - sim.solve(model(g), new Set(tags)).out, near = (a, b) => Math.abs(a - b) < 0.002;
const strip = (g) => { const o = structuredClone(g); for (const k of ['services', 'needs', 'stops', 'product', 'why']) delete o[k]; for (const l of o.lines) { delete l.service; delete l.main; } return o; };
const answerAlone = (g, tags, yes) => answer(g, derive(g).questions.find((q) => q.kind === 'alone' && q.tags.join() === tags.join()), yes);
const errors = (g) => lint(g).filter((p) => p.level === 'error' || /calculation/.test(p.text)).map((p) => `${p.where}: ${p.text}`);

// 1. The examples. expected.json leaves tanks and drums out (they lose nothing
// there). On the drawing the product runs through them, so here they count.
const VESSELS = { cooling: { 'T-101': 0.824 }, distillation: { 'T-401': 1, 'V-401': 1, 'T-402': 1, 'T-403': 1 }, hydrogen: { 'V-502': 1, 'T-501': 1 }, pharma: { 'T-301': 1, 'T-303': 1 }, skid: { 'T-701': 1, 'T-702': 1 } };
for (const id of fs.readdirSync('fixtures').sort()) {
  const raw = JSON.parse(fs.readFileSync(`fixtures/${id}/graph.json`)), X = JSON.parse(fs.readFileSync(`fixtures/${id}/expected.json`)), type = Object.fromEntries(raw.equipment.map((e) => [e.tag, e.type]));
  const { graph: g } = derive(raw), more = VESSELS[id];
  for (const [fixed, list] of [[false, X.rank], [true, X.rankWithStandby || []]]) {
    const rank = sim.rank(model(g), fixed);
    for (const x of list) { const r = rank.find((q) => q.tag === x.tag); check(r && near(r.lost, more[x.tag] ?? x.lost), `${id} ${x.tag}: loses ${r?.lost}, expected ${more[x.tag] ?? x.lost}`); }
    check(rank.length === list.length || !list.length, `${id}: ${rank.length} parts in the ranking, expected ${list.length}`);
  }
  for (const t in more) check(TYPES[type[t]].vessel, `${id} ${t}: only vessels may differ from expected.json`);
  const order = (l) => l.filter((x) => x.lost > 0.001 && !more[x.tag]).map((x) => x.tag).join();
  check(order(sim.rank(model(g))) === order(X.rank), `${id}: the ranking has another order`);
  check(!errors(g).length, `${id}: ${errors(g)}`);
  check(JSON.stringify(derive(g).graph) === JSON.stringify(g), `${id}: deriving twice changes the result`);

  // Without any prepared result: the same parts stop the plant, except for valves,
  // where nobody has said yet that there is a way around them.
  const bare = derive(strip(raw)), b = bare.graph; check(!errors(b).length, `${id} bare: ${errors(b)}`);
  for (const x of X.rank) if (type[x.tag] && x.lost > 0.99) check(lost(b, x.tag) > 0.99, `${id} bare ${x.tag}: loses ${lost(b, x.tag)}`);
  for (const e of raw.equipment) if (!e.standby) check((lost(b, e.tag) > 0.99) === (lost(g, e.tag) > 0.99), `${id} bare ${e.tag}: differs from the version with known values`);
  for (const q of bare.questions) check(q.assumed && q.tags.length, `${id}: question without the mark "assumed"`);
  console.log(`${id}: ${Object.keys(g.services).length} services, goal ${b.goal}, ${bare.questions.length} questions, ${Object.keys(more).length} vessels count now`);
}

// 2. Small plants. "a > b" is a pipe, "a.port" names a port, "@1" branches off or joins pipe 1.
const KIND = { T: 'tank', P: 'pump', E: 'hx', F: 'filter', K: 'compressor', R: 'reactor', C: 'chiller', H: 'racks' }, OUT = { tank: 'right', hx: 'ho', reactor: 'drain', chiller: 'cho', racks: 'out' }, IN = { tank: 'left', hx: 'hi', reactor: 'feed', chiller: 'chi', racks: 'in' };
function plant(pipes, valves = [], extra = {}) {
  const tags = [], end = (s, from) => {
    if (s[0] === '@') return { line: `L${s.slice(1).split(':')[0]}` };
    if (s[0] === '"') return { label: s.slice(1, -1) };
    const [t, p] = s.split('.'); if (!tags.includes(t)) tags.push(t);
    const k = KIND[t[0]]; return { tag: t, port: p || (from ? OUT[k] || 'out' : IN[k] || 'in') };
  };
  const at = (s) => (s[0] === '@' ? [Number(s.split(':')[1] ?? 50), 0] : null);
  const lines = pipes.map((p, i) => { const [a, b, dn] = p.split(' > '); return { id: `L${i + 1}`, dn: Number(dn || 100), from: end(a, true), to: end(b, false), path: [at(a) || [0, 0], at(b) || [100, 0]] }; });
  return { id: 'x', name: 'X', outputName: 'X', lines, valves: valves.map((v) => { const [tag, on, x] = v.split(' '); return { tag, line: on, x: Number(x ?? 50), y: 0, kind: 'control' }; }), equipment: tags.map((t, i) => ({ tag: t, type: KIND[t[0]], name: `Machine ${t}`, x: 100 + i * 100, y: 100 })), ...extra };
}
const cases = [
  ['a row', plant(['T1 > P1', 'P1 > E1', 'E1 > T2']), { T1: 1, P1: 1, E1: 1, T2: 1 }],
  ['a spare pump', plant(['T1 > P1A', '@1 > P1B', 'P1A > T2', 'P1B > @3'], ['V1 L3 80', 'V2 L3 20']), { P1A: 0, P1B: 0, V1: 1, V2: 0 }],
  ['two pumps that are both needed', plant(['T1 > P1', '@1 > P2', 'P1 > T2', 'P2 > @3']), { P1: 0.4, P2: 0.4 }],
  ['two trains, each with its own filter', plant(['T1 > P1A', '@1 > P1B', 'P1A > F1A', 'P1B > F1B', 'F1A > T2', 'F1B > @5']), { P1A: 0, F1B: 0, 'P1A F1B': 1, 'P1A F1A': 0 }],
  ['a pipe around a heater', plant(['T1 > P1', 'P1 > E1', 'E1 > T2', '@2 > @3']), { E1: 0, P1: 1 }],
  ['a pump with a pipe back to its inlet', plant(['T1 > P1', 'P1 > T2', '@2 > @1 > 50']), { P1: 1, T1: 1 }],
  ['the same, straight to the inlet', plant(['T1 > P1', 'P1 > T2', '@2 > P1 > 50']), { P1: 1, T1: 1 }],
  ['the same, with valves', plant(['T1 > P1', 'P1 > T2', '@2:60 > @1 > 50'], ['V1 L3', 'V2 L2 30']), { P1: 1, T1: 1, V1: 0, V2: 1 }],
  ['a pump with a pipe back and one around it', plant(['T1 > P1', 'P1 > T2', '@2 > @1 > 50', '@1:20 > @2:80']), { P1: 0, T1: 1 }],
  ['spare pumps with a pipe back', plant(['T1 > P1A', '@1 > P1B', 'P1A > T2', 'P1B > @3', '@3:70 > @1:30 > 50']), { P1A: 0, P1B: 0, 'P1A P1B': 1 }],
  ['a pump and a compressor side by side with a pipe back', plant(['T1 > P1', '@1 > K1', 'P1 > T2', 'K1 > @3', '@3:70 > @1:30 > 50']), { 'P1 K1': 1, T1: 1 }],
  ['two pumps in a row, each with a pipe back', plant(['T1 > P1', 'P1 > P2', 'P2 > T2', '@2:20 > @1 > 50', '@3 > @2:70 > 50']), { P1: 1, P2: 1 }],
  ['two pumps in a row, the pipes back overlap', plant(['T1 > P1', 'P1 > P2', 'P2 > T2', '@2:70 > @1 > 50', '@3 > @2:20 > 50']), { P1: 1, P2: 1 }],
  ['two pipes back, one to the inlet and one into the feed', plant(['T1 > P1', 'P1 > T2', '@2:30 > P1 > 50', '@2:60 > @1:50 > 50']), { P1: 1, T1: 1 }],
  ['the same behind another pump', plant(['T1 > P1', 'P1 > P2', 'P2 > T2', '@3:30 > P2 > 50', '@3:60 > @2 > 50']), { P1: 1, P2: 1, T1: 1 }],
  ['a pipe back around two pumps, one of them with a real bypass', plant(['T1 > P1', 'P1 > P2', 'P2 > T2', '@1:70 > @2:50', '@3:50 > @1:20 > 50']), { P1: 0, P2: 1, T1: 1 }],
  ['three in a row, a bypass around the middle one and two pipes back', plant(['T1 > P1', 'P1 > F2', 'F2 > P3', 'P3 > T2', '@2:50 > @3:30', '@3:80 > @1:50 > 50', '@4:50 > @1:30 > 50']), { P1: 1, F2: 0, P3: 1, T1: 1 }],
  ['a pipe back into the feed of the pump beside it', plant(['T1 > P2', '@1:65 > F1', 'F1 > T2', '@3:56 > @2:62 > 50', '@4:70 > F1 > 50', '@2:15 > @3:60'], ['V1 L5 52']), { F1: 0, T1: 1 }],
  ['a pump with a pipe back in a closed loop', plant(['C1 > P1', 'P1 > H1', 'H1 > C1', 'C1.cwo > P2', 'P2 > C1.cwi', '@2 > @1 > 50']), { P1: 1, P2: 1, C1: 1 }],
  ['a heater at the end, the product leaves on its second side', plant(['T1 > P1', 'P1 > E1.ci', 'E1.co > "Hot water"', '"Steam" > E1.hi', 'E1.ho > "Condensate"'], [], { goal: 'L3' }), { T1: 1, P1: 1, E1: 1 }],
  ['a heater at the end, the product leaves on its first side', plant(['T1 > P1', 'P1 > E1', 'E1 > "Hot water"', '"Steam" > E1.ci', 'E1.co > "Condensate"'], [], { goal: 'L3' }), { T1: 1, P1: 1, E1: 1 }],
  ['a pipe around a valve', plant(['T1 > P1', 'P1 > T2', '@2:20 > @2:80'], ['V1 L2 50']), { V1: 0, P1: 1 }],
  ['a heater with a thin line beside it', plant(['T1 > P1', 'P1 > E1', 'E1 > T2', '@2 > F1 > 50', 'F1 > @3 > 50']), { E1: 0.725, F1: 0 }],
  ['two streams into a reactor', plant(['T1 > P1', 'P1 > R1', 'K1 > R1.air', 'R1 > P2', 'P2 > T2']), { P1: 1, K1: 1, P2: 1 }],
  ['a small dosing tank', plant(['T1 > P1', 'P1 > R1', 'T3 > R1.dose > 40', 'R1 > P2', 'P2 > T2']), { T3: 0, T1: 1 }],
  ['cooling with its own loop', plant(['T1 > P1', 'P1 > E1', 'E1 > T2', 'P3 > E1.ci', 'E1.co > E2', 'E2 > P3']), { P3: 1, E2: 1, P1: 1 }],
  ['two compressors, each with its own air inlet', plant(['"Air" > K1', '"Air" > K2', 'K1 > T2', 'K2 > @3']), { K1: 0.4, K2: 0.4, 'K1 K2': 1, T2: 1 }],
  ['a spare compressor with its own air inlet', plant(['"Air" > K1A', '"Air" > K1B', 'K1A > T2', 'K1B > @3']), { K1A: 0, K1B: 0, 'K1A K1B': 1 }],
  ['three pumps in three wells, no names on the pipes', plant(['"" > P1', '"" > P2', '"" > P3', 'P1 > T2', 'P2 > @4', 'P3 > @4']), { P1: 0.2, 'P1 P2': 0.6, 'P1 P2 P3': 1 }],
  ['two wells with a filter and a valve each', plant(['"Well 1" > F1', '"Well 2" > F2', 'F1 > P1', 'F2 > P2', 'P1 > T2', 'P2 > @5'], ['V1 L1', 'V2 L4']), { F1: 0.4, P2: 0.4, V1: 0.4, 'V1 P2': 1 }],
  ['two pumps for two different things', plant(['"Acid" > P1', '"Water" > P2', 'P1 > T2', 'P2 > @3']), { P1: 1, P2: 1 }],
  ['two reactors with their own air, but different tanks', plant(['T1 > R1', 'T3 > R2', '"Air" > R1.air', '"Air" > R2.air', 'R1 > T2', 'R2 > @5']), { R1: 1, R2: 1, T1: 1 }],
  ['two compressors that meet in the outlet of the plant', plant(['"Air" > K1', '"Air" > K2', 'K1 > "Product"', 'K2 > @3'], [], { goal: 'L3' }), { K1: 0.4, K2: 0.4, 'K1 K2': 1 }],
  ['two ways of different length that meet in the outlet', plant(['T1 > P1', '@1 > P2', 'P1 > F1', 'F1 > "Product"', 'P2 > @4'], [], { goal: 'L4' }), { T1: 1, P1: 0.4, P2: 0.4, F1: 0.4, 'P1 P2': 1 }],
  ['the same with a drain at the outlet', plant(['"Air" > K1A', '"Air" > K1B', 'K1A > "Product"', 'K1B > @3:30', '@3:70 > "Vent" > 40'], ['V9 L5'], { goal: 'L3' }), { K1A: 0, K1B: 0, 'K1A K1B': 1, V9: 0 }],
  ['one pump with a drain at the outlet', plant(['T1 > P1', 'P1 > "Product"', '@2:70 > "Drain" > 40'], ['V9 L3'], { goal: 'L2' }), { P1: 1, V9: 0 }],
  ['two different streams with a flare at the outlet', plant(['T1 > P1', 'T3 > P2', 'P1 > "Product"', 'P2 > @3:30', '@3:70 > "Flare"'], ['V1 L5'], { goal: 'L3' }), { P1: 1, P2: 1, T3: 1 }],
  ['a pump, a pump with a filter and a filter', plant(['"Water" > P1', '"Water" > P2', 'P2 > F2', '"Water" > F3', 'P1 > T2', 'F2 > @5', 'F3 > @5']), { F3: 1, P1: 0.4, P2: 0.4 }],
  ['a pump line and a compressor line', plant(['"" > P1', 'P1 > E1', '"" > K2', 'K2 > E2', 'E1 > T2', 'E2 > @5']), { P1: 1, K2: 1 }],
  ['two tanks, each filled from a truck', plant(['"Truck" > T1', '"Truck" > T3', 'T1 > P1', 'T3 > P2', 'P1 > T2', 'P2 > @5']), { P1: 1, T3: 1 }],
  ['two tanks, each filled from a truck by a pump', plant(['"Truck" > P3', 'P3 > T1', '"Truck" > P4', 'P4 > T3', 'T1 > P1', 'T3 > P2', 'P1 > T2', 'P2 > @7']), { P3: 1, T1: 1, P2: 1 }],
  ['pipes from two other units', plant(['"Unit 10" > P1', '"Unit 20" > P2', 'P1 > T2', 'P2 > @3']), { P1: 1, P2: 1 }],
  ['pipes from two other drawings', plant(['"From sheet 10" > P1', '"From sheet 20" > P2', 'P1 > T2', 'P2 > @3']), { P1: 1, P2: 1 }],
  ['two gases whose names end in a number', plant(['"CO" > K1', '"CO2" > K2', 'K1 > T2', 'K2 > @3']), { K1: 1, K2: 1 }],
  ['cooling water from outside through a valve', plant(['T1 > P1', 'P1 > E1', 'E1 > T2', '"Water" > E1.ci', 'E1.co > "Return"'], ['V1 L4']), { V1: 1, E1: 1 }],
  ['an exchanger that warms the feed with the product', plant(['T1 > E1', 'E1 > R1', 'R1 > P1', 'P1 > E1.ci', 'E1.co > T2']), { E1: 1, P1: 1, T1: 1 }],
  ['two pumps into a tank, one with a valve behind it and a second outlet', plant(['T1 > P6', 'T1 > P7', 'P6 > T8.left', 'P7 > T8.front', 'P7 > T9'], ['V7 L4'], { goal: 'T8' }), { P6: 0.4, P7: 0.4, V7: 0.4, 'P6 P7': 1 }],
  ['a pipe around one side of a heater, both sides are outputs', plant(['T1 > E4', 'E4 > "Hot water 1"', 'E4.co > "Hot water 2"', '"Water" > E4.ci', '@1:60 > @2:20'], ['V5 L2'], { goal: 'L2' }), { E4: 0.5, V5: 0.5, 'E4 V5': 1 }],
  ['an outlet that must stay open', plant(['T1 > R1', 'R1 > T2', 'R1.vent > P1', 'P1 > T3'], [], { goal: 'T2' }), { P1: 1, T3: 1 }],
  ['a tank that feeds two places', plant(['P1 > T1', 'T1 > P2', 'T1.front > P3', 'P2 > T2', 'P3 > T3'], [], { goal: 'T2' }), { P2: 1, P3: 0, P1: 1 }],
  ['a pipe that feeds two places', plant(['T1 > P1', 'P1 > F1', '@2 > F2', 'F1 > T2', 'F2 > T3'], [], { goal: 'T2' }), { F1: 1, F2: 0, T3: 0, P1: 1 }],
  ['a closed loop', plant(['C1 > P1', 'P1 > H1', 'H1 > C1', 'C1.cwo > P2', 'P2 > C1.cwi']), { P1: 1, P2: 1, C1: 1 }],
  ['three pumps', plant(['T1 > P1', '@1 > P2', '@1 > P3', 'P1 > T2', 'P2 > @4', 'P3 > @4']), { P1: 0.2, P2: 0.2 }],
  ['groups inside groups', plant(['T1 > F1', '@1 > P1', '@1 > F3', 'F1 > F2', 'P1 > @4', '@4 > P2', 'F2 > T2', 'P2 > @7', 'F3 > @7'], [], { goal: 'T2' }), { T1: 1, T2: 1, 'F1 P1 F3': 1, 'F2 P2 F3': 1 }],
  ['spare pumps with a thin line beside them', plant(['T1 > P1A', '@1 > P1B', 'P1A > T2', 'P1B > @3', '@1 > F1 > 50', 'F1 > @3 > 50']), { P1A: 0, P1B: 0, 'P1A P1B': 0.725 }],
  ['spare pumps with an equal line beside them', plant(['T1 > P1A', '@1 > P1B', 'P1A > T2', 'P1B > @3', '@1 > F1', 'F1 > @3']), { 'P1A F1': 0, 'P1A P1B': 0, 'P1A P1B F1': 1 }],
  ['a valve that links two trains', plant(['T1 > P1A', '@1 > P1B', 'P1A > F1A', 'P1B > F1B', 'F1A > T2', 'F1B > @5', '@3 > @4'], ['V1 L7']), { P1A: 0, F1B: 0, V1: 0, 'P1A P1B': 1, 'P1A F1B': 0 }],
  ['heaters with a cooling pump each', plant(['T1 > E1A', '@1 > E1B', 'E1A > T2', 'E1B > @3', 'P3 > E1A.ci', 'P4 > E1B.ci'], [], { goal: 'T2' }), { E1A: 0, E1B: 0, P3: 0, P4: 0, 'P3 P4': 1, 'E1A P4': 1 }],
  ['shared trains', plant(['T1 > P1', '@1 > P2', 'P1 > F1', 'P2 > F2', 'F1 > T2', 'F2 > @5']), { P1: 0.4, F2: 0.4, 'P1 F2': 1 }],
  ['numbered trains of different length', plant(['T1 > P1', '@1 > P2', 'P1 > F1', 'F1 > T2', 'P2 > @4']), { P1: 0.4, F1: 0.4, P2: 0.4, 'F1 P2': 1 }],
  ['ways that cross', plant(['T1 > F1A', '@1 > P4A', 'F1A > F2A', '@3 > P5A', 'F2A > P3A', 'P4A > @5', 'P3A > T2', 'P5A > @7'], [], { goal: 'T2' }), { F1A: 0.4, F2A: 0, P3A: 0.4, T1: 1, 'F1A P4A': 1, 'P3A P5A': 1 }],
  ['reactors with an air compressor each', plant(['T1 > R1A', '@1 > R1B', 'R1A > T2', 'R1B > @3', 'K1A > R1A.air', 'K1B > R1B.air'], [], { goal: 'T2' }), { R1A: 0, K1A: 0, 'K1A R1B': 1, T1: 1 }],
  ['shared reactors with an air compressor each', plant(['T1 > R1', '@1 > R2', 'R1 > T2', 'R2 > @3', 'K1 > R1.air', 'K2 > R2.air'], [], { goal: 'T2' }), { R1: 0.4, K1: 0.4, 'K1 R2': 1 }],
  ['reactors with an own feed pump and shared air', plant(['T1 > P1A', '@1 > P1B', 'P1A > R1A', 'P1B > R1B', 'K1 > R1A.air', '@5 > R1B.air', 'R1A > T2', 'R1B > @7'], [], { goal: 'T2' }), { P1A: 0, R1B: 0, K1: 1, 'P1A R1B': 1 }],
  ['reactors with a vent compressor each', plant(['T1 > R1A', '@1 > R1B', 'R1A > P3', 'R1B > @3', 'P3 > T2', 'R1A.vent > K1A', 'K1A > T3', 'R1B.vent > K1B', 'K1B > T4'], [], { goal: 'T2' }), { R1A: 0, K1B: 0, P3: 1, 'K1A K1B': 1 }],
  ['a reactor beside a pump', plant(['T1 > R1', '@1 > P2', 'K1 > R1.air', 'R1 > T2', 'P2 > @4'], [], { goal: 'T2' }), { R1: 0, K1: 0, P2: 0, 'K1 P2': 1 }],
  ['exchangers with the outlet on the other side', plant(['T1 > E1', 'E1.co > E2.ci', 'E2 > T2']), { T1: 1, E1: 1, E2: 1 }],
  ['two outlets of one machine that meet again', plant(['T1 > R1', 'R1 > P1', 'R1.vent > K1', 'P1 > T2', 'K1 > @4']), { P1: 1, K1: 1 }],
  ['an exchanger that feeds itself', plant(['T1 > E3.ci', 'E3 > P4', 'P4 > T2', '@2:80 > E3 > 50']), { E3: 1, P4: 1 }],
  ['spare pumps with their own pipes from the tank', plant(['T1 > P1A', 'T1 > P1B', 'P1A > T2', 'P1B > @3']), { P1A: 0, P1B: 0, 'P1A P1B': 1 }],
  ['spare pumps with their own pipes into the tank', plant(['T1 > P1A', '@1 > P1B', 'P1A > T2', 'P1B > T2']), { P1A: 0, P1B: 0, 'P1A P1B': 1 }],
  ['shared pumps with their own pipes', plant(['T1 > P1', 'T1 > P2', 'P1 > T2', 'P2 > T2']), { P1: 0.4, P2: 0.4 }],
  ['two feeds into one port', plant(['T1 > P1', 'P1 > T2', 'T3 > K3', 'K3 > T2']), { P1: 1, K3: 1 }],
  ['a pump that only stirs the tank', plant(['T1 > P1', 'P1 > T2', 'T2 > P2', 'P2 > T2.front'], [], { goal: 'T2' }), { P2: 0, P1: 1 }],
  ['machines after the goal', plant(['T1 > P1', 'P1 > T2', 'T2 > P2', 'P2 > T3'], [], { goal: 'T2' }), { P2: 0, T3: 0, P1: 1, T2: 1 }],
  ['machines called like words of the language', plant(['Tconstructor > P1', 'P1 > T2']), { P1: 1 }],
  ['a day tank that runs over into the supply tank', plant(['T1 > P1', 'P1 > F1', 'F1 > T2', 'T2.front > K1', 'T2.top > T1.top > 50', '"Tanker" > T1.left'], [], { goal: 'K1' }), { T1: 1, P1: 1, F1: 1, T2: 1 }],
  ['the same without a tanker', plant(['T1 > P1', 'P1 > F1', 'F1 > T2', 'T2.front > K1', 'T2.top > T1.top > 50'], [], { goal: 'K1' }), { T1: 1, P1: 1, F1: 1, T2: 1 }],
  ['two pumps into a tank with two inlets and a pipe back', plant(['T1 > P1', '@1 > P2', 'P1 > T2.left', 'P2 > T2.front', '@4:50 > T1.top > 50']), { P1: 0.4, P2: 0.4, 'P1 P2': 1, T1: 1 }],
  ['a day tank with two inlets and a pipe back', plant(['T1 > P2', 'T1 > P4', 'P2 > T5.left', 'P4 > T5.front', 'T5 > P6', 'P6 > T7', '@6:50 > T5.top > 50'], [], { goal: 'T7' }), { T1: 1, P2: 0.4, P4: 0.4, T5: 1, P6: 1 }],
  ['a closed loop with two heaters into a tank', plant(['T1 > P1', 'P1 > H1', 'H1 > E1', '@3:50 > E2', 'E1 > T1.left', 'E2 > T1.front'], [], { goal: 'H1' }), { P1: 1, E1: 0.4, E2: 0.4, 'E1 E2': 1 }],
  ['a loop where the pumps meet again', plant(['P1 > H1', 'H1 > C1', 'C1 > P1', '@3:50 > P2', 'P2 > @1'], [], { goal: 'H1' }), { P1: 0.4, P2: 0.4, C1: 1, 'P1 P2': 1 }],
  ['a circle beside the way to the output, with one source', plant(['T1 > E2A', 'E2A > T3.front', 'E2A > E4.ci', 'E4 > T6.front > 50', 'T3 > T6.front', '@5:49 > F26 > 50', 'F26 > T3.top > 50'], [], { goal: 'T6' }), { T1: 1, E2A: 1, T6: 1 }],
  ['an output that leaves the sheet', plant(['T1 > P1', 'P1 > "Product"']), { P1: 1, T1: 1 }],
];
for (const [name, raw, want] of cases) {
  const { graph: g } = derive(raw); check(near(sim.solve(model(g)).out, 1), `${name}: does not run at all`);
  for (const [t, x] of Object.entries(want)) check(near(lost(g, ...t.split(' ')), x), `${name}: ${t} loses ${lost(g, ...t.split(' ')).toFixed(3)}, expected ${x}`);
  check(!errors(g).length, `${name}: ${errors(g)}`);
  check(JSON.stringify(derive(g).graph) === JSON.stringify(g), `${name}: deriving twice changes the result`);
}

// 3. Answers and new machines.
{
  const raw = plant(['T1 > P1', '@1 > P2', 'P1 > T2', 'P2 > @3']), q = derive(raw).questions.find((x) => x.kind === 'alone');
  check(near(lost(derive(answerAlone(raw, q.tags, true)).graph, 'P1'), 0) && !derive(answerAlone(raw, q.tags, true)).questions.some((x) => x.kind === 'alone' && x.assumed), 'the answer yes');
  check(near(lost(derive(answerAlone(raw, q.tags, false)).graph, 'P1'), 0.4), 'the answer no');
  const wells = plant(['"Well 1" > P1', '"Well 2" > P2', 'P1 > T2', 'P2 > @3']), w = derive(wells).questions.find((x) => x.kind === 'alone');
  check(w?.tags.join() === 'P1,P2' && near(lost(derive(answerAlone(wells, w.tags, true)).graph, 'P1'), 0) && near(lost(derive(answerAlone(wells, w.tags, false)).graph, 'P1'), 0.4), 'answers for two pumps in two wells');
  for (const [text, g] of [['two pumps', raw], ['two wells', wells], ['two trains', plant(['T1 > P1', '@1 > P2', 'P1 > F1', 'P2 > F2', 'F1 > T2', 'F2 > @5'])], ['ways of different length', plant(['T1 > P1', '@1 > P2', 'P1 > F1', 'F1 > T2', 'P2 > @4', '@4:80 > F7', 'F7 > T8'], [], { goal: 'T2' })]]) for (const yes of [null, true, false]) {
    const ask = (x) => derive(x).questions.find((y) => y.kind === 'alone'), x = yes === null ? g : answerAlone(g, ask(g).tags, yes), a = ask(x);
    check(a.yes === !!yes && near(lost(derive(x).graph, a.tags[0]), yes ? 0 : 0.4), `${text}, answer ${yes}: the editor shows ${a.yes}, ${a.tags[0]} loses ${lost(derive(x).graph, a.tags[0])}`);
  }
  const two = plant(['T1 > R1', '@1 > R2', 'R1 > T2', 'R2 > @3', 'K1 > R1.air', 'K2 > R2.air'], [], { goal: 'T2' }), said = (yes) => derive(answerAlone(two, ['R1', 'R2'], yes)).graph;
  check(near(lost(said(true), 'R1'), 0) && near(lost(said(false), 'R1'), 0.4) && near(lost(said(false)), 0), `answers for reactors: ${lost(said(true), 'R1')}, ${lost(said(false), 'R1')}, ${lost(said(false))}`);
  const { graph: row } = derive(plant(['T1 > P1', 'P1 > E1', 'E1 > T2']));
  for (const t of ['T1', 'P1', 'E1', 'T2']) { const s = suggestStandby(row, t), again = derive(keepStandby(s.graph)).graph; check(near(1 - sim.solve(model(s.graph), new Set([t]), true).out, 0), `${t}: the standby does not help`); check(near(lost(again, t), 0), `${t}: a kept standby is lost when deriving again`); }
}
{ // every question brings its answers, and each answer does what it says
  // [name, plant, kind of question, tags, answer or null for the assumption, what is lost]
  const three = plant(['T1 > P1', '@1 > P2', '@1 > P3', 'P1 > T2', 'P2 > @4', 'P3 > @4']), meet = plant(['T1 > P1', 'T3 > P2', 'P1 > T4', 'P2 > @3', 'T4 > P5', 'P5 > T6']), valves = plant(['T1 > P1', 'T3 > P2', 'P1 > T4', 'P2 > @3'], ['V1 L3 20', 'V2 L4']);
  const tank = plant(['T1 > P1', 'T3 > P2', 'P1 > T4', 'P2 > T4.front', 'T4 > P5', 'P5 > T6']), react = plant(['T1 > P1', 'T3 > P2', 'P1 > R1', 'P2 > R1.dose', 'R1 > T6']), many = plant(['T1 > P1', 'T3 > P2', 'T5 > P3', 'P1 > T4', 'P2 > @4', 'P3 > @4']);
  const outlet = plant(['T1 > P1', 'P1 > T2', '@2 > T3'], [], { goal: 'T2' }); for (const e of outlet.equipment) if (e.tag !== 'T1') e.name = 'Product tank'; const three2 = structuredClone(outlet); three2.lines.push({ ...structuredClone(three2.lines[2]), id: 'L4', to: { tag: 'T5', port: 'left' } }); three2.equipment.push({ ...three2.equipment.at(-1), tag: 'T5', x: 900 });
  const round = plant(['T1 > P1', 'P1 > E1', 'E1 > T2', '@2 > @3']), roundV = plant(['T1 > P1', 'P1 > E1', 'E1 > T2', '@2 > @3'], ['V1 L4']), dose = plant(['T1 > P1', 'P1 > R1', 'T3 > R1.dose > 40', 'R1 > P2', 'P2 > T2']);
  const loopT = plant(['T1 > P1', 'P1 > H1', 'H1 > C1', 'C1 > T1', '"Make-up" > P9 > 40', 'P9 > T1.top > 40'], [], { goal: 'H1' }), loopP = plant(['P1 > H1', 'H1 > C1', 'C1 > P1', 'T7 > P9 > 25', 'P9 > @3 > 25'], [], { goal: 'H1' });
  const call = (g, names) => { for (const e of g.equipment) if (names[e.tag]) e.name = names[e.tag]; return g; }, prod = call(plant(['T1 > P1', '@1 > P2', 'P1 > T2', 'P2 > T3'], [], { goal: 'T2' }), { T2: 'Product tank 1', T3: 'Product tank 2' }), store = call(plant(['T1 > P1', 'P1 > T2', '@2 > T3']), { T2: 'Product tank', T3: 'Storage tank' });
  const truck = plant(['T1 > P1', 'P1 > T2', '@2:50 > T3', 'P2 > "Truck 1"', 'P3 > "Truck 2"', 'T2 > P2', 'T3 > P3']), big = plant(['T1 > P1 > 150', '@1 > P2 > 50', 'P1 > T2 > 150', 'P2 > @3 > 50']), thin = plant(['T1 > P1', 'P1 > E1', 'E1 > T2', '@2 > @3 > 15']), part = plant(['T1 > P1', 'P1 > E1', 'E1 > T2', '@2 > @3 > 60']);
  const beside = plant(['T1 > P1', 'P1 > H1', 'H1 > T1', '@2:30 > F5 > 40', 'F5 > T1.top > 40'], [], { goal: 'H1' }), beside2 = plant(['T1 > P1', 'P1 > H1', 'H1 > T1', 'T1.front > P5 > 40', 'P5 > F5 > 40', 'F5 > T1.top > 40'], [], { goal: 'H1' }), hot = plant(['T1 > P1', 'P1 > "Hot water 1"', '@2:10 > T4', 'T4 > "Hot water 2"'], ['V1 L2 50'], { goal: 'L2' });
  const hot3 = plant(['"Water" > E1.ci', 'E1.co > "Hot water 1"', '"Water" > E2.ci', 'E2.co > "Hot water 2"', '"Steam" > E1.hi', 'E1.ho > E2.hi', 'E2.ho > "Condensate"', '"Water" > P3', 'P3 > "Hot water 3"'], [], { goal: 'L2' });
  const cooler = plant(['T1 > P1', 'P1 > T2', '@2:30 > E1 > 25', 'E1 > T1.top > 25']), sizes = plant(['T1 > P1 > 200', '@1 > P2 > 150', '@1 > P3 > 80', 'P1 > T2 > 200', 'P2 > @4 > 150', 'P3 > @4 > 80']), row = plant(['T1 > P1', 'P1 > F2', 'F2 > T3', '@2:20 > @3:80'], ['V2 L3 40']), row2 = plant(['T1 > P1', 'P1 > F2', 'F2 > F3', 'F3 > T4', '@2:20 > @4:80']), thinV = plant(['T1 > P1', 'P1 > T2', '@2:20 > @2:80 > 15'], ['V1 L2 50']), doses = plant(['T1 > P1', 'P1 > T2', 'T3 > P3 > 15', 'P3 > @2 > 15']);
  for (const [name, raw, kind, tags, value, want] of [
    ['three pumps', three, 'alone', 'P1,P2,P3', null, { P1: 0.2, 'P1 P2': 0.6 }], ['three pumps', three, 'alone', 'P1,P2,P3', 3, { P1: 0.2 }], ['three pumps', three, 'alone', 'P1,P2,P3', 2, { P1: 0, P2: 0, P3: 0, 'P1 P2': 0.45, 'P1 P2 P3': 1 }], ['three pumps', three, 'alone', 'P1,P2,P3', 1, { P1: 0, 'P1 P2': 0, 'P1 P2 P3': 1 }],
    ['two streams', meet, 'streams', 'P1,P2', null, { P1: 1, T3: 1 }], ['two streams', meet, 'streams', 'P1,P2', 'must', { P1: 1, T3: 1 }], ['two streams', meet, 'streams', 'P1,P2', 'one', { P1: 0, T3: 0, 'P1 T3': 1, P5: 1 }], ['two streams', meet, 'streams', 'P1,P2', 'share', { P1: 0.5, T3: 0.5, 'P1 T3': 1 }], ['two streams', meet, 'streams', 'P1,P2', 'only P1', { P1: 1, T1: 1, P2: 0, T3: 0 }],
    ['two streams with a valve each', valves, 'streams', 'P1,P2', 'one', { V1: 0, V2: 0, 'V1 P2': 1 }], ['two streams with a valve each', valves, 'streams', 'P1,P2', 'only P2', { V1: 0, V2: 1, P1: 0 }],
    ['two inlets of a tank', tank, 'streams', 'P1,P2', null, { P1: 1, P2: 1 }], ['two inlets of a tank', tank, 'streams', 'P1,P2', 'one', { P1: 0, P2: 0, 'P1 P2': 1 }], ['two inlets of a tank', tank, 'streams', 'P1,P2', 'share', { P1: 0.5, T3: 0.5 }],
    ['feed and dosing', react, 'streams', 'P1,P2', null, { P1: 1, P2: 1 }], ['feed and dosing', react, 'streams', 'P1,P2', 'only P1', { P1: 1, P2: 0, T3: 0 }], ['feed and dosing', react, 'streams', 'P1,P2', 'one', { P1: 0, P2: 0, 'T1 T3': 1 }],
    ['three streams', many, 'streams', 'P1,P2,P3', null, { P1: 1, P3: 1 }], ['three streams', many, 'streams', 'P1,P2,P3', 'one', { P1: 0, 'P1 P2': 0, 'P1 P2 P3': 1 }], ['three streams', many, 'streams', 'P1,P2,P3', 'share', { P1: 0.333 }], ['three streams', many, 'streams', 'P1,P2,P3', 'only P2', { P1: 0, P2: 1, 'P1 P3': 0 }],
    ['two tanks at the outlet', outlet, 'outlet', 'T2,T3', null, { T2: 0.4, T3: 0.4, P1: 1 }], ['two tanks at the outlet', outlet, 'outlet', 'T2,T3', 'one', { T2: 0, T3: 0, 'T2 T3': 1 }], ['two tanks at the outlet', outlet, 'outlet', 'T2,T3', 'share', { T2: 0.4 }], ['two tanks at the outlet', outlet, 'outlet', 'T2,T3', 'only', { T2: 1, T3: 0, P1: 1 }], ['three tanks at the outlet', three2, 'outlet', 'T2,T3,T5', 'only', { T2: 1, T3: 0, T5: 0, 'T3 T5': 0 }],
    ['a pipe around a heater', round, 'around', 'E1', null, { E1: 0 }], ['a pipe around a heater', round, 'around', 'E1', true, { E1: 0 }], ['a pipe around a heater', round, 'around', 'E1', false, { E1: 1, P1: 1, T2: 1 }],
    ['a pipe with a valve around a heater', roundV, 'around', 'E1,V1', null, { E1: 0, V1: 0 }], ['a pipe with a valve around a heater', roundV, 'around', 'E1,V1', true, { E1: 0, V1: 0, 'E1 V1': 1 }], ['a pipe with a valve around a heater', roundV, 'around', 'E1,V1', 'half', { E1: 0.5, V1: 0 }], ['a pipe with a valve around a heater', roundV, 'around', 'E1,V1', false, { E1: 1, V1: 0 }],
    ['make-up into the tank of a loop', loopT, 'streams', 'C1,P9', null, { P9: 1, C1: 1 }], ['make-up into the tank of a loop', loopT, 'streams', 'C1,P9', 'only C1', { P9: 0, P1: 1, C1: 1, T1: 1 }],
    ['make-up into the pipe of a loop', loopP, 'streams', 'C1,P9', null, { P9: 1, C1: 1 }], ['make-up into the pipe of a loop', loopP, 'streams', 'C1,P9', 'only C1', { P9: 0, T7: 0, P1: 1, C1: 1 }],
    ['two product tanks, each with a pump', prod, 'outlet', 'T2,T3', null, { P1: 0.5, P2: 0.5, T2: 0.5, 'T2 T3': 1, T1: 1 }], ['two product tanks, each with a pump', prod, 'outlet', 'T2,T3', 'one', { P1: 0, T3: 0, 'P1 T3': 1 }], ['two product tanks, each with a pump', prod, 'outlet', 'T2,T3', 'only', { P1: 1, P2: 0, T3: 0 }],
    ['two tanks that fill trucks', truck, 'outlet', 'L4,L5', null, { P2: 0.5, T3: 0.5, P1: 1 }], ['two tanks that fill trucks', truck, 'outlet', 'L4,L5', 'only', { P2: 1, T3: 0 }], ['a product tank and a storage tank', store, 'outlet', 'T2,T3', null, { T2: 1, T3: 0 }], ['a product tank and a storage tank', store, 'outlet', 'T2,T3', 'one', { T2: 0, T3: 0, P1: 1 }],
    ['a big and a small pump', big, 'alone', 'P1,P2', null, { P1: 0.9, P2: 0.1 }], ['a big and a small pump', big, 'alone', 'P1,P2', 'only P1', { P1: 0.9, P2: 0 }], ['a big and a small pump', big, 'alone', 'P1,P2', true, { P1: 0, P2: 0 }], ['a big and a small pump', big, 'alone', 'P1,P2', false, { P1: 0.9, P2: 0.1 }],
    ['three pumps of three sizes', sizes, 'alone', 'P1,P2,P3', null, { P1: 0.581, P2: 0.326, P3: 0.093 }], ['three pumps of three sizes', sizes, 'alone', 'P1,P2,P3', 3, { P1: 0.581, P3: 0.093 }], ['three pumps of three sizes', sizes, 'alone', 'P1,P2,P3', 'not P3', { P3: 0, P1: 0.547 }], ['three pumps of three sizes', sizes, 'alone', 'P1,P2,P3', 1, { P1: 0, P2: 0, 'P1 P2': 0 }],
    ['a pipe around a filter and its valve', row, 'around', 'F2', null, { F2: 0, V2: 0, P1: 1, T1: 1 }], ['a pipe around a filter and its valve', row, 'around', 'F2', true, { F2: 0, V2: 0, P1: 1 }], ['a pipe around a filter and its valve', row, 'around', 'F2', 'half', { F2: 0.5, V2: 0.5, P1: 1, T1: 1 }], ['a pipe around a filter and its valve', row, 'around', 'F2', false, { F2: 1, V2: 1, P1: 1, T1: 1 }],
    ['a pipe around two filters', row2, 'around', 'F2,F3', null, { F2: 0, F3: 0, P1: 1 }], ['a pipe around two filters', row2, 'around', 'F2,F3', false, { F2: 1, F3: 1, P1: 1 }],
    ['a thin pipe around a valve', thinV, 'around', 'V1', null, { V1: 1, P1: 1 }], ['a thin pipe around a valve', thinV, 'around', 'V1', true, { V1: 0, P1: 1 }], ['a thin pipe around a valve', thinV, 'around', 'V1', 'half', { V1: 0.5, P1: 1 }],
    ['a cooler in the pipe back to the tank', cooler, 'side', 'E1', null, { E1: 0, P1: 1, T1: 1 }], ['a cooler in the pipe back to the tank', cooler, 'side', 'E1', true, { E1: 1, P1: 1 }],
    ['a filter beside a closed loop', beside, 'side', 'F5', null, { F5: 0, P1: 1, H1: 1 }], ['a filter beside a closed loop', beside, 'side', 'F5', true, { F5: 1, P1: 1 }],
    ['a filter with a pump beside a closed loop', beside2, 'side', 'F5,P5', null, { F5: 0, P5: 0, P1: 1 }], ['a filter with a pump beside a closed loop', beside2, 'side', 'F5,P5', true, { F5: 1, P5: 1, P1: 1 }],
    ['two outlets, a valve in the first', hot, 'outlet', 'L2,L4', null, { V1: 0.5, T4: 0.5, P1: 1 }], ['two outlets, a valve in the first', hot, 'outlet', 'L2,L4', 'only', { V1: 1, T4: 0 }],
    ['three outlets, two of them in a row', hot3, 'outlet', 'L2,L4,L9', null, { P3: 0.333, E1: 0.333, E2: 0.333 }],
    ['a thin second stream', doses, 'streams', 'P1,P3', 'share', { P1: 1, P3: 0.022 }],
    ['a thin pipe around a heater', thin, 'around', 'E1', null, { E1: 1 }], ['a thin pipe around a heater', thin, 'around', 'E1', 'half', { E1: 0.5 }], ['a thin pipe around a heater', thin, 'around', 'E1', true, { E1: 0 }], ['half a pipe around a heater', part, 'around', 'E1', null, { E1: 0.604 }], ['half a pipe around a heater', part, 'around', 'E1', 'half', { E1: 0.604 }],
    ['a small dosing tank', dose, 'side', 'T3', null, { T3: 0 }], ['a small dosing tank', dose, 'side', 'T3', false, { T3: 0 }], ['a small dosing tank', dose, 'side', 'T3', true, { T3: 1, P1: 1 }],
  ]) {
    const first = derive(raw), find = (d) => d.questions.find((x) => x.kind === kind && x.tags.join() === tags), q = find(first), what = `${name}, answer ${value}`;
    if (!q) { check(false, `${name}: no question ${kind} ${tags}, only ${first.questions.map((x) => `${x.kind} ${x.tags}`)}`); continue; }
    check(q.assumed && q.options.some((o) => o.value === q.value), `${name}: the assumption is not marked`);
    const d = value === null ? first : derive(answer(first.graph, q, value)), g = d.graph;
    if (value !== null) check(q.options.some((o) => o.value === value) && find(d)?.value === value && !find(d).assumed, `${what}: shown as ${find(d)?.value}, assumed ${find(d)?.assumed}`);
    check(near(lost(g), 0), `${what}: does not run`); check(!errors(g).length, `${what}: ${errors(g)}`); check(JSON.stringify(derive(g).graph) === JSON.stringify(g), `${what}: deriving twice changes the result`);
    for (const [t, x] of Object.entries(want)) check(near(lost(g, ...t.split(' ')), x), `${what}: ${t} loses ${lost(g, ...t.split(' ')).toFixed(3)}, expected ${x}`);
  }
}
{ // an answer survives a standby and other names, and is asked again when a machine is gone
  const said = (g, kind, value) => { const d = derive(g); return derive(answer(d.graph, d.questions.find((q) => q.kind === kind), value)).graph; }, wells = plant(['"Well 1" > P1', '"Well 2" > P2', 'P1 > T2', 'P2 > @3']), trains = plant(['T1 > P1', '@1 > P2', 'P1 > F1', 'P2 > F2', 'F1 > T2', 'F2 > @5']);
  for (const [name, raw] of [['wells', wells], ['trains', trains]]) {
    const g = said(raw, 'alone', false), k = derive(keepStandby(suggestStandby(g, 'P1').graph)).graph; check(near(lost(k), 0) && near(lost(k, 'P1'), 0) && near(lost(k, 'P2'), 0.4), `${name} with a standby kept: ${lost(k)}, ${lost(k, 'P1')}, ${lost(k, 'P2')}`);
    const less = structuredClone(g); for (const t of ['P2', 'F2']) { const e = less.equipment.find((x) => x.tag === t); if (!e) continue; for (const l of less.lines.filter((x) => x.from.tag === t || x.to.tag === t)) removeLine(less, l); removeMachine(less, e); } const d = derive(less).graph; check(near(lost(d), 0) && near(lost(d, 'P1'), 1), `${name} without the second: runs at ${1 - lost(d)}`);
    const other = structuredClone(g); renameMachine(other, other.equipment.find((x) => x.tag === 'P2'), 'P9'); const o = derive(other); check(near(lost(o.graph, 'P9'), 0.4) && !o.questions.find((q) => q.kind === 'alone').assumed, `${name}: the answer is lost with a new name`);
  }
  const s = said(plant(['T1 > P1', 'T3 > P2', 'P1 > T4', 'P2 > @3:50'], ['V1 L3 10', 'V2 L4']), 'streams', 'share'), k = derive(keepStandby(suggestStandby(s, 'P1').graph)); check(near(lost(k.graph, 'P2'), 0.5) && !k.questions.find((q) => q.kind === 'streams').assumed, 'two streams: the answer is lost with a standby');
  // the same answer gives the same numbers, whatever was chosen before
  for (const [raw, ways] of [[plant(['T1 > P1', '@1 > P2 > 80', 'P1 > T2', 'P2 > @3 > 80']), [[false], [true, false]]], [plant(['T1 > P1 > 150', '@1 > P2 > 50', 'P1 > T2 > 150', 'P2 > @3 > 50']), [['only P1'], [true, 'only P1']]], [plant(['T1 > P1 > 200', '@1 > P2 > 150', '@1 > P3 > 80', 'P1 > T2 > 200', 'P2 > @4 > 150', 'P3 > @4 > 80']), [[3], [3, 1, 3], ['not P3', 2, 3]]]]) {
    const ends = ways.map((list) => { const g = list.reduce((x, v) => said(x, 'alone', v), raw); return ['P1', 'P2'].map((t) => lost(g, t).toFixed(3)).join(); }); check(new Set(ends).size === 1, `the way to an answer changes it: ${ends.join(' or ')}`);
  }
  // two outlets with names alike that hang on one row of machines: nothing is lost silently
  const two = derive(plant(['"Water" > E1.ci', 'E1.co > "Hot water 1"', '"Water" > E2.ci', 'E2.co > "Hot water 2"', '"Steam" > E1.hi', 'E1.ho > E2.hi', 'E2.ho > "Condensate"'], [], { goal: 'L2' })); check(two.questions.some((q) => q.kind === 'outlet' && q.assumed) && near(lost(two.graph, 'E2'), 0.5), `two outlets with names alike: E2 loses ${lost(two.graph, 'E2')}`);
  check(near(lost(derive(plant(['T1 > P1', 'P1 > F1', 'F1 > T2', '@3:70 > @1:30 > 50'])).graph, 'P1'), 1), 'a pipe back around a pump and a filter is no way around them');
  check(!derive(plant(['T1 > R1', 'R1 > T2', 'R1.vent > @2'], ['V1 L2 10', 'V2 L3'])).questions.some((q) => q.kind === 'streams'), 'a question about two outlets that are both needed');
}
{ // keeping a standby changes nothing for the others
  for (const raw of [plant(['T1 > P1', '@1 > P2', '@1 > P3', 'P1 > T2', 'P2 > @4', 'P3 > @4']), plant(['T1 > P1', 'T3 > @1', 'P1 > T2']), plant(['T1 > P1', 'P1 > F1', 'P1.out > T2'].slice(0, 2).concat('F1 > T2', '@1 > P2 > 50', 'P2 > @3 > 50')), derive(JSON.parse(fs.readFileSync('fixtures/cooling/graph.json'))).graph]) {
    const g = dropStandby(derive(raw).graph), before = sim.rank(model(g));
    for (const { tag, lost: x } of before) { if (x < 0.01) continue; const s = suggestStandby(g, tag); if (!s) continue; const k = keepStandby(s.graph), again = derive(k).graph;
      check(near(lost(again, tag), 0), `${tag} with ${s.tag} kept: loses ${lost(again, tag)}`);
      for (const r of before) check(lost(again, r.tag) > lost(k, r.tag) - 0.002 && lost(again, r.tag) < r.lost + 0.002, `${s.tag} kept: ${r.tag} loses ${lost(again, r.tag)} after deriving again, ${lost(k, r.tag)} with it and ${r.lost} without`); }
  }
  const c = derive(JSON.parse(fs.readFileSync('fixtures/cooling/graph.json'))).graph; check(near(lost(c, 'HALL-1'), 1), 'the server hall stops the output');
}
{ // the words at a machine that stopped
  const g = derive(JSON.parse(fs.readFileSync('fixtures/hydrogen/graph.json'))).graph, m = model(g), why = (down, t) => reasons(m, sim.solve(m, new Set([down])), down, t);
  check(why('P-502', 'EL-501A') === 'No lye circulation', `P-502 down, EL-501A says: ${why('P-502', 'EL-501A')}`);
  check(why('K-501', 'EL-501A') === 'Nothing takes its flow', `K-501 down, EL-501A says: ${why('K-501', 'EL-501A')}`);
  const c = derive(JSON.parse(fs.readFileSync('fixtures/cooling/graph.json'))).graph, k = model(c); check(reasons(k, sim.solve(k, new Set(['P-201'])), 'P-201', 'CH-101') === 'No condenser water', 'P-201 down, CH-101 gives another reason');
}
{ // the check must notice a wrong model
  const { graph: g } = derive(plant(['T1 > P1', 'P1 > T2'])); g.services[g.product].groups = g.services[g.product].groups.filter((q) => !('P1' in q.m)); g.stops = {};
  check(contradictions(g).join() === 'P1' && lint(g).some((p) => p.where === 'P1'), `a missing pump was not noticed: ${contradictions(g)}`);
}

// 4. Random plants: every answer to every question.
{
  const { answers, problems } = await import('./test-answers.mjs'); for (const p of problems(11, 90)) check(false, p); console.log(`${answers()} answers on random plants`);
}

// 5. Damaged and random drawings: never a crash, never a contradiction.
let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
const all = fs.readdirSync('fixtures').map((id) => strip(JSON.parse(fs.readFileSync(`fixtures/${id}/graph.json`)))); let n = 0, live = 0;
for (let i = 0; i < 600; i++) {
  const g = structuredClone(all[rnd(all.length)]);
  for (let k = 0; k <= rnd(3); k++) { const what = rnd(3); if (what === 0) g.lines.splice(rnd(g.lines.length), 1); else if (what === 1) g.equipment.splice(rnd(g.equipment.length), 1); else { const l = g.lines[rnd(g.lines.length)]; [l.from, l.to] = [l.to, l.from]; l.path.reverse(); } }
  if (rnd(2)) { const has = new Set(g.equipment.map((e) => e.tag)); for (let more = true; more;) { const ids = new Set(g.lines.map((l) => l.id)), before = g.lines.length; g.lines = g.lines.filter((l) => [l.from, l.to].every((E) => (!E.tag || has.has(E.tag)) && (!E.line || ids.has(E.line)))); more = g.lines.length < before; } }
  try { const d = derive(g).graph; n++; if (sim.solve(model(d)).out > 0.99 && reaches(d, new Set())) live++; const c = contradictions(d); check(!c.length, `damaged drawing ${i} (${g.id}): ${c}`); } catch (e) { check(false, `damaged drawing ${i} (${g.id}): ${e.stack.split('\n').slice(0, 3).join(' ')}`); }
}
// Random nets of pumps and filters, compared with a path search that knows nothing of pipes.
let pairs = 0;
for (let i = 0; i < 500; i++) {
  const N = 2 + rnd(4), edges = Array.from({ length: N }, (_, a) => [a, a + 1]); for (let k = rnd(4); k > 0; k--) { const a = rnd(N); edges.push([a, a + 1 + rnd(N - a)]); }
  const parts = edges.map(([a, b], k) => ({ a, b, tag: `${'PF'[rnd(2)]}${k + 1}${i % 2 ? 'A' : ''}` })), pipes = [];
  for (let j = 0; j <= N; j++) { // one pipe through every junction, the others branch off or join
    const ins = [...(j ? [] : ['T1']), ...parts.filter((p) => p.b === j).map((p) => p.tag)], outs = [...parts.filter((p) => p.a === j).map((p) => p.tag), ...(j === N ? ['T2'] : [])], main = pipes.push(`${ins[0]} > ${outs[0]}`);
    pipes.push(...ins.slice(1).map((t) => `${t} > @${main}`), ...outs.slice(1).map((t) => `@${main} > ${t}`));
  }
  const g = derive(plant(pipes, [], { goal: 'T2' })).graph, path = (down) => { const seen = new Set([0]); for (let k = 0; k <= N; k++) for (const p of parts) if (seen.has(p.a) && !down.includes(p.tag)) seen.add(p.b); return seen.has(N); };
  for (const p of parts) for (const q of parts) { pairs++; const down = [p.tag, q.tag], x = lost(g, ...down); check(path(down) ? x < 0.995 : x > 0.995, `random net ${i} without ${down}: loses ${x}; ${pipes}`); }
}
console.log(`${pairs} failures in random nets, ${cases.length} small plants, ${n} damaged drawings, ${live} of them still run`);
console.log(bad ? `${bad} problems` : 'all dependencies pass');
process.exit(bad ? 1 : 0);
