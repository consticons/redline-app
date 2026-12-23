// The plant in 3D with its weakest points. A click on a machine stops it, a
// standby machine brings the flow back. Several can be down at the same time.
// Based on src/lab.js of the website, but for any plant instead of four.
import { el, icon } from './ui.js';
import { buildPlant } from './build.js';
import { suggestStandby, keepStandby, dropStandby } from './standby.js';
import { nextFix, blockers } from './repair.js';
import * as sim from '../src/engine/sim.js';
import { clamp, ss, mix } from '../src/story.js';
import { Viewer, calm, COMPACT } from '../src/viewer.js';
import { playFailure, reasons, SPEED } from '../src/failure.js';
import { TYPES } from '../src/scene/types.js';
import { SHEET, toGround } from '../src/plants/index.js';
import { low } from '../src/names.js';

const svg = (tag, attrs) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
const pct = (v) => Math.round(v * 100) + '%';
const and = (list) => (list.length > 3 ? `${list.length} parts` : list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]);
const FAILURE_SPEED = 1.8, RETURN_SPEED = 3.2, UNDO_SPEED = 9, PHONE_LABELS = 5, PHONE_FLAT = 4, SMALL_LABELS = 7, LABELS = 8, FLAT_LABELS = 6, LABEL_FAR = 88, FLAT_FAR = 44, TOP = 220; // pixels that the header and the text take on a phone

const LOW = matchMedia('(max-width:960px) and (max-height:500px) and (min-aspect-ratio:9/10)'), LOW_PANEL = 300; // a phone held sideways: the panel stands on the right, as in app.css

export class PlantView {
  constructor() {
    const tool = (cls, label, d) => el('button', { class: cls, 'aria-label': label }, icon(d));
    this.slider = el('input', { type: 'range', min: 0, max: 100, value: 100, 'aria-label': 'From the drawing to the plant', oninput: () => { this.flatTo = 1 - this.slider.value / 100; this.sliding = true; if (!this.down.size) this.idle(); } });
    const fold = el('div', { class: 'fold' }, el('button', { onclick: () => this.setFlat(true) }, 'Drawing'), this.slider, el('button', { onclick: () => this.setFlat(false) }, 'Plant'));
    this.name = el('h1'); this.outName = el('span'); this.outValue = el('b'); this.outBar = el('u');
    this.meter = el('div', { class: 'meter big' }, this.outName, this.outValue, el('i', {}, this.outBar));
    this.rank = el('ol', { id: 'rank' }); this.why = el('button', { class: 'why', onclick: () => this.showReasons() }); this.reasons = el('dialog', { class: 'reasons', 'aria-label': 'Why the machines stand still' }); this.answer = el('p', { id: 'answer', 'aria-live': 'polite' }); this.actions = el('div', { class: 'actions' });
    this.ui = el('div', { class: 'labui' },
      el('div', { class: 'lab-l' }, this.name, this.label = el('p', { class: 'read-l' })),
      this.panel = el('div', { class: 'lab-r' }, this.meter, el('h2', {}, 'Weakest points'), el('p', { class: 'rank-n' }, 'The number is the output lost. The bar also counts how often such a part fails.'), this.rank, this.why, this.actions, this.keep = el('div', { class: 'keep' }), el('p', { class: 'note' }, 'A demonstration, not a safety analysis.')),
      el('div', { class: 'lab-b' }, this.answer));
    this.node = el('div', { class: 'lab' },
      el('canvas', { class: 'view', role: 'img', 'aria-label': 'The plant in 3D. Click a machine to stop it, or use the list.' }),
      this.marks = svg('svg', { class: 'stops', 'aria-hidden': 'true' }),
      el('div', { class: 'tags' }),
      el('div', { class: 'tools' }, el('p', { class: 'hint' }, 'Drag to turn'), tool('zo', 'Zoom out', 'M4 10H16'), tool('zi', 'Zoom in', 'M4 10H16M10 4V16'), tool('zr', 'Reset the view', 'M4.5 8A6 6 0 1 1 4 11.5M4 4V8.4H8.4'), fold, el('button', { class: 'fs wide', 'aria-pressed': 'false' }, 'Full view')),
      this.ui, this.reasons);
    const pick = (x, y) => (this.flat < 0.05 ? this.stage.pick(x, y) : this.flat > 0.95 ? this.pickOnSheet(x, y) : null);
    this.flat = this.flatTo = 0;
    this.viewer = new Viewer(this.node, {
      solo: true, canTurn: () => !!this.plant,
      onTap: (x, y) => { const t = pick(x, y); if (t) this.toggle(t); },
      onHover: (x, y) => (this.hover = this.plant ? pick(x, y) : null),
    });
    this.viewer.canvas.addEventListener('pointerleave', () => (this.hover = null));
    this.viewer.canvas.addEventListener('webglcontextlost', () => this.onLost?.());
    this.panelH = 340; new ResizeObserver(() => { this.panelH = this.panel.offsetHeight || this.panelH; }).observe(this.panel);
    this.stage = this.viewer.stage; this.plant = null; this.reset(); this.visit = 0; this.loop = this.loop.bind(this);
  }

