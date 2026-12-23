// The drawing in the editor: marks everything Redline knows, lets you pick, move
// and place things. It changes nothing itself, it only reports what was done.
import { el } from './ui.js';
import { SHEET } from '../src/plants/index.js';
import { nearest, sizeOf } from './edit.js';
import { onDrawing } from './drawn.js';
import { drawSheet, drawChanges } from './sheet.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, props = {}, ...children) => { const n = document.createElementNS(NS, tag); for (const k in props) if (props[k] != null) n.setAttribute(k, props[k]); n.append(...children); return n; };
const corners = (x, y, w, h) => { const c = Math.min(13, w * 0.6); return `M${x - w} ${y - h + c}V${y - h}H${x - w + c}M${x + w - c} ${y - h}H${x + w}V${y - h + c}M${x + w} ${y + h - c}V${y + h}H${x + w - c}M${x - w + c} ${y + h}H${x - w}V${y + h - c}`; };

export class SheetView {
  // on: { pick(hit), move(i, x, y, done), nudge(dx, dy), place(point, hit) }
  constructor({ image, name, on, own = false }) { // own: the image is what somebody brought along
    this.on = on; this.own = own; this.mode = null; this.clean = false;
    this.img = el('img', { src: image, alt: `Drawing: ${name}`, width: SHEET.w, height: SHEET.h, draggable: 'false' });
    this.canvas = el('canvas', { 'aria-hidden': 'true' });
    this.marks = svg('svg', { viewBox: `0 0 ${SHEET.w} ${SHEET.h}`, 'aria-hidden': 'true' });
    this.grip = el('div', { class: 'ed-grip', hidden: true }); // lies on the selected machine: here a finger drags instead of scrolling
    this.node = el('div', { class: 'ed-sheet', tabindex: 0, role: 'group', 'aria-label': 'Drawing. The arrow keys move the selected machine.' }, this.img, this.canvas, this.marks, this.grip);
    this.node.addEventListener('pointerdown', (e) => this.down(e));
    this.node.addEventListener('pointermove', (e) => this.drag(e));
    this.node.addEventListener('pointerup', (e) => this.up(e));
    this.node.addEventListener('pointercancel', () => this.cancel());
    this.node.addEventListener('pointerleave', () => { if (!this.start) this.hover(null); });
    this.node.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key]; if (d && this.sel?.kind === 'machine') { e.preventDefault(); on.nudge(...d); } });
  }
  point(e) { const b = this.node.getBoundingClientRect(); return { p: [((e.clientX - b.x) / b.width) * SHEET.w, ((e.clientY - b.y) / b.height) * SHEET.h], unit: SHEET.w / b.width }; }

  // What lies under a point: valves first, then machines, then lines.
  hit({ p, unit }) {
    const g = this.marked, far = Math.max(10, 13 * unit), best = (list, d, max) => list.map((x, i) => [d(x), i]).filter(([v]) => v <= max).sort((a, b) => a[0] - b[0])[0]?.[1];
    if (this.mode !== 'line') { const v = best(g.valves, (x) => Math.hypot(x.x - p[0], x.y - p[1]), Math.max(20, 11 * unit)); if (v !== undefined) return { kind: 'valve', i: v }; }
    const m = best(g.equipment, (x) => { const [w, h] = sizeOf(x), s = Math.max(6, 4 * unit); return Math.abs(x.x - p[0]) < w / 2 + s && Math.abs(x.y - p[1]) < h / 2 + s ? Math.hypot(x.x - p[0], x.y - p[1]) : Infinity; }, 1e4);
    if (m !== undefined) return { kind: 'machine', i: m };
    const l = best(g.lines, (x) => nearest(x.path, p).d, far); return l === undefined ? null : { kind: 'line', i: l };
  }
  down(e) {
    if (e.button || !this.graph) return;
    if (this.start && e.pointerType === 'touch') return this.cancel(); // a second finger
    const at = this.point(e), hit = this.hit(at), touch = e.pointerType === 'touch', grip = touch && e.target === this.grip, i = grip ? this.sel.i : hit?.kind === 'machine' ? hit.i : -1;
    this.start = { at, hit, i, e: this.graph.equipment[i], fixed: touch && !grip, slack: touch ? 8 : 4, x: e.clientX, y: e.clientY };
    if (!this.start.fixed) this.node.setPointerCapture(e.pointerId);
  }
  drag(e) {
    const s = this.start; if (!s) { if (e.pointerType !== 'touch') this.hover(this.graph && (this.mode !== 'machine') ? this.hit(this.point(e)) : null); return; }
    if (this.mode || !s.e || s.fixed) return; // beside the selected machine a finger scrolls the page
    if (!s.moving && Math.hypot(e.clientX - s.x, e.clientY - s.y) < s.slack) return;
    s.moving = true; const { p } = this.point(e), snap = (v) => Math.round(v / 5) * 5; s.to = [snap(s.e.x + p[0] - s.at.p[0]), snap(s.e.y + p[1] - s.at.p[1])];
    this.on.move(s.i, ...s.to, false);
  }
  up(e) {
    const s = this.start; this.start = null; if (!s) return;
    if (s.moving) return this.on.move(s.i, ...s.to, true);
    if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) return;
    if (this.mode) this.on.place(s.at.p, s.hit); else this.on.pick(s.hit);
  }
  cancel() { const s = this.start; this.start = null; if (s?.moving) this.on.move(s.i, s.e.x, s.e.y, null); }
  hover(h) { const k = h ? `${h.kind}${h.i}` : ''; this.node.style.cursor = this.mode === 'machine' ? 'crosshair' : h ? 'pointer' : ''; if (k === this.over) return; this.over = k; for (const n of this.marks.querySelectorAll('[data-k]')) n.classList.toggle('over', n.dataset.k === k); }

  show(graph, printed, { sel, first, problems = [], clean, mode }) {
    Object.assign(this, { graph, sel, mode, clean });
    this.node.classList.toggle('clean', clean); this.node.classList.toggle('aim', !!mode);
    if (clean) drawSheet(this.canvas, graph, { width: 2000 }); else drawChanges(this.canvas, graph, printed, { width: 2000 });
    this.marked = graph = this.own && !clean ? onDrawing(graph) : graph; // the marks lie on what is drawn
    const is = (x, kind, i) => x?.kind === kind && x.i === i, cls = (kind, i, more = '') => `m-${kind} ${is(sel, kind, i) ? 'sel' : ''} ${is(first, kind, i) ? 'first' : ''} ${more}`;
    const badge = new Map(); for (const p of problems) if (p.at?.i !== undefined && !badge.has(`${p.at.kind}${p.at.i}`)) badge.set(`${p.at.kind}${p.at.i}`, [p.at, p.level === 'error' ? '!' : '?']);
    const spot = ({ kind, i }) => { if (kind === 'machine') { const e = graph.equipment[i], [w, h] = sizeOf(e); return [e.x + w / 2 + 10, e.y - h / 2 - 10]; } if (kind === 'valve') { const v = graph.valves[i]; return [v.x + 20, v.y - 20]; } const p = graph.lines[i].path, a = p[Math.floor((p.length - 1) / 2)], b = p[Math.floor((p.length - 1) / 2) + 1]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
    const line = sel?.kind === 'line' && graph.lines[sel.i], order = graph.lines.map((l, i) => [l, i]).sort((a, b) => is(sel, 'line', a[1]) - is(sel, 'line', b[1]));
    this.marks.replaceChildren(
      ...order.map(([l, i]) => svg('polyline', { points: l.path.join(' '), class: cls('line', i, l.main ? 'main' : ''), 'data-k': `line${i}` })),
      ...graph.equipment.map((e, i) => { const [w, h] = sizeOf(e); return svg('path', { d: corners(e.x, e.y, w / 2 + 11, h / 2 + 11), class: cls('machine', i), 'data-k': `machine${i}` }); }),
      ...graph.valves.map((v, i) => svg('path', { d: corners(v.x, v.y, 21, 21), class: cls('valve', i), 'data-k': `valve${i}` })),
      ...(line ? [svg('circle', { cx: line.path[0][0], cy: line.path[0][1], r: 9, class: 'm-start' }), arrow(line.path)] : []),
      ...[...badge.values()].map(([at, sign]) => { const [x, y] = spot(at), t = svg('text', { x, y: y + 7, 'text-anchor': 'middle' }); t.textContent = sign; return svg('g', { class: 'm-badge' }, svg('circle', { cx: x, cy: y, r: 16 }), t); }),
    );
    const m = !mode && sel?.kind === 'machine' && graph.equipment[sel.i]; this.grip.hidden = !m;
    if (m) { const [w, h] = sizeOf(m); Object.assign(this.grip.style, { left: `${(m.x / SHEET.w) * 100}%`, top: `${(m.y / SHEET.h) * 100}%`, width: `${((w + 22) / SHEET.w) * 100}%`, height: `${((h + 22) / SHEET.h) * 100}%` }); }
    const k = this.over; this.over = null; if (k) { this.over = k; for (const n of this.marks.querySelectorAll('[data-k]')) n.classList.toggle('over', n.dataset.k === k); }
  }
}
function arrow(path) { // the end of the selected line, in flow direction
  const [a, b] = path.slice(-2), an = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  return svg('path', { d: 'M-24 -13L2 0L-24 13Z', transform: `translate(${b[0]} ${b[1]}) rotate(${an})`, class: 'm-end' });
}
