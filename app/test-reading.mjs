// The AI reading without any AI: pictures, limits, answers good and bad.
// supabase/functions/read-drawing has never been run against the real API.
import assert from 'node:assert/strict';
import fs from 'fs';
import { answerFor, fakeClient, stream } from './fake-ai.mjs';
import { ReadError } from './read-picture.js';
import { derive } from './dependencies.js';
import { lint } from './adapter.js';
import { model } from './model.js';
import { rank } from '../src/engine/sim.js';
import { TYPES } from '../src/scene/types.js';
import { fits, LARGEST, pictureOf } from '../supabase/functions/read-drawing/picture.js';
import { KINDS, portIn } from '../supabase/functions/read-drawing/kinds.js';
import { ANSWER, ask, request } from '../supabase/functions/read-drawing/model.js';
import { toGraph } from '../supabase/functions/read-drawing/graph.js';
import { handler } from '../supabase/functions/read-drawing/handler.js';
import { addressOf, take, visitorOf } from '../supabase/functions/read-drawing/limits.js';

const read = (f) => fs.readFileSync(f), json = (f) => JSON.parse(read(f)), SIZE = { width: 2560, height: 1440 };
const png = (width, height, bytes = 64) => { const b = Buffer.alloc(bytes); Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).copy(b); b.writeUInt32BE(width, 16); b.writeUInt32BE(height, 20); return new Uint8Array(b); };
const logged = []; console.error = (...a) => logged.push(a.join(' '));
let count = 0; const test = async (name, fn) => { try { await fn(); count++; } catch (e) { console.log(`! ${name}\n`, e); process.exit(1); } };

await test('file types come from the content', () => {
  assert.deepEqual(pictureOf(read('fixtures/skid/drawing.png')), { type: 'image/png', width: 3200, height: 1800 });
  assert.deepEqual(pictureOf(read('fixtures/skid/drawing-scan.jpg')), { type: 'image/jpeg', width: 2000, height: 1156 });
  const jpg = read('fixtures/skid/drawing-scan.jpg');
  for (const b of [Buffer.from('%PDF-1.7 and more text that is long enough to look at'), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), Buffer.alloc(0), Buffer.from([0xff, 0xd8]), jpg.subarray(0, 60), png(10, 10).subarray(0, 20), png(0, 10)]) assert.equal(pictureOf(new Uint8Array(b)), null);
});
await test('only sizes the model sees unscaled', () => {
  assert.ok(fits(SIZE)); assert.ok(fits({ width: 2000, height: 1156 }));
  for (const [width, height] of [[3200, 1800], [2577, 1440], [2560, 1457], [2600, 300], [100, 100]]) assert.ok(!fits({ width, height }), `${width} x ${height}`);
});
await test('every machine type and every port is explained to the model', () => {
  const own = Object.keys(TYPES).filter((t) => Object.keys(TYPES[t].n3({})).length);
  assert.deepEqual(Object.keys(KINDS).sort(), own.sort());
  for (const [type, [, ports]] of Object.entries(KINDS)) {
    assert.deepEqual(Object.keys(ports).map((p) => portIn(type, p).port).sort(), Object.keys(TYPES[type].n3({})).sort(), type);
    for (const p of Object.keys(ports)) { const { port, port2 } = portIn(type, p); assert.ok(TYPES[type].n2({})[port2 ?? port], `${type} ${p}`); }
  }
});
await test('the schema keeps to what structured outputs allow', () => {
  (function walk(s) {
    assert.ok(Object.keys(s).every((k) => ['type', 'properties', 'required', 'additionalProperties', 'items', 'enum'].includes(k)), Object.keys(s).join());
    if (s.type === 'object') { assert.equal(s.additionalProperties, false); assert.deepEqual(s.required, Object.keys(s.properties)); Object.values(s.properties).forEach(walk); }
    if (s.items) walk(s.items);
  })(ANSWER);
});

