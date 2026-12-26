// Starts the app: one header, one screen at a time, chosen by the address.
import './account.css';
import { el, icon } from './ui.js';
import { match } from './router.js';
import { account, connect } from './account/index.js';
import { start } from './screens/start.js';
import { signInScreen, signUpScreen, forgotScreen, newPasswordScreen, accountScreen, announce, remember } from './screens/account.js';
import { message } from './screens/message.js';

// A screen is a function (params, app) => { node, title, nav?, night?, leave? }, or a
// promise of that, or null if it leads somewhere else at once.
// The 3D engine and the editor are large, so they are only loaded when somebody goes on from the first screen.
const LATER = { drawings: () => import('./screens/drawings.js'), check: () => import('./screens/check.js'), plant: () => import('./screens/plant.js'), twin: () => import('./screens/twin.js') };
const later = (name) => async (...args) => (await LATER[name]())[name](...args);
const SCREENS = { start, drawings: later('drawings'), check: later('check'), plant: later('plant'), twin: later('twin') }, SIGNS = { signIn: signInScreen, signUp: signUpScreen, forgot: forgotScreen, newPassword: newPasswordScreen, account: accountScreen };
const main = document.querySelector('#app'), bar = document.querySelector('#bar'), nav = document.querySelector('#nav');
const SLOW = 400; // ms, only then a word about waiting
let current = null, visit = null;

const app = {
  night(on) { bar.classList.toggle('night', !!on); }, // white header on night screens
  nav(items) { if (current) current.nav = items; nav.replaceChildren(...items.map(([text, href]) => el('a', { href }, text)), ...me()); },
};
// Who is signed in, on every screen but the ones that say it anyway.
function me() {
  if (!account || !current || current.bare) return [];
  const { user } = account, text = user ? user.email : 'Sign in';
  return [el('a', { class: 'me', href: user ? '#/account' : '#/sign-in', 'aria-label': user ? `Your account, ${text}` : text, title: text }, icon('M10 10A3.6 3.6 0 1 0 10 2.8A3.6 3.6 0 0 0 10 10M3 17.4C3 14.4 6 12.8 10 12.8S17 14.4 17 17.4'), el('span', {}, text))];
}

function show(screen) {
  const old = current; current = screen; // first, so that an error in leave() cannot repeat
  old?.leave?.();
  main.replaceChildren(screen.node);
  document.title = screen.title ? `${screen.title} | Redline` : 'Redline';
  app.nav(screen.nav || []);
  app.night(screen.night);
  scrollTo(0, 0);
}

export async function route() {
  visit?.abort(); const { signal } = (visit = new AbortController());
  remember(location.hash);
  const hit = match(location.hash), make = hit && (SCREENS[hit.name] ?? (account && SIGNS[hit.name]));
  const wait = setTimeout(() => show({ node: el('section', { class: 'wrap plain' }, el('p', { role: 'status' }, 'One moment')) }), SLOW);
  signal.addEventListener('abort', () => clearTimeout(wait));
  let screen;
  try {
    if (hit && !make) return void location.replace('#/'); // sign-in, but there is none
    screen = make ? await make(hit.params, { ...app, signal }) : message('This page does not exist', 'The address may be mistyped or out of date.');
  } catch (e) {
    if (signal.aborted) return;
    console.warn(e); screen = message('This could not be opened', 'Check your connection and try again.');
  } finally { clearTimeout(wait); }
  if (!screen) return;
  if (signal.aborted) return void screen.leave?.(); // somewhere else meanwhile
  try { show({ ...screen, bare: !hit || hit.name === 'start' || hit.name in SIGNS }); } catch (e) {
    console.error(e);
    show(message('Something went wrong', 'Please go back and try again.'));
  }
}

addEventListener('scroll', () => bar.classList.toggle('solid', scrollY > 4), { passive: true });
async function begin() { // not at the top level: the part for Supabase loads code from this file and would wait for it forever
  const home = location.origin + location.pathname; // where the links in our emails lead: this page, in whatever folder it lives
  const arrived = await connect(home).catch((e) => { console.error(e); return undefined; }); // the app works without an account
  if (arrived) {
    if (arrived.to === 'failed') announce(arrived.error);
    // The tokens of the link must not stay in the address.
    history.replaceState(null, '', home + { in: '#/drawings', reset: '#/new-password', failed: account?.user ? '#/account' : '#/sign-in' }[arrived.to]);
  }
  account?.watch(() => { if (current) app.nav(current.nav || []); });
  addEventListener('hashchange', async () => { await route(); main.focus({ preventScroll: true }); });
  await route();
  (window.requestIdleCallback ?? setTimeout)(() => Object.values(LATER).forEach((load) => load().catch(() => {}))); // ahead of the next click
}
begin();
