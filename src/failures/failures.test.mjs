import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fail, rank, pairs, prepare, POWER, AIR } from './index.js';
import { sample, group, signal, drawn } from './sample.js';

const out = (plant, ...on) => fail(plant, on.map((x) => (typeof x === 'string' ? { on: x } : x))).output;
const to = (id) => ({ purpose: { at: [id], origin: drawn } });

test('nothing fails: everything runs', () => {
  const r = fail(sample({ T1: 'tank', P1: 'pump', T2: 'tank' }, ['T1 P1 T2'], to('T2')), []);
  assert.equal(r.output, 1); assert.deepEqual(new Set(Object.values(r.states)), new Set(['runs'])); assert.deepEqual(r.why, {}); assert.deepEqual(r.assumed, []);
});

test('a row: the failure runs both ways, and says so', () => {
  const r = fail(sample({ T1: 'tank', P1: 'pump', E1: 'heater-electric', T2: 'tank' }, ['T1 P1 E1 T2'], to('T2')), [{ on: 'P1' }]);
  assert.equal(r.output, 0); assert.equal(r.states.P1, 'failed'); assert.equal(r.states.E1, 'stopped');
  assert.deepEqual(r.why.E1, { kind: 'supply', from: 'P1-E1', left: 0 }); assert.equal(r.why.T1.kind, 'room'); assert.equal(r.why.T1.slow, undefined, 'nothing fills it, so it does not fill up');
  assert.ok(r.order.P1 < r.order.E1 && r.order.E1 < r.order.T2);
});

const twins = (needed, more = {}) => sample({ T1: 'tank', 'P1': 'pump', 'P2': 'pump', 'P3': 'pump', C1: 'valve-check', T2: 'tank', ...more }, ['T1 J1 P1 J4', 'J1 J2 P2 C1 J3', 'J2 P3 J3', 'J3 J4 T2'], { ...to('T2'), groups: [group(needed, 'P1', 'P2', 'P3')] });
test('machines side by side: as many may fail as are spare', () => {
  assert.equal(out(twins(1), 'P1'), 1); assert.equal(out(twins(1), 'P1', 'P2'), 1); assert.equal(out(twins(1), 'P1', 'P2', 'P3'), 0);
  assert.equal(out(twins(2), 'P3'), 1); assert.equal(out(twins(2), 'P1', 'P3'), 0.5);
  assert.equal(out(twins(3), 'P2'), 0.667); assert.equal(out(twins(3), 'P1', 'P2'), 0.333);
  assert.equal(out(twins(2), 'C1', 'P3'), 0.5, 'the check valve takes its pump with it');
});
test('machines side by side that draw from one tank and fill another', () => {
  const p = sample({ T1: 'tank', P1: 'pump', P2: 'pump', T2: 'tank' }, ['T1 P1 T2', 'T1 P2 T2'], { ...to('T2'), groups: [group(1, 'P1', 'P2')] });
  assert.equal(out(p, 'P1'), 1); assert.equal(out(p, 'P1', 'P2'), 0);
});
test('A and B without a word about them: one is taken as spare, and that is said', () => {
  const r = fail(sample({ T1: 'tank', 'P-1A': 'pump', 'P-1B': 'pump', T2: 'tank' }, ['T1 J1 P-1A J2', 'J1 P-1B J2', 'J2 T2'], to('T2')), [{ on: 'P-1A' }]);
  assert.equal(r.output, 1); assert.deepEqual(r.assumed, [{ on: 'P-1A', field: 'needed', value: 1, by: 'rule', otherwise: { value: 2, output: 0.5 } }]);
});
test('A and B in a row are not spare', () => assert.equal(out(sample({ T1: 'tank', 'P-1A': 'pump', 'P-1B': 'pump', T2: 'tank' }, ['T1 P-1A P-1B T2'], to('T2')), 'P-1A'), 0));