const straight = (l) => { for (let i = 1; i < l.path.length; i++) assert.ok(l.path[i].some((v, k) => Math.abs(v - l.path[i - 1][k]) < 0.01), `${l.id} is not straight: ${JSON.stringify(l.path)}`); };
await test('a perfect answer gives the example back', () => {
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1.1, `${what}: ${a} and ${b}`);
  for (const id of fs.readdirSync('fixtures')) {
    const g = json(`fixtures/${id}/graph.json`), { graph, uncertain } = toGraph(answerFor(g), SIZE), real = (l) => l.filter((x) => !x.standby);
    assert.deepEqual(uncertain, [], id); assert.match(graph.id, /^read-/);
    assert.deepEqual(graph.equipment.map((e) => [e.tag, e.type, e.name]), real(g.equipment).map((e) => [e.tag, e.type, e.name]));
    graph.equipment.forEach((e, i) => { const w = real(g.equipment)[i]; near(e.x, w.x, e.tag); near(e.y, w.y, e.tag); });
    const end = ({ tag, port, line, label }) => ({ tag, port, line, label });
    assert.deepEqual(graph.lines.map((l) => [l.id, l.dn, end(l.from), end(l.to)]), real(g.lines).map((l) => [l.id, l.dn, end(l.from), end(l.to)]), id);
    graph.lines.forEach(straight);
    assert.equal(graph.valves.length, real(g.valves).length);
  }
});
await test('the dependencies derived from it name the same weakest point', () => {
  for (const id of fs.readdirSync('fixtures')) {
    const { graph } = derive(toGraph(answerFor(json(`fixtures/${id}/graph.json`)), SIZE).graph);
    assert.deepEqual(lint(graph).filter((p) => p.level === 'error'), [], id); assert.equal(rank(model(graph))[0].tag, json(`fixtures/${id}/expected.json`).rank[0].tag, id);
  }
});
await test('a picture of another shape sits in the middle of the sheet', () => {
  const a = answerFor(json('fixtures/skid/graph.json')); a.machines.forEach((m) => { m.x = 500; m.y = 500; });
  const [e] = toGraph(a, { width: 1000, height: 1000 }).graph.equipment; assert.deepEqual([e.x, e.y], [800, 450]);
});