  // Shows a plant. Returns false if the visitor left before it was ready.
  // With flat it starts as the drawing, unfold() then raises the plant.
  async open(plant, graph, app, { flat = false, label = '' } = {}) {
    const visit = ++this.visit; cancelAnimationFrame(this.raf);
    if (!(await this.use(plant, visit))) return false;
    Object.assign(this, { graph, app, T: 0, H: 0, direction: 0, out: 1, age: 0, flat: flat ? 1 : 0, flatTo: flat ? 1 : 0, sliding: false });
    this.reset(); this.out = this.whole(); this.name.textContent = plant.name; this.label.textContent = label; this.outName.textContent = plant.outputName;
    this.viewer.home(true); this.viewer.size(); this.refresh(); this.idle();
    this.viewer.last = performance.now(); this.loop(this.viewer.last);
    return true;
  }
  async use(plant, visit, signal) {
    const st = this.stage, built = await st.load(plant);
    if (visit !== this.visit || signal?.aborted) { st.drop(built); return false; }
    const old = st.b; st.use(built); if (old !== built) st.drop(old);
    this.plant = plant; this.hover = null;
    return true;
  }
  // down: the parts that failed, in the order they failed. adding: the next click stops one more.
  reset() { Object.assign(this, { down: new Set(), helped: new Set(), adding: false, failure: null, solution: null, comeback: null, fixed: false }); }
  unfold({ focus } = {}) { this.age = 0; this.setFlat(false); if (focus) this.actions.querySelector('button')?.focus({ preventScroll: true }); }
  close() {
    if (this.reasons.open) this.reasons.close();
    this.visit++; this.building?.abort(); this.building = null; cancelAnimationFrame(this.raf); if (this.viewer.full) this.viewer.setFull(false);
    this.stage.drop(this.stage.b); this.viewer.tags.set([]); this.marks.replaceChildren(); this.plant = null; this.changed = null; this.keep.replaceChildren(); this.node.remove();
  }

  idle() { this.answer.textContent = this.flatTo > 0.05 && this.flatTo < 0.95 ? 'Slide to either end to pick a machine.' : `${matchMedia('(pointer:coarse)').matches ? 'Tap' : 'Click'} any machine to stop it.`; }
  setFlat(on) { this.flatTo = on ? 1 : 0; this.sliding = false; this.viewer.home(); if (this.plant && !this.down.size) this.idle(); }
  refresh() { this.drawRank(); this.drawWhy(); this.drawActions(); this.changed?.(); } // changed: set by the save panel

  drawRank() {
    const at = [...this.rank.querySelectorAll('button')].indexOf(document.activeElement);
    const all = sim.rank(this.plant, this.fixed), list = all.filter((r) => r.lost > 0.001).slice(0, 5), most = list[0]?.score || 1;
    const down = all.filter((r) => this.down.has(r.tag)); // all of them are listed, so that they can be started again from here
    for (const r of down) if (!list.includes(r)) { const i = list.findLastIndex((x) => !this.down.has(x.tag)); if (i >= 0 && list.length > 4) list.splice(i, 1); list.push(r); }
    this.rank.classList.toggle('several', down.length > 1);
    this.rank.replaceChildren(...list.map((r) => el('li', {}, el('button', {
      class: this.down.has(r.tag) ? 'down' : null, 'aria-pressed': String(this.down.has(r.tag)), title: `Takes away ${pct(r.lost)} of the output.`,
      onclick: () => this.toggle(r.tag), onmouseenter: () => (this.hover = r.tag), onmouseleave: () => (this.hover = null),
    }, el('b', {}, r.tag), el('span', {}, r.name), el('em', {}, r.lost > 0.001 ? `−${pct(r.lost)}` : '0%'), el('i', {}, el('u', { style: `transform:scaleX(${r.score / most})` }))))));
    if (at >= 0) this.rank.querySelectorAll('button')[Math.min(at, list.length - 1)]?.focus(); // the list was rebuilt under the keyboard
  }