// Two coolers on one cooling water ring with a tower, one of them for the product.
const cooled = () => sample({ T1: 'tank', P1: 'pump', E1: 'exchanger', T2: 'tank', CT: 'cooling-tower', P9: 'pump', V1: { type: 'valve-globe', actuator: 'pneumatic', fail: 'open', normal: 'open' }, E2: 'exchanger', T3: 'tank', P2: 'pump', T4: 'tank', W: 'connector-supply' },
  ['T1 P1 E1.1 T2', 'T3 P2 E2.1 T4', 'CT P9 J1 V1 E1.2 J2 CT', 'J1 E2.2 J2', 'W CT @25'], to('T2'));
test('cooling water: the product needs it, but it does not need the product', () => {
  assert.equal(out(cooled(), 'P9'), 0); assert.equal(out(cooled(), 'CT'), 0);
  const r = fail(cooled(), [{ on: 'P1' }]); assert.equal(r.output, 0); for (const id of ['P9', 'CT', 'V1', 'E2']) assert.equal(r.states[id], 'runs', id);
  const v = fail(cooled(), [{ on: 'V1', mode: 'closed' }]); assert.equal(v.output, 0); assert.equal(v.states.E2, 'runs'); assert.equal(v.states.P9, 'reduced'); assert.equal(v.states.P1, 'stopped'); assert.equal(v.why.P1.kind, 'room');
  assert.equal(fail(cooled(), [{ on: 'P2' }]).output, 1);
});

test('a column with reflux and reboiler stops without each of them', () => {
  const p = sample({ F: 'connector-supply', C: 'column', E1: 'exchanger', D: 'drum', P1: 'pump', T: 'tank', E2: 'exchanger', S: 'connector-supply', B: 'tank', CW: 'connector-supply', SV: 'valve-relief', X: 'connector-waste', K: 'connector-waste', K2: 'connector-waste' },
    ['F C', 'C E1.1 D P1 J1 C', 'J1 T', 'C J2 E2.1 C', 'J2 B', 'S E2.2 K', 'CW E1.2 K2', 'C SV X'], to('T'));
  for (const id of ['F', 'C', 'E1', 'D', 'P1', 'E2', 'S', 'CW']) assert.equal(out(p, id), 0, id);
  assert.equal(rank(p).some((r) => r.on === 'SV'), false, 'a relief valve is not a weak point');
});

// A control valve with a way around it.
const bypassed = (more) => sample({ T1: 'tank', P1: 'pump', V1: { type: 'valve-globe', actuator: 'pneumatic', normal: 'open' }, H1: 'valve-ball', H2: 'valve-ball', H3: { type: 'valve-globe', ...more }, D1: 'valve-ball', X: 'connector-waste', T2: 'tank' }, ['T1 P1 J1 H1 V1 H2 J2 J3 T2', 'J1 H3 J2', 'J3 D1 X @20'], to('T2'));
test('a control valve with a way around it: it stops, but can be bridged by hand', () => {
  const r = fail(bypassed({ normal: 'closed' }), [{ on: 'V1', mode: 'closed' }]); assert.equal(r.output, 0); assert.deepEqual(r.byHand, [{ on: 'H3', output: 1 }]);
  assert.deepEqual(rank(bypassed({ normal: 'closed' })).find((x) => x.on === 'V1').byHand, [{ on: 'H3', output: 1 }]);
});
test('position not on the drawing: ways around and drains are taken as shut', () => {
  const p = bypassed({}), net = prepare(p).net; assert.deepEqual([...net.shut].sort(), ['D1', 'H3']);
  const r = fail(p, [{ on: 'V1', mode: 'closed' }]); assert.equal(r.output, 0); const a = r.assumed.find((x) => x.on === 'H3'); assert.equal(a.value, 'closed'); assert.ok(a.otherwise.output > 0);
});
test('no way around, no harmless valve', () => assert.equal(out(sample({ T1: 'tank', V1: { type: 'valve-globe', actuator: 'pneumatic' }, T2: 'tank' }, ['T1 V1 T2'], to('T2')), { on: 'V1', mode: 'closed' }), 0));

test('a relief valve that opens lets a part of the flow out', () => {
  const p = sample({ T1: 'tank', P1: 'pump', SV: 'valve-relief', X: 'connector-waste', T2: 'tank' }, ['T1 P1 J1 T2', 'J1 SV X'], to('T2'));
  assert.equal(out(p), 1); const r = fail(p, [{ on: 'SV', mode: 'open' }]); assert.equal(r.output, 0.5); assert.equal(r.opened[0].kind, 'away'); assert.ok(r.assumed.some((a) => a.field === 'lost'));
});

