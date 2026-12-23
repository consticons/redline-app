// Labels that follow machines on screen, and the detection boxes of the scan.
import { TYPES } from './scene/types.js'; import { toGround } from './plants/index.js'; import { clamp } from './story.js';
const LIFTS = [22, 36, 52, 70, 88]; // how far above its machine a label may stand, in pixels
export class Tags {
  constructor(el, stage) { this.el = el; this.st = stage; this.pool = new Map(); }
  set(list) { const st = this.st, seen = new Set(), boxes = []; let symbols = null;
    for (const t of list) { if (!st.b.ids[t.tag] || t.a <= 0.01) continue; seen.add(t.tag); let d = this.pool.get(t.tag); if (!d) { d = document.createElement('div'); this.el.append(d); this.pool.set(t.tag, d); } const key = t.tag + t.text + t.cls; if (d.k !== key) { d.k = key; d.className = 'tag ' + (t.cls || ''); d.replaceChildren(t.tag); if (t.text) { const s = document.createElement('span'); s.textContent = t.text; d.append(s); } d.w = d.offsetWidth; d.h = d.offsetHeight; }
      const e2 = st.b.pl.by[t.tag] || st.b.pl.valves.find((v) => v.tag === t.tag); const q = st.project(st.s.morph < 0.5 && e2?.p2 ? [...toGround([e2.p2[0], e2.p2[1] - (e2.type ? TYPES[e2.type].size2(e2.o)[1] / 2 : 21)])].flatMap((v, i) => (i ? [0, v] : [v])) : st.top(t.tag, 1)); const off = q.x < -10 || q.x > st.w + 10 || q.y < 90 || q.y > (this.maxY || st.h) - 10; boxes.push({ tag: t.tag, must: !!t.must, rank: t.rank ?? 0, d, a: off ? 0 : t.a, x: q.x, y: q.y - 22, q, sym: off || st.s.morph > 0 || !e2?.p2 ? null : this.symbol(e2) }); }
    boxes.sort((a, b) => b.y - a.y || 0); for (const b of boxes) if (!b.a) b.y = -999; const put = this.keepOut ? [this.keepOut] : [];
    if (this.far) this.near(boxes, put); if (this.flatFar) this.onSheet(boxes, put);
    for (const b of boxes) { if (b.done) continue; let x = clamp(b.x - 14, 12, (this.maxX || st.w) - b.d.w - 12), y = b.y - b.d.h; for (let g = 0; g < 8; g++) { const o = put.find((p) => x < p.x + p.w + 6 && x + b.d.w + 6 > p.x && y < p.y + p.h + 6 && y + b.d.h + 6 > p.y); if (!o) break; y = o.y - b.d.h - 7; } const top = this.minY || 76; if (y < top) { y = top; for (let g = 0; g < 8; g++) { const o = put.find((p) => x < p.x + p.w + 6 && x + b.d.w + 6 > p.x && y < p.y + p.h + 6 && y + b.d.h + 6 > p.y); if (!o) break; y = o.y + o.h + 7; } } let line = Math.max(0, b.q.y - y - b.d.h);
      const bottom = (this.maxY || st.h) - 8;
      if (b.a && y + b.d.h > bottom) { // pushed out below: the nearest free place, or none
        const { w, h } = b.d, right = (this.maxX || st.w) - 12 - w; let near = Infinity, spot = null;
        for (let Y = this.minY || 76; Y + h <= bottom; Y += 12) for (let k = 0; k <= 8; k++) { const X = 12 + ((right - 12) * k) / 8, d = Math.hypot(X + w / 2 - b.q.x, Y + h / 2 - b.q.y); if (d < near && !put.some((p) => hit({ x: X - 4, y: Y - 4, w: w + 8, h: h + 8 }, p))) { near = d; spot = [X, Y]; } }
        if (spot) { [x, y] = spot; line = 0; } else { b.a = 0; y = -999; }
      }
      if (b.sym && b.a) { // on the drawing a label should not hide other machines, least of all one it talks about: then it goes beside its own
        symbols ??= this.symbols(boxes);
        const covers = (at) => symbols.reduce((n, o) => n + (o.tag === b.tag ? 0 : shared(at, o) * (o.named ? 100 : 1)), 0), here = { x, y, w: b.d.w, h: b.d.h }; let least = covers(here);
        if (least) { const s = b.sym, w = b.d.w, h = b.d.h, R = s.x + s.w + 6, L = s.x - w - 6, mid = s.y + (s.h - h) / 2, over = s.y - h - 6, under = s.y + s.h + 6, cx = s.x + (s.w - w) / 2;
          for (const [X, Y] of [[R, mid], [L, mid], [R, over], [L, over], [cx, under], [R, under], [L, under], [s.x + s.w - w, over], [s.x + s.w - w, under], [s.x, under]]) {
            const at = { x: X, y: Y, w, h }; if (X < 12 || X + w > (this.maxX || st.w) - 12 || Y < (this.minY || 76) || Y + h > (this.maxY || st.h) - 10 || put.some((p) => hit(at, p))) continue;
            const n = covers(at); if (n < least - 1) { least = n; x = X; y = Y; line = 0; }
          } }
      }
      put.push({ x, y, w: b.d.w, h: b.d.h }); this.lay(b, x, y, line); }
    for (const [k, d] of this.pool) if (!seen.has(k)) { d.remove(); this.pool.delete(k); } }
  // In the plant a label stays close to its machine. The important ones choose first. One that would have
  // to stand too far away is left out, unless its machine failed or has just taken over.
  near(boxes, put) {
    const st = this.st, all = boxes.filter((b) => b.a && !b.sym).sort((a, b) => b.must - a.must || a.rank - b.rank), right = (this.maxX || st.w) - 12, top = this.minY || 76, low = (this.maxY || st.h) - 8;
    const key = this.view + all.map((b) => b.tag).join(); if (key !== this.key) { this.key = key; for (const b of all) b.d.out = b.d.sure = false; } // which labels fit is settled until the view or the failure changes, the slow sway of the camera must not make them blink
    const bodies = all.filter((b) => b.must).map((b) => ({ tag: b.tag, ...this.body(b.tag) }));
    for (const b of all) {
      const { d } = b, { w, h } = d, gap = d.sure ? 0 : 14; d.sure = true; let best = null, least = Infinity;
      if (d.out && !b.must) { b.done = true; d.style.opacity = 0; continue; }
      for (const lift of LIFTS) if (lift <= this.far) for (const [k, shift] of [14, w - 14, w / 2].entries()) {
        const slot = `${lift},${k}`, at = { x: clamp(b.q.x - shift, 12, right - w), y: b.q.y - lift - h, w, h }; if (at.y < top || at.y + h > low) continue;
        const cost = lift + k * 6 - (slot === d.slot ? 24 : 0) + bodies.reduce((n, o) => n + (o.tag === b.tag ? 0 : shared(at, o) * 0.05), 0);
        if (cost < least && !put.some((p) => hit({ x: at.x - gap, y: at.y - gap, w: w + 2 * gap, h: h + 2 * gap }, p))) { least = cost; best = { ...at, slot, lift }; }
      }
      if (!best && b.must) continue; // finds a place below, after the others
      b.done = true; d.slot = best?.slot; if (!best) { d.out = true; d.style.opacity = 0; continue; }
      put.push(best); this.lay(b, best.x, best.y, best.lift);
    }
  }
  // On the flat drawing a label stands above its machine with a short line, or right beside it, and only where it
  // touches no other machine. If there is no such place it is left out. A failed machine always gets the best there is.
  onSheet(boxes, put) {
    const st = this.st, all = boxes.filter((b) => b.a && b.sym).sort((a, b) => b.must - a.must || a.rank - b.rank), right = (this.maxX || st.w) - 12, top = this.minY || 76, low = (this.maxY || st.h) - 8, symbols = all.length ? this.symbols(boxes, true) : [];
    for (const b of all) {
      const { w, h } = b.d, s = b.sym, spots = []; let best = null, least = Infinity;
      for (const lift of [18, 28, this.flatFar]) for (const [k, shift] of [14, w - 14, w / 2].entries()) spots.push({ x: clamp(b.q.x - shift, 12, right - w), y: b.q.y - lift - h, line: lift, cost: lift + k * 4, room: 3 });
      for (const [x, cost] of [[s.x + s.w + 8, 40], [s.x - w - 8, 42]]) for (const [k, y] of [s.y + (s.h - h) / 2, s.y + s.h - h, s.y].entries()) spots.push({ x, y, line: 0, cost: cost + k * 3, room: b.must ? 3 : 10 });
      for (const x of [s.x + (s.w - w) / 2, s.x, s.x + s.w - w]) spots.push({ x, y: s.y + s.h + 8, line: 0, cost: 46, room: 10 });
      for (const p of spots) {
        if (p.x < 12 || p.x + w > right || p.y < top || p.y + h > low) continue;
        const at = (m) => ({ x: p.x - m, y: p.y - m, w: w + 2 * m, h: h + 2 * m }); if (put.some((o) => hit(at(5), o))) continue;
        const hides = symbols.reduce((n, o) => n + (o.tag === b.tag ? 0 : shared(at(p.room), o)), 0); if (hides && !b.must) continue;
        if (p.cost + hides < least) { least = p.cost + hides; best = p; }
      }
      if (!best && b.must) continue; // finds a place below
      b.done = true; if (!best) { b.d.style.opacity = 0; continue; }
      put.push({ x: best.x, y: best.y, w, h }); this.lay(b, best.x, best.y, best.line);
    }
  }
  lay(b, x, y, line) { b.d.style.cssText = `z-index:${Math.max(0, Math.round(y))};transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px);opacity:${b.a.toFixed(3)};--s:${line.toFixed(0)}px;--l:${clamp(b.x - x, 6, b.d.w - 6).toFixed(0)}px`; }
  // where a machine lies on screen in 3D
  body(tag) {
    const { min, max } = this.st.b.els[this.st.b.ids[tag]].box ?? {}; if (!min) return { x: 0, y: 0, w: 0, h: 0 };
    const p = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => this.st.project([i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z])), x = Math.min(...p.map((q) => q.x)), y = Math.min(...p.map((q) => q.y));
    return { x, y, w: Math.max(...p.map((q) => q.x)) - x, h: Math.max(...p.map((q) => q.y)) - y };
  }
  // everything on the drawing that a label could hide
  symbols(boxes, valves = false) { const { pl, ids } = this.st.b, named = new Set(boxes.filter((b) => b.a).map((b) => b.tag)); return [...pl.eq, ...pl.valves.filter((v) => v.tag && (valves || named.has(v.tag)))].filter((e) => !e.hidden && this.st.x[ids[e.tag]]?.vis > 0.5).map((e) => ({ tag: e.tag, named: named.has(e.tag), ...this.symbol(e) })); }
  // where a machine's symbol lies on screen while the drawing is flat
  symbol(e) {
    const [w, h] = TYPES[e.type]?.size2(e.o) ?? [42, 42], p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const [x, z] = toGround([e.p2[0] + (i * w) / 2, e.p2[1] + (j * h) / 2]); return this.st.project([x, 0, z]); }), x = Math.min(...p.map((q) => q.x)), y = Math.min(...p.map((q) => q.y));
    return { x, y, w: Math.max(...p.map((q) => q.x)) - x, h: Math.max(...p.map((q) => q.y)) - y };
  }
}
const shared = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export class Marks {
  constructor(svg, stage, pl) { this.st = stage; this.svg = svg; this.items = []; const NS = 'http://www.w3.org/2000/svg'; svg.replaceChildren(); const mk = (n, a, p = svg) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); p.append(e); return e; };
    this.beam = mk('path', { stroke: '#2f5bff', 'stroke-width': 2, fill: 'none' }); this.glow = mk('path', { fill: 'url(#bg)' }); const df = mk('defs', {}); const g = mk('linearGradient', { id: 'bg', x1: 0, x2: 1, y1: 0, y2: 0 }, df); mk('stop', { offset: 0, 'stop-color': '#2f5bff', 'stop-opacity': 0 }, g); mk('stop', { offset: 1, 'stop-color': '#2f5bff', 'stop-opacity': 0.2 }, g);
    for (const e of pl.eq) { if (e.hidden || e.fix) continue; const T = TYPES[e.type], [w, h] = T.size2(e.o); this.items.push({ p: e.p2, w: w / 2 + 11, h: h / 2 + (e.type === 'tower' ? 26 : 11), t: 0, low: e.type === 'hx', g: mk('path', { fill: 'none', stroke: '#2f5bff', 'stroke-width': 2 }), l: mk('text', { fill: '#0838d8', 'font-family': 'B612', 'font-size': 13, 'font-weight': 700, stroke: '#fff', 'stroke-width': 5, 'paint-order': 'stroke', 'text-anchor': ['pump', 'chiller'].includes(e.type) ? 'end' : 'start' }), side: ['pump', 'chiller'].includes(e.type) }); this.items.at(-1).l.textContent = e.type === 'pump' ? 'Pump' : T.label; }
    for (const v of pl.valves) if (!v.fix) this.items.push({ p: v.p2, w: 21, h: 21, g: mk('path', { fill: 'none', stroke: '#2f5bff', 'stroke-width': 1.5 }) }); }
  update(scan, a) { this.svg.style.visibility = a > 0.01 ? 'visible' : 'hidden'; if (a <= 0.01) return; const st = this.st, P = (X, Y) => { const [x, z] = toGround([X, Y]); return st.project([x, 0.05, z]); }; const X = scan * 1600; const on = scan > 0 && scan < 1.03; this.beam.style.display = this.glow.style.display = on ? '' : 'none';
    if (on) { const t = P(X, -20), b = P(X, 920), t2 = P(X - 150, -20), b2 = P(X - 150, 920); this.beam.setAttribute('d', `M${t.x} ${t.y}L${b.x} ${b.y}`); this.glow.setAttribute('d', `M${t2.x} ${t2.y}L${t.x} ${t.y}L${b.x} ${b.y}L${b2.x} ${b2.y}Z`); }
    const small = st.w < 900; for (const i of this.items) { const k = clamp((X - i.p[0] - i.w * 0.5) / 60); const o = k * a; i.g.style.opacity = o; if (i.l) i.l.style.opacity = small ? 0 : o; if (o <= 0) continue; const e = 1 + (1 - k) * 0.35, m = P(i.p[0] - i.w * e, i.p[1] - i.h * e), n = P(i.p[0] + i.w * e, i.p[1] + i.h * e), c = Math.min(12, (n.x - m.x) * 0.3); i.g.setAttribute('d', `M${m.x} ${m.y + c}V${m.y}H${m.x + c}M${n.x - c} ${m.y}H${n.x}V${m.y + c}M${n.x} ${n.y - c}V${n.y}H${n.x - c}M${m.x + c} ${n.y}H${m.x}V${n.y - c}`); if (i.l) { i.l.setAttribute('x', i.side ? m.x - 7 : m.x); i.l.setAttribute('y', i.side ? m.y + 10 : i.low ? n.y + 16 : m.y - 7); } } }
}
