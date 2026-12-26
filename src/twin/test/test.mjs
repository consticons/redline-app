import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { layout } from '../layout.js';
import { mesh } from '../mesh.js';
import { sizeOf } from '../sizes.js';
import { clashes } from './clash.mjs';
import { trains } from './plants.mjs';
import { fromGraph } from '../../model/bridge.js';
import { newPlant, addSource, addSheet, addItem, addPipe } from '../../model/plant.js';
import { derive } from '../../../app/dependencies.js';

const fixture = (id) => fromGraph(derive(JSON.parse(fs.readFileSync(new URL(`../../../fixtures/${id}/graph.json`, import.meta.url)))).graph, []);
const clean = (plant) => { const places = layout(plant); assert.deepEqual(clashes(plant, places), []); mesh(plant, places); return places; };
const machines = (p) => p.items.filter((i) => i.kind === 'equipment').length;

test('no pipe runs through another pipe or a machine', () => {
  for (const id of ['cooling', 'distillation', 'hydrogen', 'pharma', 'skid']) clean(fixture(id));
  for (const n of [1, 10, 40]) { const p = trains(n); assert.equal(clean(p).report.machines, machines(p)); }
});

test('sizes of an equipment table win over typical sizes', () => {
  const table = { volume: 0.63, diameter: 0.9, height: 1.4 }, s = sizeOf('vessel', (f) => (f in table ? { value: table[f], by: 'drawing' } : null));
  assert.deepEqual([s.d, s.h, s.assumed], [0.9, 1.4, []]);
  const guess = sizeOf('vessel'); assert.deepEqual(guess.assumed, ['diameter', 'height']);
  const onlyVolume = sizeOf('vessel', (f) => (f === 'volume' ? { value: 0.63, by: 'drawing' } : null));
  assert.ok(Math.abs((Math.PI / 4) * onlyVolume.d ** 2 * onlyVolume.h - 0.63) < 0.01);
});

test('the same plant gives the same picture', () => { assert.deepEqual(layout(trains(3)), layout(trains(3))); });

test('odd plants', () => {
  const p = newPlant({ name: 'x' }), sheet = addSheet(p, { source: addSource(p, { kind: 'json' }).id, size: [1000, 700] }).id;
  assert.equal(clean(p).report.machines, 0);
  const a = addItem(p, { type: 'pump', sheet, at: [100, 100] }); assert.equal(clean(p).report.machines, 1);
  const b = addItem(p, { type: 'unknown', sheet, at: [500, 100] });
  addPipe(p, { from: { item: a.id }, to: { item: b.id } }); addPipe(p, { from: { item: b.id }, to: { item: a.id } }); // a loop, no ports, no sizes
  assert.equal(clean(p).report.machines, 2);
});
