// The reader in src/read, on drawings written here. Real plans are not in this
// repository, their rights belong to others.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { understand } from '../../app/files/understand.js';
import { typeOfName } from './types.js';
import { openPdf, readPdf } from './pdf.js';
import { group, link, read } from './index.js';
import { FONT, lettering } from './lettering.js';
import { counter } from './drawing.js';
import { Grid } from './geometry.js';
import { readSvg } from './svg.js';
import { connected, fit, headers, planGraph } from './plan-graph.js';
import { solid } from './symbols.js';
import { sortWords } from './words.js';

const stroke = (pts, more = {}) => ({ pts, closed: false, curved: false, stroke: 'dark', fill: null, ink: '#000', w: 0.7, dash: false, ...more });
const letters = (text, x, y, h) => [...text].flatMap((c) => {
  if (c === '-') { const out = [stroke([[x + 0.1 * h, y + 0.5 * h], [x + 0.6 * h, y + 0.5 * h]])]; x += 1 * h; return out; }
  const lines = FONT[c].split('|').map((l) => l.split(' ').map((p) => p.split(',').map(Number)));
  const wide = Math.max(...lines.flat().map((p) => p[0])), out = lines.map((l) => stroke(l.map(([a, b]) => [x + (a / 21) * h, y + (b / 21) * h]))); x += (wide / 21) * h + 0.35 * h; return out;
});

