// Reads the shapes and texts of an SVG file. Only what a plain drawing needs:
// basic shapes, paths, groups, transforms, simple styles, text, <use> and markers.
// Nothing in the file is run or loaded, it is only read as text.
// -> { box: [x, y, w, h], shapes, texts, arrows }, see plan.js
import { FileError } from './error.js';

const MOST = 40_000; // elements, so that a file cannot blow itself up with <use>
const ENTITY = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, d, h, n) => { const c = d ? Number(d) : h ? parseInt(h, 16) : 0; return n ? ENTITY[n] ?? all : c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; });

// --- 1. XML -----------------------------------------------------------------------
export function parseXml(text) {
  const root = { name: '', at: {}, kids: [] }, stack = [root], re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^[>]*\[[\s\S]*?\]\s*>|[^>]*>)|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:"[^"]*"|'[^']*'|[^"'>])*?)(\/?)>|([^<]+)/gi;
  let m, n = 0, end = 0;
  while ((m = re.exec(text))) {
    if (m.index !== end) break; // something that is not XML
    end = re.lastIndex;
    const top = stack.at(-1);
    if (m[1] !== undefined) top.kids.push(m[1]);
    else if (m[2]) { if (top.name !== m[2].replace(/^.*:/, '') || stack.length < 2) throw new FileError('This SVG file is damaged or not complete.'); stack.pop(); }
    else if (m[3]) {
      if (++n > MOST * 3) throw new FileError('This SVG file is too large.');
      const at = {}; for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) at[a[1] === 'xlink:href' ? 'href' : a[1]] = decode(a[2] ?? a[3]);
      const node = { name: m[3].replace(/^.*:/, ''), at, kids: [] }; top.kids.push(node); if (!m[5]) stack.push(node);
      if (stack.length > 200) throw new FileError('This SVG file is nested too deeply.');
    } else if (m[6] && m[6].trim()) top.kids.push(decode(m[6])); else if (m[6] && ['text', 'tspan'].includes(top.name)) top.kids.push(' ');
  }
  if (end !== text.length || stack.length > 1) throw new FileError('This SVG file is damaged or not complete.');
  return root.kids.find((k) => k.name === 'svg');
}

