// The plant in 3D with its weakest points. A click on a machine stops it.
// Based on src/lab.js of the website, but for any plant instead of four.
import { el, icon } from './ui.js';
import * as sim from '../src/engine/sim.js';
import { clamp, ss, mix } from '../src/story.js';
import { Viewer, calm, COMPACT } from '../src/viewer.js';
import { playFailure, reasons } from '../src/failure.js';

const pct = (v) => Math.round(v * 100) + '%';
const FAILURE_SPEED = 1.8, UNDO_SPEED = 9;

export class PlantView {
  constructor() {
    const tool = (cls, label, d) => el('button', { class: cls, 'aria-label': label }, icon(d));
    this.flip = el('button', { class: 'fl wide', 'aria-pressed': 'false', onclick: () => this.setFlat(!this.flatTo) }, 'Show the drawing');
    this.name = el('h1'); this.outName = el('span'); this.outValue = el('b'); this.outBar = el('u');
    this.meter = el('div', { class: 'meter big' }, this.outName, this.outValue, el('i', {}, this.outBar));
    this.rank = el('ol', { id: 'rank' }); this.answer = el('p', { id: 'answer', 'aria-live': 'polite' });
    this.ui = el('div', { class: 'labui' },
      el('div', { class: 'lab-l' }, this.name),
      el('div', { class: 'lab-r' }, this.meter, el('h2', {}, 'Weakest points'), this.rank, el('p', { class: 'note' }, 'A demonstration, not a safety analysis.')),
      el('div', { class: 'lab-b' }, this.answer));
    this.node = el('div', { class: 'lab' },
      el('canvas', { class: 'view', role: 'img', 'aria-label': 'The plant in 3D. Click a machine to stop it, or use the list.' }),
      el('div', { class: 'tags' }),
      el('div', { class: 'tools' }, el('p', { class: 'hint' }, 'Drag to turn'), tool('zo', 'Zoom out', 'M4 10H16'), tool('zi', 'Zoom in', 'M4 10H16M10 4V16'), tool('zr', 'Reset the view', 'M4.5 8A6 6 0 1 1 4 11.5M4 4V8.4H8.4'), this.flip, el('button', { class: 'fs wide', 'aria-pressed': 'false' }, 'Full view')),
      this.ui);
    const pick = (x, y) => (this.flat > 0.5 ? null : this.stage.pick(x, y));
    this.flat = this.flatTo = 0;
    this.viewer = new Viewer(this.node, {
      solo: true, canTurn: () => !!this.plant,
      onTap: (x, y) => { const t = pick(x, y); if (t) this.toggle(t); },
      onHover: (x, y) => (this.hover = this.plant ? pick(x, y) : null),
    });
    this.stage = this.viewer.stage; this.plant = null; this.visit = 0; this.loop = this.loop.bind(this);
  }

  // Shows a plant. Returns false if the visitor left before it was ready.
  async open(plant, app) {
    const visit = ++this.visit, st = this.stage, built = await st.load(plant);
    if (visit !== this.visit) { st.drop(built); return false; }
    const old = st.b; st.use(built); if (old !== built) st.drop(old);
    Object.assign(this, { plant, app, down: null, failure: null, solution: null, T: 0, direction: 0, out: 1, age: 0, flat: 0, hover: null });
    this.name.textContent = plant.name; this.outName.textContent = plant.outputName;
    this.setFlat(false); this.viewer.home(true); this.viewer.size(); this.drawRank(); this.idle();
    this.viewer.last = performance.now(); this.raf = requestAnimationFrame(this.loop);
    return true;
  }
  close() {
    this.visit++; cancelAnimationFrame(this.raf); if (this.viewer.full) this.viewer.setFull(false);
    this.stage.drop(this.stage.b); this.viewer.tags.set([]); this.plant = null; this.node.remove();
  }

  idle() { this.answer.textContent = this.flatTo ? 'Pick a machine from the list to stop it.' : 'Click any machine to stop it.'; }
  setFlat(on) { this.flatTo = on ? 1 : 0; this.flip.textContent = on ? 'Show the plant' : 'Show the drawing'; this.flip.setAttribute('aria-pressed', String(!!on)); this.viewer.home(); if (!this.down) this.idle(); }

  drawRank() {
    const at = [...this.rank.querySelectorAll('button')].indexOf(document.activeElement);
    const list = sim.rank(this.plant).filter((r) => r.lost > 0.001).slice(0, 5), most = list[0]?.score || 1;
    this.rank.replaceChildren(...list.map((r) => el('li', {}, el('button', {
      class: r.tag === this.down ? 'down' : null, 'aria-pressed': String(r.tag === this.down), title: `Takes away ${pct(r.lost)} of the output.`,
      onclick: () => this.toggle(r.tag), onmouseenter: () => (this.hover = r.tag), onmouseleave: () => (this.hover = null),
    }, el('b', {}, r.tag), el('span', {}, r.name), el('em', {}, `−${pct(r.lost)}`), el('i', {}, el('u', { style: `transform:scaleX(${r.score / most})` }))))));
    if (at >= 0) this.rank.querySelectorAll('button')[at]?.focus(); // the list was rebuilt under the keyboard
  }