  // A phone has no room for a label at every machine and nothing to point with: there a row opens the list of all reasons.
  halted() { const P = this.plant; return this.down.size ? P.eq.filter((e) => !e.hidden && (!e.fix || this.fixed) && !this.down.has(e.tag) && this.solution.eq[e.tag] < 0.05).map((e) => e.tag) : []; }
  drawWhy() {
    const n = this.halted().length; this.why.hidden = !n; this.panel.classList.toggle('halted', n > 0); if (this.reasons.open) this.reasons.close();
    this.why.replaceChildren(el('span', {}, `${n} more ${n === 1 ? 'machine stands' : 'machines stand'} still`), el('b', {}, 'Why'));
  }
  showReasons() {
    const P = this.plant, row = (t) => el('li', { class: this.down.has(t) ? 'failed' : null }, el('b', {}, t), el('span', {}, sim.nameOf(P, t)), el('em', {}, reasons(P, this.solution, this.down, t)));
    this.reasons.replaceChildren(el('div', { class: 'reasons-h' }, el('h2', {}, 'What stands still'), el('button', { onclick: () => this.reasons.close() }, 'Close')), el('ol', {}, [...this.down, ...this.halted()].map(row)));
    this.reasons.onclick = (e) => { const b = this.reasons.getBoundingClientRect(); if (e.target === this.reasons && (e.clientY < b.top || e.clientY > b.bottom || e.clientX < b.left || e.clientX > b.right)) this.reasons.close(); }; // beside the list
    this.reasons.showModal();
  }

  // The next step of the story, always in the same place.
  drawActions() {
    const had = this.actions.contains(document.activeElement), btn = (text, onclick, ghost) => el('button', { class: ghost ? 'btn ghost' : 'btn', onclick }, ...[text].flat()), out = [];
    if (this.building) out.push(el('p', { class: 'wait', role: 'status', tabindex: -1 }, 'Finding a place for it', el('i', {}, this.fill = el('u'))));
    else if (this.down.size) {
      const one = this.down.size === 1, [first] = this.down, next = this.next();
      if (next) out.push(btn(`Add a ${low(next.name)}`, () => (next.ready ? this.setFixed(true, next.tag) : this.addStandby(next))));
      if (this.fixed && [...this.down].some((t) => this.covered(t))) out.push(btn(this.takeOut(), () => this.setFixed(false), true));
      out.push(one ? btn(['Start ', el('span', {}, first, ' '), 'again'], () => this.toggle(first), true) : btn('Start all again', () => this.startAll(), true));
      if (one) { const b = btn(['Stop another', el('span', {}, ' too')], () => this.addMore(!this.adding), true); b.setAttribute('aria-pressed', String(this.adding)); out.push(b); }
    } else {
      const weak = sim.rank(this.plant, this.fixed).find((r) => r.lost > 0.001);
      if (weak) out.push(btn('Stop the weakest point', () => this.toggle(weak.tag)));
      if (this.fixed) out.push(btn(this.takeOut(), () => this.setFixed(false), true));
    }
    const ghosts = out.filter((b) => b.classList.contains('ghost')); if (ghosts.length % 2) ghosts[0].classList.add('row'); // two side by side
    this.actions.replaceChildren(...out);
    if (had) this.actions.querySelector('button, .wait')?.focus();
  }
  takeOut() { return Object.values(this.plant.services).some((s) => s.groups?.some((g) => g.spare?.length)) ? 'Take the last standby out' : 'Take the standby out'; }
  // What the plant delivers while nothing has failed. A corrected plant can be too weak for its task.
  whole() { if (this.sum?.plant !== this.plant || this.sum.fixed !== this.fixed) this.sum = { plant: this.plant, fixed: this.fixed, out: sim.solve(this.plant, new Set(), this.fixed).out }; return this.sum.out; }
  groups(tag) { return Object.values(this.plant.services).flatMap((s) => s.groups || []).filter((g) => tag in g.m || (this.fixed && tag in (g.fix || {}))); }
  aside(tag) { return Object.values(this.plant.services).some((s) => s.side && s.groups.some((g) => tag in g.m)); }
  // Is the standby machine that this plant already contains the right one?
  covered(tag) { const g = this.groups(tag); return !this.plant.by[tag]?.fix && g.length > 0 && g.every((q) => q.fix); }
  // The graph the next proposal starts from: an accepted standby stays, one that was not taken goes.
  base() { return this.fixed ? keepStandby(this.graph) : dropStandby(this.graph); }
  suggest(tag) { const s = suggestStandby(this.base(), tag); return s && { ...s, name: s.graph.equipment.find((e) => e.tag === s.tag).name }; }
  // What is down, those that already got a standby last: they are not what the plant waits for.
  waiting() { return new Set([...this.down].sort((a, b) => this.helped.has(a) - this.helped.has(b))); }
  // The standby that helps next: the one in this plant if it fits, or a new one.
  next() {
    const spare = this.plant.eq.find((e) => e.fix), ready = (t) => !this.fixed && this.covered(t);
    const tag = nextFix(this.plant, this.waiting(), this.fixed, (t) => ready(t) || !!this.suggest(t), ready);
    return tag && (ready(tag) ? { tag, ready: true, name: spare.name } : { ...this.suggest(tag), tag });
  }
  // Parts that must run again, but for which there is no second machine.
  stuck() { return blockers(this.plant, this.waiting(), this.fixed).filter((t) => !(!this.fixed && this.covered(t)) && !this.suggest(t)); }

