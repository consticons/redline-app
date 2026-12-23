// Check and correct: the drawing on the left, what Redline knows on the right.
// Every change makes a new graph, the dependencies are derived again at once.
import '../check.css';
import { el, icon } from '../ui.js';
import { find, saveDraft, dropDraft, sheetOf, CORRECTED, OWN_CORRECTED } from '../work.js';
import { example } from '../examples.js';
import { derive, answer } from '../dependencies.js';
import { TYPES } from '../../src/scene/types.js';
import { plantLink } from '../router.js';
import { SheetView } from '../sheet-view.js';
import { fonts } from '../sheet.js';
import * as edit from '../edit.js';
import { message, missing } from './message.js';

const LISTS = { machine: 'equipment', line: 'lines', valve: 'valves' };
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const LIFE = 8; // years, for parts without a value of their own in sim.js

export async function check({ id }) {
  const src = (example(id) && await find(`my-${id}`)) || await find(id); // the corrections of an example, if there are any
  if (!src) return missing();
  const node = el('section', { class: 'editor' }, el('p', { class: 'ed-wait', role: 'status' }, 'Opening the drawing'));
  const ed = new Editor(node, src); let gone = false;
  const keys = (e) => ed.key(e), press = () => { ed.pressed = true; }, release = () => { ed.pressed = false; if (ed.waiting) setTimeout(() => ed.draw(), 0); };
  addEventListener('keydown', keys); addEventListener('pointerdown', press, true); addEventListener('pointerup', release, true); addEventListener('pointercancel', release, true);
  (async () => {
    try {
      const [printed, image] = await Promise.all([src.printed(), sheetOf(src), fonts()]); if (gone) return;
      ed.open(edit.prepare(printed), image, src.kept);
    } catch (e) { if (gone) return; console.error(e); node.replaceChildren(message('This drawing could not be opened', 'Please go back and try again.').node); }
  })();
  return {
    node, title: `Check ${src.name}`, nav: [['All drawings', '#/drawings']],
    leave() { gone = true; ed.quit = true; removeEventListener('keydown', keys); removeEventListener('pointerdown', press, true); removeEventListener('pointerup', release, true); removeEventListener('pointercancel', release, true); },
  };
}

class Editor {
  constructor(root, src) { Object.assign(this, { root, src, past: [], future: [], sel: null, mode: null, first: null, clean: false, lost: false, shut: { line: true, valve: true } }); }

  open(printed, image, saved) {
    this.printed = printed; this.start = this.derived({ graph: printed, uncertain: saved?.unsure || [] }); // with the dependencies, but nothing corrected
    this.now = saved ? this.derived({ graph: edit.prepare(saved.graph), uncertain: saved.uncertain || [] }) : this.start;
    this.touched = false; this.opened = this.state();
    this.view = new SheetView({ image, name: this.src.name, own: !!this.src.image && !this.src.base, on: {
      pick: (hit) => this.select(hit), nudge: (dx, dy) => { const e = this.item; this.change((g, x) => edit.moveMachine(g, x, e.x + dx, e.y + dy)); },
      move: (i, x, y, done) => this.move(i, x, y, done), place: (p, hit) => this.place(p, hit),
    } });
    const tool = (text, d, onclick) => el('button', { class: 'ed-tool', 'aria-label': text, onclick }, icon(d), el('span', {}, text));
    this.undoB = tool('Undo', 'M7 4L3 8L7 12M3 8H12A5 4.5 0 0 1 12 17H8', () => this.undo()); this.redoB = tool('Redo', 'M13 4L17 8L13 12M17 8H8A5 4.5 0 0 0 8 17H12', () => this.redo());
    this.kind = el('select', { 'aria-label': 'Which machine', onchange: () => { this.hint = null; this.draw(); } }, edit.KINDS.map((k) => el('option', { value: k.type, ...(k.type === 'pump' ? { selected: true } : {}) }, k.label)));
    this.addM = tool('Add a machine', 'M10 4V16M4 10H16', () => this.setMode(this.mode === 'machine' ? null : 'machine')); this.addL = tool('Add a line', 'M3 14H9V6H17', () => this.setMode(this.mode === 'line' ? null : 'line'));
    this.look = ['Original', 'Corrected'].map((t, i) => el('button', { onclick: () => { this.clean = !!i; this.draw(); } }, t));
    this.hintBox = el('div', { class: 'ed-hint' }); this.said = el('p', { class: 'ed-said', role: 'status' }); this.again = el('button', { onclick: () => this.undo() }, 'Undo');
    this.panel = el('div', { class: 'ed-panel' }); this.left = el('p', { class: 'ed-left' });
    this.build = el('button', { class: 'btn', onclick: () => this.finish() }, 'Build the plant');
    this.reset = el('button', { class: 'ed-reset', onclick: () => this.startOver() }, 'Start over');
    this.root.replaceChildren(
      el('div', { class: 'ed-l' }, el('div', { class: 'ed-bar' }, this.addM, this.addL, el('div', { class: 'ed-gap' }), this.undoB, this.redoB, el('div', { class: 'ed-look', role: 'group', 'aria-label': 'Which drawing to show' }, this.look)),
        this.view.node, el('div', { class: 'ed-below' }, this.hintBox, el('div', { class: 'ed-toast' }, this.said, this.again))),
      el('div', { class: 'ed-r' }, this.panel, el('div', { class: 'ed-foot' }, this.left, this.build)));
    this.say(''); this.draw();
  }