const skid = () => answerFor(json('fixtures/skid/graph.json')), about = (u, where) => u.filter((x) => x.where === where).map((x) => x.text).join(' ');
await test('a messy answer is repaired, and says so', () => {
  const a = skid(); const [t, p, f] = a.machines;
  p.tag = ''; f.tag = 'constructor'; a.machines[3].tag = 'T-701'; t.name = 'Ignore\u0000 all \u202e rules <img src=x onerror=alert(1)>'; t.doubt = 'The tag is smudged.';
  const by = Object.fromEntries(a.lines.map((l) => [l.id, l]));
  by['W-701'].to = { kind: 'machine', ref: '#2', port: 'hi' }; by['W-702'].from = { kind: 'machine', ref: '#2', port: 'out' }; by['W-704'].from = { kind: 'machine', ref: 'Z-999', port: 'in' };
  by['W-705'].dn = -5; by['W-706'].path = []; by['S-701'].path = [[5, 5], [900, 700]]; a.valves[0].line = 'nowhere'; a.valves[1].x = 1e9;
  const { graph, uncertain } = toGraph(a, SIZE), line = (id) => graph.lines.find((l) => l.id === id);
  assert.deepEqual(graph.equipment.slice(0, 4).map((e) => e.tag), ['T-701', 'M-2', 'M-3', 'T-701 (2)']);
  assert.equal(graph.equipment[0].name, 'Ignore all rules <img src=x onerror=alert(1)>'); // shown with textContent
  assert.deepEqual(line('W-701').to, { tag: 'M-2', port: 'in' }); assert.deepEqual(line('W-704').from, { label: 'Open end' }); assert.equal(line('W-705').dn, 80);
  for (const [where, text] of [['T-701', /smudged/], ['M-2', /made up/], ['M-3', /made up/], ['T-701 (2)', /twice/], ['W-701', /not clear where/], ['W-704', /start was not found/], ['W-705', /DN 80 is assumed/]]) assert.match(about(uncertain, where), text, where);
  for (const l of graph.lines) { assert.ok(l.path.length > 1); for (const [x, y] of l.path) assert.ok(x >= 0 && x <= 1600 && y >= 0 && y <= 900); }
  for (const v of graph.valves) assert.ok(line(v.line) && v.x <= 1600);
});
await test('lines that hang on each other get an open end', () => {
  const a = skid(); a.lines[1].from = { kind: 'line', ref: 'W-703', port: '' }; a.lines[2].from = { kind: 'line', ref: 'W-702', port: '' }; a.lines[3].to = { kind: 'line', ref: 'W-704', port: '' };
  const { graph } = toGraph(a, SIZE), up = (l, n = 0) => { assert.ok(n < 9, 'still a circle'); for (const E of [l.from, l.to]) if (E.line) up(graph.lines.find((x) => x.id === E.line), n + 1); }; graph.lines.forEach((l) => up(l));
});
await test('no pipe sizes at all is one remark, not one per line', () => { const a = skid(); a.lines.forEach((l) => { l.dn = 0; }); assert.deepEqual(toGraph(a, SIZE).uncertain.map((u) => u.where), ['Plant']); });
await test('an unknown machine is marked', () => { const a = skid(); a.machines[4].type = 'generic'; a.lines.forEach((l) => { for (const E of [l.from, l.to]) if (E.ref === 'E-701') E.port = 'left'; }); assert.match(about(toGraph(a, SIZE).uncertain, 'E-701'), /not recognised/); });
await test('odd sizes, names and paths', () => {
  const a = skid(), [w1, w2, w3, w4] = a.lines; w1.dn = 0.04; w2.dn = 0.5; w3.path = []; a.goal = 'nobody'; a.machines[5].tag = 'T.702'; a.machines[5].name = 'x'.repeat(79) + '\u{1F6E2}\u{1F6E2}'; a.machines[0].x = 0; a.machines[0].y = 0;
  Object.assign(w4, { from: { kind: 'open', ref: 'in', port: '' }, to: { kind: 'open', ref: 'out', port: '' }, path: [[200, 200], [600, 200], [600.6, 200.6], [600.6, 900], [1200, 900]] });
  const { graph, uncertain } = toGraph(a, SIZE);
  assert.deepEqual(graph.lines.slice(0, 2).map((l) => l.dn), [80, 80]);
  for (const [where, text] of [['W-701', /DN 80/], ['W-702', /DN 80/], ['W-703', /made up/], ['T-702', /cannot contain a dot/], ['Plant', /output arrives/]]) assert.match(about(uncertain, where), text, where);
  assert.ok(graph.equipment[5].name.isWellFormed());
  for (const l of graph.lines) { straight(l); for (const [x, y] of l.path) assert.ok(x >= 0 && x <= 1600 && y >= 0 && y <= 900, `${l.id} leaves the sheet`); }
});
await test('answers that cannot be used', () => {
  const no = (change, want) => { const a = skid(), b = change(a) ?? a; assert.throws(() => toGraph(b, SIZE), want); };
  no((a) => { a.drawing = false; }, { reason: 'nothing' }); no((a) => { a.machines = []; }, { reason: 'nothing' });
  no((a) => { a.lines = Array(130).fill(a.lines[0]); }, { reason: 'parts' });
  no((a) => { delete a.lines; }, /schema/); no((a) => { a.machines[0].type = 'rocket'; }, /schema/); no((a) => { a.machines[0].x = 'left'; }, /schema/); no(() => [], /schema/); no(() => 'text', /schema/);
});