test('power and air that are not on the drawing', () => {
  const p = cooled(), all = fail(p, [{ on: POWER }]); assert.equal(all.output, 0); assert.equal(all.why.P1.kind, 'power');
  assert.equal(out(p, AIR), 1, 'the valve opens without air');
  p.items.find((i) => i.id === 'V1').fail = 'closed'; const r = fail(p, [{ on: AIR }]); assert.equal(r.output, 0); assert.equal(r.why.V1.kind, 'air');
  delete p.items.find((i) => i.id === 'V1').fail; assert.deepEqual(fail(p, [{ on: AIR }]).assumed.find((a) => a.on === 'V1' && a.field === 'fail').otherwise, { value: 'open', output: 1 });
});
test('power with two feeds, a motor, a turbine as drive', () => {
  const base = { T1: 'tank', P1: 'pump', T2: 'tank', S1: { type: 'connector-supply', utility: 'power' }, S2: { type: 'connector-supply', utility: 'power' }, M1: { type: 'motor', parent: 'P1' } };
  const p = sample(base, ['T1 P1 T2'], { ...to('T2'), signals: [signal('S1', 'supplies', 'P1'), signal('S2', 'supplies', 'P1'), signal('S1', 'supplies', 'M1'), signal('S2', 'supplies', 'M1')] });
  assert.equal(out(p, 'S1'), 1); assert.equal(out(p, 'S1', 'S2'), 0); assert.equal(out(p, 'M1'), 0); assert.equal(fail(p, [{ on: 'M1' }]).why.P1.kind, 'drive');
  const t = sample({ T1: 'tank', P1: 'pump', T2: 'tank', TU: 'turbine', ST: 'connector-supply', X: 'connector-waste' }, ['T1 P1 T2', 'ST TU X'], { ...to('T2'), signals: [signal('TU', 'drives', 'P1')] });
  assert.equal(out(t, 'ST'), 0); assert.equal(out(t, POWER), 1);
});
test('an instrument that switches off stops its machine, one that controls does not', () => {
  const p = sample({ T1: 'tank', P1: 'pump', V1: { type: 'valve-globe', actuator: 'pneumatic', normal: 'open' }, T2: 'tank', L1: 'instrument', F1: 'instrument' }, ['T1 P1 V1 T2'], { ...to('T2'), signals: [signal('L1', 'trips', 'P1'), signal('F1', 'controls', 'V1')] });
  assert.equal(out(p, 'L1'), 0); const r = fail(p, [{ on: 'F1' }]); assert.equal(r.output, 1); assert.deepEqual(r.control, [{ on: 'V1', by: ['F1'] }]);
});

test('half blocked, and a flow that is divided by pipe size', () => {
  const p = sample({ T1: 'tank', F1: 'filter', T2: 'tank' }, ['T1 F1 T2'], to('T2')); const r = fail(p, [{ on: 'F1', mode: 'blocked' }]); assert.equal(r.output, 0.5); assert.equal(r.states.T2, 'reduced'); assert.equal(r.assumed[0].field, 'left');
  const two = sample({ A: 'connector-supply', B: 'connector-supply', T: 'tank' }, ['A J1 @100', 'B J1 @50', 'J1 T'], to('T')); assert.equal(out(two, 'A'), 0.2); assert.equal(out(two, 'B'), 0.8); assert.ok(fail(two, [{ on: 'B' }]).assumed.some((a) => a.field === 'share'));
});
test('a pipe can fail too', () => assert.equal(out(sample({ T1: 'tank', T2: 'tank' }, ['T1 T2'], to('T2')), 'T1-T2'), 0));

