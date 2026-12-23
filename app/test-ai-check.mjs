// scripts/ai-check.mjs against the real function on this machine, with a stand-in
// for the AI. Nothing here has been run against the real API.
import assert from 'node:assert/strict';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { spawn } from 'node:child_process';
import { answerFor, fakeClient, stream } from './fake-ai.mjs';
import { ask, MODEL } from '../supabase/functions/read-drawing/model.js';
import { handler } from '../supabase/functions/read-drawing/handler.js';

const ORDER = ['skid', 'cooling', 'pharma', 'distillation', 'hydrogen'], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-check-'));
const perfect = (id, change = () => {}) => { const a = answerFor(JSON.parse(fs.readFileSync(`fixtures/${id}/graph.json`)), { width: 2000 }); change(a); return JSON.stringify(a); };
const usage = (input_tokens, output_tokens, more) => ({ input_tokens, output_tokens, ...more });
let count = 0; const test = async (name, fn) => { try { await fn(); count++; } catch (e) { console.log(`! ${name}\n`, e); process.exit(1); } };
console.error = () => {};

// reply(n) is the answer of the AI to the reading with number n, taken(n) that of the limits.
async function run(words, { reply = (n) => stream(perfect(ORDER[n]), { usage: usage(6000, 5000) }), taken = () => 'ok', key = true, model = MODEL, seconds, serve, blocked } = {}) {
  let asked = 0, counted = 0;
  const service = serve ?? handler({ model, seconds, take: async () => taken(counted++), read: key && ((type, data, signal, used) => ask(fakeClient((body, init) => reply(asked++, init)), type, data, { model, signal, used })) });
  const server = http.createServer(async (req, res) => {
    const body = []; for await (const part of req) body.push(part);
    const r = await service(new Request(`http://x${req.url}`, { method: req.method, headers: req.headers, ...(req.method === 'POST' && { body: Buffer.concat(body) }) }));
    res.writeHead(r.status, Object.fromEntries(r.headers)); for await (const part of r.body ?? []) res.write(part); res.end();
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { force: true, recursive: true }); if (blocked) fs.mkdirSync(path.join(dir, 'ki-pruefung-skid.json'));
  const child = spawn(process.execPath, [path.resolve('scripts/ai-check.mjs'), `http://127.0.0.1:${server.address().port}`, ...words], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'], timeout: 30_000 });
  let text = ''; child.stdout.on('data', (d) => { text += d; }); child.stderr.on('data', (d) => { text += d; });
  const code = await new Promise((done) => child.on('close', done)); server.closeAllConnections(); server.close();
  const file = path.join(dir, `ki-pruefung${ORDER.filter((id) => words.includes(id)).map((id) => `-${id}`).join('')}.json`);
  return { code, text, asked, report: fs.statSync(file, { throwIfNoEntry: false })?.isFile() && JSON.parse(fs.readFileSync(file)) };
}

await test('all five examples, read perfectly', async () => {
  const r = await run(['--ja']);
  assert.equal(r.code, 0, r.text); assert.equal(r.asked, 5); assert.deepEqual(r.report.results.map((x) => [x.id, x.score, x.weakest === x.weakestExpected]), ORDER.map((id) => [id, 100, true]));
  assert.ok(Math.abs(r.report.dollars - 5 * (0.024 + 0.1)) < 1e-9); assert.match(r.text, /5 von 5 gelesen/); assert.match(r.text, /0,620 Dollar/);
  assert.ok(r.text.indexOf('Höchstmögliche Kosten: 2,00 Dollar') < r.text.indexOf('wird gelesen')); assert.ok(r.text.includes('Höchstmögliche Kosten'));
});
await test('mistakes are named', async () => {
  const r = await run(['skid', '--ja'], { reply: () => stream(perfect('skid', (a) => { a.machines = a.machines.filter((m) => m.tag !== 'F-701A'); a.machines.push({ ...a.machines[0], tag: 'X-1', x: 900 }); }), { usage: usage(1, 1) }) });
  assert.match(r.text, /Fehlt: F-701A\. Erfunden: X-1/); assert.ok(r.report.results[0].score < 100); assert.equal(r.asked, 1);
});
await test('nothing is read without a yes', async () => {
  const r = await run([]); assert.equal(r.code, 1); assert.equal(r.asked, 0); assert.match(r.text, /--ja/); assert.match(r.text, /Höchstmögliche Kosten/); assert.ok(!r.report);
});
await test('it stops before 2 dollars could be passed', async () => {
  for (const each of [4000, 20_000, 24_000]) {
    const r = await run(['--ja'], { reply: (n) => stream(perfect(ORDER[n]), { usage: usage(12_000, each) }) });
    assert.ok(r.report.dollars <= 2, `${r.report.dollars}`); assert.equal(r.asked < 5, each > 4000); assert.equal(/Abgebrochen vor/.test(r.text), each > 4000);
  }
  const half = await run(['--ja'], { reply: (n) => stream(perfect(ORDER[n]), { usage: usage(6000, 10_000) }) }); // the rest is offered as a second run
  assert.equal(half.asked, 4); assert.match(half.text, /ai-check\.mjs http:\/\/127\.0\.0\.1:\d+ hydrogen\n/);
  const declined = { iterations: [{ type: 'message', model: MODEL, input_tokens: 12_000, output_tokens: 24_000 }, { type: 'fallback_message', model: 'claude-opus-4-8', input_tokens: 36_000, output_tokens: 24_000 }] };
  const r = await run(['--ja'], { reply: (n) => stream(perfect(ORDER[n]), { usage: usage(1, 1, declined) }) });
  assert.equal(r.asked, 1); assert.ok(Math.abs(r.report.dollars - 1.308) < 1e-9); assert.match(r.text, /einzelne Lesung kostet höchstens 1,31 Dollar/);
});
await test('the most a reading can cost covers the real question', () => {
  // A token has at least one and a half letters, a picture of this size has fewer than 5000 tokens.
  return import('../supabase/functions/read-drawing/model.js').then(({ request }) => { const q = request('image/jpeg', ''); assert.ok(JSON.stringify(q).length / 1.5 + 5000 < 12_000, `${JSON.stringify(q).length}`); });
});
await test('a model that could pass 2 dollars at once is not started', async () => {
  const other = await run(['skid', '--ja'], { model: 'claude-new-9' }); assert.match(other.text, /kennt das Skript nicht/); assert.equal(other.asked, 0);
  const dear = await run(['skid', '--ja'], { model: 'claude-fable-5-2' }); assert.match(dear.text, /schon eine einzige Lesung/); assert.equal(dear.asked, 0);
});
await test('a failed reading counts, and the next one goes on', async () => {
  const r = await run(['--ja'], { reply: (n) => (n === 1 ? stream('{', { stop: 'max_tokens', usage: usage(6000, 24_000) }) : stream(perfect(ORDER[n]), { usage: usage(6000, 1000) })) });
  assert.equal(r.asked, 5); assert.equal(r.code, 1); assert.match(r.text, /4 von 5 gelesen/); assert.ok(Math.abs(r.report.dollars - (5 * 0.024 + 0.48 + 4 * 0.02)) < 1e-9);
});
await test('it gives up where going on makes no sense', async () => {
  let r = await run(['--ja'], { taken: (n) => (n === 2 ? 'visitor' : 'ok') }); assert.equal(r.asked, 2); assert.match(r.text, /AI_READINGS_PER_VISITOR/); assert.match(r.text, / pharma distillation hydrogen\n/); assert.match(r.text, /Kosten: 0,248 Dollar/);
  r = await run(['--ja'], { taken: () => 'day' }); assert.equal(r.asked, 0); assert.match(r.text, /AI_READINGS_PER_DAY/);
  r = await run(['--ja'], { reply: () => Response.json({ type: 'error', error: { type: 'authentication_error', message: 'invalid' } }, { status: 401 }) }); assert.equal(r.asked, 1); assert.match(r.text, /Schlüssel ungültig/); assert.match(r.text, /Kosten unbekannt/);
  r = await run(['--ja'], { seconds: 0.1, reply: (n, { signal }) => new Promise((yes, no) => { signal.addEventListener('abort', () => no(signal.reason)); }) }); assert.match(r.text, /AI_SECONDS/); assert.equal(r.asked, 1); assert.match(r.text, /Kosten: höchstens 1,31 Dollar/);
  r = await run(['--ja'], { taken: () => { throw new Error('no table'); } }); assert.equal(r.asked, 0); assert.match(r.text, /ai_readings fehlt/); assert.match(r.text, /Kosten: 0,000 Dollar/);
});
await test('answers that are no answers never count as free', async () => {
  const get = () => Response.json({ ready: true, model: MODEL }), odd = (post) => { let posts = 0; return { serve: async (q) => (q.method === 'GET' ? get() : (posts++, post())), posts: () => posts }; }, graph = JSON.parse(fs.readFileSync('fixtures/skid/graph.json'));
  for (const post of [
    () => Response.json({ code: 'TIMEOUT', message: 'late' }, { status: 504 }), () => new Response('<h1>502</h1>', { status: 502 }), () => new Response(' '), () => Response.json(null), () => Response.json({ error: 'odd' }, { status: 500 }),
    () => Response.json({ graph, uncertain: [], usage: [{ model: MODEL }] }), () => Response.json({ graph, uncertain: [], usage: [] }), () => Response.json({ graph, uncertain: [], usage: [{ model: MODEL, input: -5, output: null }] }), () => Response.json({ graph, uncertain: [], usage: 'x' }), () => Response.json({ graph, uncertain: [], usage: [{ model: MODEL, input: 0, output: 0 }] }), () => Response.json({ graph, uncertain: [], usage: [{ model: MODEL, input: 6000, output: 0 }] }), () => Response.json({ graph, uncertain: [] }),
  ]) { const o = odd(post), r = await run(['--ja'], o); assert.equal(o.posts(), 1, r.text); assert.match(r.text, /Kosten: höchstens 1,31 Dollar/); assert.ok(Math.abs(r.report.dollars - 1.308) < 1e-9); }
  const broken = await run(['skid', '--ja'], odd(() => Response.json({ graph: { equipment: [null] }, usage: [{ model: MODEL, input: 1000, output: 1000 }] }))); assert.match(broken.text, /beschädigt/); assert.match(broken.text, /0 von 1 gelesen/); assert.match(broken.text, /Kosten: 0,024 Dollar/);
});
await test('a report that cannot be written does not lose the result', async () => { const r = await run(['skid', '--ja'], { blocked: true }); assert.match(r.text, /1 von 1 gelesen/); assert.match(r.text, /ließ sich nicht schreiben/); });
await test('what is wrong before anything starts', async () => {
  let r = await run(['--ja'], { key: false }); assert.match(r.text, /ANTHROPIC_API_KEY/); assert.equal(r.code, 1);
  r = await run(['--ja'], { serve: async () => new Response('no', { status: 404 }) }); assert.match(r.text, /Fehler 404.*hochgeladen/);
  r = await run(['--ja'], { serve: async () => Response.json({ ready: true }) }); assert.match(r.text, /ältere Fassung/);
  r = await run(['rocket', '--ja']); assert.match(r.text, /„rocket“ gibt es nicht/); assert.equal(r.asked, 0);
});
fs.rmSync(dir, { recursive: true, force: true });
console.log(`Check of the uploaded function, with a stand-in for the AI: ${count} tests pass`);
