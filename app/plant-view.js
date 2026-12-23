// The plant in 3D with its weakest points. A click on a machine stops it, a
// standby machine brings the flow back.
// Based on src/lab.js of the website, but for any plant instead of four.
import { el, icon } from './ui.js';
import { buildPlant } from './build.js';
import { suggestStandby, keepStandby, dropStandby } from './standby.js';
import * as sim from '../src/engine/sim.js';
import { clamp, ss, mix } from '../src/story.js';
import { Viewer, calm, COMPACT } from '../src/viewer.js';
import { playFailure, reasons } from '../src/failure.js';
import { TYPES } from '../src/scene/types.js';
import { SHEET, toGround } from '../src/plants/index.js';

const pct = (v) => Math.round(v * 100) + '%';
const low = (s) => s[0].toLowerCase() + s.slice(1);
const FAILURE_SPEED = 1.8, RETURN_SPEED = 3.2, UNDO_SPEED = 9, PHONE_LABELS = 5;

export class PlantView {
  constructor() {
    const tool = (cls, label, d) => el('button', { class: cls, 'aria-label': label }, icon(d));
    this.slider = el('input', { type: 'range', min: 0, max: 100, value: 100, 'aria-label': 'From the drawing to the plant', oninput: () => { this.flatTo = 1 - this.slider.value / 100; this.sliding = true; if (!this.down) this.idle(); } });
    const fold = el('div', { class: 'fold' }, el('button', { onclick: () => this.setFlat(true) }, 'Drawing'), this.slider, el('button', { onclick: () => this.setFlat(false) }, 'Plant'));
    this.name = el('h1'); this.outName = el('span'); this.outValue = el('b'); this.outBar = el('u');
    this.meter = el('div', { class: 'meter big' }, this.outName, this.outValue, el('i', {}, this.outBar));
    this.rank = el('ol', { id: 'rank' }); this.answer = el('p', { id: 'answer', 'aria-live': 'polite' }); this.actions = el('div', { class: 'actions' });
    this.ui = el('div', { class: 'labui' },
      el('div', { class: 'lab-l' }, this.name, this.label = el('p', { class: 'read-l' })),
      el('div', { class: 'lab-r' }, this.meter, el('h2', {}, 'Weakest points'), this.rank, this.actions, this.keep = el('div', { class: 'keep' }), el('p', { class: 'note' }, 'A demonstration, not a safety analysis.')),
      el('div', { class: 'lab-b' }, this.answer));
    this.node = el('div', { class: 'lab' },
      el('canvas', { class: 'view', role: 'img', 'aria-label': 'The plant in 3D. Click a machine to stop it, or use the list.' }),
      el('div', { class: 'tags' }),
      el('div', { class: 'tools' }, el('p', { class: 'hint' }, 'Drag to turn'), tool('zo', 'Zoom out', 'M4 10H16'), tool('zi', 'Zoom in', 'M4 10H16M10 4V16'), tool('zr', 'Reset the view', 'M4.5 8A6 6 0 1 1 4 11.5M4 4V8.4H8.4'), fold, el('button', { class: 'fs wide', 'aria-pressed': 'false' }, 'Full view')),
      this.ui);
    const pick = (x, y) => (this.flat < 0.05 ? this.stage.pick(x, y) : this.flat > 0.95 ? this.pickOnSheet(x, y) : null);
    this.flat = this.flatTo = 0;
    this.viewer = new Viewer(this.node, {
      solo: true, canTurn: () => !!this.plant,
      onTap: (x, y) => { const t = pick(x, y); if (t) this.toggle(t); },
      onHover: (x, y) => (this.hover = this.plant ? pick(x, y) : null),
    });
    this.stage = this.viewer.stage; this.plant = null; this.visit = 0; this.loop = this.loop.bind(this);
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
  async use(plant, visit) {
    const st = this.stage, built = await st.load(plant);
    if (visit !== this.visit) { st.drop(built); return false; }
    const old = st.b; st.use(built); if (old !== built) st.drop(old);
    this.plant = plant; this.hover = null;
    return true;
  }
  reset() { Object.assign(this, { down: null, failure: null, solution: null, comeback: null, fixed: false }); }
  unfold({ focus } = {}) { this.age = 0; this.setFlat(false); if (focus) this.actions.querySelector('button')?.focus({ preventScroll: true }); }
  close() {
    this.visit++; this.building?.abort(); this.building = null; cancelAnimationFrame(this.raf); if (this.viewer.full) this.viewer.setFull(false);
    this.stage.drop(this.stage.b); this.viewer.tags.set([]); this.plant = null; this.changed = null; this.keep.replaceChildren(); this.node.remove();
  }

  idle() { this.answer.textContent = this.flatTo > 0.05 && this.flatTo < 0.95 ? 'Slide to either end to pick a machine.' : `${matchMedia('(pointer:coarse)').matches ? 'Tap' : 'Click'} any machine to stop it.`; }
  setFlat(on) { this.flatTo = on ? 1 : 0; this.sliding = false; this.viewer.home(); if (this.plant && !this.down) this.idle(); }
  refresh() { this.drawRank(); this.drawActions(); this.changed?.(); } // changed: set by the save panel

  drawRank() {
    const at = [...this.rank.querySelectorAll('button')].indexOf(document.activeElement);
    const all = sim.rank(this.plant, this.fixed), list = all.filter((r) => r.lost > 0.001).slice(0, 5), most = list[0]?.score || 1;
    const down = all.find((r) => r.tag === this.down); if (down && !list.includes(down)) list.splice(4, 1, down); // so that it can be started again from here
    this.rank.replaceChildren(...list.map((r) => el('li', {}, el('button', {
      class: r.tag === this.down ? 'down' : null, 'aria-pressed': String(r.tag === this.down), title: `Takes away ${pct(r.lost)} of the output.`,
      onclick: () => this.toggle(r.tag), onmouseenter: () => (this.hover = r.tag), onmouseleave: () => (this.hover = null),
    }, el('b', {}, r.tag), el('span', {}, r.name), el('em', {}, r.lost > 0.001 ? `−${pct(r.lost)}` : '0%'), el('i', {}, el('u', { style: `transform:scaleX(${r.score / most})` }))))));
    if (at >= 0) this.rank.querySelectorAll('button')[Math.min(at, list.length - 1)]?.focus(); // the list was rebuilt under the keyboard
  }

  // The next step of the story, always in the same place.
  drawActions() {
    const had = this.actions.contains(document.activeElement), btn = (text, onclick, ghost) => el('button', { class: ghost ? 'btn ghost' : 'btn', onclick }, ...[text].flat()), out = [];
    const spare = this.plant.eq.find((e) => e.fix);
    if (this.building) out.push(el('p', { class: 'wait', role: 'status', tabindex: -1 }, 'Finding a place for it', el('i', {}, this.fill = el('u'))));
    else if (this.down) {
      if (this.covered(this.down)) out.push(this.fixed ? btn('Take the standby out', () => this.setFixed(false), true) : btn(`Add a ${low(spare.name)}`, () => this.setFixed(true)));
      else { const s = this.proposal(this.down); if (s) out.push(btn(`Add a ${low(s.name)}`, () => this.addStandby(this.down))); }
      out.push(btn(['Start ', el('span', {}, this.down, ' '), 'again'], () => this.toggle(this.down), true));
    } else {
      const weak = sim.rank(this.plant, this.fixed).find((r) => r.lost > 0.001);
      if (weak) out.push(btn('Stop the weakest point', () => this.toggle(weak.tag)));
      if (this.fixed) out.push(btn('Take the standby out', () => this.setFixed(false), true));
    }
    this.actions.replaceChildren(...out);
    if (had) this.actions.querySelector('button, .wait')?.focus();
  }
  // What the plant delivers while nothing has failed. A corrected plant can be too weak for its task.
  whole() { if (this.sum?.plant !== this.plant || this.sum.fixed !== this.fixed) this.sum = { plant: this.plant, fixed: this.fixed, out: sim.solve(this.plant, new Set(), this.fixed).out }; return this.sum.out; }
  groups(tag) { return Object.values(this.plant.services).flatMap((s) => s.groups || []).filter((g) => tag in g.m || (this.fixed && tag in (g.fix || {}))); }
  aside(tag) { return Object.values(this.plant.services).some((s) => s.side && s.groups.some((g) => tag in g.m)); }
  // Is the standby machine that this plant already contains the right one?
  covered(tag) { const g = this.groups(tag); return !this.plant.by[tag]?.fix && g.length > 0 && g.every((q) => q.fix); }
  // The graph the next proposal starts from: an accepted standby stays, one that was not taken goes.
  base() { return this.fixed ? keepStandby(this.graph) : dropStandby(this.graph); }
  proposal(tag) {
    if (sim.solve(this.plant, new Set([tag]), this.fixed).out > this.whole() - 0.005) return null;
    const s = suggestStandby(this.base(), tag);
    return s && { ...s, name: s.graph.equipment.find((e) => e.tag === s.tag).name };
  }

  // Stops a machine, or starts it again if it is already down.
  toggle(tag) {
    this.building?.abort(); this.building = null;
    if (this.down === tag) { this.down = null; this.direction = -1; this.refresh(); this.idle(); return; }
    this.down = tag; this.fail(); this.refresh();
  }
  fail() {
    const P = this.plant, tag = this.down;
    this.solution = this.lost = sim.solve(P, new Set([tag]), this.fixed); this.failure = sim.cascade(P, tag, this.solution, undefined, this.fixed);
    Object.assign(this, { T: 0, H: 0, comeback: null, direction: 1 });
    this.first = this.firstLabels();
    const left = this.solution.out, name = sim.nameOf(P, tag), spare = P.eq.find((e) => e.fix);
    const same = left > this.whole() - 0.005, text = same ? `${name} stopped. ${!this.groups(tag).length ? 'What depends on it is not known, so the output shown does not change.' : this.fixed && this.covered(tag) ? `${spare.name} takes over, nothing else changes.` : this.aside(tag) ? 'Nothing else changes, because it only sits on a side line.' : 'Nothing else changes, because the plant has a way around it.'}`
      : left < 0.05 ? `${name} stopped. ${P.why[tag] || 'There is no way around it, so the output drops to zero.'}`
        : `${name} stopped. ${pct(left)} of the output remains.`;
    this.answer.textContent = text + (same || this.covered(tag) || this.proposal(tag) ? '' : P.by[tag] ? ' Redline has no automatic fix for it yet.' : ' Redline has no automatic fix for valves yet.');
  }

  // A phone only has room for a few labels: the failed machine, one machine for
  // every reason, then the ones that stop first.
  firstLabels() {
    const seen = new Set(), list = Object.entries(this.failure.eq).filter(([t]) => !this.plant.by[t]?.hidden && (this.fixed || !this.plant.by[t]?.fix)).sort((a, b) => a[1] - b[1]).map(([t]) => t);
    const fresh = list.filter((t) => { const why = reasons(this.plant, this.lost, this.down, t); return !seen.has(why) && seen.add(why); });
    return new Set([this.down, ...fresh, ...list].filter((t, i, all) => all.indexOf(t) === i).slice(0, PHONE_LABELS));
  }

  // Shows or hides the standby machine that is already part of this plant.
  setFixed(on) {
    this.fixed = on;
    if (!this.down) this.idle();
    else if (on) this.recover();
    else this.fail();
    this.refresh();
  }
  recover() {
    const P = this.plant, tag = this.down;
    this.solution = sim.solve(P, new Set([tag]), true); this.comeback = sim.revive(P, tag, this.failure); this.H = 0; this.T = this.failure.end + 0.5; this.direction = 1;
    this.answer.textContent = `${P.eq.find((e) => e.fix).name} started. The flow returns, output is back at ${pct(this.solution.out)}, and ${tag} can be repaired.`;
  }

  // A standby machine this plant does not contain yet: build the plant once more with it.
  async addStandby(tag) {
    const next = this.proposal(tag).graph, visit = this.visit, quit = (this.building = new AbortController()), { signal } = quit;
    this.refresh();
    try {
      const { plant } = await buildPlant(next, { signal, onProgress: (p) => (this.fill.style.transform = `scaleX(${p})`) });
      if (signal.aborted || !(await this.use(plant, visit))) return;
      this.graph = next; if (this.building === quit) this.building = null;
      if (this.down !== tag) { this.fixed = false; this.refresh(); return; } // started again in the last moment
      this.fixed = false; this.fail(); this.setFixed(true);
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
    else if (this.direction < 0 && (this.T -= dt * UNDO_SPEED) <= 0) { this.T = 0; this.failure = this.comeback = null; this.direction = 0; }
    const c = this.failure, back = this.comeback; playFailure(st, c, this.T, { r: back, H: this.H, keep: back && this.direction > 0 ? this.down : null });
    for (const e of [...P.eq, ...P.pipes, ...P.valves]) if (e.fix) X[st.b.ids[e.tag || e.id]].vis = this.fixed ? 1 : 0;

    const arrived = c && (back ? this.H / Math.max(0.4, back.end) > 0.8 : this.T / Math.max(0.6, c.end) > 0.6), before = back ? this.lost.out : this.whole();
    const goal = this.direction > 0 ? (arrived ? this.solution.out : before) : this.whole();
    this.out = Math.abs(goal - this.out) < 0.004 ? goal : this.out + (goal - this.out) * (1 - Math.exp(-dt * 6));
    this.outValue.textContent = pct(this.out); this.outBar.style.transform = `scaleX(${this.out})`; this.meter.classList.toggle('bad', this.out < this.whole() - 0.015);

    const tags = [], shown = (t) => X[st.b.ids[t]]?.vis > 0.5 && !P.by[t]?.hidden;
    if (c) for (const t in c.eq) if (shown(t) && (!COMPACT.matches || this.first.has(t))) tags.push({ tag: t, text: reasons(P, this.lost, this.down, t), cls: 'bad', a: clamp((this.T - c.eq[t]) * 5) * (back?.eq[t] !== undefined ? 1 - clamp((this.H - back.eq[t]) * 5) : 1) });
    if (back && this.direction > 0) { const e = P.eq.find((x) => x.fix); tags.push({ tag: e.tag, text: 'Standby takes over', cls: 'ok', a: 1 }); }
    if (this.hover && st.b.ids[this.hover] && !tags.some((q) => q.tag === this.hover && q.a > 0.01)) tags.push({ tag: this.hover, text: sim.nameOf(P, this.hover), cls: 'ok', a: 1 });
    for (let i = 1; i < X.length; i++) X[i].hi += ((st.b.els[i].tag === this.hover ? 1 : 0) - X[i].hi) * 0.2;
    if (this.flat > 0) st.showFix(this.fixed);
    st.render(calm ? 0 : Math.min(dt, 0.05)); v.tags.set(tags);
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

  // Between the plant (flat 0) and its drawing seen from above (flat 1).
  camera(dt) {
    const v = this.viewer, st = this.stage, u = v.user, w = this.plant.view, compact = COMPACT.matches, wide = !compact && !v.full;
    const room = Math.max(0.3, (st.w - 400) / st.w); // what the panel on the right leaves free
    let c = { az: w.az + (calm ? 0 : 1 - ss(0, 1.1, this.age)) * 20, pol: w.pol, dist: w.dist * (compact ? 1.4 : v.full ? 1 : 0.92 / room), t: [...w.t], sx: wide ? -145 / st.w : 0, sy: compact ? -0.07 : 0.015, fit: compact ? clamp(1 + (st.w / st.h - 0.6) * 0.9, 1, 1.4) : 1.6 };
    v.aim(c, 1, calm ? 0 : Math.sin(this.age / 5.2) * 2.2);
    this.flat = calm ? this.flatTo : clamp(this.flat + clamp(this.flatTo - this.flat, -dt * (this.sliding ? 5 : 0.9), dt * (this.sliding ? 5 : 0.9)));
    if (!this.sliding) this.slider.value = Math.round((1 - this.flat) * 100);
    let split = 0, morph = 1;
    if (this.flat > 0) {
      const q = ss(0.15, 1, this.flat), m = (a, b) => mix(a, b, q);
      c = { ...c, az: m(c.az, u.az * 0.4), pol: m(c.pol, clamp(-u.pol, 0, 50)), dist: m(c.dist, (compact ? this.sheetDistance(c.fit) : wide ? 60 / room : 60) / u.zoom), t: [m(c.t[0], u.x), m(c.t[1], 0), m(c.t[2], u.z)], sx: m(c.sx, wide ? -186 / st.w : 0), sy: m(c.sy, compact ? -0.07 : 0.005) };
      split = ss(0, 0.45, this.flat); morph = 1 - ss(0.25, 1, this.flat);
    }
    Object.assign(st.s, { cam: c, split, morph, scan: 2, trace: this.flat > 0 ? 1 : 0 });
    v.tags.maxX = wide ? st.w - 372 : 0; v.tags.minY = compact && !v.full ? 212 : 76; this.ui.classList.toggle('paper', split > 0.5); this.app.night(split <= 0.5);
  }
}
