// Every change of the editor, on the examples and on a deliberately wrong graph.
// After each one the plant must still be calculable, without hanging lines.
import fs from 'fs'; import { Worker, isMainThread, workerData, parentPort } from 'worker_threads';
import * as edit from './edit.js'; import { derive } from './dependencies.js'; import { toPlant } from './adapter.js'; import { dropStandby, withStandby } from './standby.js'; import { model } from './model.js';
import { TYPES } from '../src/scene/types.js'; import * as sim from '../src/engine/sim.js';

// Building pipes in 3D is the slow part, so it runs beside the rest.
if (!isMainThread) { const loose = toPlant(workerData, { gaps: [1.7] }).plant.pipes.filter((q) => (!q.from && !q.ja && !q.start2) || (!q.to && !q.jb && !q.end2)).map((q) => q.id); parentPort.postMessage(loose); process.exit(0); }
const queue = [], build = (g, name) => queue.push([withStandby(structuredClone(g)), name]);
const inWorker = (g) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: g }); w.on('message', ok); w.on('error', no); });

let bad = 0; const check = (ok, text) => { if (!ok) { bad++; console.log('  !', text); } };
const load = (id) => edit.prepare(derive(dropStandby(JSON.parse(fs.readFileSync(`fixtures/${id}/graph.json`)))).graph), IDS = fs.readdirSync('fixtures').sort();
const again = (g) => derive(g).graph, m = (g, tag) => g.equipment.find((e) => e.tag === tag), l = (g, id) => g.lines.find((x) => x.id === id);
const lost = (g, tag) => 1 - sim.solve(model(g), new Set([tag])).out, errors = (g) => edit.check(g).filter((p) => p.level === 'error').map((p) => `${p.where}: ${p.text}`);

// Lines start and end where they should, only with straight pieces, valves on them.
function sound(g, name) {
  for (const x of g.lines) {
    for (let i = 1; i < x.path.length; i++) check(Math.abs(x.path[i][0] - x.path[i - 1][0]) < 0.02 || Math.abs(x.path[i][1] - x.path[i - 1][1]) < 0.02, `${name} ${x.id}: a slanted piece`);
    for (const [E, p] of [[x.from, x.path[0]], [x.to, x.path.at(-1)]]) {
      const e = E.tag && m(g, E.tag);
      if (e) { const q = TYPES[e.type].n2(e.options || {})[E.port2 || E.port]; check(q && Math.hypot(e.x + q[0] - p[0], e.y + q[1] - p[1]) < 0.6, `${name} ${x.id}: does not reach ${E.tag}.${E.port}`); check(TYPES[e.type].n3(e.options || {})[E.port], `${name} ${x.id}: ${E.tag} has no port ${E.port}`); }
      if (E.line) check(l(g, E.line) && edit.nearest(l(g, E.line).path, p).d < 0.6, `${name} ${x.id}: does not touch ${E.line}`);
    }
  }
  for (const v of g.valves) check(l(g, v.line) && edit.nearest(l(g, v.line).path, [v.x, v.y]).d < 0.6, `${name} ${v.tag || 'valve'}: not on ${v.line}`);
}

for (const t in TYPES) if (!['frame', 'rack'].includes(t)) check(String(Object.keys(TYPES[t].n3({})).sort()) === String(edit.portsOf(t).map((p) => p.port).sort()), `${t}: ports without a name`);

// 1. The examples come through untouched and without a complaint.
for (const id of IDS) {
  const raw = JSON.parse(fs.readFileSync(`fixtures/${id}/graph.json`)), g = load(id), want = dropStandby(raw);
  check(JSON.stringify(g.lines.map((x) => x.path)) === JSON.stringify(want.lines.map((x) => x.path)) && JSON.stringify(g.valves.map((v) => [v.x, v.y])) === JSON.stringify(want.valves.map((v) => [v.x, v.y])), `${id}: opening it changes the drawing`);
  check(!edit.check(g).length, `${id}: ${edit.check(g).map((p) => `${p.where}: ${p.text}`)}`);
  sound(g, id);
}