  // Stops a part, or starts it again if it is down. Another part takes the place
  // of the first one, unless the visitor asked for several.
  toggle(tag) {
    this.building?.abort(); this.building = null;
    if (this.down.has(tag)) { if (this.down.size === 1) this.startAll(); else this.start(tag); return; }
    if (this.down.size && (this.adding || this.down.size > 1)) this.failToo(tag);
    else { this.down = new Set([tag]); this.helped.clear(); this.fail(); }
    this.adding = false; this.refresh();
  }
  startAll() { this.building?.abort(); this.building = null; this.down = new Set(); this.helped.clear(); this.adding = false; this.direction = -1; this.refresh(); this.idle(); }
  addMore(on) {
    this.adding = on; this.refresh(); const [t] = this.down;
    this.actions.querySelector('[aria-pressed]')?.focus({ preventScroll: true }); // the same key press takes it back
    this.answer.textContent = on ? `Now ${matchMedia('(pointer:coarse)').matches ? 'tap' : 'click'} the next machine. ${t} stays stopped.` : this.told;
  }
  tell(text) { this.told = this.answer.textContent = text; }

  // The whole failure from its start.
  fail() {
    const P = this.plant;
    this.solution = this.lost = sim.solve(P, this.down, this.fixed); this.before = this.whole();
    this.failure = sim.cascade(P, this.down, this.solution, undefined, this.fixed);
    Object.assign(this, { T: 0, H: 0, comeback: null, direction: 1 });
    this.first = this.firstLabels(); this.tell(this.down.size > 1 ? this.severalFailed() : this.oneFailed());
  }
  // What is red at this moment, as the start for the next change.
  standing(T = this.T) { return sim.standing(this.plant, this.failure, T, this.comeback); }
  // One more part fails. What is red already stays red.
  failToo(tag) {
    const P = this.plant, old = this.standing(), was = this.solution.out;
    this.down = new Set([...this.down, tag]); this.solution = this.lost = sim.solve(P, this.down, this.fixed); this.before = was;
    this.failure = sim.join(old, sim.cascade(P, tag, this.solution, undefined, this.fixed));
    Object.assign(this, { T: 0, H: 0, comeback: null, direction: 1 });
    this.first = this.firstLabels(); this.tell(this.severalFailed(tag, was));
  }
  // One of several starts again. Only that comes back which no longer waits for another one.
  start(tag) {
    const was = this.solution.out;
    this.down = new Set([...this.down].filter((t) => t !== tag)); this.helped.delete(tag); this.bringBack(tag);
    this.tell(`${tag} runs again. ${this.result(was)}`); this.refresh();
  }
  // The flow returns, starting at the part from.
  bringBack(from) {
    const P = this.plant, c = this.standing(Infinity), sol = sim.solve(P, this.down, this.fixed), long = (q) => -q.len / SPEED;
    for (const q of P.pipes) if (q.fix && this.fixed && sol.svc[q.svc] < 0.05) c.pipes[q.id] ??= { s: 0, t: long(q) }; // a standby can stand still as well
    for (const e of P.eq) if (e.fix && this.fixed && sol.eq[e.tag] < 0.05) c.eq[e.tag] ??= -0.5;
    this.before = this.solution.out; this.solution = sol; this.failure = c; this.comeback = sim.revive(P, this.down, c, undefined, { from, sol });
    Object.assign(this, { T: 0, H: 0, direction: 1 });
    if (c.eq[from] !== undefined && sol.eq[from] < 0.05) this.first = new Set([from, ...this.first]); // it started, but has to wait: a phone shows that too
  }

