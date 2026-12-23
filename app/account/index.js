// Who is signed in, and what has to happen when that changes.
import { here, forgetOpen, finish, endVisit } from '../storage/index.js';
import { AccountError, readArrival } from './account.js';
export { AccountError } from './account.js';

const env = import.meta.env ?? {}; // missing outside of Vite, in tests
const url = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Undefined as long as Supabase is not connected. The app shows no sign-in then.
export let account;
// Whoever was signed in is gone, for example signed out in another tab. This tab
// still holds their plant in memory, so nothing is written until it starts again.
export let closed = false;

const OWNER = 'owner'; // whose open plants this browser keeps
const LAST_WAIT = 8000; // how long signing out waits for what is still being saved
const PATIENCE = 3000; // a browser that does not answer must not keep the first screen empty
const atMost = (work) => Promise.race([work, new Promise((done) => setTimeout(done, PATIENCE))]);

// Whose plant this tab may show. It stays set after their session has ended by itself. Undefined for a visitor without an account.
let holder;
// After somebody signed in. What was open before stays, unless it belongs to somebody else.
async function takeOver() {
  const id = account?.user?.id;
  try {
    const owner = await here.get(OWNER);
    holder = id ?? owner;
    if (!id || owner === id) return;
    if (owner) await forgetOpen();
    await here.put(OWNER, id);
  } catch { /* a browser that cannot save has nothing to clear */ }
}

// Connects to Supabase, if there is one, before the first screen is shown.
// Answers what the link in an email led to: { to: 'in' | 'reset' } or { to: 'failed', error }.
export async function connect(home) {
  if (!url || !key) return undefined;
  const arrival = readArrival(location.hash);
  // Such a link can also be opened in a tab in which the app is already there. Only the start of the app reads it.
  addEventListener('hashchange', () => { if (readArrival(location.hash)) location.reload(); });
  const { supabaseAccount } = await import('./supabase.js');
  const { account: found, failed, sure } = await supabaseAccount(url, key, home, arrival);
  account = found;
  let before = account.user?.id;
  account.watch(() => {
    const now = account.user?.id, gone = holder ?? before, left = !!before && !now;
    before = now;
    if (busy) return; // whoever clicked sees a form and no plant right now
    if (gone && (left || (now && now !== gone))) void startAgain(gone);
    else if (now) void takeOver();
  });
  if (sure && !before) await atMost(leaveNothing().catch(() => {})); // the session has ended while the app was closed
  await atMost(takeOver());
  if (failed) return { to: 'failed', error: new AccountError(failed === 'access_denied' ? 'otp_expired' : failed).message };
  return arrival && { to: arrival.reset ? 'reset' : 'in' };
}

export async function signIn(email, password) { await inThisTab(() => account.signIn(email, password)); await takeOver(); }
export async function signUp(email, password) { const how = await inThisTab(() => account.signUp(email, password)); await takeOver(); return how; }

// Drops everything of the person who is gone, on the screen too. Plants of whoever came after them stay.
async function startAgain(gone) {
  closed = true;
  const clear = async () => { if ((await here.get(OWNER)) === gone) await leaveNothing(); };
  await atMost(clear().catch(() => {}));
  location.reload();
}

let busy = false; // somebody signs in or out in this tab
async function inThisTab(work) { busy = true; try { return await work(); } finally { busy = false; } }

// Signs out and removes the open plants from this browser. Plants that were saved in this browser stay.
// What is still being saved or deleted is finished first. If that does not work, nobody is signed out:
// it answers what would be lost, in words, and the next call with anyway does it all the same.
export async function signOut(anyway = false) {
  if (!anyway) { const left = await finish(LAST_WAIT); if (left.length) return left; }
  endVisit(); await inThisTab(() => account.signOut());
  holder = undefined;
  await leaveNothing().catch(() => {});
  return [];
}
// Nobody is signed in any more. Visitors without an account own nothing here, so their plants stay.
async function leaveNothing() { if (await here.get(OWNER)) { await forgetOpen(); await here.remove(OWNER); } }