test('two sheets are one plant', () => {
  const p = JSON.parse(readFileSync(new URL('../model/examples/two-sheets.json', import.meta.url))), ranked = rank(p), lost = Object.fromEntries(ranked.map((r) => [r.on, r.lost]));
  assert.equal(lost['i-t1'], 1); assert.equal(lost['i-tv'], 1); assert.equal(lost['i-pa'], 0); assert.equal(lost['i-air'], 0); assert.equal(ranked.some((r) => r.on === 'i-sv'), false);
  assert.deepEqual(pairs(p).map((x) => x.on), [['i-pa', 'i-pb']]);
});
test('a batch plant is not dead because its valves are shut', () => {
  const p = sample({ F: 'tank', V1: { type: 'valve-ball', actuator: 'pneumatic', normal: 'closed' }, R: 'reactor', V2: { type: 'valve-ball', actuator: 'pneumatic', normal: 'closed' }, T: 'tank' }, ['F V1 R V2 T'], { ...to('T'), operation: 'batch' });
  assert.equal(out(p), 1); assert.equal(out(p, { on: 'V1', mode: 'closed' }), 0); assert.ok(fail(p, [{ on: 'V1', mode: 'closed' }]).assumed.some((a) => a.field === 'operation'));
});
test('years and hours only where both are known', () => {
  const p = sample({ T1: 'tank', P1: { type: 'pump', props: { mtbf: 4, repairTime: 24 } }, P2: 'pump', T2: 'tank' }, ['T1 P1 P2 T2'], to('T2')), r = Object.fromEntries(rank(p).map((x) => [x.on, x]));
  assert.equal(r.P1.hours, 6); assert.equal('hours' in r.P2, false);
});
test('buffer times only where the size and the flow are written down', () => {
  const p = sample({ S: 'connector-supply', T: { type: 'tank', props: { volume: 20 } }, P1: { type: 'pump', props: { flow: 40 } }, T2: 'tank' }, ['S T P1 T2'], to('T2'));
  const r = fail(p, [{ on: 'S' }]); assert.equal(r.why.T.hours, 0.25); assert.equal(r.why.T2.hours, undefined); assert.ok(r.assumed.some((a) => a.on === 'T' && a.field === 'level'));
  delete p.items.find((i) => i.id === 'P1').props.flow; assert.equal(fail(p, [{ on: 'S' }]).why.T.hours, undefined);
});
test('the plant itself is never changed', () => { const p = bypassed({}), before = JSON.stringify(p); rank(p); pairs(p); fail(p, [{ on: 'V1', mode: 'open' }]); assert.equal(JSON.stringify(p), before); });

