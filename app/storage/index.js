// The one place for everything Redline keeps.
import { account, closed } from '../account/index.js';
import { localStore } from './local.js';
export { FullError, LargeError } from './store.js';

const browser = localStore();
// Takes nothing more once the person it was made for is gone.
const writing = new Set(); // what is on its way into this browser
const guard = (f, visit) => async (...args) => {
  if (closed || visit?.over) throw new Error('Somebody else is signed in now.');
  const work = f(...args); writing.add(work); try { return await work; } finally { writing.delete(work); }
};
const only = (store, visit) => ({ ...store, put: guard(store.put, visit), putPicture: guard(store.putPicture, visit) });

// This browser. Plants that are open stay here after a reload, without a network too.
export const here = only(browser);
export const OPEN = 'open/', SAVED = 'plants/'; // how the ids start

// The time in which one person uses this tab. It is over when they sign out.
let visit = { over: false };
// Where the person in front of the screen keeps things. Whatever takes several steps asks for this once, at the
// click, and stays with it: an answer that comes late never reaches the account or the screen of the next person.
//   here    this browser                 saved   where "Save" puts a plant: the account, otherwise this browser
//   cloud   is that the account?         place   the id of the user, or 'browser'
export function desk() {
  const mine = visit, user = account?.user, browserOf = only(browser, mine);
  return { here: browserOf, saved: user ? only(user.store, mine) : browserOf, cloud: !!user, place: user?.id ?? 'browser', get over() { return closed || mine.over; } };
}

// Work that must not be lost when somebody signs out. unfinished says what it means for them if it is.
const jobs = new Set(); // what is running, and what failed after its screen was gone
export async function keeping(unfinished, work, signal) {
  const job = { unfinished, done: work() }; jobs.add(job);
  try {
    const result = await job.done;
    for (const other of jobs) if (other === job || (other.failed && other.unfinished === unfinished)) jobs.delete(other); // an earlier try does not matter any more
    return result;
  } catch (e) {
    if (signal?.aborted) job.failed = true; else jobs.delete(job); // otherwise the screen says it
    throw e;
  }
}
// Waits for all of it, but not for ever. Resolves to what is still not done, in words.
export async function finish(patience) {
  const failed = new Set(), all = [...jobs].map((job) => job.done.catch(() => failed.add(job))); let timer;
  await Promise.race([Promise.all(all), new Promise((done) => { timer = setTimeout(done, patience); })]); clearTimeout(timer);
  return [...new Set([...jobs, ...failed].map((job) => job.unfinished))];
}

export const forgetters = []; // whoever holds something of a plant in memory drops it here
export function endVisit() { visit.over = true; visit = { over: false }; jobs.clear(); for (const drop of forgetters) drop(); }
// Forgets the open plants, and drawings that belong to no plant saved in this browser.
export async function forgetOpen() {
  endVisit(); await Promise.allSettled([...writing].map((work) => Promise.race([work, new Promise((done) => setTimeout(done, 1000))]))); // some of it may be a slow network
  for (const { id } of await here.list(OPEN)) await here.remove(id);
  const kept = new Set((await here.list(SAVED)).map(({ id }) => id));
  for (const id of await here.pictures()) if (!kept.has(id)) await here.removePicture(id);
}
