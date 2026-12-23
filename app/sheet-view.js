// The drawing in the editor: marks everything Redline knows, lets you pick, move
// and place things. It changes nothing itself, it only reports what was done.
import { el } from './ui.js';
import { SHEET } from '../src/plants/index.js';
import { nearest, sizeOf, bendable } from './edit.js';
import { onDrawing } from './drawn.js';
import { drawSheet, drawChanges } from './sheet.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, props = {}, ...children) => { const n = document.createElementNS(NS, tag); for (const k in props) if (props[k] != null) n.setAttribute(k, props[k]); n.append(...children); return n; };
const corners = (x, y, w, h) => { const c = Math.min(13, w * 0.6); return `M${x - w} ${y - h + c}V${y - h}H${x - w + c}M${x + w - c} ${y - h}H${x + w}V${y - h + c}M${x + w} ${y + h - c}V${y + h}H${x + w - c}M${x - w + c} ${y + h}H${x - w}V${y + h - c}`; };

const NARROW = '(max-width:960px),(max-aspect-ratio:9/10)', NEAR = 2.4, MOST = 5;

export class SheetView {
  // on: { pick(hit), move(i, x, y, done), bend(i, piece, point, done), nudge(dx, dy), place(point, hit), zoom(k) }
  constructor({ image, name, on, own = false }) { // own: the image is what somebody brought along
    this.on = on; this.own = own; this.mode = null; this.clean = false; this.z = { k: 1, x: 0, y: 0 }; this.fingers = new Map(); this.grips = [];
    this.img = el('img', { src: image, alt: `Drawing: ${name}`, width: SHEET.w, height: SHEET.h, draggable: 'false' });
    this.canvas = el('canvas', { 'aria-hidden': 'true' });
    this.marks = svg('svg', { viewBox: `0 0 ${SHEET.w} ${SHEET.h}`, 'aria-hidden': 'true' });
    this.grip = el('div', { class: 'ed-grip', hidden: true }); // lies on the selected machine: here a finger drags instead of scrolling
    this.paper = el('div', { class: 'ed-paper' }, this.img, this.canvas, this.marks, this.grip); // what is enlarged
    this.node = el('div', { class: 'ed-sheet', tabindex: 0, role: 'group', 'aria-label': 'Drawing. The arrow keys move the selected machine.' }, this.paper);
    this.node.addEventListener('pointerdown', (e) => this.down(e));
    this.node.addEventListener('pointermove', (e) => this.drag(e));
    this.node.addEventListener('pointerup', (e) => this.up(e));
    this.node.addEventListener('pointercancel', (e) => { this.fingers.delete(e.pointerId); this.cancel(); });
    this.node.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); this.zoom(this.z.k * Math.exp(-e.deltaY / 200), this.share(e.clientX, e.clientY)); }, { passive: false }); // also two fingers on a touchpad
    this.node.addEventListener('pointerleave', () => { if (!this.start) this.hover(null); });
    this.node.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key]; if (d && this.sel?.kind === 'machine') { e.preventDefault(); on.nudge(...d); } });
  }
  // --- enlarging: k times, x and y are the corner that is shown, as a share of the sheet ---
  share(x, y) { const b = this.node.getBoundingClientRect(); return [(x - b.x) / b.width, (y - b.y) / b.height]; }
  zoom(k, [u, v] = [0.5, 0.5]) { const { z } = this, px = z.x + u / z.k, py = z.y + v / z.k; k = Math.min(MOST, Math.max(1, k)); this.look(k, px - u / k, py - v / k); }
  look(k, x, y) {
    const fit = (v) => Math.min(1 - 1 / k, Math.max(0, v)); if (k < 1.05) k = 1; this.z = { k, x: fit(x), y: fit(y) };
    this.paper.style.transform = k === 1 ? '' : `scale(${k}) translate(${-this.z.x * 100}%,${-this.z.y * 100}%)`;
    this.paper.style.setProperty('--k', k); this.node.classList.toggle('near', k > 1); this.on.zoom?.(k);
  }
  // Brings what was selected into view. On a phone it also comes closer.
  reveal(sel) {
    if (!sel) { if (matchMedia(NARROW).matches) this.look(1, 0, 0); return; }
    const g = this.marked, x = g[{ machine: 'equipment', line: 'lines', valve: 'valves' }[sel.kind]][sel.i], [w, h] = sel.kind === 'machine' ? sizeOf(x) : [42, 42], pts = sel.kind === 'line' ? x.path : [[x.x - w / 2, x.y - h / 2], [x.x + w / 2, x.y + h / 2]];
    const [x0, x1] = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))].map((v) => v / SHEET.w), [y0, y1] = [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))].map((v) => v / SHEET.h), { z } = this;
    const near = matchMedia(NARROW).matches ? Math.max(1, Math.min(NEAR, 1 / (x1 - x0 + 0.16), 1 / (y1 - y0 + 0.24))) : z.k, seen = x0 >= z.x && y0 >= z.y && x1 <= z.x + 1 / z.k && y1 <= z.y + 1 / z.k;
    if (seen && z.k >= near - 0.01) return;
    const k = Math.max(near, seen ? z.k : near); this.look(k, (x0 + x1) / 2 - 0.5 / k, (y0 + y1) / 2 - 0.5 / k);
  }
  point(e) { const b = this.paper.getBoundingClientRect(); return { p: [((e.clientX - b.x) / b.width) * SHEET.w, ((e.clientY - b.y) / b.height) * SHEET.h], unit: SHEET.w / b.width }; }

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
    if (e.pointerType === 'touch') {
      this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.fingers.size > 1) { this.cancel(); this.pinch = this.spread(); return; } // a second finger: closer or further away
    }
    const at = this.point(e), hit = this.hit(at), touch = e.pointerType === 'touch', grip = touch && e.target === this.grip, i = grip ? this.sel.i : hit?.kind === 'machine' ? hit.i : -1;
    const piece = this.grips.findIndex((n) => n === e.target), pan = this.z.k > 1 && !grip && piece < 0 && (touch || i < 0) && { ...this.z };
    this.start = { at, hit, i, pan, piece, e: this.graph.equipment[i], fixed: touch && !grip && piece < 0, slack: touch ? 8 : 4, x: e.clientX, y: e.clientY };
    if (!this.start.fixed || pan) this.node.setPointerCapture(e.pointerId);
  }
  spread() { const [a, b] = [...this.fingers.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; }
  drag(e) {
    if (this.fingers.has(e.pointerId)) this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.pinch) {
      if (this.fingers.size < 2) return; const now = this.spread(), was = this.pinch, b = this.node.getBoundingClientRect(); this.pinch = now;
      this.zoom(this.z.k * (now.d / was.d), this.share(now.x, now.y)); this.look(this.z.k, this.z.x - (now.x - was.x) / b.width / this.z.k, this.z.y - (now.y - was.y) / b.height / this.z.k); return;
    }
    const s = this.start; if (!s) { if (e.pointerType !== 'touch') this.hover(this.graph && (this.mode !== 'machine') ? this.hit(this.point(e)) : null); return; }
    if (s.pan) { // the enlarged drawing is pushed around
      if (!s.panning && Math.hypot(e.clientX - s.x, e.clientY - s.y) < s.slack) return;
      s.panning = true; const b = this.node.getBoundingClientRect(); this.look(this.z.k, s.pan.x - (e.clientX - s.x) / b.width / s.pan.k, s.pan.y - (e.clientY - s.y) / b.height / s.pan.k); return;
    }
    if (s.piece >= 0) {
      if (!s.moving && Math.hypot(e.clientX - s.x, e.clientY - s.y) < s.slack) return;
      s.moving = true; s.to = this.point(e).p; this.on.bend(this.sel.i, s.piece, s.to, false); return;
    }
    if (this.mode || !s.e || s.fixed) return; // beside the selected machine a finger scrolls the page
    if (!s.moving && Math.hypot(e.clientX - s.x, e.clientY - s.y) < s.slack) return;
    s.moving = true; const { p } = this.point(e), snap = (v) => Math.round(v / 5) * 5; s.to = [snap(s.e.x + p[0] - s.at.p[0]), snap(s.e.y + p[1] - s.at.p[1])];
    this.on.move(s.i, ...s.to, false);
  }
  up(e) {
    this.fingers.delete(e.pointerId); if (this.pinch) { if (!this.fingers.size) this.pinch = null; return; }
    const s = this.start; this.start = null; if (!s || s.panning) return;
    if (s.moving && s.piece >= 0) return this.on.bend(this.sel.i, s.piece, s.to, true);
    if (s.moving) return this.on.move(s.i, ...s.to, true);
    if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) return;
    if (this.mode) this.on.place(s.at.p, s.hit); else this.on.pick(s.hit);
  }
  cancel() { const s = this.start; this.start = null; if (s?.moving) { if (s.piece >= 0) this.on.bend(this.sel.i, s.piece, null, null); else this.on.move(s.i, s.e.x, s.e.y, null); } }
  light(at) { const k = at ? `${at.kind}${at.i}` : ''; for (const n of this.marks.querySelectorAll('[data-k]')) n.classList.toggle('lit', n.dataset.k === k); } // the row under the mouse
  hover(h) { const k = h ? `${h.kind}${h.i}` : ''; this.node.style.cursor = this.mode === 'machine' ? 'crosshair' : h ? 'pointer' : ''; if (k === this.over) return; this.over = k; for (const n of this.marks.querySelectorAll('[data-k]')) n.classList.toggle('over', n.dataset.k === k); }

  // One handle on each straight piece of the selected line.
  handles(l) {
    const s = this.start;
    if (s?.piece >= 0) { const n = this.grips[s.piece]; if (s.to && n) Object.assign(n.style, n.classList.contains('level') ? { top: `${(s.to[1] / SHEET.h) * 100}%` } : { left: `${(s.to[0] / SHEET.w) * 100}%` }); return; } // it is held, so it must stay in the page
    for (const n of this.grips) n.remove(); this.grips = []; if (!l) return;
    const path = bendable(this.graph, l, this.onPrint) ?? [], on = [...this.marked.valves.filter((v) => v.line === l.id), ...this.signs];
    this.grips = path.slice(1).map((b, i) => {
      const a = path[i], level = Math.abs(a[1] - b[1]) < 0.01, free = (t) => { const p = between(a, b, t); return Math.min(60, ...on.map((v) => Math.hypot(v.x - p[0], v.y - p[1]))); }, t = [0.5, 0.28, 0.72].sort((x, y) => free(y) - free(x))[0], [x, y] = between(a, b, t);
      return el('div', { class: `ed-pull ${level ? 'level' : ''}`, hidden: Math.hypot(a[0] - b[0], a[1] - b[1]) < 24, style: `left:${(x / SHEET.w) * 100}%;top:${(y / SHEET.h) * 100}%` });
    });
    this.paper.append(...this.grips);
  }

  show(graph, printed, { sel, first, problems = [], clean, mode }) {
    Object.assign(this, { graph, sel, mode, clean });
    this.node.classList.toggle('clean', clean); this.node.classList.toggle('aim', !!mode);
    this.onPrint = this.own && !clean; const seen = this.onPrint ? onDrawing : (g) => g; this.marked = seen(graph); // the marks lie on what is drawn
    if (clean) drawSheet(this.canvas, graph, { width: 2000 }); else drawChanges(this.canvas, this.marked, seen(printed), { width: 2000 });
    graph = this.marked;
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
    this.signs = [...badge.values()].map(([at]) => spot(at)).map(([x, y]) => ({ x, y }));
    this.handles(!mode && line ? this.graph.lines[sel.i] : null);
    const m = !mode && sel?.kind === 'machine' && graph.equipment[sel.i]; this.grip.hidden = !m;
    if (m) { const [w, h] = sizeOf(m); Object.assign(this.grip.style, { left: `${(m.x / SHEET.w) * 100}%`, top: `${(m.y / SHEET.h) * 100}%`, width: `${((w + 22) / SHEET.w) * 100}%`, height: `${((h + 22) / SHEET.h) * 100}%` }); }
    const now = sel ? `${sel.kind}${sel.i}` : '', turned = !!mode !== !!this.aimed; this.aimed = !!mode;
    if (!this.start && (now !== (this.shown ?? '') || turned)) this.reveal(mode ? null : sel); this.shown = now;
    const k = this.over; this.over = null; if (k) { this.over = k; for (const n of this.marks.querySelectorAll('[data-k]')) n.classList.toggle('over', n.dataset.k === k); }
  }
}
const between = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function arrow(path) { // the end of the selected line, in flow direction
  const [a, b] = path.slice(-2), an = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  return svg('path', { d: 'M-24 -13L2 0L-24 13Z', transform: `translate(${b[0]} ${b[1]}) rotate(${an})`, class: 'm-end' });
}
