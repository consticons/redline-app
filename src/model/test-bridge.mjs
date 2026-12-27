// node --test src/model/test-bridge.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { derive } from '../../app/dependencies.js';
import { model } from '../../app/model.js';
import { lint, toPlant } from '../../app/adapter.js';
import { repair } from '../../app/files/repair.js';
import { rank } from '../engine/sim.js';
import { fromGraph, toGraph } from './bridge.js';
import { check } from './check.js';
import { typesOf } from './catalog.js';
import * as M from './plant.js';

const root = new URL('../../', import.meta.url), json = (f) => JSON.parse(fs.readFileSync(new URL(f, root))), fixtures = fs.readdirSync(new URL('fixtures', root)).sort();
const errors = (p) => check(p).filter((x) => x.level === 'error'), ranking = (g, fixed) => rank(model(g), fixed).map((x) => [x.tag, Math.round(x.lost * 1e4), Math.round(x.score * 1e4)]);
// The graph as the comparison sees it: without results, and without points in the middle of a straight piece.
const bare = (g) => { const o = structuredClone(g); for (const k of ['services', 'needs', 'stops', 'product', 'derived', 'starts', 'outlets', 'sheet']) delete o[k]; for (const l of o.lines) { delete l.service; l.path = l.path.filter((q, i, p) => !i || i === p.length - 1 || !((p[i - 1][0] === q[0] && q[0] === p[i + 1][0]) || (p[i - 1][1] === q[1] && q[1] === p[i + 1][1]))).map((q) => q.map((v) => Math.round(v * 100) / 100)); } return JSON.parse(JSON.stringify(o)); };

for (const id of fixtures) test(`${id}: there and back again without a loss`, () => {
  const g = derive(json(`fixtures/${id}/graph.json`)).graph, p = fromGraph(json(`fixtures/${id}/graph.json`)); assert.deepEqual(errors(p), []);
  const back = toGraph(JSON.parse(JSON.stringify(p))), a = bare(g), b = bare(back.graph); assert.deepEqual(back.uncertain, []);
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) assert.deepEqual(b[k], a[k], k);
  const again = derive(back.graph).graph; assert.deepEqual(lint(again).filter((x) => x.level === 'error'), []);
  for (const fixed of [false, true]) assert.deepEqual(ranking(again, fixed), ranking(g, fixed));
  assert.deepEqual(bare(toGraph(fromGraph(back.graph)).graph), b);
});

// Everything the readers find on the plans of tests/plans, together with their doubts.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { onDrawing } from '../../app/drawn.js';
import { aim } from '../../app/files/goal.js';
import { openPdf, readPdf } from '../../app/files/pdf.js';
import { readPlan } from '../../app/files/plan.js';
import { readSvg } from '../../app/files/svg.js';
const plans = fs.readdirSync(new URL('tests/plans', root)).filter((f) => /\.(svg|pdf)$/.test(f)).sort();
for (const f of plans) test(`${f}: what was read stays the same`, async (t) => {
  const bytes = fs.readFileSync(new URL(`tests/plans/${f}`, root)); let r;
  try {
    let shapes; if (f.endsWith('.svg')) shapes = readSvg(bytes.toString()); else { const { page, close } = await openPdf(new Uint8Array(bytes), pdfjs, { verbosity: 0 }); shapes = await readPdf(page, pdfjs); await close(); }
    const { plant, uncertain } = readPlan(shapes); r = aim(repair(plant, uncertain));
  } catch (e) { if (e.name !== 'FileError') throw e; return t.skip(e.message); }
  const g = onDrawing(r.graph); for (const x of [...g.lines, ...g.valves]) delete x.drawn;
  const p = JSON.parse(JSON.stringify(fromGraph(r.graph, r.uncertain))), back = toGraph(p), a = bare(g), b = bare(back.graph); assert.deepEqual(errors(p), []);
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) assert.deepEqual(b[k], a[k], k);
  assert.deepEqual(back.uncertain, r.uncertain); assert.deepEqual(ranking(derive(back.graph).graph), ranking(derive(g).graph));
  const other = p.doubts.filter((d) => d.code === 'other').map((d) => d.text); if (other.length) t.diagnostic(`other: ${other.join(' | ')}`);
});