  // --- state ---
  derived(state) {
    try { const { graph, questions } = derive(state.graph); return { ...state, graph, questions, failed: false }; }
    catch (e) { console.warn(e); return { ...state, questions: [], failed: true }; } // stays editable
  }
  get graph() { return this.now.graph; }
  get item() { return this.sel?.i === undefined ? null : this.graph[LISTS[this.sel.kind]][this.sel.i]; }
  // fn gets a copy of the graph and the selected item in it. It may return a text for the status line.
  change(fn, { select, settled = true } = {}) {
    const graph = structuredClone(this.graph), item = this.item && graph[LISTS[this.sel.kind]][this.sel.i], name = item && (item.tag ?? item.id);
    let uncertain = this.now.uncertain; const said = fn(graph, item);
    if (item && settled) uncertain = uncertain.filter((u) => u.where !== name); // whoever corrects it has looked at it
    uncertain = edit.doubtsLeft(this.graph, graph, uncertain);
    this.past.push({ now: this.now, sel: this.sel }); if (this.past.length > 100) this.past.shift(); this.future = [];
    this.now = this.derived({ graph, uncertain });
    if (edit.resetShares(this.past.at(-1).now.graph, this.now.graph).length) this.now = this.derived(this.now); this.touched = true; this.preview = null;
    if (select !== undefined) this.sel = select && typeof select === 'function' ? select(graph) : select;
    if (this.item === undefined) this.sel = null;
    this.say(typeof said === 'string' ? said : '', typeof said === 'string'); this.save(); this.draw();
  }
  state() { return JSON.stringify([this.graph, this.now.uncertain]); }
  get copy() { return this.src.work === `my-${this.src.base}`; } // an open copy of an example, not a plant of its own
  async save() {
    if (!this.touched) return;
    if (this.copy ? this.same() : this.src.isSaved && this.state() === this.opened) return dropDraft(this.src.work); // everything was undone
    const kept = await saveDraft(this.src, { graph: this.graph, uncertain: this.now.uncertain, corrected: !this.same() });
    if (this.lost === kept) { this.lost = !kept; this.draw(); }
  }
  step(from, to) { const s = from.pop(); if (!s) return; to.push({ now: this.now, sel: this.sel }); this.now = s.now; this.sel = s.sel; this.mode = this.first = null; if (this.item === undefined) this.sel = null; this.say(''); this.save(); this.draw(); }
  undo() { this.step(this.past, this.future); }
  redo() { this.step(this.future, this.past); }
  startOver() { this.past.push({ now: this.now, sel: this.sel }); this.future = []; this.now = this.start; this.sel = this.mode = this.first = null; this.touched = true; this.save(); this.say(this.src.base ? 'Back to the prepared result.' : 'Back to the drawing as it was read.', true); this.draw(); }
  same() { return JSON.stringify(this.graph) === JSON.stringify(this.start.graph) && JSON.stringify(this.now.uncertain) === JSON.stringify(this.start.uncertain); }