// --- plants nobody drew ---
function random(seed) {
  let s = seed; const r = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648), pick = (a) => a[Math.floor(r() * a.length)];
  const types = ['pump', 'pump', 'tank', 'exchanger', 'exchanger-plate', 'filter', 'reactor', 'column', 'valve-globe', 'valve-check', 'junction', 'junction', 'junction', 'vessel', 'separator', 'chiller', 'connector-supply', 'connector-waste', 'unknown'];
  const n = 4 + Math.floor(r() * 26), parts = {}, rows = []; for (let i = 0; i < n; i++) parts[`X${i}`] = pick(types);
  const name = (i) => `X${i}${['exchanger', 'exchanger-plate', 'chiller', 'reactor'].includes(parts[`X${i}`]) ? pick(['.1', '.2']) : ''}`;
  for (let i = 0; i < n * 1.4; i++) { const a = Math.floor(r() * n), b = r() < 0.8 ? Math.min(n - 1, a + 1 + Math.floor(r() * 4)) : Math.floor(r() * n); if (a !== b) rows.push(`${name(a)} ${name(b)} @${pick([25, 50, 80, 100])}`); }
  const pumps = Object.keys(parts).filter((k) => parts[k] === 'pump'), p = sample(parts, rows); if (pumps.length > 1) p.groups.push(group(1 + Math.floor(r() * (pumps.length - 1)), ...pumps.slice(0, 3)));
  if (p.groups[0]) p.groups[0].needed = Math.min(p.groups[0].needed, p.groups[0].items.length); return p;
}
test('300 random plants: it runs as it is, and every reason leads back to the cause', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const p = random(seed), P = prepare(p); assert.equal(P.fail([]).output, 1, `seed ${seed}: runs without a failure`);
    for (const a of p.items.filter((i) => i.kind !== 'junction').slice(0, 8)) { const one = P.fail([{ on: a.id }]); assert.ok(one.output >= 0 && one.output <= 1);
      for (const id in one.why) { let at = id, k = 0; while (one.why[at] && k++ < 500) { assert.ok(one.order[one.why[at].from] <= one.order[at], `seed ${seed}: ${at}`); at = one.why[at].from; } assert.equal(one.order[at], 0, `seed ${seed}: ${a.id} ${id} ends at ${at}`); } }
  }
});
// Without rings and second sides there is no way for a second failure to help.
function downhill(seed) {
  let s = seed; const r = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648), pick = (a) => a[Math.floor(r() * a.length)];
  const n = 5 + Math.floor(r() * 20), parts = {}, rows = []; for (let i = 0; i < n; i++) parts[`X${i}`] = pick(['pump', 'pump', 'tank', 'filter', 'valve-check', 'junction', 'junction', 'junction', 'vessel']);
  for (let i = 1; i < n; i++) rows.push(`X${Math.max(0, i - 1 - Math.floor(r() * 3))} X${i} @${pick([25, 50, 80])}`);
  return sample(parts, rows, { purpose: { at: [`X${n - 1}`], origin: drawn } });
}
test('300 plants that only run downhill: a second failure never gives more', () => {
  let cases = 0;
  for (let seed = 1; seed <= 300; seed++) { const p = downhill(seed), P = prepare(p), eq = p.items.filter((i) => i.kind !== 'junction').slice(0, 8);
    for (const a of eq) { const one = P.fail([{ on: a.id }]).output, b = eq[(eq.indexOf(a) + 3) % eq.length], both = P.fail([{ on: a.id }, { on: b.id }]).output; cases++; assert.ok(both <= one + 0.02, `seed ${seed}: ${a.id}+${b.id} ${both} > ${one}`); } }
  assert.ok(cases > 1000);
});
test('100 random plants: the short search finds every bad pair', () => {
  for (let seed = 1; seed <= 100; seed++) { const P = prepare(random(seed)); const key = (l) => l.map((x) => x.on.join('+')).sort(); assert.deepEqual(key(P.pairs({ time: 1e5 })), key(P.pairs({ all: true, time: 1e5 })), `seed ${seed}`); }
});

test('sentences and facts say what was found, with tags and no inventions', async () => {
  const { describe, names } = await import('./text.js'), { facts, keyOf } = await import('./facts.js');
  const p = JSON.parse(readFileSync(new URL('../model/examples/two-sheets.json', import.meta.url))), d = describe(p, fail(p, [{ on: 'i-tv', mode: 'closed' }]));
  assert.equal(d.headline, 'The plant stops.'); assert.deepEqual(d.failed, ['TV 102.03']);
  assert.ok(d.lines.some((l) => l.text === 'E-102 gets nothing from TV 102.03.'), d.lines.map((l) => l.text).join('\n'));
  const all = [...names(p)].filter(([id]) => id.startsWith('i-')).map(([, n]) => n); assert.equal(new Set(all).size, all.length);
  const input = facts(p); assert.equal(input.facts[0].id, 'F1'); assert.ok(input.facts.some((f) => f.kind === 'pair' && f.parts.includes('P-101A')));
  assert.ok(input.connections.includes('P-101A > E-102') || input.connections.some((c) => c.startsWith('P-101A >'))); assert.equal(keyOf(input), keyOf(facts(p))); assert.ok(JSON.stringify(input).length < 20_000);
});

// The cooling example, against what its drawing shows.
test('two chillers side by side: one of them costs half, heat recovery costs no cooling', async () => {
  const { fromGraph } = await import('../model/bridge.js'), p = fromGraph(JSON.parse(readFileSync(new URL('../../fixtures/cooling/graph.json', import.meta.url))));
  const id = (tag) => p.items.find((i) => i.tag === tag).id, lost = (tag, mode = 'stops') => 1 - out(p, { on: id(tag), mode });
  assert.equal(lost('CH-101'), 0.5); assert.equal(lost('CH-102'), 0.5); assert.equal(lost('TV-201', 'closed'), 0.5); assert.equal(lost('E-101'), 0); assert.equal(lost('V-101'), 0); assert.equal(lost('P-101A'), 0); assert.equal(lost('P-201'), 1);
});