test('letters drawn as lines are read', () => {
  for (const word of ['TK-101', 'FS-205', 'HEX-1217']) {
    const { texts, shapes } = lettering(letters(word, 100, 100, 10), [], 10);
    assert.deepEqual(texts.map((t) => t.s), [word]); assert.equal(shapes.length, 0);
  }
});
test('a note of the CAD program says what the lines there mean', () => {
  const { texts } = lettering(letters('TK-1O1', 100, 100, 10), [{ s: 'TK-101', box: [98, 98, 170, 112] }], 10);
  assert.deepEqual(texts.map((t) => t.s), ['TK-101']);
});
test('a symbol is not a word', () => {
  assert.deepEqual(lettering([stroke([[10, 10], [30, 20], [30, 10], [10, 20], [10, 10]])], [], 10).texts, []);
});
test('many small triangles and their rim are one filled shape', () => {
  const rim = Array.from({ length: 24 }, (_, i) => [50 + 3 * Math.cos((i * Math.PI) / 12), 50 + 3 * Math.sin((i * Math.PI) / 12)]);
  const fan = rim.slice(2).map((p, i) => stroke([rim[0], rim[i + 1], p], { closed: true, fill: 'dark', w: 0.1 }));
  const out = solid([...fan, stroke(rim, { closed: true, curved: true })]);
  assert.equal(out.length, 1); assert.equal(out[0].fill, 'dark');
});
test('texts are sorted', () => {
  const of = (s) => sortWords([{ s, x: 0, y: 0, w: 40, size: 10 }])[0];
  assert.equal(of('P-101A').kind, 'tag'); assert.equal(of('DN 50').dn, 50); assert.equal(of('N1').kind, 'nozzle'); assert.equal(of('2"').dn, 50);
});
test('spares and sheet links', () => {
  const pump = (id, tag, sheet) => ({ id, kind: 'equipment', type: 'pump', tag, sheet });
  const arrow = (id, sheet, role, to) => ({ id, kind: 'connector', type: 'connector-sheet', sheet, to, ports: [{ id: 'a', role }] });
  const plant = { sheets: [{ id: 's-1', number: 'PW-101' }, { id: 's-2', number: 'PW-102' }], items: [pump('a', 'P-101A', 's-1'), pump('b', 'P-101B', 's-1'), pump('c', 'P-201', 's-1'), arrow('x', 's-1', 'in', 'PW-102'), arrow('y', 's-2', 'out', 'PW-101')], groups: [], links: [], doubts: [] };
  link(plant, counter()); group(plant, counter());
  assert.deepEqual(plant.links.map((l) => [l.from, l.to]), [['x', 'y']]); assert.deepEqual(plant.groups.map((g) => [g.items, g.needed]), [[['a', 'b'], 1]]);
});
// A tank, a pump drawn as a ring with its impeller, a valve of two loose triangles and a second tank.
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 300"><g fill="none" stroke="#000">
<rect x="50" y="80" width="80" height="120"/><circle cx="260" cy="180" r="20"/><path d="M130 180H240M280 180H370M400 180H520"/><path d="M370 172L385 180L370 188Z M400 172L385 180L400 188Z"/><rect x="520" y="80" width="80" height="120"/></g>
<path d="M249 164L280 180L249 196Z" fill="#000" stroke="#000"/>
<g font-size="12"><text x="75" y="70">T-101</text><text x="243" y="225">P-102</text><text x="545" y="70">T-103</text></g></svg>`;
test('a small plant: machines, a valve and the way it flows', async () => {
  const { plant } = await read([{ name: 'water.svg', bytes: new TextEncoder().encode(SVG) }]), by = new Map(plant.items.map((i) => [i.id, i])), name = (end) => by.get(end.item).tag ?? by.get(end.item).type;
  assert.deepEqual(plant.items.filter((i) => i.kind === 'equipment').map((i) => i.tag).sort(), ['P-102', 'T-101', 'T-103']);
  assert.equal(plant.items.filter((i) => i.kind === 'valve').length, 1);
  assert.deepEqual(plant.pipes.map((q) => `${name(q.from)} > ${name(q.to)}`).sort(), ['P-102 > valve', 'T-101 > P-102', 'valve > T-103']);
});

test('what the app gets for the small plant', () => {
  const read = planGraph(readSvg(SVG));
  assert.deepEqual(read.graph.equipment.map((e) => e.tag).sort(), ['P-102', 'T-101', 'T-103']);
  assert.ok(read.uncertain.every((u) => u.where === 'Plant' || read.graph.equipment.some((e) => e.tag === u.where)));
  assert.ok(read.uncertain.some((u) => u.where === 'Plant'), 'doubts about lines are not dropped');
});

test('simple plans stay with the first reader', async () => {
  const known = JSON.parse(fs.readFileSync('tests/plans/expected.json', 'utf8'));
  for (const file of Object.keys(known)) {
    const bytes = new Uint8Array(fs.readFileSync(`tests/plans/${file}`)); let what = { svg: new TextDecoder().decode(bytes) };
    if (file.endsWith('.pdf')) { const doc = await openPdf(bytes, pdfjs, { verbosity: 0 }); what = { raw: await readPdf(doc.page, pdfjs) }; doc.close(); }
    assert.ok(understand(what).found, file);
  }
});

test('pipes without a machine and too many hand valves are left out', () => {
  const graph = { equipment: [{ tag: 'T-1' }], lines: [{ id: 'A', from: { tag: 'T-1' }, to: { label: 'x' } }, { id: 'B', from: { line: 'A' }, to: { label: 'y' } }, { id: 'C', from: { label: 'u' }, to: { label: 'v' } }], valves: Array.from({ length: 130 }, () => ({ line: 'A', kind: 'hand' })).concat({ line: 'C', kind: 'hand' }) }, uncertain = [];
  connected(graph); fit(graph, uncertain);
  assert.deepEqual(graph.lines.map((l) => l.id), ['A', 'B']); assert.equal(graph.equipment.length + graph.lines.length + graph.valves.length, 127); assert.match(uncertain[0].text, /^6 hand valves/);
});

test('a header with two open ends starts at the branch that feeds it', () => {
  const graph = { lines: [
    { id: 'H', from: { label: 'x' }, to: { label: 'y' }, path: [[0, 0], [100, 0]] },
    { id: 'IN', from: { tag: 'P-1' }, to: { line: 'H' }, path: [[40, 50], [40, 0]] },
    { id: 'OUT', from: { line: 'H' }, to: { tag: 'T-1' }, path: [[20, 0], [20, -50]] },
    { id: 'SIDE', from: { line: 'IN' }, to: { tag: 'T-2' }, path: [[40, 30], [90, 30]] },
  ], valves: [{ line: 'H', x: 10, y: 0 }, { line: 'H', x: 70, y: 0 }] };
  headers(graph);
  const [h, stub, out, side] = graph.lines;
  assert.equal(side.from.line, 'H'); // it takes off what is now part of the header
  assert.deepEqual([h.from, h.to, h.path], [{ tag: 'P-1' }, { label: 'y' }, [[40, 50], [40, 0], [100, 0]]]);
  assert.deepEqual([stub.from, stub.to, stub.path], [{ label: 'x' }, { line: 'H' }, [[0, 0], [40, 0]]]);
  assert.equal(out.from.line, 'IN'); assert.deepEqual(graph.valves.map((v) => v.line), ['IN', 'H']);
});

test('the grid holds shapes of any size', () => {
  const g = new Grid(1).add([0, 0, 1e300, 1e300], 'far').add([0, 0, Infinity, 1], 'endless').add([5, 5, 6, 6], 'small');
  assert.deepEqual([...g.near([5, 5, 5.5, 5.5])].sort(), ['far', 'small']); assert.equal(g.near([0, 0, 1e9, 1e9]).size, 3);
});

test('a header whose only branch is open too becomes one line with it', () => {
  const graph = { lines: [{ id: 'H', from: { label: 'x' }, to: { label: 'y' }, path: [[0, 0], [10, 0]] }, { id: 'B', from: { label: 'z' }, to: { line: 'H' }, path: [[5, 50], [5, 0]] }, { id: 'C', from: { line: 'B' }, to: { tag: 'T-1' }, path: [[5, 30], [40, 30]] }], valves: [] };
  headers(graph);
  assert.deepEqual(graph.lines.map((l) => l.id), ['H', 'C']); assert.equal(graph.lines[0].from.tag ?? graph.lines[0].to.tag, 'T-1');
});

test('two pumps side by side that touch are two pumps, and a gauge stub is no part', async () => {
  const pump = (y) => `<circle cx="300" cy="${y}" r="20"/><path d="M288 ${y - 16}L320 ${y}L288 ${y + 16}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 300"><g fill="none" stroke="#000"><rect x="50" y="80" width="80" height="140"/><rect x="520" y="80" width="80" height="140"/>${pump(130)}${pump(170)}<path d="M130 130H280M320 130H520M130 170H280M320 170H520"/></g><g font-size="12"><text x="75" y="70">T-101</text><text x="285" y="100">P-102A</text><text x="285" y="212">P-102B</text><text x="545" y="70">T-103</text></g></svg>`;
  const { plant } = await read([{ name: 'twin.svg', bytes: new TextEncoder().encode(svg) }]);
  assert.deepEqual(plant.items.filter((i) => i.kind === 'equipment').map((i) => i.tag).sort(), ['P-102A', 'P-102B', 'T-101', 'T-103']);
});

test('a name written into a pipe does not cut it', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 300"><g fill="none" stroke="#000"><rect x="50" y="80" width="80" height="140"/><rect x="520" y="80" width="80" height="140"/><path d="M130 130H290M370 130H520"/><path d="M130 190H290M370 190H520" stroke-dasharray="12 8"/></g><g font-size="12"><text x="75" y="70">T-101</text><text x="300" y="134">HTG SUPPLY</text><text x="300" y="194">HTG RETURN</text><text x="545" y="70">T-103</text></g></svg>';
  const { plant } = await read([{ name: 'gap.svg', bytes: new TextEncoder().encode(svg) }]), by = new Map(plant.items.map((i) => [i.id, i]));
  assert.equal(plant.pipes.filter((q) => by.get(q.from.item).kind === 'equipment' && by.get(q.to.item).kind === 'equipment').length, 2);
});

test('a local control panel is no machine', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 300"><g fill="none" stroke="#000"><rect x="50" y="80" width="80" height="140"/><rect x="520" y="80" width="80" height="140"/><rect x="280" y="40" width="80" height="50"/><path d="M130 150H520"/></g><g font-size="12"><text x="75" y="70">T-101</text><text x="300" y="70">LCP-12</text><text x="545" y="70">T-103</text></g></svg>';
  const { plant } = await read([{ name: 'panel.svg', bytes: new TextEncoder().encode(svg) }]);
  assert.deepEqual(plant.items.filter((i) => i.kind === 'equipment').map((i) => i.tag).sort(), ['T-101', 'T-103']);
});

test('two pumps in one pit are two pumps', async () => {
  const pump = (x, r) => `<circle cx="${x}" cy="335" r="${r}"/><path d="M${x - 0.866 * r} ${335 + r / 2}L${x} ${335 - r}L${x + 0.866 * r} ${335 + r / 2}Z" fill="#000"/>`;
  const rect = (x, w) => `<rect x="${x}" y="300" width="${w}" height="78"/>`;
  // one box with a divider, two boxes side by side, and a small pit that is no bigger than a valve box
  for (const [r, pit] of [[14, `${rect(272, 112)}<path d="M328 300V378"/>`], [14, rect(272, 56) + rect(328, 56)], [9, `<rect x="282" y="300" width="72" height="56"/><path d="M318 300V356"/>`]]) {
    const b = 300 + 4 * r;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 500"><g fill="none" stroke="#000">${pit}${pump(300, r)}${pump(b, r)}<path d="M300 ${335 - r}V200H600M${b} ${335 - r}V200"/><rect x="600" y="160" width="70" height="120"/></g><g font-size="10"><text x="290" y="${347 + r}">P-101</text><text x="${b - 20}" y="${347 + r}">P-102</text><text x="615" y="150">T-200</text></g></svg>`;
    const { plant } = await read([{ name: 'pit.svg', bytes: new TextEncoder().encode(svg) }]);
    assert.deepEqual(plant.items.filter((i) => i.kind === 'equipment').map((i) => `${i.tag} ${i.type}`).sort(), ['P-101 pump', 'P-102 pump', 'T-200 tank']);
  }
});