const machine = (tag, type, x, y, more = {}) => ({ tag, type, name: tag, x, y, ...more }), pipe = (id, from, to, path, more = {}) => ({ id, dn: 80, service: '', from, to, path, ...more });
const small = (more = {}) => ({ id: 'small', name: 'Small', outputName: 'Water', derived: true, equipment: [machine('T-1', 'tank', 200, 300, { reliefValve: true }), machine('P-1A', 'pump', 600, 300), machine('P-1B', 'pump', 600, 500), machine('T-2', 'tank', 1200, 300, { reliefValve: false })], lines: [pipe('A', { tag: 'T-1', port: 'right' }, { tag: 'P-1A', port: 'in' }, [[245, 300], [570, 300]]), pipe('B', { tag: 'T-1', port: 'right' }, { tag: 'P-1B', port: 'in' }, [[245, 300], [400, 300], [400, 500], [570, 500]]), pipe('C', { tag: 'P-1A', port: 'out' }, { tag: 'T-2', port: 'left' }, [[630, 300], [1155, 300]]), pipe('D', { tag: 'P-1B', port: 'out' }, { line: 'C' }, [[630, 500], [800, 500], [800, 300]])], valves: [], instruments: [], services: {}, needs: {}, product: '', ...more });
test('lines at the same port meet in a junction and come apart again', () => {
  const g = small(), p = fromGraph(g); assert.deepEqual(errors(p), []); assert.equal(p.items.filter((x) => x.kind === 'junction').length, 2);
  const { graph } = toGraph(p); assert.deepEqual(graph.lines.map((l) => [l.id, l.from.tag, l.from.port, l.to.tag ?? l.to.line]), [['A', 'T-1', 'right', 'P-1A'], ['B', 'T-1', 'right', 'P-1B'], ['C', 'P-1A', 'out', 'T-2'], ['D', 'P-1B', 'out', 'C']]);
  assert.deepEqual(graph.equipment.map((e) => e.reliefValve), [true, undefined, undefined, false]); assert.deepEqual(ranking(derive(graph).graph), ranking(derive(g).graph));
});
test('answers and doubts keep their meaning when a machine is renamed', () => {
  const g = small({ answers: [{ kind: 'alone', tags: ['P-1A', 'P-1B'], loads: [0.6, 0.6] }] }), p = fromGraph(g, [{ where: 'P-1B', text: 'Its tag stands far away from it. Does it belong to this machine?' }, { where: 'A', text: 'No pipe size was found. DN 80 is assumed.' }]);
  assert.deepEqual(p.doubts.map((d) => d.code).sort(), ['size-missing', 'tag-far', 'ways-load']); assert.equal(M.valueOf(p, p.pipes.find((x) => p.lines[0].id === x.line), 'dn').by, 'typical');
  p.items.find((x) => x.tag === 'P-1B').tag = 'PU.7'; const back = toGraph(p); assert.deepEqual(back.graph.answers, [{ kind: 'alone', tags: ['P-1A', 'PU-7'], loads: [0.6, 0.6] }]); assert.deepEqual(back.uncertain.map((u) => u.where).sort(), ['A', 'PU-7']);
});
test('a new plant works in the old app: two sheets, relief valve, group', () => {
  const p = json('src/model/examples/two-sheets.json'), { graph, uncertain, ids, names } = toGraph(p), g = derive(repair({ ...graph, drawn: true }, uncertain).graph).graph;
  assert.deepEqual(lint(g).filter((x) => x.level === 'error'), []); for (const [id, name] of names) if (p.items.some((x) => x.id === id)) assert.equal(ids.get(name), id);
  const lost = Object.fromEntries(rank(model(g)).map((x) => [x.tag, Math.round(x.lost * 100) / 100])); assert.deepEqual(lost, { 'TV 102-03': 1, 'E-102': 1, 'T-101': 1, 'T-103': 1, 'P-101A': 0, 'P-101B': 0 });
  assert.equal(g.equipment.find((e) => e.tag === 'T-101').reliefValve, false); // the valve sits on the pipe in front of E-102, not on a tank
  assert.ok(uncertain.some((u) => /how many of these/.test(u.text)));
});
const circles = (lines) => { const by = new Map(lines.map((l) => [l.id, l])), goes = (l, seen) => seen.has(l.id) || [l.from, l.to].some((E) => by.has(E.line) && goes(by.get(E.line), new Set([...seen, l.id]))); return lines.filter((l) => goes(l, new Set())).map((l) => l.id); };
test('lines never branch off each other in a circle, the 3D stage cannot build that', () => {
  const build = (fed) => {
    const p = M.newPlant(), s = M.addSheet(p, { size: [1600, 900] }).id, add = (type, at, tag) => M.addItem(p, { type, tag, sheet: s, at }), pipe = (a, b) => M.addPipe(p, { from: a, to: b, sheet: s, path: [a.at, b.at] });
    const J = add('junction', [400, 300]), K = add('junction', [800, 300]), L = add('junction', [600, 600]); pipe(J, K); pipe(K, L); pipe(L, J);
    if (fed) { pipe(add('pump', [100, 300], 'P-1'), J); pipe(K, add('pump', [1300, 300], 'P-2')); } else for (const [x, tag, at] of [[J, 'P-1', [100, 300]], [K, 'P-2', [1300, 300]], [L, 'P-3', [600, 850]]]) pipe(x, add('pump', at, tag));
    return p;
  };
  for (const fed of [true, false]) { const { graph } = toGraph(build(fed)); assert.deepEqual(circles(graph.lines), []); if (graph.equipment.length) toPlant(derive(graph).graph); }
});
test('whatever is changed, the old app gets a graph that it can work with', () => {
  let s = 3; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647), pick = (a) => a[Math.floor(rnd() * a.length)], types = typesOf('equipment');
  for (let n = 0; n < 40; n++) {
    const p = json('src/model/examples/two-sheets.json');
    for (let i = 0; i < 12; i++) {
      const what = rnd(), q = pick(p.pipes);
      if (what < 0.4 && q) M.insert(p, q, { type: pick([...typesOf('valve'), 'reducer']), at: q.path ? pick(q.path) : undefined, tag: rnd() < 0.5 ? `V.${i}` : undefined });
      else if (what < 0.8 && q) M.addPipe(p, { from: M.branch(p, q, q.path?.[1]), to: { item: M.addItem(p, { type: pick(types), sheet: q.sheet, at: [rnd() * 1000, rnd() * 700] }), port: pick(['in', 'x', undefined]) } });
      else { const x = pick([...p.items, ...p.pipes]); if (x) M.remove(p, x); }
    }
    const { graph, uncertain } = toGraph(p); if (!graph.equipment.length) continue;
    assert.deepEqual(circles(graph.lines), [], `round ${n}`);
    const e = lint(derive(repair({ ...graph, drawn: true }, uncertain).graph).graph).filter((x) => x.level === 'error' && x.where !== 'Output'); assert.deepEqual(e, [], `round ${n}`);
    const direct = new Set(graph.lines.map((l) => l.id)); assert.equal(direct.size, graph.lines.length); for (const l of graph.lines) for (const E of [l.from, l.to]) assert.ok(E.label || graph.equipment.some((x) => x.tag === E.tag) || direct.has(E.line));
  }
});
test('a ring main and a relief branch lose the same in the old view', () => {
  const build = (ring) => {
    const p = M.newPlant(), s = M.addSheet(p, { size: [1600, 900] }).id, add = (type, tag, at) => M.addItem(p, { type, tag, sheet: s, at }), pipe = (a, b, line) => M.addPipe(p, { from: a, to: b, sheet: s, line, path: [a.at, b.at] });
    const P = add('pump', 'P-1', [100, 450]), U = add('consumer', 'U-1', [1400, 450]), J = add('junction', undefined, [400, 450]);
    if (ring) { const K = add('junction', undefined, [800, 200]), L = add('junction', undefined, [800, 700]), line = M.addLine(p, { number: 'R' }); pipe(J, K, line); pipe(K, L, line); pipe(L, J, line); pipe(P, J); pipe(K, U); }
    else { const V = add('valve-relief', 'SV-1', [400, 200]), W = add('connector-waste', undefined, [600, 200]); pipe(P, J); pipe(J, V); pipe(V, W); pipe(J, U); }
    p.purpose = { at: [U.id] }; return p;
  };
  for (const ring of [false, true]) { const { graph } = toGraph(build(ring)), g = derive(graph).graph; toPlant(g); const lost = Object.fromEntries(rank(model(g)).map((x) => [x.tag, x.lost])); assert.equal(Math.round(lost['P-1']), 1, `${ring ? 'ring' : 'relief'}: ${JSON.stringify(graph.lines.map((l) => [l.id, l.from, l.to]))}`); }
});
test('a valve at the end of a pipe does not turn into the label of that end', () => {
  const p = M.newPlant(), s = M.addSheet(p, { size: [1600, 900] }).id, add = (type, tag, at) => M.addItem(p, { type, tag, sheet: s, at }), pipe = (a, b) => M.addPipe(p, { from: a, to: b, sheet: s, path: [a.at, b.at] });
  const T = add('tank', 'T-1', [100, 300]), P = add('pump', 'P-1', [700, 300]), J = add('junction', undefined, [400, 300]), V = add('valve', 'V-9', [400, 600]); pipe(T, J); pipe(J, P); pipe(J, V);
  const back = fromGraph(toGraph(p).graph); assert.ok(!back.items.some((i) => i.label === 'V-9')); assert.deepEqual(back.items.filter((i) => i.kind === 'connector').map((i) => i.type), ['connector-open']);
});

test('where a standby branch leaves the main pipe, the tee belongs to the main pipe', () => {
  const graph = { equipment: [{ tag: 'T-1', type: 'tank', x: 0, y: 0 }, { tag: 'T-2', type: 'tank', x: 100, y: 0 }, { tag: 'P-1', type: 'pump', x: 50, y: 50, standby: true }], lines: [
    { id: 'M', from: { tag: 'T-1', port: 'front' }, to: { tag: 'T-2', port: 'left' }, path: [[0, 0], [100, 0]] },
    { id: 'S', from: { line: 'M' }, to: { tag: 'P-1', port: 'in' }, path: [[50, 0], [50, 50]], standby: true },
    { id: 'S2', from: { line: 'S' }, to: { label: 'x' }, path: [[50, 25], [90, 25]], standby: true },
  ], valves: [] };
  const tees = fromGraph(graph).items.filter((i) => i.kind === 'junction');
  assert.deepEqual(tees.map((j) => [j.at, !!j.standby]).sort(), [[[50, 0], false], [[50, 25], true]].sort());
});
