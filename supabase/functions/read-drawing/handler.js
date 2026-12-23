// GET says whether reading is switched on. POST takes one picture as its body and
// answers { graph, uncertain } or { error }. The reasons are explained to people
// in app/read-picture.js. Once the model has answered, usage says what it took.
import { fits, LARGEST, pictureOf } from './picture.js';
import { ReadingError, toGraph } from './graph.js';

const HEADERS = {
  'access-control-allow-origin': '*', // open to everybody anyway, the limits protect it
  'access-control-allow-headers': 'apikey, content-type, authorization, x-client-info',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'cache-control': 'no-store', 'content-type': 'application/json',
};
const STATUS = { off: 503, visitor: 429, day: 429, large: 413, type: 415, bad: 400, failed: 502 };
const say = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const refuse = (error) => say({ error }, STATUS[error]);

// read(type, base64, signal, used) asks the model, missing as long as there is no key.
// take(headers) counts a reading. seconds: how long one may take.
export const handler = ({ read, take, model, seconds = 130, beat = 10_000 }) => async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  if (request.method === 'GET') return say({ ready: !!read, model });
  if (request.method !== 'POST') return say({ error: 'bad' }, 405);
  if (!read) return refuse('off');

  let bytes;
  try {
    if (Number(request.headers.get('content-length')) > LARGEST) return refuse('large');
    bytes = await upTo(request.body, LARGEST);
    if (!bytes) return refuse('large');
  } catch { return refuse('bad'); }
  const picture = pictureOf(bytes);
  if (!picture) return refuse('type');
  if (!fits(picture)) return refuse('large');

  try {
    const taken = await take(request.headers); // if nobody can count, nobody asks
    if (taken !== 'ok') return refuse(taken);
  } catch (error) { console.error(why(error)); return refuse('failed'); }

  // Reading takes a minute or two, and a connection without any sign of life is cut
  // after 150 seconds. So the answer starts now, with spaces until the result is
  // there. JSON allows them in front. Errors from here on come with status 200.
  const quit = new AbortController(), late = setTimeout(() => quit.abort(new ReadingError('slow')), seconds * 1000), text = new TextEncoder();
  let pulse;
  const stop = () => { clearInterval(pulse); clearTimeout(late); };
  return new Response(new ReadableStream({
    start(out) {
      out.enqueue(text.encode(' ')); pulse = setInterval(() => out.enqueue(text.encode(' ')), beat);
      (async () => {
        let result, usage;
        try { result = toGraph(await read(picture.type, base64(bytes), quit.signal, (list) => { usage = list; }), picture); }
        catch (error) {
          const e = quit.signal.aborted ? quit.signal.reason : error, reason = e instanceof ReadingError ? e.reason : 'failed';
          if (reason !== 'nothing') console.error(why(e)); // no content of a drawing may end up in the logs
          result = { error: reason };
        }
        stop();
        try { out.enqueue(text.encode(JSON.stringify({ ...result, usage }))); out.close(); } catch { /* nobody is listening any more */ }
      })();
    },
    cancel() { stop(); quit.abort(new ReadingError('gone')); }, // the visitor has left, so stop paying
  }), { headers: HEADERS });
};

// An unreadable answer would be quoted in its error.
const why = (error) => (error instanceof SyntaxError ? 'the answer was cut off' : String(error?.message ?? 'unknown').slice(0, 300));

async function upTo(body, most) { // null if there is more
  const parts = []; let n = 0;
  for await (const part of body ?? []) { n += part.length; if (n > most) return null; parts.push(part); }
  const all = new Uint8Array(n); let at = 0;
  for (const part of parts) { all.set(part, at); at += part.length; }
  return all;
}
function base64(bytes) {
  let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