  oneFailed() {
    const P = this.plant, [tag] = this.down, left = this.solution.out, name = sim.nameOf(P, tag), spare = P.eq.find((e) => e.fix);
    const same = left > this.whole() - 0.005, text = same ? `${name} stopped. ${!this.groups(tag).length ? 'What depends on it is not known, so the output shown does not change.' : this.fixed && this.covered(tag) ? `${spare.name} takes over, nothing else changes.` : this.aside(tag) ? 'Nothing else changes, because it only sits on a side line.' : 'Nothing else changes, because the plant has a way around it.'}`
      : left < 0.05 ? `${name} stopped. ${P.why[tag] || 'There is no way around it, so the output drops to zero.'}`
        : `${name} stopped. ${pct(left)} of the output remains.`;
    return text + (same ? '' : this.noFix());
  }
  noFix() { const s = this.stuck(); return s.length ? ` Redline has no automatic fix for ${this.down.size > 1 ? and(s) : this.plant.by[s[0]] ? 'it' : 'valves'} yet.` : ''; }
  severalFailed(more, was = this.whole()) {
    const P = this.plant, all = [...this.down], out = this.solution.out, whole = this.whole(), intro = `${and(all)} are down.`;
    if (out > whole - 0.005) return `${intro} The output stays at ${pct(out)}, because the plant has a way around them.`;
    const harmless = all.every((t) => sim.solve(P, new Set([t]), this.fixed).out > whole - 0.005);
    const text = harmless ? `${all.length > 2 ? 'Each of them' : 'Either one'} alone would change nothing. Together they ${out < 0.05 ? 'stop the plant' : `leave ${pct(out)} of the output`}.`
      : more && Math.abs(out - was) < 0.005 ? `The output stays at ${pct(out)}.`
        : out < 0.05 ? 'There is no way around them, so the output drops to zero.' : `${pct(out)} of the output remains.`;
    return `${intro} ${text}${this.noFix()}`;
  }
  // What the output does after something started.
  result(was) {
    const out = this.solution.out, still = blockers(this.plant, this.waiting(), this.fixed), why = still.length ? `${and(still)} ${still.length > 1 ? 'are' : 'is'} still down` : '';
    const full = this.whole() - 0.005;
    return out > full && was < full ? `The output is back at ${pct(out)}.` : out > was + 0.005 ? `The output rises to ${pct(out)}. ${why && why + '.'}`.trim() : `The output stays at ${pct(out)}${why && ', because ' + why}.`;
  }

  // How many labels fit: a phone and a small window only have room for a few.
  few() { const n = COMPACT.matches ? (this.flat > 0.95 ? PHONE_FLAT : PHONE_LABELS) : this.stage.w < 1240 || this.stage.h < 780 ? SMALL_LABELS : this.flat > 0.95 ? FLAT_LABELS : LABELS; return new Set([...this.first].slice(0, Math.max(n, this.down.size))); }
  // Labels must not run into the name of the plant.
  titleBox() {
    const key = [this.stage.w, this.stage.h, this.name.textContent, this.label.textContent].join(); if (this.title?.key === key) return this.title.box;
    const o = this.node.getBoundingClientRect(), r = document.createRange(), b = [this.name, this.label].map((n) => { r.selectNodeContents(n); return r.getBoundingClientRect(); }).filter((q) => q.width), x = Math.min(...b.map((q) => q.left)) - o.x, y = Math.min(...b.map((q) => q.top)) - o.y;
    this.title = { key, box: b.length ? { x, y, w: Math.max(...b.map((q) => q.right)) - o.x - x, h: Math.max(...b.map((q) => q.bottom)) - o.y - y } : null }; return this.title.box;
  }
  // Only a few labels fit on small screens: the failed machine, one machine for
  // every reason, then the ones that stop first.
  firstLabels() {
    const seen = new Set(), list = Object.entries(this.failure.eq).filter(([t]) => !this.plant.by[t]?.hidden && (this.fixed || !this.plant.by[t]?.fix)).sort((a, b) => a[1] - b[1]).map(([t]) => t);
    const fresh = list.filter((t) => { const why = reasons(this.plant, this.solution, this.down, t); return !seen.has(why) && seen.add(why); });
    return new Set([...this.down, ...fresh, ...list]); // the most important first
  }

  // Shows or hides the standby machine that is already part of this plant.
  setFixed(on, tag) {
    if (on) this.helped.add(tag); else this.helped.clear();
    if (!on) this.down = new Set([...this.down].filter((t) => !this.plant.by[t]?.fix)); // a standby that is taken out cannot be broken
    this.fixed = on; this.adding = false;
    if (!this.down.size) { if (this.failure) this.direction = -1; this.idle(); }
    else if (on) this.recover();
    else this.withoutStandby();
    this.refresh();
  }
  withoutStandby() { // what stood still already stays red
    const P = this.plant, old = this.standing(), was = this.solution.out;
    for (const q of P.pipes) if (q.fix) delete old.pipes[q.id];
    for (const e of P.eq) if (e.fix) delete old.eq[e.tag];
    this.solution = this.lost = sim.solve(P, this.down, false); this.before = was;
    this.failure = sim.join(old, sim.cascade(P, this.down, this.solution)); Object.assign(this, { T: 0, H: 0, comeback: null, direction: 1 });
    this.first = this.firstLabels(); this.tell(this.down.size > 1 ? this.severalFailed(true, was) : this.oneFailed());
  }
  // Standby machines that stand in for a partner at the moment, the newest first.
  standingIn() {
    return Object.values(this.plant.services).flatMap((s) => s.groups || []).flatMap((g) => {
      const idle = [...(this.fixed ? Object.keys(g.fix || {}) : []), ...(g.spare || [])], gone = Object.keys(g.m).filter((t) => this.down.has(t) && !idle.includes(t)).length;
      return idle.filter((t) => this.solution.eq[t] >= 0.05).slice(0, gone);
    });
  }
  recover() {
    const spare = this.plant.eq.find((e) => e.fix), was = this.solution.out, all = [...this.down]; this.bringBack(spare.tag);
    this.tell(this.solution.out > this.whole() - 0.005 ? `${spare.name} started. The flow returns, output is back at ${pct(this.solution.out)}, and ${and(all)} can be repaired.` : `${spare.name} added. ${this.result(was)}${this.noFix()}`);
  }

