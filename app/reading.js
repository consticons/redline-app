// Shows a drawing and what was found on it: a beam runs across, machines get
// marked one after another and the counters run along.
import { el } from './ui.js';
import { TYPES } from '../src/scene/types.js';
import { SHEET } from '../src/plants/index.js';
import { onDrawing } from './drawn.js';
import { clamp, ss } from '../src/story.js';
import { calm } from '../src/viewer.js';

const NS = 'http://www.w3.org/2000/svg', SECONDS = 5;
const svg = (tag, props = {}, ...children) => { const n = document.createElementNS(NS, tag); for (const k in props) n.setAttribute(k, props[k]); n.append(...children); return n; };

export class Reading {
  constructor({ name, image, label, text, own = false }) { // own: a drawing somebody brought along
    this.own = own;
    this.k = 0; this.quick = false;
    this.overlay = svg('svg', { viewBox: `0 0 ${SHEET.w} ${SHEET.h}`, 'aria-hidden': 'true' });
    this.img = el('img', { src: image, alt: `Drawing: ${name}`, width: SHEET.w, height: SHEET.h });
    this.sheet = el('div', { class: 'read-sheet' }, this.img, this.overlay);
    this.fill = el('u'); this.say = el('span', {}, 'Building the plant');
    this.counts = ['Machines', 'Lines', 'Valves', 'Instruments'].map((t) => ({ name: t, at: [], out: el('dd', {}, '0') }));
    this.skip = el('button', { class: 'read-skip', onclick: () => { this.quick = true; this.skip.disabled = true; } }, 'Skip');
    this.node = el('div', { class: 'read' }, this.sheet, el('div', { class: 'read-t' },
      el('h1', {}, name), el('p', { class: 'read-l' }, label), el('p', {}, text),
      el('dl', {}, this.counts.map((c) => el('div', {}, c.out, el('dt', {}, c.name)))),
      el('div', { class: 'read-b', role: 'status' }, this.say, el('i', {}, this.fill)), this.skip));
  }
  progress(p) { this.fill.style.transform = `scaleX(${p})`; }

  // Resolves when everything is marked. Parts of a proposed fix are not on the drawing.
  async play(graph, signal) {
    if (this.own) graph = onDrawing(graph);
    const real = (list) => (list || []).filter((x) => !x.standby), eq = real(graph.equipment), lines = real(graph.lines), valves = real(graph.valves);
    const xs = [eq.map((e) => e.x), lines.map((l) => Math.max(...l.path.map((p) => p[0]))), valves.map((v) => v.x), (graph.instruments || []).map((i) => i.x)];
    this.counts.forEach((c, i) => { c.at = xs[i]; });
    this.window = svg('rect', { x: 0, y: 0, width: 0, height: SHEET.h });
    this.beam = svg('g', {}, svg('rect', { x: -170, width: 170, y: 0, height: SHEET.h, fill: 'url(#read-glow)' }), svg('path', { d: `M0 0V${SHEET.h}`, stroke: '#2f5bff', 'stroke-width': 3 }));
    this.marks = [
      ...eq.map((e) => { const [w, h] = TYPES[e.type].size2(e.options || {}); return this.mark(e.x, e.y, w / 2 + 11, h / 2 + 11); }),
      ...valves.map((v) => this.mark(v.x, v.y, 21, 21)),
    ];
    const glow = svg('linearGradient', { id: 'read-glow' }, svg('stop', { offset: 0, 'stop-color': '#2f5bff', 'stop-opacity': 0 }), svg('stop', { offset: 1, 'stop-color': '#2f5bff', 'stop-opacity': 0.22 }));
    this.overlay.replaceChildren(svg('defs', {}, glow, svg('clipPath', { id: 'read-seen' }, this.window)),
      svg('g', { 'clip-path': 'url(#read-seen)' }, ...lines.map((l) => svg('polyline', { points: l.path.join(' '), fill: 'none', stroke: '#0838d8', 'stroke-width': l.main ? 5 : 3 }))),
      ...this.marks.map((m) => m.node), this.beam);
    await Promise.race([this.img.decode().catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
    let last = performance.now();
    while (this.k < 1 && !signal.aborted) {
      const now = await new Promise(requestAnimationFrame), dt = Math.max(0, now - last) / 1000; last = now;
      this.k = calm ? 1 : Math.min(1, this.k + Math.min(dt, 0.1) / (this.quick ? 0.35 : SECONDS));
      this.draw();
    }
  }
  mark(x, y, w, h) {
    const c = Math.min(13, w * 0.6), node = svg('path', { fill: 'none', stroke: '#2f5bff', 'stroke-width': 3, d: `M${-w} ${c - h}V${-h}H${c - w}M${w - c} ${-h}H${w}V${c - h}M${w} ${h - c}V${h}H${w - c}M${c - w} ${h}H${-w}V${h - c}`, opacity: 0 });
    return { node, x, y, end: x + w };
  }
  draw() {
    const x = (this.k * 1.04 - 0.02) * SHEET.w;
    this.window.setAttribute('width', clamp(x, 0, SHEET.w)); this.beam.setAttribute('transform', `translate(${x})`); this.beam.style.display = this.k < 1 ? '' : 'none';
    for (const m of this.marks) { const a = this.k < 1 ? ss(m.end - 30, m.end + 30, x) : 1; m.node.setAttribute('opacity', a); m.node.setAttribute('transform', `translate(${m.x} ${m.y}) scale(${1 + (1 - a) * 0.3})`); }
    for (const c of this.counts) c.out.textContent = c.at.filter((v) => v <= x || this.k >= 1).length;
  }

  // Moves the sheet to where the 3D view shows its own, then gives way to it.
  async handOver(to) {
    const b = this.sheet.getBoundingClientRect();
    this.node.classList.add('leaving'); this.skip.disabled = true;
    if (!calm && to) {
      this.sheet.style.transform = `translate(${to.x - b.x}px,${to.y - b.y}px) scale(${to.w / b.width})`;
      await new Promise((r) => setTimeout(r, 650));
    }
    this.node.classList.add('done');
    setTimeout(() => this.node.remove(), calm ? 0 : 500);
  }
}
