// "Your plants" on the page of drawings: what is saved, and what is still open in
// this browser. Hidden while there is nothing to say.
import { el } from './ui.js';
import { list, listOpen, listHere, moveToAccount, remove } from './work.js';
import { account } from './account/index.js';
import { LargeError, FullError, keeping } from './storage/index.js';
import { whySaveFailed } from './save-panel.js';
import { plantLink, checkLink } from './router.js';

const when = (at) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function savedList(signal) {
  const box = el('section', { class: 'mine', 'aria-labelledby': 'mine-h', hidden: true }); let latest = 0, asking = null, problem = '';
  // Does something with a list that may be gone by the time it is done.
  const attempt = async (work, sorry) => { problem = ''; try { await work(); } catch (e) { console.warn(e); problem = e instanceof FullError || e instanceof LargeError ? whySaveFailed(e) : sorry; } await draw(); };
  const quiet = (text, onclick) => el('button', { class: 'mine-b', onclick }, text);

  const row = (x) => {
    const name = x.title || 'Plant';
    if (asking === x.id) return el('li', { class: 'sure', role: 'group', 'aria-label': name }, el('p', {}, `Delete “${name}” for good?`),
      quiet('Cancel', () => { asking = null; draw(); }), el('button', { class: 'btn', onclick: () => { asking = null; attempt(() => keeping(`“${name}” is not deleted yet.`, () => remove(x.id), signal), 'This plant could not be deleted. Try again.'); } }, 'Delete'));
    return el('li', {}, el('a', { href: x.saved ? plantLink(x.id) : checkLink(x.id) }, el('b', {}, name), el('span', {}, x.saved ? (x.open ? 'Changed, not saved again yet' : `Saved ${when(x.at)}`) : `Not saved yet, ${when(x.at)}`)),
      el('button', { class: 'mine-b', 'aria-label': `Delete ${name}`, onclick: () => { asking = x.id; draw(); } }, 'Delete'));
  };

  async function draw() {
    const mine = ++latest, user = account?.user; let all = [], sorry = '';
    const open = await listOpen(); try { all = await list(); } catch { sorry = user ? 'Your saved plants could not be loaded.' : ''; }
    const here = user ? await listHere() : [];
    if (mine !== latest || signal.aborted) return;
    const opened = new Set(open.map((x) => x.id)), known = new Set(all.map((x) => x.id));
    const rows = [...open.filter((x) => !known.has(x.id)), ...all.map((x) => ({ ...x, saved: true, open: opened.has(x.id) }))];
    const had = box.contains(document.activeElement);
    box.hidden = !user && !rows.length && !problem;
    box.replaceChildren(el('div', { class: 'mine-h' }, el('h2', { id: 'mine-h' }, 'Your plants'), el('p', {}, sorry ? '' : user ? (rows.length ? 'Saved in your account.' : 'Nothing saved yet. Open a plant and press “Save”.') : account ? ['In this browser. ', el('a', { href: '#/sign-in' }, 'Sign in'), ' to have them on every device.'] : 'In this browser.')),
      ...[problem, sorry].filter(Boolean).map((t) => el('p', { role: 'alert' }, t)), sorry ? quiet('Try again', () => draw()) : '',
      rows.length ? el('ul', {}, rows.map(row)) : '',
      here.length && !sorry ? quiet(`Move ${here.length} ${here.length === 1 ? 'plant' : 'plants'} from this browser to your account`, () => attempt(() => keeping('Not every plant has moved to your account yet. The others stay in this browser.', moveToAccount, signal), 'Not everything could be moved. Try again.')) : '');
    if (had) (box.querySelector('.sure button') ?? box.querySelector('a, button'))?.focus();
  }
  account?.watch(draw, signal); draw();
  return box;
}
