// Counts readings, so that nobody can spend the whole budget.

// Counts one reading in the database, in one step, so that two at the same moment
// cannot slip through together. Answers 'ok', 'visitor' or 'day'.
export async function take(url, secret, visitor, { perVisitor, perDay }, go = fetch) {
  const response = await go(`${url}/rest/v1/rpc/take_ai_reading`, {
    method: 'POST',
    // The older keys are tokens and have to stand in both places, the new ones only in `apikey`.
    headers: { apikey: secret, 'content-type': 'application/json', ...(secret.startsWith('eyJ') ? { authorization: `Bearer ${secret}` } : {}) },
    body: JSON.stringify({ visitor, per_visitor: perVisitor, per_day: perDay }),
    signal: AbortSignal.timeout(10_000),
  });
  const taken = response.ok ? await response.json() : undefined;
  if (['ok', 'visitor', 'day'].includes(taken)) return taken;
  throw new Error(`the limits could not be read: ${response.status}`);
}

// The address a request came from. A visitor can put anything in front of
// `x-forwarded-for`, only the last entry was written by the server. An IPv6
// connection owns a whole /64 network, so only that part counts.
export function addressOf(headers) {
  const address = (headers.get('cf-connecting-ip') ?? headers.get('x-forwarded-for')?.split(',').at(-1) ?? '').trim().toLowerCase();
  if (!address.includes(':') || address.includes('.')) return address || 'unknown';
  const [head, tail] = address.split('::'), parts = (s) => s.split(':').filter(Boolean), left = parts(head), right = parts(tail ?? '');
  const all = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return all.slice(0, 4).map((part) => part.replace(/^0+(?=.)/, '')).join(':');
}

// A visitor as a number that says nothing about them and changes every day. The
// address itself is never stored.
export async function visitorOf(headers, secret, day = new Date().toISOString().slice(0, 10)) {
  const text = new TextEncoder(), key = await crypto.subtle.importKey('raw', text.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signed = await crypto.subtle.sign('HMAC', key, text.encode(`${day} ${addressOf(headers)}`));
  return [...new Uint8Array(signed)].slice(0, 16).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
