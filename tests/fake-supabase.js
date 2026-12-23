// A made-up Supabase for the browser tests: accounts, emails, the table
// saved_plants and the bucket drawings, as far as the app uses them. The real
// policies are tested in tests/db/saved-plants.mjs.
import { randomUUID } from 'node:crypto';

export const CONNECTED = 'http://localhost:4180/', SUPABASE = 'http://supabase.test';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

export class FakeSupabase {
  people = []; rows = []; drawings = new Map(); links = new Map(); // email -> the link in the last email
  down = false; // lets every call fail
  noDrawings = false; // lets only the bucket fail

  async serve(context) { await context.route(`${SUPABASE}/**`, (route) => this.answer(route)); }
  async link(email) { return this.links.get(email); }
  add(email, password = 'long enough 1') { const one = { id: randomUUID(), email, password, confirmed: true }; this.people.push(one); return one; }

  session(person) {
    const exp = Math.floor(Date.now() / 1000) + 3600, user = { id: person.id, email: person.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
    return { access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: person.id, exp })}.c2lnbmF0dXJl`, refresh_token: `refresh-${person.id}`, token_type: 'bearer', expires_in: 3600, expires_at: exp, user };
  }
  mail(person, type) { const { access_token, refresh_token } = this.session(person); this.links.set(person.email, `${CONNECTED}#${new URLSearchParams({ access_token, expires_in: '3600', refresh_token, token_type: 'bearer', type })}`); }

  async answer(route) {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    const send = (status, json) => route.fulfill({ status, headers: cors, ...(json === undefined ? {} : { json }) }), refuse = (status, code) => send(status, { code, error_code: code, msg: code, message: code });
    if (method === 'OPTIONS') return send(204);
    if (this.down) return route.abort();
    const token = request.headers().authorization?.split('.')[1], id = token && JSON.parse(Buffer.from(token, 'base64url').toString()).sub, me = this.people.find((one) => one.id === id);
    if (url.pathname.startsWith('/storage/v1/object/')) return this.noDrawings ? refuse(500, 'broken') : this.bucket(route, url, method, me, send);
    const body = request.postDataJSON?.() ?? {}, known = this.people.find(({ email }) => email === body.email);
    switch (url.pathname) {
      case '/auth/v1/signup': {
        if (known?.confirmed) return send(200, { id: randomUUID(), email: body.email, identities: [] });
        const person = known ?? { id: randomUUID(), email: body.email, password: body.password, confirmed: false };
        if (!known) this.people.push(person);
        this.mail(person, 'signup'); return send(200, { id: person.id, email: person.email, identities: [{}] });
      }
      case '/auth/v1/resend': if (known) this.mail(known, 'signup'); return send(200, {});
      case '/auth/v1/recover': if (known) this.mail(known, 'recovery'); return send(200, {});
      case '/auth/v1/token':
        if (url.searchParams.get('grant_type') === 'refresh_token') return refuse(400, 'refresh_token_not_found');
        if (known?.password !== body.password) return refuse(400, 'invalid_credentials');
        return known.confirmed ? send(200, this.session(known)) : refuse(400, 'email_not_confirmed');
      case '/auth/v1/user':
        if (!me) return refuse(403, 'bad_jwt');
        me.confirmed = true; // only the link in the email leads here without a password
        if (method === 'PUT') { if (body.password === me.password) return refuse(422, 'same_password'); me.password = body.password; }
        return send(200, this.session(me).user);
      case '/auth/v1/logout': return send(204);
      case '/rest/v1/saved_plants': return this.table(url, method, body, me, send);
      default: return refuse(404, 'not_found');
    }
  }
  table(url, method, body, me, send) {
    if (!me) return send(401, { code: '42501', message: 'permission denied' });
    const is = (key) => url.searchParams.get(key)?.replace(/^(eq|like)\./, ''), start = is('id')?.replace(/%$/, '') ?? '', exact = url.searchParams.get('id')?.startsWith('eq.');
    const hit = (row) => row.user_id === me.id && row.user_id === is('user_id') && (exact ? row.id === start : row.id.startsWith(start));
    if (method === 'POST') {
      if (body.user_id !== me.id) return send(403, { code: '42501', message: 'row-level security' });
      this.rows = this.rows.filter((row) => row.user_id !== me.id || row.id !== body.id); this.rows.unshift({ ...body, saved_at: new Date().toISOString() }); return send(201);
    }
    if (method === 'DELETE') { this.rows = this.rows.filter((row) => !hit(row)); return send(204); }
    return send(200, this.rows.filter(hit));
  }
  bucket(route, url, method, me, send) {
    if (method === 'DELETE') { for (const path of route.request().postDataJSON().prefixes) if (path.startsWith(`${me?.id}/`)) this.drawings.delete(path); return send(200, []); }
    const path = decodeURIComponent(url.pathname).replace(/^.*?\/drawings\//, ''), mine = me && path.startsWith(`${me.id}/`);
    if (method === 'GET') { const found = mine && this.drawings.get(path); return found ? route.fulfill({ status: 200, headers: cors, contentType: found.type, body: found.body }) : send(400, { statusCode: '404', error: 'not_found', message: 'Object not found' }); }
    if (!mine || !this.rows.some((row) => `${row.user_id}/${row.id}` === path)) return send(400, { statusCode: '403', error: 'Unauthorized', message: 'row-level security' });
    const raw = route.request().postDataBuffer().toString('latin1'), [, type, content] = /content-type: (image\/[^\r]+)\r\n\r\n([^]*?)\r\n--/i.exec(raw); // the form that the client sends
    this.drawings.set(path, { type, body: Buffer.from(content, 'latin1') }); return send(200, { Key: `drawings/${path}`, Id: randomUUID() });
  }
}

// A local Supabase that really runs. Its emails wait in Mailpit.
export class RealSupabase {
  async serve() {}
  async link(email) {
    const at = process.env.TEST_MAILPIT_URL ?? 'http://127.0.0.1:54324', get = async (path) => (await fetch(`${at}/api/v1/${path}`)).json();
    const { messages } = await get(`search?query=${encodeURIComponent(`to:"${email}"`)}`), { Text } = await get(`message/${messages[0].ID}`);
    return /https?:\/\/[^\s)]+\/verify\?[^\s)]+/.exec(Text)[0];
  }
}
