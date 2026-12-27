// With a stand-in for the model. The real API has never been asked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { facts as factsOf } from '../../../src/failures/facts.js';
import { handler, LARGEST } from './handler.js';
import { ask, request, MAX_TOKENS, ANSWER } from './model.js';
import { check } from './check.js';

const plant = JSON.parse(readFileSync(new URL('../../../src/model/examples/two-sheets.json', import.meta.url))), facts = factsOf(plant);
const good = { kind: 'too_hot', text: 'The product in T-103 could get warmer than it should.', rests_on: ['E-102', 'T-103'], check: 'Is there a temperature limit for T-103?' };
const answer = (...suspicions) => ({ picks: [{ fact: 'F1', why: 'single_point', suspicions }], doubts: [] });

test('what the facts do not carry is taken out', () => {
  const bad = [{ ...good, text: 'It could reach 80 °C.' }, { ...good, rests_on: ['P-999'] }, { ...good, text: 'The alarm could fail to sound.' }, { ...good, text: 'The tank overheats.' }, { ...good, check: 'Look at it.' }];
  const r = check(facts, answer(good, ...bad)); assert.deepEqual(r.picks[0].suspicions, [good]); assert.equal(r.struck, bad.length);
  assert.equal(check(facts, { picks: [{ fact: 'F99', why: 'single_point', suspicions: [] }], doubts: [] }).picks.length, 0);
});
test('the request is bounded and asks for this shape', () => {
  const q = request(facts); assert.equal(q.max_tokens, MAX_TOKENS); assert.equal(q.output_config.format.schema, ANSWER); assert.equal(q.output_config.effort, 'medium');
});
const client = (over) => ({ beta: { messages: { stream: () => ({ finalMessage: async () => ({ model: 'm', stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'text', text: JSON.stringify(answer(good)) }], ...over }) }) } } });
const post = (body) => new Request('http://x', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
const serve = (more) => handler({ take: async () => 'ok', read: (f, signal, used) => ask(client(more), f, { signal, used }), model: 'm' });

test('off without a key, limits before money, one answer', async () => {
  assert.equal((await handler({ model: 'm' })(post({ facts }))).status, 503);
  assert.equal((await (await handler({ model: 'm' })(new Request('http://x'))).json()).ready, false);
  let asked = 0; const full = handler({ take: async () => 'day', read: async () => { asked++; }, model: 'm' });
  assert.equal((await full(post({ facts }))).status, 429); assert.equal(asked, 0);
  assert.equal((await serve()(post({ facts: { facts: [] } }))).status, 400); assert.equal((await serve()(post('{'))).status, 400); assert.equal((await serve()(post(' '.repeat(2 * LARGEST + 1)))).status, 413);
  assert.equal((await serve()(post({ facts: { ...facts, connections: ['x'.repeat(LARGEST)] } }))).status, 413);
  const r = await (await serve()(post({ facts }))).json(); assert.equal(r.picks[0].suspicions.length, 1); assert.deepEqual(r.usage, [{ model: 'm', input: 10, output: 5 }]);
});
test('a cut off answer is refused and still counted', async () => {
  const log = console.error; console.error = () => {};
  const r = await serve({ stop_reason: 'max_tokens' })(post({ facts })); console.error = log;
  assert.equal(r.status, 502); assert.ok((await r.json()).usage);
});
