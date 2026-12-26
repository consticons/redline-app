// node --test src/model/test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { Validator } from '@cfworker/json-schema';
import { CATALOG, KINDS } from './catalog.js';
import { check, mismatches } from './check.js';
import { DOUBTS } from './doubts.js';
import * as M from './plant.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(f, import.meta.url))), SCHEMA = read('./plant.schema.json'), example = () => read('./examples/two-sheets.json');
const strict = new Validator(SCHEMA, '2020-12'), fine = (p) => { assert.deepEqual(strict.validate(JSON.parse(JSON.stringify(p))).errors.slice(-2), []); assert.deepEqual(check(p).filter((x) => x.level === 'error'), []); };
const errors = (p) => check(p).filter((x) => x.level === 'error').map((x) => x.code);

test('the example is a plant without errors', () => { fine(example()); assert.deepEqual(check(example()), []); for (const d of example().doubts) assert.ok(d.code in DOUBTS); });
test('the catalogue is complete', () => { for (const [k, c] of Object.entries(CATALOG)) { assert.ok(KINDS.includes(c.kind), k); assert.ok(c.label && c.ports, k); for (const [role, circuit] of Object.values(c.ports)) assert.ok(['in', 'out', 'any'].includes(role) && circuit > 0, k); } });
test('our own schema check agrees with a complete one', () => {
  let s = 5; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647), pick = (a) => a[Math.floor(rnd() * a.length)], junk = [null, 0, -1, '', 'x y', [], {}, true, [[1, 2]], 'pump', 1e9]; let refused = 0;
  const paths = (x, at = []) => (x && typeof x === 'object' ? Object.keys(x).flatMap((k) => [[...at, k], ...paths(x[k], [...at, k])]) : []);
  for (let i = 0; i < 1500; i++) {
    const p = example(), way = pick(paths(p)), o = way.slice(0, -1).reduce((x, y) => x[y], p), last = way.at(-1);
    if (rnd() < 0.3) { if (Array.isArray(o)) o.splice(last, 1); else delete o[last]; } else if (rnd() < 0.2 && !Array.isArray(o)) o.extra = 1; else o[last] = structuredClone(pick(junk));
    const want = strict.validate(p).valid, got = mismatches(p).length === 0; assert.equal(got, want, `${way.join('.')} = ${JSON.stringify(o[last])}`); if (!want) refused++; check(p); // must never throw
  }
  assert.ok(refused > 500);
});