test('a pump is known by its sign or its name, a steam trap and a heating circuit pump stay what they are', async () => {
  // next to large valves only the sign in the ring tells a pump
  const valve = (x) => `<path d="M${x} 141L${x + 18} 150L${x} 159ZM${x + 36} 141L${x + 18} 150L${x + 36} 159Z"/>`;
  const ring = (strokes) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 300"><g fill="none" stroke="#000"><rect x="50" y="80" width="80" height="140"/><rect x="520" y="80" width="80" height="140"/><circle cx="300" cy="150" r="14"/>${strokes}${valve(360)}${valve(440)}<path d="M130 150H286M314 150H360M396 150H440M476 150H520"/></g><g font-size="12"><text x="75" y="70">T-101</text><text x="285" y="182">P-102</text><text x="545" y="70">T-103</text></g></svg>`;
  const pumps = async (strokes) => (await read([{ name: 'r.svg', bytes: new TextEncoder().encode(ring(strokes)) }])).plant.items.filter((i) => i.tag === 'P-102' && i.type === 'pump').length;
  assert.equal(await pumps('<path d="M300 136L314 150L300 164"/>'), 1);
  assert.equal(await pumps('<path d="M290 140L310 160M290 160L310 140"/>'), 0);
  assert.equal(typeOfName('Heizkreis Büro'), 'consumer'); assert.equal(typeOfName('Pumpe Heizkreis 1'), 'pump'); assert.equal(typeOfName('Heizkreis-Wärmetauscher'), 'exchanger');
});