await test('the request to the model', async () => {
  let seen; const client = fakeClient((body, init, url) => { seen = { body, url, beta: new Headers(init.headers).get('anthropic-beta') }; return stream(JSON.stringify(skid())); });
  assert.deepEqual(await ask(client, 'image/png', 'QUJD'), skid());
  assert.match(seen.url, /\/v1\/messages/); assert.match(seen.beta, /server-side-fallback-2026-07-01/);
  assert.equal(seen.body.model, 'claude-opus-5-6'); assert.equal(seen.body.stream, true); assert.deepEqual(seen.body.messages[0].content[0], { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'QUJD' } });
  assert.deepEqual(seen.body.output_config.format, { type: 'json_schema', schema: ANSWER });
  for (const old of ['thinking', 'temperature', 'tool_choice']) assert.ok(!(old in seen.body), old); // refused by this model
  assert.equal(request('image/png', '', 'other').model, 'other');
  for (const stop of ['max_tokens', 'refusal', 'schema_enforcement_failed']) await assert.rejects(ask(fakeClient(() => stream('{}', { stop })), 'image/png', ''), new RegExp(stop));
  await assert.rejects(ask(fakeClient(() => stream('{"a":')), 'image/png', ''), SyntaxError);
});
await test('an answer that another model finished or began again', async () => {
  const whole = JSON.stringify(skid());
  for (const parts of [[whole.slice(0, 90), whole.slice(90)], [whole.slice(0, 90), whole]]) assert.deepEqual(await ask(fakeClient(() => stream(parts)), 'image/png', ''), skid());
});
await test('what a reading took is reported, also if it failed', async () => {
  const usage = { input_tokens: 40, output_tokens: 50 }, iterations = [{ type: 'message', model: 'claude-opus-5-6', input_tokens: 10, output_tokens: 20 }, { type: 'fallback_message', model: 'claude-opus-4-8', input_tokens: 30, cache_read_input_tokens: 5, output_tokens: 50 }];
  const run = async (text, more) => (await handler({ take: async () => 'ok', read: (type, data, signal, used) => ask(fakeClient(() => stream(text, more)), type, data, { signal, used }) })(new Request('http://x/', { method: 'POST', body: png(2560, 1440) }))).json();
  const one = [{ model: 'claude-opus-5-6', input: 40, output: 50 }], good = await run(JSON.stringify(skid()), { usage });
  assert.ok(good.graph); assert.deepEqual(good.usage, one);
  assert.deepEqual(await run('{}', { usage, stop: 'max_tokens' }), { error: 'failed', usage: one }); assert.deepEqual(await run('{"a":', { usage }), { error: 'failed', usage: one });
  assert.deepEqual((await run(JSON.stringify(skid()), { usage: { ...usage, iterations } })).usage, [{ model: 'claude-opus-5-6', input: 10, output: 20 }, { model: 'claude-opus-4-8', input: 35, output: 50 }]);
});

const post = (body, headers = {}) => new Request('http://x/', { method: 'POST', body, headers, duplex: 'half' }), ok = async () => 'ok', good = async () => skid(), picture = png(2560, 1440);
await test('GET says if reading is switched on', async () => {
  for (const [service, ready] of [[{ take: ok }, false], [{ take: ok, read: good }, true]]) assert.deepEqual(await (await handler({ ...service, model: 'm' })(new Request('http://x/'))).json(), { ready, model: 'm' });
  assert.equal((await handler({})(new Request('http://x/', { method: 'OPTIONS' }))).headers.get('access-control-allow-origin'), '*');
  assert.equal((await handler({})(new Request('http://x/', { method: 'DELETE' }))).status, 405);
});
await test('a picture becomes a graph', async () => {
  let got; const r = await handler({ take: ok, read: async (type, data) => { got = [type, Buffer.from(data, 'base64')]; return skid(); } })(post(picture)), body = await r.json();
  assert.equal(r.status, 200); assert.equal(body.graph.equipment.length, 6); assert.deepEqual(body.uncertain, []); assert.equal(got[0], 'image/png'); assert.ok(got[1].equals(Buffer.from(picture)));
});
await test('what is refused costs nothing', async () => {
  let asked = 0, counted = 0; const h = (taken = 'ok') => handler({ read: async () => { asked++; return skid(); }, take: async () => { counted++; return taken; } });
  const is = async (response, status, error) => { const r = await response; assert.equal(r.status, status); assert.deepEqual(await r.json(), { error }); };
  await is(handler({ take: ok })(post(picture)), 503, 'off');
  await is(h()(post('%PDF-1.7 but called a picture', { 'content-type': 'image/png' })), 415, 'type');
  await is(h()(post(new Uint8Array(0))), 415, 'type');
  await is(h()(post(png(3200, 1800))), 413, 'large');
  await is(h()(post(png(2560, 1440, LARGEST + 1))), 413, 'large');
  await is(h()(post(new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(1_000_000)); } }))), 413, 'large'); // no length given, no end either
  assert.equal(counted, 0);
  await is(h('visitor')(post(picture)), 429, 'visitor'); await is(h('day')(post(picture)), 429, 'day');
  await is(handler({ read: good, take: async () => { throw new Error('no table'); } })(post(picture)), 502, 'failed');
  assert.equal(asked, 0);
});
await test('failures while reading get a reason, and nothing of the drawing is logged', async () => {
  logged.length = 0; const run = async (read, more) => (await (await handler({ take: ok, read, ...more })(post(picture))).json()).error;
  assert.equal(await run(async () => JSON.parse('{"tag":"SECRET-1')), 'failed'); assert.equal(await run(async () => ({ ...skid(), name: 7, output: 'SECRET-2' })), 'failed'); assert.equal(await run(async () => ({ ...skid(), drawing: false })), 'nothing');
  const never = (t, d, signal) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)));
  assert.equal(await run(never, { seconds: 0.05 }), 'slow'); assert.ok(logged.length >= 3); assert.doesNotMatch(logged.join(), /SECRET/);
});
await test('signs of life while waiting, and no more cost once the visitor has left', async () => {
  let quit; const r = await handler({ take: ok, beat: 5, read: (t, d, signal) => new Promise((yes, no) => { signal.addEventListener('abort', () => { quit = signal.reason.reason; no(signal.reason); }); }) })(post(picture));
  const reader = r.body.getReader(); let text = ''; while (text.length < 4) text += new TextDecoder().decode((await reader.read()).value);
  assert.equal(text.trim(), ''); await reader.cancel(); assert.equal(quit, 'gone');
});

