// Sign-in through Supabase. Loaded only when Supabase is connected.
import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { supabaseStore } from '../storage/supabase.js';
import { AccountError } from './account.js';

const PATIENCE = 15_000; // no answer after this long counts as no connection
const PICTURE_PATIENCE = 120_000; // a drawing may be large and the network slow
const START = 3000; // the first screen does not wait longer than this

// home is where the links in the emails lead, arrival is what such a link said.
// Answers once it is clear who is signed in. failed is the code of what went wrong with the link.
export async function supabaseAccount(url, key, home, arrival) {
  const client = createClient(url, key, {
    // The links work in another browser too, for example on the phone. index.js reads them, because our routes use the same place.
    auth: { flowType: 'implicit', detectSessionInUrl: false },
    global: { fetch: (input, init) => {
      const late = AbortSignal.timeout(String(input.url ?? input).includes('/storage/v1/') ? PICTURE_PATIENCE : PATIENCE);
      return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, late]) : late });
    } },
  });
  const { auth } = client, watching = new Set(); let user;

  const know = (session) => {
    const now = session?.user; if (now?.id === user?.id && now?.email === user?.email) return;
    user = now && { id: now.id, email: now.email ?? '', store: supabaseStore(client, now.id) };
    for (const changed of [...watching]) changed();
  };
  const ask = async (work) => {
    const { data, error } = await work().catch((thrown) => ({ data: undefined, error: thrown }));
    if (error) throw new AccountError(isAuthRetryableFetchError(error) || error instanceof TypeError || error.name === 'TimeoutError' ? 'offline' : error.code ?? '');
    return data;
  };

  auth.onAuthStateChange((_, session) => know(session));
  let failed = arrival?.error;
  if (arrival?.tokens) {
    try { know((await ask(() => auth.setSession(arrival.tokens))).session); } catch (e) { failed = e.code === 'offline' ? 'offline' : 'otp_expired'; }
  }
  // Without a network this can take long. The app starts signed out then, and hears about it later.
  let sure = !!user; // is it certain who is signed in, or did nobody answer?
  if (!user) await Promise.race([auth.getSession().then(({ data, error }) => { know(data.session); sure = !isAuthRetryableFetchError(error); }), new Promise((done) => setTimeout(done, START))]);

  const account = {
    get user() { return user; },
    watch(changed, signal) { if (signal?.aborted) return; watching.add(changed); signal?.addEventListener('abort', () => watching.delete(changed)); },
    async signUp(email, password) {
      const { session } = await ask(() => auth.signUp({ email, password, options: { emailRedirectTo: home } }));
      know(session); return session ? 'in' : 'mail';
    },
    async signIn(email, password) { know((await ask(() => auth.signInWithPassword({ email, password }))).session); },
    async signOut() { await auth.signOut({ scope: 'local' }).catch(() => {}); know(null); }, // this device is signed out even if the server does not answer
    async confirmAgain(email) { await ask(() => auth.resend({ type: 'signup', email, options: { emailRedirectTo: home } })); },
    async forgot(email) { await ask(() => auth.resetPasswordForEmail(email, { redirectTo: home })); },
    async setPassword(password) {
      await ask(() => auth.updateUser({ password }));
      await auth.signOut({ scope: 'others' }).catch(() => {}); // whoever knew the old password is out now
    },
  };
  return { account, failed, sure };
}