// 2. Single changes.
{
  const g = load('skid');
  edit.renameMachine(g, m(g, 'P-701'), 'P-799'); check(l(g, 'W-701').to.tag === 'P-799' && l(g, 'W-702').from.tag === 'P-799', 'renaming a machine takes its lines along');
  edit.renameMachine(g, m(g, 'T-702'), 'T-9'); check(g.goal === 'T-9', 'renaming the goal');
  edit.renameLine(g, l(g, 'W-702'), 'W-1'); check(l(g, 'W-703').from.line === 'W-1' && g.valves[0].line === 'W-1', 'renaming a line takes branches and valves along');
  check(edit.badName(g, 'W-1') && edit.badName(g, '') && edit.badName(g, 'a.b') && !edit.badName(g, 'T-9', 'T-9'), 'bad names are refused');
  let h = again(g); check(lost(h, 'P-799') === 1 && !errors(h).length, 'the renamed plant still works'); sound(h, 'renamed');

  const pair = h; h = structuredClone(h); edit.removeMachine(h, m(h, 'F-701B')); h = again(h); edit.resetShares(pair, h); h = again(h); check(!l(h, 'W-703').to.tag && lost(h, 'F-701A') === 1, 'without its twin the filter stops the plant');
  edit.removeLine(h, l(h, 'W-703')); edit.removeLine(h, l(h, 'W-705')); h = again(h); check(!edit.check(h).length, `after removing the open lines: ${edit.check(h).map((p) => p.text)}`);
  const f = edit.addMachine(h, 'filter', 760, 640); check(f.tag === 'F-702', `new tag ${f.tag}`);
  edit.addLine(h, { line: 'W-1' }, { tag: f.tag }); edit.addLine(h, { tag: f.tag }, { line: 'W-704' }); h = again(h); sound(h, 'filter back');
  check(!errors(h).length && lost(h, 'F-701A') < 0.5, `a new filter beside the old one: ${lost(h, 'F-701A')} ${errors(h)}`);
  edit.setType(h, m(h, 'P-799'), 'compressor'); h = again(h); sound(h, 'type'); check(m(h, 'P-799').type === 'compressor' && lost(h, 'P-799') === 1, 'another type');
  edit.moveMachine(h, m(h, 'P-799'), 420, 700); sound(h, 'moved');
  const v = edit.addValve(h, l(h, 'W-706')); h = again(h); sound(h, 'valve'); check(lost(h, v.tag) === 1, 'a new valve counts');
  const at = l(h, 'S-701'); edit.turnAround(h, at); check(at.to.label === 'Steam' && at.from.tag === 'E-701' && at.from.port === 'ho', `turned around: ${JSON.stringify(at.from)}`); sound(h, 'turned');
  m(h, 'P-799').mtbf = 1; check(sim.rank(model(h))[0].tag === 'P-799' && sim.rank(model(h))[0].mtbf === 1, 'the typical life can be changed');
}

// A wrong type and back must not mix up two circuits, neither with what the editor
// remembers nor for a symbol that a reader could not name. And a machine whose
// twin is gone is assumed to carry the plant alone again.
for (const id of IDS) for (const e0 of load(id).equipment) for (const via of ['generic', 'stx', 'tank']) {
  const g = load(id), e = m(g, e0.tag), ends = () => JSON.stringify(edit.linesAt(g, m(g, e0.tag)).map(({ l: x, side }) => [x.id, side, x[side].port, x[side].port2])), was = ends();
  edit.setType(g, e, via); edit.setType(g, e, e0.type); check(ends() === was, `${id} ${e0.tag} via ${via}: ${was} became ${ends()}`); check(JSON.stringify(e.options) === JSON.stringify(e0.options), `${id} ${e0.tag}: size lost`); sound(g, `${id} ${e0.tag} via ${via}`);
}
{ const g = load('cooling'), e = m(g, 'CH-101'), at = edit.linesAt(g, e), was = at.map(({ l: x, side }) => x[side].port).join(); e.type = 'generic'; for (const { l: x, side } of at) x[side] = { tag: e.tag, port: side === 'to' ? 'left' : 'right' }; const guessed = edit.setType(g, e, 'chiller'); check(guessed && at.map(({ l: x, side }) => x[side].port).join() === was, 'an unknown symbol becomes a chiller with the right connections'); }
{ const a = load('skid'), b = structuredClone(a); edit.removeMachine(b, m(b, 'F-701B')); let c = again(b); check(edit.check(c).some((p) => p.where === 'F-701A' && /70%/.test(p.text)), 'a plant that is too weak is reported'); check(edit.resetShares(a, c).join() === 'F-701A', 'the share is reset'); c = again(c); check(sim.solve(model(c)).out === 1, 'the last filter carries the plant'); }