  // A standby machine this plant does not contain yet: build the plant once more with it.
  async addStandby({ tag, graph: next }) {
    const visit = this.visit, quit = (this.building = new AbortController()), { signal } = quit;
    this.refresh();
    try {
      const { plant } = await buildPlant(next, { signal, onProgress: (p) => (this.fill.style.transform = `scaleX(${p})`) });
      if (signal.aborted || !(await this.use(plant, visit, signal))) return;
      this.graph = next; if (this.building === quit) this.building = null;
      if (!this.down.has(tag)) { this.fixed = false; this.refresh(); return; } // started again in the last moment
      this.fixed = false; this.fail(); this.setFixed(true, tag);
    } catch (e) {
      if (signal.aborted) return;
      console.error(e); this.building = null; this.refresh();
      this.answer.textContent = e.name === 'GraphError' ? e.message : 'The standby machine could not be added. Please try again.';
    }
  }

  loop(now) {
    this.raf = requestAnimationFrame(this.loop);
    const v = this.viewer, st = this.stage, P = this.plant, X = st.x, dt = v.tick(now); this.age += dt;
    this.camera(dt);

    // the failure runs forward, or quickly back when the machine starts again
    if (this.direction > 0) { this.T = Math.min(this.failure.end + 0.5, this.T + dt * FAILURE_SPEED); if (this.comeback) this.H = Math.min(this.comeback.end + 0.4, this.H + dt * RETURN_SPEED); }
    else if (this.direction < 0 && (this.T -= dt * UNDO_SPEED) <= sim.begin(this.failure)) { this.T = 0; this.failure = this.comeback = null; this.direction = 0; }
    const c = this.failure, back = this.comeback; playFailure(st, c, this.T, { r: back, H: this.H, keep: back && this.direction > 0 ? this.down : null });
    for (const e of [...P.eq, ...P.pipes, ...P.valves]) if (e.fix) X[st.b.ids[e.tag || e.id]].vis = this.fixed ? 1 : 0;

    const arrived = c && (back ? this.H / Math.max(0.4, back.end) > 0.8 : this.T / Math.max(0.6, c.end) > 0.6), before = this.before;
    const goal = this.direction > 0 ? (arrived ? this.solution.out : before) : this.whole();
    this.out = Math.abs(goal - this.out) < 0.004 ? goal : this.out + (goal - this.out) * (1 - Math.exp(-dt * 6));
    this.outValue.textContent = pct(this.out); this.outBar.style.transform = `scaleX(${this.out})`; this.meter.classList.toggle('bad', this.out < this.whole() - 0.015);

    const tags = [], few = c && this.few(), shown = (t) => X[st.b.ids[t]]?.vis > 0.5 && !P.by[t]?.hidden;
    if (c) for (const [rank, t] of [...new Set(this.hover in c.eq ? [...few, this.hover] : few)].entries()) if (t in c.eq && shown(t)) tags.push({ tag: t, rank, must: this.down.has(t), text: reasons(P, back?.eq[t] === undefined ? this.solution : this.lost, this.down, t), cls: 'bad', a: clamp((this.T - c.eq[t]) * 5) * (back?.eq[t] !== undefined ? 1 - clamp((this.H - back.eq[t]) * 5) : 1) });
    if (this.direction > 0) for (const t of new Set(this.standingIn())) if (!tags.some((q) => q.tag === t && q.a > 0.01)) tags.push({ tag: t, text: 'Standby takes over', cls: 'ok', must: true, a: 1 });
    for (const q of tags) if (q.tag === this.hover) q.must = true; // whoever points at a machine wants its label
    if (this.hover && st.b.ids[this.hover] && !tags.some((q) => q.tag === this.hover && q.a > 0.01)) tags.push({ tag: this.hover, text: sim.nameOf(P, this.hover), cls: 'ok', must: true, a: 1 });
    for (let i = 1; i < X.length; i++) X[i].hi += ((st.b.els[i].tag === this.hover ? 1 : 0) - X[i].hi) * 0.2;
    if (this.flat > 0) st.showFix(this.fixed);
    st.render(calm ? 0 : Math.min(dt, 0.05)); v.tags.far = st.s.morph > 0 ? LABEL_FAR : 0; v.tags.flatFar = FLAT_FAR; v.tags.view = [...Object.values(v.goal).map((n) => n.toFixed(1)), st.w, st.h].join(); v.tags.set(tags);
    this.drawMarks(c && st.s.morph === 0 ? Object.keys(c.eq).filter((t) => shown(t) && X[st.b.ids[t]].fail > 0.5) : []);
  }
  // On the flat drawing every machine that stands still gets a red shade, a failed one a dashed frame.
  drawMarks(list) {
    if (!list.length && !this.marks.firstChild) return;
    const P = this.plant, old = new Map([...this.marks.children].map((n) => [n.dataset.t, n]));
    for (const t of list) {
      const e = P.by[t] || P.valves.find((v) => v.tag === t); if (!e?.p2) continue;
      const [w, h] = TYPES[e.type]?.size2(e.o) ?? [42, 42], n = old.get(t) ?? svg('polygon', { 'data-t': t }), m = this.down.has(t) ? 8 : 4 /* the printed tag of a pump starts right below */; old.delete(t);
      n.setAttribute('class', this.down.has(t) ? 'failed' : 'stopped'); // four corners, because the drawing can be turned
      n.setAttribute('points', [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const [x, z] = toGround([e.p2[0] + i * (w / 2 + m), e.p2[1] + j * (h / 2 + m)]), q = this.stage.project([x, 0.09, z]); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join(' '));
      if (!n.parentNode) this.marks.append(n);
    }
    for (const n of old.values()) n.remove();
  }

  // Where the drawing lies on screen when the plant is folded flat.
  sheetRect() {
    const [a, b] = [[0, 0], [SHEET.w, SHEET.h]].map((p) => { const [x, z] = toGround(p); return this.stage.project([x, 0.09, z]); }), o = this.node.getBoundingClientRect();
    return { x: o.x + a.x, y: o.y + a.y, w: b.x - a.x, h: b.y - a.y };
  }
  pickOnSheet(x, y) {
    const P = this.plant, fits = (e) => !e.hidden && (!e.fix || this.fixed), at = (p) => { const [gx, gz] = toGround(p); return this.stage.project([gx, 0.09, gz]); };
    const spots = [...P.valves.filter((v) => v.listed && fits(v)).map((v) => [v.tag, v.p2, 24, 24]), ...P.eq.filter(fits).map((e) => { const [w, h] = TYPES[e.type].size2(e.o); return [e.tag, e.p2, w / 2 + 10, h / 2 + 10]; })];
    return spots.find(([, [px, py], w, h]) => { const a = at([px - w, py - h]), b = at([px + w, py + h]); return x > Math.min(a.x, b.x) && x < Math.max(a.x, b.x) && y > Math.min(a.y, b.y) && y < Math.max(a.y, b.y); })?.[0] ?? null;
  }

  // On narrow screens the sheet (33 x 18.5 m) must fit the width, and the free half of the height.
  sheetDistance(fit) { const as = this.stage.w / this.stage.h, half = Math.tan((12 * Math.PI) / 180); return Math.max(17.3 / as, 22) / half / Math.max(1, (fit / as) ** 0.92); }

  // From where the whole plant just fits between left, right, top and bottom (pixels), and what it looks at.
  frame(az, pol, box) {
    const st = this.stage, key = [st.w, st.h, az, pol, ...box].join(); if (this.framed?.key === key && this.framed.b === st.b) return this.framed;
    const at = []; for (const e of st.b.els) if (e?.kind === 'pipe') at.push(...e.q.p3); else if (e && !e.hidden && e.kind === 'eq') { const { min: a, max: z } = e.box; for (let i = 0; i < 8; i++) at.push([i & 1 ? z.x : a.x, i & 2 ? z.y : a.y, i & 4 ? z.z : a.z]); }
    const A = (az * Math.PI) / 180, P = (pol * Math.PI) / 180, sa = Math.sin(A), ca = Math.cos(A), sp = Math.sin(P), cp = Math.cos(P), lens = st.h / 2 / Math.tan((12 * Math.PI) / 180);
    const right = [ca, 0, -sa], up = [-cp * sa, sp, -cp * ca], back = [sp * sa, cp, sp * ca], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], P3 = at.map((p) => [dot(p, right), dot(p, up), dot(p, back)]);
    const [l, , t] = box, r = Math.max(box[1], l + 60), b = Math.max(box[3], t + 60), eye = [0, 0, 60]; // seen from there: right, up and away
    for (let n = 0; n < 12; n++) {
      const see = P3.map(([x, y, z]) => { const k = lens / Math.max(4, eye[2] - z); return [(x - eye[0]) * k, (y - eye[1]) * k]; }), ext = (i) => [Math.min(...see.map((q) => q[i])), Math.max(...see.map((q) => q[i]))], [x0, x1] = ext(0), [y0, y1] = ext(1), grow = Math.max((x1 - x0) / (r - l), (y1 - y0) / (b - t));
      const k = lens / eye[2]; eye[0] += (x0 + x1) / 2 / k; eye[1] += (y0 + y1) / 2 / k; eye[2] = Math.max(18, eye[2] * grow);
    }
    const y = Math.min(2, st.b.els.reduce((m, e) => (e?.kind === 'eq' && !e.hidden ? Math.max(m, e.box.max.y) : m), 0) * 0.3), away = (y - eye[1] * up[1]) / back[1], target = [0, 1, 2].map((i) => right[i] * eye[0] + up[i] * eye[1] + back[i] * away); // the visitor turns around a point near the floor
    return (this.framed = { key, b: st.b, t: target, dist: eye[2] - away, sx: (l + r) / 2 / st.w - 0.5, sy: (t + b) / 2 / st.h - 0.5 });
  }

