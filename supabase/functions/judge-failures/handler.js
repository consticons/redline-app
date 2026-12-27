// GET says whether the evaluation is switched on. POST takes { facts } from
// src/failures/facts.js and answers { picks, doubts, usage } or { error }.
import { check } from './check.js';

export const LARGEST = 60_000; // characters of the facts, about 20,000 tokens
const HEADERS = {
  'access-control-allow-origin': '*', 'access-control-allow-headers': 'apikey, content-type, authorization, x-client-info',
  'access-control-allow-methods': 'GET, POST, OPTIONS', 'cache-control': 'no-store', 'content-type': 'application/json',
};
const STATUS = { off: 503, visitor: 429, day: 429, large: 413, bad: 400, failed: 502 };
const say = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const refuse = (error) => say({ error }, STATUS[error]);

const shaped = (f) => !!f && typeof f === 'object' && ['machines', 'valves', 'instruments', 'from_outside', 'connections', 'facts', 'assumed'].every((k) => Array.isArray(f[k]))
  && f.facts.length > 0 && f.facts.every((x) => typeof x?.id === 'string') && [...f.machines, ...f.valves].every((x) => typeof x?.name === 'string') && [...f.instruments, ...f.from_outside].every((x) => typeof x === 'string');

// read(facts, signal, used) asks the model, missing as long as there is no key. take(headers) counts.
export const handler = ({ read, take, model, seconds = 130 }) => async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  if (request.method === 'GET') return say({ ready: !!read, model });
  if (request.method !== 'POST') return say({ error: 'bad' }, 405);
  if (!read) return refuse('off');
  if (Number(request.headers.get('content-length')) > 8 * LARGEST) return refuse('large');
  let facts;
  try {
    const text = await request.text(); if (text.length > 2 * LARGEST) return refuse('large');
    ({ facts } = JSON.parse(text)); if (!shaped(facts)) return refuse('bad');
    delete facts.ids; // only for the app, never sent on
    if (JSON.stringify(facts).length > LARGEST) return refuse('large');
  } catch { return refuse('bad'); }
  try { const taken = await take(request.headers); if (taken !== 'ok') return refuse(taken); } // if nobody can count, nobody asks
  catch (error) { console.error(String(error?.message).slice(0, 300)); return refuse('failed'); }
  let usage;
  try { return say({ ...check(facts, await read(facts, AbortSignal.timeout(seconds * 1000), (u) => { usage = u; })), usage }); }
  catch (error) { console.error(error instanceof SyntaxError ? 'the answer was cut off' : String(error?.message ?? 'unknown').slice(0, 300)); return say({ error: 'failed', usage }, STATUS.failed); }
};