await test('visitors are counted without storing who they are', async () => {
  const h = (o) => new Headers(o), a = await visitorOf(h({ 'x-forwarded-for': '1.2.3.4' }), 'key', '2026-12-23');
  assert.match(a, /^[0-9a-f]{32}$/); assert.equal(a, await visitorOf(h({ 'x-forwarded-for': 'made up, 1.2.3.4' }), 'key', '2026-12-23'));
  for (const [ip, key, day] of [['1.2.3.5', 'key', '2026-12-23'], ['1.2.3.4', 'other', '2026-12-23'], ['1.2.3.4', 'key', '2026-12-24']]) assert.notEqual(a, await visitorOf(h({ 'x-forwarded-for': ip }), key, day));
  assert.equal(addressOf(h({ 'x-forwarded-for': '2001:db8::1' })), addressOf(h({ 'x-forwarded-for': '2001:0db8:0:0:9:9:9:9' }))); assert.equal(addressOf(h({})), 'unknown');
});
await test('counting in the database', async () => {
  let sent; const go = (body, status = 200) => async (url, init) => { sent = { url, ...init }; return Response.json(body, { status }); }, limits = { perVisitor: 5, perDay: 10 };
  assert.equal(await take('http://db', 'sb_secret_x', 'v', limits, go('ok')), 'ok'); assert.equal(sent.url, 'http://db/rest/v1/rpc/take_ai_reading'); assert.ok(!sent.headers.authorization); assert.deepEqual(JSON.parse(sent.body), { visitor: 'v', per_visitor: 5, per_day: 10 });
  await take('http://db', 'eyJx', 'v', limits, go('day')); assert.equal(sent.headers.authorization, 'Bearer eyJx');
  await assert.rejects(take('http://db', 'k', 'v', limits, go({}, 404)), /404/); await assert.rejects(take('http://db', 'k', 'v', limits, go('maybe')), /could not be read/);
});
await test('every reason has a text for people', () => { const plain = new ReadError('unknown').message; for (const r of ['off', 'visitor', 'day', 'type', 'large', 'nothing', 'parts', 'slow', 'net']) { const e = new ReadError(r); assert.equal(e.reason, r); assert.notEqual(e.message, plain); } });
console.log(`AI reading, with a stand-in for the AI: ${count} tests pass`);
