// Starts the app: one header, one screen at a time, chosen by the address.
import { el } from './ui.js';
import { match } from './router.js';
import { start } from './screens/start.js';
import { drawings } from './screens/drawings.js';
import { check } from './screens/check.js';
import { plant } from './screens/plant.js';
import { message } from './screens/message.js';

// A screen is a function (params, app) => { node, title, nav?, night?, leave? }
const SCREENS = { start, drawings, check, plant };
const main = document.querySelector('#app'), bar = document.querySelector('#bar'), nav = document.querySelector('#nav');
let current = null;

const app = {
  // white header on night screens
  night(on) { bar.classList.toggle('night', !!on); },
};

function show(screen) {
  const old = current; current = screen; // first, so that an error in leave() cannot repeat
  old?.leave?.();
  main.replaceChildren(screen.node);
  document.title = screen.title ? `${screen.title} | Redline` : 'Redline';
  nav.replaceChildren(...(screen.nav || []).map(([text, href]) => el('a', { href }, text)));
  app.night(screen.night);
  scrollTo(0, 0);
}

export function route() {
  const hit = match(location.hash);
  try {
    show(hit ? SCREENS[hit.name](hit.params, app) : message('This page does not exist', 'The address may be mistyped or out of date.'));
  } catch (e) {
    console.error(e);
    show(message('Something went wrong', 'Please go back and try again.'));
  }
}

addEventListener('hashchange', () => { route(); main.focus({ preventScroll: true }); });
route();