// 3. A deliberately wrong graph: wrong type, same tag twice, line to nowhere,
// line on a missing line, a machine that is not there, valve on a missing line.
{
  let g = JSON.parse(fs.readFileSync('fixtures/skid/graph.json'));
  m(g, 'E-701').type = 'mixer'; m(g, 'F-701B').tag = 'F-701A'; g.lines.find((x) => x.id === 'W-705').from.tag = 'F-701A'; g.lines.find((x) => x.id === 'W-703').to.tag = 'F-701A';
  l(g, 'W-701').to = { tag: 'P-999', port: 'in' }; l(g, 'W-703').from = { line: 'W-777' }; g.valves[0].line = 'W-888'; g.valves[1].line = 'W-889';
  for (const k of ['services', 'needs', 'product']) delete g[k];
  g = edit.prepare(g); const list = edit.check(g); check(list.filter((p) => p.level === 'error').length >= 6 && list.every((p) => p.at), `every problem leads somewhere: ${JSON.stringify(list.filter((p) => !p.at))}`);
  edit.renameMachine(g, g.equipment[3], 'F-701B'); check(l(g, 'W-703').to.tag === 'F-701B' && l(g, 'W-705').from.tag === 'F-701B' && l(g, 'W-702').to.tag === 'F-701A', 'the right lines follow the second of two equal tags');
  edit.setType(g, m(g, 'E-701'), 'hx'); edit.setEnd(g, l(g, 'W-701'), 'to', { tag: 'P-701' }); edit.setEnd(g, l(g, 'W-703'), 'from', { line: 'W-702' });
  edit.moveValve(g, g.valves[0], l(g, 'W-702')); edit.moveValve(g, g.valves[1], l(g, 'W-706'));
  g = again(g); sound(g, 'repaired'); check(!edit.check(g).length, `repaired: ${edit.check(g).map((p) => `${p.where}: ${p.text}`)}`);
  for (const t of ['P-701', 'E-701', 'TV-701']) check(lost(g, t) === 1, `repaired: ${t} loses ${lost(g, t)}`);
  build(g, 'repaired');
}

// 4. A plant drawn from nothing, with a machine of unknown type.
{
  let g = edit.prepare({ id: 'new', name: 'New', outputName: 'Water', product: '' }); check(errors(g).length, 'an empty plant is refused');
  const put = (t, x) => edit.addMachine(g, t, x, 450).tag, tags = [put('tank', 200), put('pump', 500), put('generic', 800), put('tank', 1300)];
  check(edit.addLine(g, { tag: tags[0] }, { label: 'Drain' }).to.label === 'Drain', 'a line into the open'); g.lines.pop();
  tags.slice(1).forEach((t, i) => edit.addLine(g, { tag: tags[i] }, { tag: t }));
  g = again(g); sound(g, 'new'); check(!errors(g).length && lost(g, tags[1]) === 1 && lost(g, tags[2]) === 1, `new plant: ${errors(g)}`);
  check(edit.check(g).some((p) => /Unknown symbol/.test(p.text)), 'the unknown machine is marked'); build(g, 'new');
}

// 5. Lines that hang on each other are reported, not built.
{ const g = load('skid'); l(g, 'W-702').from = { line: 'W-703' }; check(errors(g).some((t) => /Hangs on itself/.test(t)), 'a circle of lines'); check(edit.hangingOn(load('skid'), l(load('skid'), 'W-702')) instanceof Set, 'hanging lines'); }