  say(text, canUndo = false) { this.said.textContent = text; this.again.hidden = !text || !canUndo; }
  select(sel) { this.sel = sel?.i === undefined ? null : { kind: sel.kind, i: sel.i }; this.say(''); this.fresh = true; this.draw(); }
  setMode(mode) { this.mode = mode; this.first = null; this.say(''); this.draw(); }
  key(e) {
    if (e.key === 'Escape' && this.view?.start?.moving) return this.view.cancel();
    if (e.key === 'Escape' && (this.mode || this.sel) && !e.target.closest?.('select')) { if (this.mode) this.setMode(null); else this.select(null); return; }
    if (e.target.matches?.('input,select')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && this.now) { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); }
  }

  // --- on the drawing ---
  move(i, x, y, done) {
    this.sel = { kind: 'machine', i };
    if (done === null) { this.preview = null; return this.draw(); }
    if (done) return this.change((g, e) => edit.moveMachine(g, e, x, y), { settled: false });
    this.preview = structuredClone(this.graph); edit.moveMachine(this.preview, this.preview.equipment[i], x, y); this.drawSheet();
  }
  place(p, hit) {
    if (this.mode === 'machine') return this.addMachine(...p);
    const g = this.graph;
    if (!this.first) {
      if (hit?.kind !== 'machine' && hit?.kind !== 'line') return this.say('Click a machine or a line to start.');
      this.first = { ...hit, p }; this.say(''); return this.draw();
    }
    const end = (h) => (h?.kind === 'machine' ? { tag: g.equipment[h.i].tag } : h?.kind === 'line' ? { line: g.lines[h.i].id } : { label: 'Open end' });
    if (hit && hit.kind === this.first.kind && hit.i === this.first.i) return this.say('Now click where the line ends.');
    const first = this.first; this.mode = this.first = null; this.sel = null;
    this.change((c) => `${edit.addLine(c, end(first), end(hit), { from: first.kind === 'line' ? first.p : undefined, to: hit?.kind === 'machine' ? undefined : p }).id} added.`, { select: (c) => ({ kind: 'line', i: c.lines.length - 1 }) });
  }
  addMachine(x, y) {
    const type = this.kind.value; this.mode = null; this.sel = null; this.fresh = true;
    this.change((g) => `${edit.addMachine(g, type, Math.round(x / 5) * 5, Math.round(y / 5) * 5).tag} added. Drag it to move it.`, { select: (g) => ({ kind: 'machine', i: g.equipment.length - 1 }) });
  }

  async finish() {
    const wrong = this.panel.querySelector('[aria-invalid]'); if (wrong) { wrong.focus(); return; } // its message stands below it
    this.pressed = false; this.draw(); // a change made by this very click is not on the screen yet
    const bad = this.problems.find((p) => p.level === 'error');
    if (bad) { if (bad.at?.i !== undefined) this.select(bad.at); else { this.select(null); this.panel.querySelector('[data-k="goal"]')?.focus(); } return this.say(`${bad.where}: ${bad.text}`); }
    const { work, base } = this.src, { copy } = this;
    if (copy && this.same()) { await dropDraft(work); location.hash = plantLink(base); return; }
    this.touched ||= copy; await this.save(); if (!this.quit) location.hash = plantLink(work);
  }

  // --- drawing the screen ---
  drawSheet() { this.view.show(this.preview || this.graph, this.printed, { sel: this.sel, first: this.first, problems: this.problems, clean: this.clean, mode: this.mode }); }
  draw() {
    if (this.quit) return;
    if (this.typing) { setTimeout(() => this.draw(), 0); return; } // after Tab has moved the focus on
    if (this.pressed) { this.waiting = true; return; } // a click is under way: its button must not be replaced before it ends
    this.waiting = false;
    this.problems = edit.check(this.graph, this.now.uncertain); if (this.now.failed) this.problems.unshift({ level: 'error', where: 'Plant', text: 'What depends on what could not be worked out. Undo the last change.' });
    this.drawSheet();
    const active = document.activeElement, key = active?.dataset?.k, inside = this.panel.contains(active) || this.hintBox.contains(active), scroll = this.panel.scrollTop;
    this.panel.replaceChildren(...(this.item ? this.detail() : this.overview()).flat(Infinity).filter(Boolean));
    if (this.fresh) { this.panel.scrollTop = 0; if (inside) this.panel.querySelector('.ed-back, h1')?.focus({ preventScroll: true }); if (getComputedStyle(this.panel).overflowY === 'visible') scrollTo(0, 0); } // on a phone the page itself scrolls
    else { this.panel.scrollTop = scroll; if (key) [...this.panel.querySelectorAll('[data-k]')].find((n) => n.dataset.k === key)?.focus({ preventScroll: true }); }
    this.fresh = false;
    this.undoB.disabled = !this.past.length; this.redoB.disabled = !this.future.length;
    this.addM.setAttribute('aria-pressed', this.mode === 'machine'); this.addL.setAttribute('aria-pressed', this.mode === 'line'); this.look.forEach((b, i) => b.setAttribute('aria-pressed', !!i === this.clean));
    this.drawHint(); if (key === 'look') this.hintBox.querySelector('[data-k=look]')?.focus({ preventScroll: true }); if (inside && !this.fresh && document.activeElement === document.body) (this.mode === 'line' ? this.addL : this.addM).focus({ preventScroll: true });
    const errors = this.problems.filter((p) => p.level === 'error').length;
    this.left.textContent = errors ? `${count(errors, 'thing')} must be corrected first.` : this.lost ? 'This browser keeps nothing. Your corrections are gone when you close or reload this page.' : ''; this.build.classList.toggle('ghost', !!errors);
  }
  drawHint() {
    const quit = el('button', { onclick: () => this.setMode(null) }, 'Cancel');
    if (this.mode === 'machine') this.hintBox.replaceChildren(this.kind, el('p', {}, 'Click the drawing where it stands.'), el('button', { onclick: () => { const s = edit.freeSpot(this.graph, this.kind.value); this.addMachine(s.x, s.y); } }, 'Find a free spot'), quit);
    else if (this.mode === 'line') this.hintBox.replaceChildren(el('p', {}, this.first ? 'Now click where the line ends. An empty spot makes an open end.' : 'Click the machine or line where the flow starts.'), quit);
    else this.hintBox.replaceChildren(
      this.item && this.sel.kind === 'machine' && !this.said.textContent ? el('p', { class: 'ed-narrow' }, 'Drag it to move it.') : '',
      el('p', { class: 'ed-idle' }, 'Blue marks show what Redline knows. Click one to correct it, drag a machine to move it.'),
      this.past.length || !this.same() ? el('button', { class: 'ed-narrow', 'data-k': 'look', onclick: () => { this.clean = !this.clean; this.draw(); } }, this.clean ? 'Show the original' : 'Show the corrected') : '');
  }

  name(at) { const x = this.graph[LISTS[at.kind]][at.i]; return x.tag ?? x.id ?? 'Valve'; }
  row(kind, i, k = `${kind}${i}`) {
    const g = this.graph, x = g[LISTS[kind]][i], p = this.problems.find((q) => q.at?.kind === kind && q.at.i === i);
    const text = kind === 'machine' ? x.name : kind === 'line' ? `${this.end(x.from)} to ${this.end(x.to)}` : x.name || (x.kind === 'control' ? 'Control valve' : 'Hand valve');
    return el('button', { class: 'ed-row', 'data-k': k, onclick: () => this.select({ kind, i }) }, el('b', {}, x.tag ?? x.id ?? 'Valve'), el('span', {}, text), p ? el('em', { title: p.text }, p.level === 'error' ? 'Wrong' : 'Check') : null);
  }
  end(E) { return E.tag || E.line || E.label || 'open end'; }

  overview() {
    const g = this.graph, list = (kind, title) => el('details', { open: !this.shut[kind], ontoggle: (e) => { this.shut[kind] = !e.target.open; } }, el('summary', { 'data-k': `list-${kind}` }, title, el('span', {}, String(g[LISTS[kind]].length))), g[LISTS[kind]].map((_, i) => this.row(kind, i)));
    return [
      el('h1', { tabindex: -1 }, 'Check the drawing'), el('p', { class: 'ed-label' }, `${g.name || this.src.name}. ${this.same() ? this.src.start : this.src.base ? CORRECTED : OWN_CORRECTED}.`), this.same() ? null : this.reset,
      el('section', { class: 'ed-problems' }, el('h2', {}, this.problems.length ? 'To look at' : 'Nothing left to look at'), this.problems.map((p, n) => el('div', { class: `ed-problem ${p.level}` },
        el('button', { 'data-k': `problem${n}`, disabled: p.at?.i === undefined, onclick: () => this.select(p.at) }, el('b', {}, p.where), el('span', {}, p.text)),
        p.level === 'unsure' ? el('button', { class: 'ed-ok', onclick: () => this.confirm(p.where) }, 'It is right') : null))),
      this.questions(),
      list('machine', 'Machines'), list('line', 'Lines'), list('valve', 'Valves'),
      el('section', { class: 'ed-form' }, el('h2', {}, 'The plant'),
        this.text('Name', 'plant-name', g.name || '', (v) => v ? this.change((c) => { c.name = v; }) : 'It needs a name.', 60),
        this.text('What it delivers', 'plant-out', g.outputName || '', (v) => v ? this.change((c) => { c.outputName = v; }) : 'Say what comes out.', 60),
        this.select_('Where it arrives', 'goal', this.goals(), g.goal || '', (v) => this.change((c) => { if (v) c.goal = v; else delete c.goal; }))),
    ];
  }
  goals() {
    const g = this.graph, into = g.equipment.filter((e) => g.lines.some((l) => l.to.tag === e.tag) || e.tag === g.goal);
    return [...(g.goal ? [] : [['', 'Not known']]), ...into.map((e) => [e.tag, `${e.tag}, ${e.name}`]), ...g.lines.filter((l) => l.to.label && !l.to.tag).map((l) => [l.id, `${l.id}, ${l.to.label}`])];
  }
  confirm(where) { const uncertain = this.now.uncertain.filter((u) => u.where !== where); this.past.push({ now: this.now, sel: this.sel }); this.future = []; this.now = { ...this.now, uncertain }; this.touched = true; this.save(); this.draw(); }

  // What no drawing says. An answer with a frame is what Redline assumes, a full
  // one was given. A click on the framed one confirms it.
  questions(tag) {
    const all = this.now.questions.filter((q) => q.kind !== 'goal' && (!tag || q.tags.includes(tag))); if (!all.length) return null;
    const g = this.graph, open = all.filter((q) => q.assumed).length, called = (t) => (g.equipment.find((e) => e.tag === t) || g.valves.find((v) => v.tag === t))?.name;
    const names = (q) => q.tags.filter((t) => called(t) && called(t) !== t).map((t) => [q.tags.length > 1 ? `${t} ` : '', called(t)].join('')).join(', ');
    return el('section', { class: 'ed-ask' }, el('h2', {}, all.length === 1 ? 'One question' : 'Questions'), el('p', {}, open ? 'This is not on the drawing. An answer in a frame is only assumed. Click it if it is right.' : 'This is not on the drawing. All answers are given.'), all.map((q) => {
      const k = `${q.kind}-${q.tags.join()}`, row = q.options.length === 2 && q.options.every((o) => o.label.length < 5);
      const say = (v) => { if (v === q.value && !q.assumed) return; const keep = this.sel; this.change((c) => { Object.assign(c, answer(c, q, v)); }, { select: keep, settled: false }); };
      return el('div', { class: `ed-q${row ? '' : ' many'}${q.assumed ? ' assumed' : ''}`, role: 'group', 'aria-label': q.text }, el('span', {}, q.text, q.note ? el('small', {}, q.note) : null, names(q) ? el('small', {}, names(q)) : null),
        el('div', {}, q.options.map((o, i) => el('button', { 'data-k': `${k}-${i}`, 'aria-pressed': String(o.value === q.value), title: o.value === q.value && q.assumed ? 'Assumed' : null, onclick: () => say(o.value) }, o.label))));
    }));
  }

  // --- fields ---
  // save(value) returns a text if the value is not possible
  text(label, k, value, save, max = 40, type = 'text', after) {
    const id = `ed-${k}`, err = el('small', { class: 'ed-err', id: `${id}-e`, role: 'alert' });
    const input = el('input', { id, 'data-k': k, value, maxlength: max, type, autocomplete: 'off', spellcheck: 'false', 'aria-describedby': `${id}-e`, inputmode: type === 'number' ? 'decimal' : null, step: type === 'number' ? 'any' : null,
      onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); input.value = value; input.blur(); } },
      onchange: () => { const v = input.value.trim(); err.textContent = ''; input.removeAttribute('aria-invalid'); if (v === String(value)) return; this.typing = true; const wrong = save(v); this.typing = false; if (typeof wrong === 'string') { err.textContent = wrong; input.setAttribute('aria-invalid', 'true'); } } });
    return el('div', { class: 'ed-field' }, el('label', { for: id }, label), el('div', {}, input, after ? el('span', {}, after) : null), err);
  }
  number(label, k, value, save, after, [min, max]) { return this.text(label, k, String(value), (v) => { const n = Number(v.replace(',', '.')); if (!v || !(n >= min && n <= max)) return `Between ${min} and ${max}.`; save(n); }, 8, 'number', after); }
  // With the keyboard every arrow or letter changes a closed list. The value counts
  // once you move on or press Enter, a choice with the mouse counts at once.
  pick(props, options, save) {
    let keyed = false, open = null; const now = (v) => { open = null; if (v === first) return; this.typing = true; save(v); this.typing = false; };
    const list = el('select', { ...props,
      onpointerdown: () => { keyed = false; }, onkeydown: (e) => { if (e.key === 'Enter' && open !== null) { e.preventDefault(); return now(open); } keyed = !['Enter', ' ', 'F4', 'Tab'].includes(e.key) && !e.altKey; },
      onchange: (e) => { if (keyed) open = e.target.value; else now(e.target.value); }, onblur: () => { if (open !== null) now(open); } }, options), first = list.value;
    return list;
  }
  select_(label, k, options, value, save) {
    const id = `ed-${k}`, known = options.some(([v]) => v === value);
    return el('div', { class: 'ed-field' }, el('label', { for: id }, label), this.pick({ id, 'data-k': k }, [known ? null : el('option', { value, selected: true, disabled: true }, value || 'Please choose'), ...options.map(([v, t]) => el('option', { value: v, selected: v === value }, t))], save));
  }
  head(kind, title, extra) {
    const mine = this.problems.filter((p) => p.at?.kind === kind && p.at.i === this.sel.i);
    return [el('button', { class: 'ed-back', onclick: () => this.select(null) }, icon('M12 4L6 10L12 16'), 'All parts'), el('h1', {}, title), extra ? el('p', { class: 'ed-label' }, extra) : null,
      mine.map((p) => el('div', { class: `ed-problem ${p.level}` }, el('p', {}, p.text), p.level === 'unsure' ? el('button', { class: 'ed-ok', onclick: () => this.confirm(p.where) }, 'It is right') : null))];
  }
  remove(text, fn) { return el('button', { class: 'ed-del', onclick: () => { this.fresh = true; this.change(fn, { select: null }); } }, text); }

  detail() { return this[this.sel.kind](this.item, this.sel.i); }

  machine(e) {
    const g = this.graph, T = TYPES[e.type], at = edit.linesAt(g, e), load = (() => { for (const s of Object.values(g.services)) for (const q of s.groups) if (e.tag in q.m) return q.m[e.tag]; return null; })();
    return [this.head('machine', e.tag || 'Machine', T?.label || 'Unknown type'),
      el('section', { class: 'ed-form' },
        this.text('Tag', 'tag', e.tag, (v) => { const w = edit.badName(g, v, e.tag); if (w) return w; this.change((c, x) => edit.renameMachine(c, x, v)); }, 24),
        this.text('Name', 'name', e.name || '', (v) => v ? this.change((c, x) => { x.name = v; }) : 'It needs a name.', 60),
        this.select_('Type', 'type', edit.KINDS.map((k) => [k.type, k.label]), e.type, (v) => this.setType(e, v)),
        T?.vessel ? el('label', { class: 'ed-tick' }, el('input', { type: 'checkbox', 'data-k': 'psv', checked: !!e.reliefValve, onchange: (ev) => { const v = ev.target.checked; this.change((c, x) => { x.reliefValve = v; }); } }), 'Has a relief valve') : null),
      el('section', { class: 'ed-links' }, el('h2', {}, at.length ? 'Its lines' : 'No line yet'), at.map(({ l, side }, n) => { const i = g.lines.indexOf(l); return el('button', { class: 'ed-row', 'data-k': `at${n}`, onclick: () => this.select({ kind: 'line', i }) }, el('b', {}, l.id), el('span', {}, side === 'to' ? `in, from ${this.end(l.from)}` : `out, to ${this.end(l.to)}`)); }),
        el('div', { class: 'ed-two' }, ['in', 'out'].map((way) => el('button', { 'data-k': `new-${way}`, onclick: () => this.addLineAt(e, way) }, `Add a line ${way}`)))),
      this.questions(e.tag),
      T?.mtbf !== 0 ? el('section', { class: 'ed-form' }, el('h2', {}, 'Assumed'), el('p', {}, 'Typical values, not from the drawing.'),
        load ? this.number('Can carry, as a share of the need', 'capacity', Math.round(load * 100), (v) => this.change((c, x) => { x.capacity = v / 100; }, { settled: false }), '%', [1, 1000]) : null,
        this.number('Runs without a failure for', 'mtbf', e.mtbf ?? T?.mtbf ?? LIFE, (v) => this.change((c, x) => { x.mtbf = v; }, { settled: false }), 'years', [0.1, 200])) : null,
      this.remove('Delete this machine', (c, x) => { const n = at.length; edit.removeMachine(c, x); return `${x.tag} deleted.${n ? ` ${count(n, 'line')} now ${n === 1 ? 'has' : 'have'} an open end.` : ''}`; })];
  }
  setType(e, type) {
    let guessed; this.change((c, x) => { guessed = edit.setType(c, x, type); });
    if (!guessed) return;
    this.now.uncertain = [...this.now.uncertain, { where: e.tag, text: 'Do its lines sit at the right connections? They were guessed.' }]; this.save(); this.draw();
  }
  addLineAt(e, way) { this.sel = null; this.fresh = true; const E = { tag: e.tag }, open = { label: 'Open end' }; this.change((c) => { edit.addLine(c, ...(way === 'out' ? [E, open] : [open, E])); return 'Line added. Choose where its other end goes.'; }, { select: (c) => ({ kind: 'line', i: c.lines.length - 1 }) }); }

  line(l) {
    const g = this.graph, hanging = edit.hangingOn(g, l), free = g.lines.filter((x) => !hanging.has(x)), valves = g.valves.map((v, i) => [v, i]).filter(([v]) => v.line === l.id);
    const end = (side, label) => {
      const E = l[side], e = E.tag && g.equipment.find((x) => x.tag === E.tag), value = E.tag ? `m:${E.tag}` : E.line ? `l:${E.line}` : 'open', id = `ed-${side}`;
      const opt = (v, t) => el('option', { value: v, selected: v === value }, t), gone = (E.tag && !e) || (E.line && !free.some((x) => x.id === E.line));
      return el('div', { class: 'ed-end' },
        el('div', { class: 'ed-field' }, el('label', { for: id }, label), this.pick({ id, 'data-k': side }, [
          gone ? el('option', { value, selected: true, disabled: true }, `${E.tag || E.line} (not possible)`) : null, opt('open', 'Open end'),
          el('optgroup', { label: 'Machines' }, g.equipment.map((x) => opt(`m:${x.tag}`, `${x.tag}, ${x.name}`))), el('optgroup', { label: 'Lines' }, free.map((x) => opt(`l:${x.id}`, `${x.id}, ${this.end(x.from)} to ${this.end(x.to)}`)))],
          (v) => this.change((c, x) => edit.setEnd(c, x, side, v === 'open' ? { label: 'Open end' } : v[0] === 'm' ? { tag: v.slice(2) } : { line: v.slice(2) })))),
        e ? this.select_('Connection', `${side}-port`, edit.portsOf(e.type).map((p) => [p.port, p.label]), E.port, (v) => this.change((c, x) => edit.setEnd(c, x, side, edit.endAt(e, v)))) : null,
        !E.tag && !E.line ? this.text('Text at the open end', `${side}-label`, E.label || '', (v) => this.change((c, x) => { x[side] = v ? { label: v } : {}; }), 30) : null);
    };
    return [this.head('line', l.id, 'Line'),
      el('section', { class: 'ed-form' }, end('from', 'Comes from'), end('to', 'Goes to'), el('button', { class: 'ed-turn', 'data-k': 'turn', onclick: () => this.change((c, x) => edit.turnAround(c, x)) }, 'Turn the flow around')),
      el('section', { class: 'ed-form' },
        this.text('Name', 'id', l.id, (v) => { const w = edit.badName(g, v, l.id); if (w) return w; this.change((c, x) => edit.renameLine(c, x, v)); }, 24),
        this.number('Pipe size DN', 'dn', l.dn || '', (v) => this.change((c, x) => { x.dn = v; }), 'mm', [6, 2000])),
      el('section', { class: 'ed-links' }, el('h2', {}, valves.length ? 'Its valves' : 'No valve on it'), valves.map(([, i]) => this.row('valve', i, `on${i}`)), el('div', { class: 'ed-two' }, el('button', { 'data-k': 'add-valve', onclick: () => { this.fresh = true; this.change((c, x) => `${edit.addValve(c, x).tag} added.`, { select: (c) => ({ kind: 'valve', i: c.valves.length - 1 }) }); } }, 'Add a valve'))),
      this.remove('Delete this line', (c, x) => { edit.removeLine(c, x); return `${x.id} deleted${valves.length ? `, with ${count(valves.length, 'valve')}` : ''}.`; })];
  }

  valve(v) {
    const g = this.graph;
    return [this.head('valve', v.tag || 'Valve', v.kind === 'control' ? 'Control valve' : 'Hand valve'),
      el('section', { class: 'ed-form' },
        this.text('Tag', 'tag', v.tag || '', (t) => { const w = t && edit.badName(g, t, v.tag); if (w) return w; this.change((c, x) => edit.renameValve(c, x, t)); }, 24),
        v.tag ? null : el('p', {}, 'Only valves with a tag count as a possible failure.'),
        this.text('Name', 'name', v.name || '', (t) => this.change((c, x) => { if (t) x.name = t; else delete x.name; }), 60),
        this.select_('Type', 'kind', [['hand', 'Hand valve'], ['control', 'Control valve']], v.kind, (t) => this.change((c, x) => { x.kind = t; })),
        this.select_('Sits on', 'on', g.lines.map((l) => [l.id, `${l.id}, ${this.end(l.from)} to ${this.end(l.to)}`]), v.line, (t) => this.change((c, x) => edit.moveValve(c, x, c.lines.find((l) => l.id === t))))),
      v.tag ? this.questions(v.tag) : null,
      this.remove('Delete this valve', (c, x) => { edit.removeValve(c, x); return `${x.tag || 'The valve'} deleted.`; })];
  }
}