// --- 2. Transforms, styles, paths ----------------------------------------------------
const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const to = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const scaleOf = (m) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 0;
const nums = (s) => (String(s ?? '').match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number);
const UNIT = { mm: 96 / 25.4, cm: 96 / 2.54, in: 96, pt: 96 / 72, pc: 16, px: 1, '': 1 };
const length = (s, none = 0) => { const m = /^\s*([-+\d.e]+)\s*(mm|cm|in|pt|pc|px|)\s*$/i.exec(s ?? ''); return m && Number.isFinite(Number(m[1])) ? Number(m[1]) * UNIT[m[2].toLowerCase()] : none; };
function transform(s) {
  let m = [1, 0, 0, 1, 0, 0];
  for (const [, f, args] of (s || '').matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const a = nums(args), r = ((a[0] || 0) * Math.PI) / 180, c = Math.cos(r), n = Math.sin(r);
    const t = { matrix: a.length === 6 ? a : null, translate: [1, 0, 0, 1, a[0] || 0, a[1] || 0], scale: [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0], rotate: a.length > 2 ? mul(mul([1, 0, 0, 1, a[1], a[2]], [c, n, -n, c, 0, 0]), [1, 0, 0, 1, -a[1], -a[2]]) : [c, n, -n, c, 0, 0], skewX: [1, 0, Math.tan(r), 1, 0, 0], skewY: [1, Math.tan(r), 0, 1, 0, 0] }[f];
    if (t) m = mul(m, t);
  }
  return m;
}
const INHERIT = ['stroke', 'fill', 'stroke-width', 'stroke-dasharray', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'marker-end', 'marker-start', 'marker-mid', 'visibility', 'color'];
const declarations = (s) => Object.fromEntries((s || '').split(';').map((d) => d.split(/:(.*)/s).slice(0, 2).map((x) => x.trim().replace(/\s*!important$/, ''))).filter((d) => d.length === 2 && d[0]));
function sheets(root) { // "tag", ".class", "#id" and lists of them, anything more special is left out
  const rules = [], walk = (n) => { for (const k of n.kids) if (typeof k === 'object') { if (k.name === 'style') for (const [, sel, body] of k.kids.filter((x) => typeof x === 'string').join('').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) for (const s of sel.split(',')) if (/^\s*[.#]?[\w-]+\s*$/.test(s)) rules.push([s.trim(), declarations(body)]); walk(k); } };
  walk(root); return rules.sort((a, b) => '.#'.indexOf(a[0][0]) - '.#'.indexOf(b[0][0]));
}
// Dark enough to be a line or a filled arrow? 'vivid': bright but clearly a colour, like
// yellow for gas. 'light': paper, grids, pale areas. null: not painted at all.
export function paint(s, now) {
  if (!s || s === 'none' || s === 'transparent') return null;
  if (s === 'currentColor') return paint(now && now !== 'currentColor' ? now : '#000');
  if (s.startsWith('light-dark(')) s = s.slice(11).split(/,(?![^(]*\))/)[0].trim();
  const h = /^#([\da-f]{3,8})$/i.exec(s)?.[1], v = h ? (h.length < 6 ? [...h.slice(0, 3)].map((c) => parseInt(c + c, 16)) : [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))) : /^rgb/.test(s) ? nums(s).map((x, i) => (s.includes('%') ? x * 2.55 : x)) : null;
  if (/^rgba/.test(s) && v[3] === 0) return null;
  if (!v) return /white|light(gr[ae]y|yellow|cyan)|ivory|beige|snow|pale|url/i.test(s) ? 'light' : /light|yellow|gold|lime$|aqua|cyan/i.test(s) ? 'vivid' : 'dark';
  return 0.3 * v[0] + 0.59 * v[1] + 0.11 * v[2] <= 175 ? 'dark' : Math.max(...v.slice(0, 3)) - Math.min(...v.slice(0, 3)) > 75 ? 'vivid' : 'light';
}
const curve = (f, n) => Array.from({ length: n }, (_, i) => f((i + 1) / n));
export const bezier = (a, b, c, d, n = 10) => curve((t) => [0, 1].map((k) => (1 - t) ** 3 * a[k] + 3 * (1 - t) ** 2 * t * b[k] + 3 * (1 - t) * t * t * c[k] + t ** 3 * d[k]), n);
function arc([x0, y0], rx, ry, turn, large, sweep, [x1, y1]) {
  rx = Math.abs(rx); ry = Math.abs(ry); if (!rx || !ry || (x0 === x1 && y0 === y1)) return [[x1, y1]];
  const p = (turn * Math.PI) / 180, c = Math.cos(p), s = Math.sin(p), dx = (x0 - x1) / 2, dy = (y0 - y1) / 2, u = c * dx + s * dy, v = -s * dx + c * dy, L = (u / rx) ** 2 + (v / ry) ** 2;
  if (L > 1) { rx *= Math.sqrt(L); ry *= Math.sqrt(L); }
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * v * v - ry * ry * u * u) / (rx * rx * v * v + ry * ry * u * u))), a = (k * rx * v) / ry, b = (-k * ry * u) / rx;
  const cx = c * a - s * b + (x0 + x1) / 2, cy = s * a + c * b + (y0 + y1) / 2, t0 = Math.atan2((v - b) / ry, (u - a) / rx); let d = Math.atan2((-v - b) / ry, (-u - a) / rx) - t0;
  if (sweep && d < 0) d += 2 * Math.PI; if (!sweep && d > 0) d -= 2 * Math.PI;
  return curve((t) => { const w = t0 + d * t; return [cx + rx * Math.cos(w) * c - ry * Math.sin(w) * s, cy + rx * Math.cos(w) * s + ry * Math.sin(w) * c]; }, Math.max(4, Math.ceil(Math.abs(d) * 5)));
}
function subpaths(d) {
  const out = []; let cur = null, p = [0, 0], start = p, last = null, ctrl = p;
  const open = () => { if (!cur) out.push((cur = { pts: [p], closed: false, curved: false })); return cur; };
  for (const [, cmd, rest] of (d || '').matchAll(/([MLHVCSQTAZ])([^MLHVCSQTAZ]*)/gi)) {
    const C = cmd.toUpperCase(), rel = cmd !== C;
    if (C === 'Z') { if (cur) { cur.closed = true; p = start; cur = null; } last = C; continue; }
    // the two flags of an arc may be written without a space: "a5 5 0 0110 10"
    const a = C === 'A' ? [...rest.matchAll(/([-+\d.e]+)[\s,]+([-+\d.e]+)[\s,]+([-+\d.e]+)[\s,]+([01])[\s,]*([01])[\s,]*([-+]?[\d.]+(?:e[-+]?\d+)?)[\s,]*([-+]?[\d.]+(?:e[-+]?\d+)?)/gi)].flatMap((m) => m.slice(1).map(Number)) : nums(rest), size = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 }[C];
    for (let i = 0; i + size <= a.length; i += size) {
      const q = a.slice(i, i + size), P = (k) => (rel ? [p[0] + q[k], p[1] + q[k + 1]] : [q[k], q[k + 1]]);
      if (C === 'M' && !i) { p = start = P(0); cur = null; last = C; open(); continue; }
      const s = open(), mirror = (kinds) => (kinds.includes(last) ? [2 * p[0] - ctrl[0], 2 * p[1] - ctrl[1]] : p);
      if (C === 'M' || C === 'L') s.pts.push((p = P(0)));
      else if (C === 'H') s.pts.push((p = [rel ? p[0] + q[0] : q[0], p[1]]));
      else if (C === 'V') s.pts.push((p = [p[0], rel ? p[1] + q[0] : q[0]]));
      else {
        s.curved = true;
        if (C === 'A') { const e = P(5); s.pts.push(...arc(p, q[0], q[1], q[2], q[3], q[4], e)); p = e; }
        else if (C === 'C' || C === 'S') { const b = C === 'C' ? P(0) : mirror('CS'), c = C === 'C' ? P(2) : P(0), e = C === 'C' ? P(4) : P(2); s.pts.push(...bezier(p, b, c, e)); ctrl = c; p = e; }
        else { const b = C === 'Q' ? P(0) : mirror('QT'), e = C === 'Q' ? P(2) : P(0), k = (x) => [0, 1].map((n) => x[n] + ((b[n] - x[n]) * 2) / 3); s.pts.push(...bezier(p, k(p), k(e), e)); ctrl = b; p = e; }
      }
      last = C; if (s.pts.length > 5000) throw new FileError('This SVG file is too detailed.');
    }
    last = C;
  }
  return out.filter((s) => s.pts.length > 1 && s.pts.flat().every(Number.isFinite));
}
const ellipse = (cx, cy, rx, ry) => ({ closed: true, curved: true, pts: Array.from({ length: 32 }, (_, i) => [cx + rx * Math.cos((i * Math.PI) / 16), cy + ry * Math.sin((i * Math.PI) / 16)]) });
function shapesOf(n) {
  const a = n.at, v = (k, d) => length(a[k], d);
  if (n.name === 'path') return subpaths(a.d);
  if (n.name === 'line') return [{ pts: [[v('x1'), v('y1')], [v('x2'), v('y2')]] }];
  if (n.name === 'polyline' || n.name === 'polygon') { const q = nums(a.points), pts = []; for (let i = 0; i + 1 < q.length; i += 2) pts.push([q[i], q[i + 1]]); return pts.length > 1 ? [{ pts, closed: n.name === 'polygon' }] : []; }
  if (n.name === 'circle') return v('r') > 0 ? [ellipse(v('cx'), v('cy'), v('r'), v('r'))] : [];
  if (n.name === 'ellipse') return v('rx') > 0 && v('ry') > 0 ? [ellipse(v('cx'), v('cy'), v('rx'), v('ry'))] : [];
  if (n.name === 'rect') {
    const x = v('x'), y = v('y'), w = v('width'), h = v('height'); if (!(w > 0 && h > 0)) return [];
    const rx = Math.min(w / 2, v('rx', v('ry'))), ry = Math.min(h / 2, v('ry', v('rx')));
    return rx > 0 && ry > 0 ? subpaths(`M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`) : [{ closed: true, pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] }];
  }
  return [];
}