  // Stops a machine, or starts it again if it is already down.
  toggle(tag) {
    const P = this.plant;
    if (this.down === tag) { this.down = null; this.direction = -1; this.drawRank(); this.idle(); return; }
    this.down = tag; this.solution = sim.solve(P, new Set([tag])); this.failure = sim.cascade(P, tag, this.solution); this.T = 0; this.direction = 1;
    const left = this.solution.out, name = sim.nameOf(P, tag);
    const modelled = Object.values(P.services).some((s) => s.groups?.some((g) => tag in g.m));
    this.answer.textContent = left > 0.995 ? `${name} stopped. ${modelled ? 'Nothing else changes, because the plant has a way around it.' : 'What depends on it is not known, so the output shown does not change.'}`
      : left < 0.05 ? `${name} stopped. ${P.why[tag] || 'There is no way around it, so the output drops to zero.'}`
        : `${name} stopped. ${pct(left)} of the output remains.`;
    this.drawRank();
  }

  loop(now) {
    this.raf = requestAnimationFrame(this.loop);
    const v = this.viewer, st = this.stage, P = this.plant, X = st.x, dt = v.tick(now); this.age += dt;
    this.camera(dt);

    // the failure runs forward, or quickly back when the machine starts again
    if (this.direction > 0) this.T = Math.min(this.failure.end + 0.5, this.T + dt * FAILURE_SPEED);
    else if (this.direction < 0 && (this.T -= dt * UNDO_SPEED) <= 0) { this.T = 0; this.failure = null; this.direction = 0; }
    const c = this.failure; playFailure(st, c, this.T);

    const arrived = c && this.T / Math.max(0.6, c.end) > 0.6, goal = this.direction > 0 && arrived ? this.solution.out : 1;
    this.out = Math.abs(goal - this.out) < 0.004 ? goal : this.out + (goal - this.out) * (1 - Math.exp(-dt * 6));
    this.outValue.textContent = pct(this.out); this.outBar.style.transform = `scaleX(${this.out})`; this.meter.classList.toggle('bad', this.out < 0.985);

    const tags = []; const hidden = (t) => P.by[t]?.hidden;
    if (c) for (const t in c.eq) if (!hidden(t)) tags.push({ tag: t, text: reasons(P, this.solution, this.down, t), cls: 'bad', a: clamp((this.T - c.eq[t]) * 5) });
    if (this.hover && st.b.ids[this.hover] && !tags.some((q) => q.tag === this.hover && q.a > 0.01)) tags.push({ tag: this.hover, text: sim.nameOf(P, this.hover), cls: 'ok', a: 1 });
    for (let i = 1; i < X.length; i++) X[i].hi += ((st.b.els[i].tag === this.hover ? 1 : 0) - X[i].hi) * 0.2;
    st.render(calm ? 0 : Math.min(dt, 0.05)); v.tags.set(tags);
  }

  // On narrow screens the sheet (33 x 18.5 m) must fit the width, and the free half of the height.
  sheetDistance(fit) { const as = this.stage.w / this.stage.h, half = Math.tan((12 * Math.PI) / 180); return Math.max(17.3 / as, 22) / half / Math.max(1, (fit / as) ** 0.92); }

  // Between the plant (flat 0) and its drawing seen from above (flat 1).
  camera(dt) {
    const v = this.viewer, st = this.stage, u = v.user, w = this.plant.view, compact = COMPACT.matches, wide = !compact && !v.full;
    const room = Math.max(0.3, (st.w - 400) / st.w); // what the panel on the right leaves free
    let c = { az: w.az + (1 - ss(0, 1.1, this.age)) * 20, pol: w.pol, dist: w.dist * (compact ? 1.4 : v.full ? 1 : 0.92 / room), t: [...w.t], sx: wide ? -145 / st.w : 0, sy: compact ? -0.07 : 0.015, fit: compact ? clamp(1 + (st.w / st.h - 0.6) * 0.9, 1, 1.4) : 1.6 };
    v.aim(c, 1, calm ? 0 : Math.sin(this.age / 5.2) * 2.2);
    this.flat = clamp(this.flat + clamp(this.flatTo - this.flat, -dt / 1.1, dt / 1.1));
    let split = 0, morph = 1;
    if (this.flat > 0) {
      const q = ss(0.15, 1, this.flat), m = (a, b) => mix(a, b, q);
      c = { ...c, az: m(c.az, u.az * 0.4), pol: m(c.pol, clamp(-u.pol, 0, 50)), dist: m(c.dist, (compact ? this.sheetDistance(c.fit) : wide ? 60 / room : 60) / u.zoom), t: [m(c.t[0], u.x), m(c.t[1], 0), m(c.t[2], u.z)], sx: m(c.sx, wide ? -186 / st.w : 0), sy: m(c.sy, compact ? -0.07 : 0.005) };
      split = ss(0, 0.45, this.flat); morph = 1 - ss(0.25, 1, this.flat);
    }
    Object.assign(st.s, { cam: c, split, morph, scan: 2, trace: this.flat > 0 ? 1 : 0 });
    v.tags.maxX = wide ? st.w - 372 : 0; v.tags.minY = compact && !v.full ? 186 : 76; this.ui.classList.toggle('paper', split > 0.5); this.app.night(split <= 0.5);
  }
}