const line = () => { const p = M.newPlant({ name: 'T' }), s = M.addSheet(p, { size: [1000, 500] }), a = M.addItem(p, { type: 'tank', sheet: s.id, at: [100, 100] }), b = M.addItem(p, { type: 'pump', sheet: s.id, at: [900, 100] }), l = M.addLine(p, { number: 'L-1' }), q = M.addPipe(p, { from: { item: a, port: 'out' }, to: { item: b, port: 'in' }, sheet: s.id, line: l, path: [[100, 100], [900, 100]] }); return { p, s, a, b, l, q }; };
test('valves and branches split a pipe, the order along it is clear', () => {
  const { p, s, q, a, b } = line(), v = M.insert(p, q, { type: 'valve-ball', tag: 'HV-1', at: [500, 104] });
  const j = M.branch(p, q, [300, 100]), t = M.addItem(p, { type: 'tank' }), side = M.addPipe(p, { from: j, to: { item: t, port: 'in' }, sheet: s.id, path: [[300, 100], [300, 400]] });
  fine(p); const [run, other] = M.runsOf(p); assert.equal(M.runsOf(p).length, 2);
  assert.equal(run.pipes.length, 3); assert.equal(run.from.item, a.id); assert.equal(run.to.item, b.id); assert.deepEqual(run.path[0].points.at(-1), [900, 100]);
  assert.deepEqual(run.on.map((x) => [x.item, Math.round(x.t * 100)]), [[v.id, 50]]); assert.deepEqual(run.branches.map((x) => [x.item, Math.round(x.t * 100), x.run, x.end]), [[j.id, 25, side.id, 'from']]); assert.equal(other.id, side.id);
  assert.equal(M.branch(p, q, [300, 100]).id, j.id); // the same place again
});
test('two pipes never share a port', () => { const { p, a, b } = line(), two = M.addPipe(p, { from: { item: a, port: 'out' }, to: b }); assert.equal(two.from.port, 'out-2'); assert.equal(two.to.port, undefined); fine(p); });
test('what is measured stays at its place when a pipe is split', () => { const { p, q } = line(), t = M.addItem(p, { type: 'instrument', letters: 'TI' }), g = M.addSignal(p, { from: q, to: t, kind: 'measures', path: [[800, 100], [800, 40]] }); M.insert(p, q, { type: 'valve', at: [500, 100] }); assert.notEqual(g.from, q.id); assert.equal(p.pipes.find((x) => x.id === g.from).to.item, p.items[1].id); fine(p); });
test('runs go on over two sheets and past a relief valve', () => {
  const p = example(), runs = M.runsOf(p), main = runs.find((r) => r.pipes.some((x) => x.id === 'p-9')); assert.ok(main.pipes.some((x) => x.id === 'p-8')); assert.deepEqual(main.path.map((x) => x.sheet), ['s-1', 's-2']);
  assert.deepEqual(runs.flatMap((r) => r.pipes.map((x) => x.id)).sort(), p.pipes.map((x) => x.id).sort()); assert.ok(main.branches.some((b) => b.item === 'i-j3'));
});
test('a pipe drawn against the flow does not break a run', () => { const { p, q } = line(); M.insert(p, q, { type: 'valve', at: [500, 100] }); const last = p.pipes[1]; [last.from, last.to] = [last.to, last.from]; last.path.reverse(); const [run] = M.runsOf(p); assert.equal(M.runsOf(p).length, 1); assert.equal(run.pipes.filter((x) => x.back).length, 1); assert.ok(check(p).some((x) => x.code === 'flow-clash')); });
test('taking parts out', () => {
  const { p, q, a, b } = line(), v = M.insert(p, q, { type: 'valve', at: [500, 100] }); M.addDoubt(p, { on: v, code: 'no-tag' }); M.remove(p, v);
  assert.equal(p.pipes.length, 1); assert.deepEqual([p.pipes[0].from.item, p.pipes[0].to.item, p.doubts.length], [a.id, b.id, 0]); assert.deepEqual(p.pipes[0].path, [[100, 100], [500, 100], [900, 100]]); fine(p);
  M.remove(p, b); assert.equal(p.items.at(-1).type, 'connector-open'); fine(p); M.remove(p, p.pipes[0]); assert.deepEqual(p.items.map((x) => x.id), [a.id]); assert.deepEqual(a.ports, []); fine(p);
});
test('random changes never break a plant', () => {
  let s = 11; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647), pick = (a) => a[Math.floor(rnd() * a.length)], types = Object.keys(CATALOG).filter((t) => CATALOG[t].kind === 'equipment');
  for (let n = 0; n < 60; n++) {
    const p = example();
    for (let i = 0; i < 25; i++) {
      const what = rnd(), pipe = pick(p.pipes);
      if (what < 0.2) M.addItem(p, { type: pick(types) }); else if (what < 0.4 && pipe) M.insert(p, pipe, { type: pick(['valve-check', 'valve', 'valve-3way', 'reducer']), at: pipe.path ? pick(pipe.path) : undefined });
      else if (what < 0.6 && pipe) M.addPipe(p, { from: M.branch(p, pipe, pipe.path?.[1]), to: { item: pick(p.items.filter((x) => x.kind === 'equipment')) ?? M.addItem(p, { type: 'pump' }), port: 'in' } });
      else { const x = pick([...p.items, ...p.pipes, ...p.lines, ...p.signals]); if (x) M.remove(p, x); }
      fine(p); assert.deepEqual(M.runsOf(p).flatMap((r) => r.pipes.map((x) => x.id)).sort(), p.pipes.map((x) => x.id).sort());
    }
  }
});
test('values come with their origin, a pipe asks its line', () => { const p = example(); assert.deepEqual([M.valueOf(p, 'p-1', 'dn').value, M.valueOf(p, 'p-11', 'dn').by, M.valueOf(p, 'p-1', 'pressure')], [80, 'typical', null]); });
test('what is wrong gets a code', () => {
  const bad = (fn) => { const p = example(); fn(p); return errors(p); };
  assert.deepEqual(bad((p) => { p.pipes[0].to = { item: 'nobody' }; }), ['missing-ref']); assert.ok(bad((p) => { p.items[1].id = 'i-t1'; }).includes('id-twice')); assert.deepEqual(bad((p) => { p.version = 1; }), ['format']);
  assert.deepEqual(bad((p) => { p.items[0].props.height = 3; delete p.items[0].origin['*']; }), ['no-origin']); assert.deepEqual(bad((p) => { p.items[2].kind = 'valve'; }), ['type']); assert.deepEqual(bad((p) => { p.pipes[2].to = { ...p.pipes[1].to }; }), ['port-shared']); assert.deepEqual(errors(null), ['format']);
});