// --- 3. The whole file ---------------------------------------------------------------
const NONE = ['defs', 'symbol', 'marker', 'clipPath', 'mask', 'pattern', 'title', 'desc', 'metadata', 'style', 'script', 'linearGradient', 'radialGradient', 'filter', 'image', 'namedview'];
export function readSvg(text) {
  const root = parseXml(text); if (!root) throw new FileError('This file is not an SVG drawing.');
  const rules = sheets(root), byId = new Map(), shapes = [], texts = [], arrows = []; let count = 0, pictures = 0;
  const index = (n) => { for (const k of n.kids) if (typeof k === 'object') { if (k.at.id) byId.set(k.at.id, k); index(k); } }; index(root);
  const view = nums(root.at.viewBox), w = length(root.at.width), h = length(root.at.height), box = view.length === 4 && view[2] > 0 && view[3] > 0 ? view : w > 0 && h > 0 ? [0, 0, w, h] : null;

  const styleOf = (n, up) => {
    const own = {}, cls = (n.at.class || '').split(/\s+/); for (const k of [...INHERIT, 'display', 'opacity', 'stroke-opacity', 'fill-opacity']) if (n.at[k] !== undefined) own[k] = n.at[k];
    for (const [s, d] of rules) if (s === n.name || (s[0] === '.' && cls.includes(s.slice(1))) || s === `#${n.at.id}`) { Object.assign(own, d); if (d.marker) for (const k of ['start', 'mid', 'end']) own[`marker-${k}`] = d.marker; }
    Object.assign(own, declarations(n.at.style)); if (own.font && !own['font-size']) own['font-size'] = /([\d.]+(?:px|pt|mm)?)/.exec(own.font)?.[1];
    const s = Object.fromEntries(INHERIT.map((k) => [k, own[k] && own[k] !== 'inherit' ? own[k] : up[k]]));
    if (own['font-size']) s['font-size'] = /%|em/.test(own['font-size']) ? `${length(up['font-size'], 16) * (parseFloat(own['font-size']) / (own['font-size'].includes('%') ? 100 : 1))}` : `${length(own['font-size'], 16)}`;
    s.hidden = up.hidden || own.display === 'none' || Number(own.opacity ?? 1) < 0.05; s.noStroke = Number(own['stroke-opacity'] ?? 1) < 0.05; s.noFill = Number(own['fill-opacity'] ?? 1) < 0.05;
    return s;
  };
  const walk = (n, m, up, depth) => {
    if (typeof n === 'string' || NONE.includes(n.name)) { if (n.name === 'image') pictures++; return; }
    if (++count > MOST || depth > 60) throw new FileError('This SVG file is too large.');
    const s = styleOf(n, up); if (s.hidden) return;
    m = mul(m, transform(n.at.transform));
    if (n.name === 'use') {
      const ref = byId.get((n.at.href || '').replace(/^#/, '')); if (!ref) return;
      m = mul(m, [1, 0, 0, 1, length(n.at.x), length(n.at.y)]); if (ref.name !== 'symbol') return walk(ref, m, s, depth + 5);
      const v = nums(ref.at.viewBox), uw = length(n.at.width), uh = length(n.at.height); if (v.length === 4 && uw > 0 && uh > 0) { const k = Math.min(uw / v[2], uh / v[3]); m = mul(m, [k, 0, 0, k, (uw - v[2] * k) / 2 - v[0] * k, (uh - v[3] * k) / 2 - v[1] * k]); }
      const inner = styleOf(ref, s); for (const k of ref.kids) walk(k, m, inner, depth + 5); return;
    }
    if (n.name === 'svg' && depth) { const v = nums(n.at.viewBox), W = length(n.at.width), H = length(n.at.height), k = v.length === 4 && W > 0 && H > 0 ? Math.min(W / v[2], H / v[3]) : 1; m = mul(m, [k, 0, 0, k, length(n.at.x) - (k !== 1 || v.length === 4 ? (v[0] || 0) * k : 0), length(n.at.y) - (k !== 1 || v.length === 4 ? (v[1] || 0) * k : 0)]); }
    if (n.name === 'text') { if (s.visibility !== 'hidden') writeText(n, m, s); return; }
    if (n.name === 'foreignObject') { writeHtml(n, m); return; }
    if (n.name === 'switch') { const kid = n.kids.find((k) => k.name === 'foreignObject' && words(k)) ?? n.kids.find((k) => typeof k === 'object'); if (kid) walk(kid, m, s, depth + 1); return; }
    if (s.visibility !== 'hidden') for (const q of shapesOf(n)) {
      const pts = q.pts.map((p) => to(m, p)), stroke = s.noStroke ? null : paint(s.stroke, s.color), fill = s.noFill ? null : paint(s.fill ?? '#000', s.color); // black is what an SVG shape without a fill gets
      const dash = stroke && !/^\s*(none|0)?\s*$/.test(s['stroke-dasharray'] ?? '');
      shapes.push({ pts, closed: !!q.closed, curved: !!q.curved, stroke, fill, ink: String(stroke ? s.stroke : s.fill ?? ''), w: length(s['stroke-width'], 1) * scaleOf(m), dash });
      const tip = (ref, a, b) => { const id = /url\(["']?#([^"')]+)/.exec(ref ?? '')?.[1], mark = id && byId.get(id); if (stroke && id && !/dot|circle|oval|square/i.test(id) && !(mark && mark.kids.every((k) => ['circle', 'ellipse', 'rect'].includes(k.name) || typeof k === 'string'))) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L) arrows.push({ tip: b, dir: [(b[0] - a[0]) / L, (b[1] - a[1]) / L], size: 0 }); } };
      if (!q.closed) { tip(s['marker-end'], pts.at(-2), pts.at(-1)); tip(s['marker-start'], pts[1], pts[0]); }
    }
    for (const k of n.kids) walk(k, m, s, depth + 1);
  };
  const words = (n) => (typeof n === 'string' ? n : n.kids.map((k) => words(k) + (['div', 'br', 'p'].includes(k.name) ? '\n' : '')).join(''));
  const put = (m, s, x, y, size, anchor, base, bold) => { // x, y: where the text is anchored
    const str = s.replace(/\s+/g, ' ').trim(); if (!str) return; const wide = str.length * size * 0.56, k = scaleOf(m), mid = x + (anchor === 'middle' ? 0 : anchor === 'end' ? -wide / 2 : wide / 2), [cx, cy] = to(m, [mid, y + (/middle|central/.test(base) ? 0 : /hanging|before/.test(base) ? size * 0.45 : -size * 0.35)]);
    texts.push({ s: str, x: cx, y: cy, size: size * k, w: wide * k, turned: Math.abs(m[1]) > Math.abs(m[0]), bold: bold === 'bold' || Number(bold) >= 600 });
  };
  function writeText(n, m, s) { // every tspan with a place of its own is a text of its own
    let x = nums(n.at.x)[0] ?? 0, y = nums(n.at.y)[0] ?? 0, run = '', style = s, runX = x, runY = y;
    const flush = () => { put(m, run, runX, runY, length(style['font-size'], 16), style['text-anchor'], style['dominant-baseline'], style['font-weight']); run = ''; };
    const go = (node, st) => { for (const k of node.kids) { if (typeof k === 'string') { if (!run) { runX = x; runY = y; style = st; } run += k; } else if (k.name === 'tspan' || k.name === 'textPath' || k.name === 'a') { const inner = styleOf(k, st), dy = /em/.test(k.at.dy ?? '') ? parseFloat(k.at.dy) * length(inner['font-size'], 16) : length(k.at.dy), own = k.at.x !== undefined || k.at.y !== undefined || Math.abs(dy) > 1; if (inner.hidden) continue; if (own) { flush(); x = nums(k.at.x)[0] ?? x; y = (nums(k.at.y)[0] ?? y) + dy; } go(k, inner); } } };
    go(n, s); flush();
  }
  function writeHtml(n, m) { // labels of draw.io: HTML in a box, placed by the style of the outer <div>
    let place = null, size = 12; const look = (k) => { if (typeof k !== 'object') return; const d = declarations(k.at.style); if (!place && (d['padding-top'] || d['margin-left'])) place = d; if (d['font-size']) size = length(d['font-size'], size); k.kids.forEach(look); }; look(n);
    const rows = words(n).split('\n').map((r) => r.trim()).filter(Boolean); if (!rows.length) return;
    const px = (k) => length(place?.[k]), justify = place?.['justify-content'] ?? '', align = place?.['align-items'] ?? '', W = px('width') || length(n.at.width), x0 = length(n.at.x) + px('margin-left'), y0 = length(n.at.y) + px('padding-top');
    const anchor = /flex-start|left/.test(justify) ? 'start' : /flex-end|right/.test(justify) ? 'end' : 'middle', x = anchor === 'start' ? x0 : anchor === 'end' ? x0 + W : x0 + W / 2, step = size * 1.2, top = place ? y0 - (/flex-start/.test(align) ? 0 : /flex-end/.test(align) ? rows.length * step : (rows.length * step) / 2) : y0 + (length(n.at.height) - rows.length * step) / 2;
    rows.forEach((r, i) => put(m, r, x, top + (i + 0.5) * step, size, anchor, 'middle'));
  }
  const start = { stroke: 'none', fill: '#000', 'stroke-width': '1', 'font-size': '16' };
  walk(root, [1, 0, 0, 1, 0, 0], start, 0);
  return { box, shapes, texts, arrows, pictures };
}