// 6. Many random changes. Nothing may crash, and what has no error must be buildable.
{ // a deleted line takes the doubts about its valves with it, others stay
  const g = load('skid'), before = structuredClone(g), v = g.valves.find((x) => x.tag), about = [v.tag, 'P-701', 'Plant'].map((where) => ({ where, text: '?' }));
  edit.removeLine(g, l(g, v.line)); check(edit.doubtsLeft(before, g, about).map((u) => u.where).join() === 'P-701,Plant', 'a doubt about a deleted valve stays');
  const open = load('skid'); edit.removeMachine(open, m(open, 'P-701')); check(edit.check(open).filter((p) => /is open\. Redline assumes that it goes on outside/.test(p.text)).length === 2, 'an open end does not say what is assumed');
  // and that is how it is calculated, whether a text stands at the open end or not
  for (const [id, line, side, tag] of [['distillation', 'B-401', 'to', 'P-402'], ['cooling', 'L-121', 'from', 'V-101']]) for (const E of [{}, { label: 'Open end' }]) {
    let x = load(id); edit.setEnd(x, l(x, line), side, E); x = again(x); check(lost(x, tag) === 0, `${id}: ${tag} still stops the plant although ${line} is open`);
  }
}
{ // drawing a line by hand: both ends stay connected, what hangs on it follows, and back is back
  const g = load('skid'); let moved = 0, tried = 0;
  for (const x of g.lines) for (let i = 0; i < x.path.length - 1; i++) for (const by of [-60, 45]) {
    const h = structuredClone(g), y = l(h, x.id), [a, b] = [y.path[i], y.path[i + 1]], ends = JSON.stringify([y.from, y.to]); tried++;
    const before = JSON.stringify(h), ok = edit.bend(h, y, i, [(a[0] + b[0]) / 2 + by, (a[1] + b[1]) / 2 + by]);
    if (!ok) { check(JSON.stringify(h) === before, `${x.id}.${i}: refused, but changed`); continue; }
    moved++; sound(h, `pulled ${x.id}.${i} by ${by}`); check(JSON.stringify([y.from, y.to]) === ends, `${x.id}: pulled off its connection`); check(!errors(again(h)).length, `pulled ${x.id}: ${errors(again(h))}`);
  }
  check(moved > tried * 0.6, `only ${moved} of ${tried} pieces can be pulled`);
  const h = structuredClone(g), y = l(h, 'W-702'), was = String(y.path), i = 0; edit.bend(h, y, i, [y.path[0][0] + 70, 540]); check(String(y.path) !== was, 'the first piece moves');
}
{ // what is printed keeps its marks when only the direction, the type or a connection changes
  const g = load('skid'), y = l(g, 'W-706'), path = y.path.map((p) => [p[0], p[1] + 3]); y.drawn = { path, now: String(y.path) };
  edit.turnAround(g, y); check(String(y.drawn.path) === String(path.slice().reverse()) && y.drawn.now === String(y.path), 'a line that is turned around leaves the drawing');
  edit.turnAround(g, y); check(String(y.drawn.path) === String(path) && y.drawn.now === String(y.path), 'and back');
}
{ // the two streams of a heat exchanger
  const g = load('pharma'), e = m(g, 'E-301'), was = edit.streamsOf(g, e)?.map((p) => p.map((x) => x.id).join()); check(was?.length === 2, 'the streams of E-301');
  edit.swapStreams(g, e); const now = edit.streamsOf(g, e).map((p) => p.map((x) => x.id)); sound(g, 'other streams'); check(was[0].split(',')[1] === now[1][1] && was[0].split(',')[0] === now[0][0], `streams: ${was} then ${now}`);
  edit.swapStreams(g, e); check(String(edit.streamsOf(g, e).map((p) => p.map((x) => x.id).join())) === String(was), 'swapping twice'); sound(g, 'streams back');
}
{ // where the product arrives follows what is done to that place
  const g = load('skid'), x = l(g, 'W-706'); edit.setEnd(g, x, 'to', { label: 'Out' }); g.goal = 'W-706'; g.goalBy = 'you';
  const a = structuredClone(g); edit.setEnd(a, l(a, 'W-706'), 'to', { tag: 'T-702' }); edit.keepGoal(g, a); check(a.goal === 'T-702' && a.goalBy === 'you', `the end is connected, the goal is ${a.goal}`);
  const b = structuredClone(g); edit.removeLine(b, l(b, 'W-706')); edit.keepGoal(g, b); check(!b.goal && !b.goalBy, 'the chosen end is gone');
  const c = structuredClone(g); edit.renameLine(c, l(c, 'W-706'), 'X'); edit.keepGoal(g, c); check(c.goal === 'X' && c.goalBy === 'you', 'the chosen end is renamed');
}
{ // the answers to the points: leaving an open end as it is settles it
  const g = load('skid'); edit.removeMachine(g, m(g, 'F-701B')); const p = edit.check(g).filter((x) => /is open/.test(x.text)); check(p.length === 2 && p.every((x) => edit.answers(x, g).ok && ['from', 'to'].includes(edit.answers(x, g).fix.field)), 'answers to an open end');
  for (const x of p) edit.accept(g, x, []); check(!edit.check(g).some((x) => /is open/.test(x.text)), 'an accepted open end is still listed');
  const two = [{ where: 'P-701', text: 'A' }, { where: 'P-701', text: 'B' }]; check(edit.accept(g, { where: 'P-701', text: 'A' }, two).map((u) => u.text).join() === 'B', 'one answer settles one doubt only');
  const say = (where, text) => { const q = edit.check(g, [{ where, text }]).find((x) => x.text === text); return edit.answers(q, g); };
  check(say('W-701', 'No arrow was found. The flow direction is a guess.').fix.do === 'turn' && say('E-701', 'x').ok && edit.answers({ level: 'unsure', where: 'E-301', at: { kind: 'machine', i: load('pharma').equipment.findIndex((x) => x.tag === 'E-301') }, text: 'Please check which two lines belong together here. Read as one stream: A to B.' }, load('pharma')).fix.do === 'swap', 'direct answers');
  check(say('Plant', 'The drawing does not say what the plant is for. T-702 is assumed, you can change it.').fix.do === 'goal' && say('Plant', '3 lines have no pipe size.').fix === null, 'answers about the plant');
}
let seed = 7; const rnd = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; }, any = (a) => a[rnd(a.length)];
let steps = 0;
for (const id of IDS) for (let run = 0; run < 6; run++) {
  let g = load(id); const log = [];
  for (let i = 0; i < 25; i++) {
    const e = any(g.equipment), x = any(g.lines), op = rnd(11), y = any(g.lines.filter((q) => x && !edit.hangingOn(g, x).has(q))); if (!e || !x) break; log.push(`${op} ${e.tag} ${x.id}`);
    try {
      if (op === 0) edit.setType(g, e, any(edit.KINDS).type);
      if (op === 1) edit.moveMachine(g, e, rnd(1600), rnd(900));
      if (op === 2 && i % 3 === 0) edit.removeMachine(g, e);
      if (op === 3 && i % 3 === 0) edit.removeLine(g, x);
      if (op === 4) edit.addMachine(g, any(edit.KINDS).type, rnd(1600), rnd(900));
      if (op === 5) edit.addLine(g, { tag: e.tag }, rnd(3) ? { tag: any(g.equipment).tag } : { line: x.id });
      if (op === 6) edit.setEnd(g, x, any(['from', 'to']), rnd(3) || !y ? { tag: e.tag } : { line: y.id });
      if (op === 7) edit.turnAround(g, x);
      if (op === 8) edit.addValve(g, x);
      if (op === 9) edit.bend(g, x, rnd(x.path.length - 1), [rnd(1600), rnd(900)]);
      if (op === 10) edit.swapStreams(g, e);
      g = again(g); edit.check(g); sound(g, `random ${id} ${run} step ${i} (${log.at(-1)})`); steps++;
    } catch (err) { check(false, `random ${id} ${run}: ${log.join(', ')}: ${err.stack.split('\n').slice(0, 3).join(' ')}`); break; }
  }
  if (run < 2 && !errors(g).length) build(g, `random ${id} ${run}`);
}
const count = queue.length;
await Promise.all([0, 1, 2].map(async () => { for (let q; (q = queue.shift());) try { const loose = await inWorker(q[0]); if (!q[1].startsWith('random')) check(!loose.length, `${q[1]}: ${loose} hangs loose in 3D`); } catch (e) { check(false, `${q[1]} cannot be built: ${e.message}`); } }));
console.log(`editor: ${steps} random changes, ${count} plants built`);
process.exit(bad ? 1 : 0);
