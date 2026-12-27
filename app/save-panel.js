// The row "Save" under the actions of a plant, with the question about the drawing.
import { el } from './ui.js';
import { save, place, drawingStored } from './work.js';
import { account } from './account/index.js';
import { FullError, LargeError, desk, keeping } from './storage/index.js';
import { plantLink } from './router.js';
import { toJson } from './files/json.js';
import { download } from './files/download.js';

export const whySaveFailed = (e) => (e instanceof LargeError ? 'This plant is too large for your account.'
  : e instanceof FullError ? (account?.user ? 'Your account is full. Delete a saved plant first.' : 'This browser has no more room. Delete a saved plant first.')
    : account?.user ? 'Not saved. Check your connection and try again.' : 'Not saved. This browser does not allow it.');

export class SavePanel {
  // renamed() is called when the plant got an address of its own
  constructor(src, view, { signal, renamed }) {
    Object.assign(this, { src, view, renamed, signal });
    this.first = this.state(); this.stored = src.isSaved ? this.first : null; this.place = src.place; // what is saved right now, if anything
    this.say = el('p', { role: 'status' });
    this.button = el('button', { class: 'btn ghost', onclick: () => this.save() });
    this.tick = el('input', { type: 'checkbox', checked: !!src.kept?.drawing, onchange: () => { this.chosen = true; this.draw(); } });
    this.ask = el('label', {}, this.tick, el('span', {}, 'Store my drawing in my account, too.', el('span', { class: 'wide-only' }, ' If not, it stays in this browser.')));
    const file = el('button', { class: 'keep-file', onclick: () => { const g = view.base(); download(toJson(g, src.kept?.uncertain), g.name); } }, 'Download as a JSON file');
    view.keep.replaceChildren(this.ask, this.button, file, this.say); view.changed = () => this.draw();
    account?.watch(() => { this.look(); this.draw(); }, signal);
    this.look(); this.draw();
  }
  // Is the drawing in the account? What is open here may be older than that.
  look() { this.looking = drawingStored(this.src.id).then((is) => { this.inAccount = is; if (!this.chosen) this.tick.checked = is; this.draw(); }).catch(() => {}); }
  state() { return JSON.stringify(this.view.base()); }
  get fresh() { return this.stored === this.state() && this.place === place() && (this.ask.hidden || !this.chosen || this.tick.checked === !!this.inAccount); }
  draw() {
    this.ask.hidden = !(account?.user && this.src.hasDrawing); // examples are ours, there is nothing to ask
    const done = this.fresh; if (this.busy) return;
    this.button.textContent = done ? 'Saved' : 'Save'; this.button.setAttribute('aria-disabled', done);
    if (!done && this.said) { this.said = false; this.say.replaceChildren(); }
  }
  async save() {
    if (this.busy || this.fresh) return;
    this.busy = true; this.button.textContent = 'Saving'; this.button.setAttribute('aria-disabled', true); this.say.replaceChildren();
    const graph = this.view.base(), state = JSON.stringify(graph), was = this.src.id, at = desk(), { cloud } = at; let text;
    try {
      const choice = { corrected: this.src.corrected || state !== this.first, withDrawing: this.ask.hidden || !this.chosen ? undefined : this.tick.checked };
      const { id, drawing } = await keeping(was, `“${graph.name || this.src.name}” is not saved yet. If you sign out now, you may lose it.`, async () => { await this.looking; return save(this.src, graph, choice, at); });
      this.stored = state; this.view.drawn = graph; this.view.panel.look(); this.place = at.place; this.inAccount = !!this.src.kept.drawing; if (drawing) this.chosen = false;
      text = [!drawing ? 'The plant is saved, but not your choice about the drawing. Try again.' : cloud ? 'Saved in your account.' : 'Saved in this browser.', ...(account && !cloud ? [' ', el('a', { href: '#/sign-in' }, 'Sign in'), ' to have it on every device.'] : [])];
      if (id !== was && !this.signal.aborted) { history.replaceState(null, '', plantLink(id)); this.renamed(); }
    } catch (e) { console.warn(e); text = [whySaveFailed(e)]; }
    this.busy = false; if (this.signal.aborted) return;
    this.said = false; this.draw(); this.say.replaceChildren(...text); this.said = true; this.say.scrollIntoView({ block: 'nearest' }); // the panel may be longer than the window
  }
}