  // Between the plant (flat 0) and its drawing seen from above (flat 1).
  camera(dt) {
    const v = this.viewer, st = this.stage, u = v.user, w = this.plant.view, compact = COMPACT.matches, wide = !compact && !v.full;
    // On a phone the panel covers the lower part. The plant sits in the middle of what is left between the text and the panel.
    const under = compact && !v.full, flat = under && LOW.matches, top = flat ? 134 : TOP, low = flat ? st.h - 62 : under ? Math.max(TOP + 160, st.h - this.panelH) : 0, goal = under ? (top + low) / 2 / st.h - 0.5 : -0.07, shift = flat ? -LOW_PANEL / 2 / st.w : 0;
    if (this.age < 0.1 || calm) { this.midY = goal; } else this.midY += (goal - this.midY) * (1 - Math.exp(-dt * 6));
    const room = Math.max(0.3, (st.w - 400) / st.w); // what the panel on the right leaves free
    // The plant fills what the texts, the panel and the tools leave free. Labels need some room above it.
    const f = this.frame(w.az, w.pol, v.full ? [40, st.w - 40, 96, st.h - 110] : wide ? [44, st.w - 404, 124, st.h - 178] : [14, st.w - (flat ? LOW_PANEL : 0) - 14, top + 14, low - 14]);
    if (this.age < 0.1 || calm || !this.seat) this.seat = { ...f, t: [...f.t] }; else { const k = 1 - Math.exp(-dt * 6), s = this.seat; for (const n of ['dist', 'sx', 'sy']) s[n] += (f[n] - s[n]) * k; s.t = s.t.map((x, i) => x + (f.t[i] - x) * k); } // a standby or a longer text changes the frame, the camera follows gently
    const paper = compact ? clamp(1 + (st.w / st.h - 0.6) * 0.9, 1, 1.4) : 1.6, wider = Math.max(1, (paper / (st.w / st.h)) ** 0.92); // the drawing keeps its own distance
    let c = { az: w.az + (calm ? 0 : 1 - ss(0, 1.1, this.age)) * 20, pol: w.pol, dist: this.seat.dist, t: [...this.seat.t], sx: this.seat.sx, sy: this.seat.sy, fit: 0 };
    v.aim(c, 1, calm ? 0 : Math.sin(this.age / 5.2) * 2.2);
    this.flat = calm ? this.flatTo : clamp(this.flat + clamp(this.flatTo - this.flat, -dt * (this.sliding ? 5 : 0.9), dt * (this.sliding ? 5 : 0.9)));
    if (!this.sliding) this.slider.value = Math.round((1 - this.flat) * 100);
    let split = 0, morph = 1;
    if (this.flat > 0) {
      const q = ss(0.15, 1, this.flat), m = (a, b) => mix(a, b, q);
      c = { ...c, az: m(c.az, u.az * 0.4), pol: m(c.pol, clamp(-u.pol, 0, 50)), dist: m(c.dist, ((compact ? this.sheetDistance(paper) : wide ? 60 / room : 60) * wider) / u.zoom), t: [m(c.t[0], u.x), m(c.t[1], 0), m(c.t[2], u.z)], sx: m(c.sx, wide ? -186 / st.w : shift), sy: m(c.sy, compact ? this.midY : 0.005) };
      split = ss(0, 0.45, this.flat); morph = 1 - ss(0.25, 1, this.flat);
    }
    Object.assign(st.s, { cam: c, split, morph, scan: 2, trace: this.flat > 0 ? 1 : 0 });
    v.tags.keepOut = compact || v.full ? null : this.titleBox(); v.tags.maxX = wide ? st.w - 372 : flat ? st.w - LOW_PANEL : 0; v.tags.minY = under ? top : 76; v.tags.maxY = low; this.ui.classList.toggle('paper', split > 0.5); this.app.night(split <= 0.5);
  }
}
