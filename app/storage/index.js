// The one place for everything Redline keeps.
import { account, closed } from '../account/index.js';
import { localStore } from './local.js';
export { FullError, LargeError } from './store.js';

const browser = localStore();
// Takes nothing more once the person whose plant is on the screen is gone.
const guard = (f) => async (...args) => { if (closed) throw new Error('Somebody else is signed in now.'); return f(...args); };

// This browser. Plants that are open stay here after a reload, without a network too.
export const here = { ...browser, put: guard(browser.put), putPicture: guard(browser.putPicture) };
export const OPEN = 'open/', SAVED = 'plants/'; // how the ids start
// Where "Save" puts a plant: the account of whoever is signed in, otherwise this browser.
export const saved = () => account?.user?.store ?? here;

// Forgets the open plants, and drawings that belong to no plant saved in this browser.
export const forgetters = []; // whoever holds something of a plant in memory drops it here, too
export async function forgetOpen() {
  for (const drop of forgetters) drop();
  for (const { id } of await here.list(OPEN)) await here.remove(id);
  const kept = new Set((await here.list(SAVED)).map(({ id }) => id));
  for (const id of await here.pictures()) if (!kept.has(id)) await here.removePicture(id);
}
