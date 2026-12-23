// Finds a plant in the lines and texts of a drawing. SVG and PDF both end here.
//
// Input: { box?, shapes, texts, arrows? }, in any unit, y pointing down
//   shape { pts, closed, curved, stroke, fill, w, dash }   stroke, fill: 'dark', 'vivid', 'light' or null
//   text  { s, x, y, size, w, turned, bold }               x, y: the centre
//   arrow { tip, dir }                                     arrowheads that are not a shape
// Output: { plant, uncertain, view }. plant is a raw drawing graph for repair(),
// view is the part of the file that was put on the 1600 x 900 sheet.
//
// The idea: closed shapes are machines, valves, arrowheads or instruments, open
// ones are pipes. Everything is measured against T, the usual height of a text.
import { TYPES } from '../../src/scene/types.js';
import { SHEET } from '../../src/plants/index.js';
import { portsOf } from '../edit.js';
import { FileError } from './error.js';
import { TAGS, guessType, wayOf } from './kinds.js';

// Supply and return of one medium. Hot water that leaves where steam goes in is another one.
const MEDIA = [['chilled', /chilled|\bchw\b|kaltwasser|kälte/i], ['cooling', /cooling|coolant|\bcw[sr]?\b|kühl/i], ['steam', /steam|condensate|dampf|kondensat/i], ['glycol', /glycol|glykol/i], ['brine', /brine|\bsole\b/i], ['oil', /hot oil|thermal oil|thermoöl/i], ['flue', /flue|exhaust|abgas|abluft|\bstack|chimney|kamin/i], ['hot', /hot water|heating|heiz|heiß/i]];
const mediumOf = (s) => MEDIA.find(([, re]) => re.test(s))?.[0];
const COMMON = /^(water|wasser|line|clean|pump|pumpe|tank|pipe|users?|building|cooler|heater|kühler|exchanger|open|end|nach|zu[mr]?|vo[mn]|der|die|das|and|und|the|for|side)$/i; // says nothing about which stream it is
const WAY = /(?<!\p{L})(in|out|inlet|outlet|supply|return|vorlauf|rücklauf|ein|aus|eintritt|austritt|zulauf|ablauf|hot|cold|warm|kalt|heiß|to|from|into|[vr]l|\d+)(?!\p{L})/giu;
const wordsOf = (s) => (s.toLowerCase().replace(WAY, ' ').match(/\p{L}{2,}/gu) ?? []);
const sameStream = (a, b) => { // 2: supply and return of one medium, 1: something in common
  if (a.of && a.of === b.of) return 0;
  const [x, y] = [a.said, b.said], m = mediumOf(x), [v, w] = [wordsOf(x), wordsOf(y)], [p, q] = [v, w].map((l) => l.filter((t) => !COMMON.test(t)));
  if (m && m === mediumOf(y)) return /return|rücklauf|condensate|kondensat|\bcwr\b/i.test(y) && !/(?<!\p{L})(to|zu[mr]?|nach)(?!\p{L})/iu.test(y) && !/(?<!\p{L})to(?!\p{L})|return|rücklauf|flash|vapou?r|brüden|condensate|kondensat/iu.test(x) ? 2 : 1;
  return (v.length && v.join() === w.join()) || p.some((t) => q.some((u) => u === t || (Math.min(t.length, u.length) > 3 && (u.includes(t) || t.includes(u))))) ? 1 : 0;
};
const JACKET = /cool|chill|steam|glycol|brine|jacket|condensate|heating|hot water|kühl|dampf|sole|kondensat|heiz|heiß|mantel/i;
const PLAIN = 'Redline can read simple plans with up to about 15 machines so far. You can build this plant in the editor.';
const unclear = (why) => new FileError(`${why} ${PLAIN}`, { draw: true });
const MOST_SHAPES = 6000, MOST_MACHINES = 40, LONGEST = 6000; // milliseconds

// --- 1. Small geometry -------------------------------------------------------------
// Drawings with thousands of strokes would block the page. Every search ends in one of these functions, so they watch the time.
let calls = 0, end = Infinity;
const tick = () => { if (!(++calls & 4095) && Date.now() > end) throw unclear('This plan has too many details.'); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const segs = (p) => tick() ?? p.slice(1).map((b, i) => [p[i], b]);
const ring = (q) => (q.closed && dist(q.pts[0], q.pts.at(-1)) > 1e-6 ? [...q.pts, q.pts[0]] : q.pts);
const boxOf = (pts) => tick() ?? pts.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
const join = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const grow = (b, d) => [b[0] - d, b[1] - d, b[2] + d, b[3] + d];
const has = (b, [x, y]) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
const holds = (a, b) => tick() ?? (b[0] >= a[0] && b[1] >= a[1] && b[2] <= a[2] && b[3] <= a[3]);
const centre = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const gapOf = (a, b) => tick() ?? Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
const longest = (b) => Math.max(b[2] - b[0], b[3] - b[1]);
const onSeg = ([a, b], p) => { const L = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, t = L ? Math.min(1, Math.max(0, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / L)) : 0, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; return { p: q, d: dist(p, q) }; };
const onPath = (path, p) => segs(path).map((s) => onSeg(s, p)).reduce((a, b) => (b.d < a.d ? b : a), { d: Infinity });
const crossing = ([a, b], [c, d]) => { const D = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]); if (Math.abs(D) < 1e-9) return null; const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / D, u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / D; return t >= 0 && t <= 1 && u >= -1e-6 && u <= 1 + 1e-6 ? t : null; };
const inside = (poly, [x, y]) => { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [c, d] = poly[j]; if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) r = !r; } return r; };
const area = (p) => Math.abs(p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y; }, 0)) / 2;
const corners = (pts) => { // the points where a closed shape really turns
  const p = pts.filter((q, i) => dist(q, pts[(i + 1) % pts.length]) > 0.05), n = p.length;
  return n < 3 ? p : p.filter((q, i) => { const a = p[(i + n - 1) % n], b = p[(i + 1) % n], c = (q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0]); return Math.abs(c) > 0.02 * dist(a, q) * dist(q, b); });
};
const unit = (a, b) => { const L = dist(a, b) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
const median = (l) => l.slice().sort((a, b) => a - b)[Math.floor(l.length / 2)];

// --- 2. Texts -----------------------------------------------------------------------
const AREA = '(?:\\d{1,3}[-.])?', TAG = /^(?:\d{1,3}[-.])?[A-Z]{1,5}[-–_ ]?\d{1,5}(?:[-–/. ]?(?:[A-H]|\d{1,2}))?$/, INSTRUMENT = /^(?:PD|TD|FF|[AFLPQTSZHW])[ICRTASVEGHLY]{1,3}$/;
const ONE = `${AREA}[A-Z]{1,5}[-–_]?\\d{1,5}(?:[-/]?[A-H])?`, NAMED = [new RegExp(`^(${ONE})(?:\\s*[-–:,]\\s*|\\s+)(\\p{L}.*)$`, 'u'), new RegExp(`^(\\p{L}.*?)(?:\\s*[-–:,(]\\s*|\\s+)(${ONE})\\)?$`, 'u')];
const FORMULA = /^(?:N?H[2-4]|[NO]2|H2O|H2S|CO2|[NS]O[23]|CH4|C\dH\d+|CL2|HNO3|H\dSO4|H\dPO4)$/i; // "NH3 receiver" has no tag
const SIZE = /\bDN\s*(\d{1,4})\b/i, INCH = /(?:^|[\s\-(])(\d{1,2}(?:[ -]\d\/\d)?|\d\/\d)\s*(?:"|″|''|in(?:ch)?\b)/i;
const letters = (s) => (s.match(/\p{L}/gu) || []).length;
const norm = (s) => s.replace(/[–_]/g, '-').replace(/^((?:\d{1,3}[-.])?[A-Z]{1,5}) (\d)/, '$1-$2').replace(/ ([A-H])$/, '$1');
const STEPS = [6, 8, 10, 15, 20, 25, 32, 40, 50, 65, 80, 100, 125, 150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000, 1200];
function sizeIn(s) {
  const d = SIZE.exec(s); if (d) return { dn: Number(d[1]), rest: s.replace(SIZE, ' ') };
  const i = INCH.exec(s); if (!i) return null;
  const inch = i[1].split(/[ -]/).reduce((v, p) => v + (p.includes('/') ? Number(p.split('/')[0]) / Number(p.split('/')[1]) : Number(p)), 0), steps = STEPS;
  const mm = inch * 25.4; return mm > 0 ? { dn: steps.reduce((a, b) => (Math.abs(b - mm) < Math.abs(a - mm) ? b : a)), rest: s.replace(INCH, ' ') } : null;
}
// "P-101 Feed pump" is a tag and a name, "W-701 DN 100" a line number and a size.
function sort(texts) {
  const out = [], coded = (s) => { const m = /^(\d{2,4})-([A-Z]{1,4}-?\d{2,5}(?:-[A-Z0-9]{1,5})?)$/.exec(s.trim()); return m && STEPS.includes(Number(m[1])) ? { dn: Number(m[1]), id: m[2], kind: /[A-Z]+/.exec(m[2])[0] } : null; };
  // 65-PP-108 can be a line of DN 65 or machine PP-108 in area 65. Several sizes with the same letters are lines.
  const plain = texts.map((t) => /^([A-Z]{1,4})-?\d{1,5}[A-H]?(?=\s|$)/.exec(t.s.trim())?.[1]).filter((k) => k in TAGS); // tags of machines without an area in front
  const codes = texts.map((t) => coded(t.s)).filter(Boolean), isLine = (c) => c && new Set(codes.filter((o) => o.kind === c.kind).map((o) => o.dn)).size > 1 && codes.filter((o) => o.kind === c.kind).length > 2 && (!(c.kind in TAGS) || (c.kind.length > 1 || plain.includes(c.kind) || (c.kind === 'W' && plain.length > 1 && codes.length > 3)) && codes.some((o) => o.kind === c.kind && (c.kind.length > 1 ? [15, 25, 32, 65, 80, 125, 150] : [65, 80, 125, 150]).includes(o.dn)));
  for (const t of texts) {
    const s = t.s.trim(), size = sizeIn(s); if (!s) continue;
    const code = coded(s); if (isLine(code) || (code && code.kind.length > 1 && !(code.kind in TAGS) && !INSTRUMENT.test(code.kind) && codes.some(isLine))) { out.push({ ...t, kind: 'size', dn: code.dn, id: norm(code.id) }); continue; }
    if (size) { const id = size.rest.split(/[\s,;/|()]+/).map((x) => x.replace(/^-+|-+$/g, '')).find((x) => /\d/.test(x) && /[A-Z]/.test(x)); out.push({ ...t, kind: 'size', dn: size.dn, id: id && norm(id) }); continue; }
    if (/^\d{1,3}-[A-Z]{1,3}-?\d{4,}/.test(s)) { out.push({ ...t, kind: 'text' }); continue; } // 80-P-1003 is the number of a line
    if (TAG.test(s) && !FORMULA.test(s)) { out.push({ ...t, kind: 'tag', s: norm(s) }); continue; }
    const m = NAMED[0].exec(s) ?? NAMED[1].exec(s);
    if (m && !FORMULA.test(m[1]) && !FORMULA.test(m[2])) { const tag = TAG.test(m[1]) ? 1 : 2; if (tag === 2 && /^(from|to|von|vom|aus|nach|zu[mr]?)\s|\s(from|to|von|vom|aus|nach|zu[mr]?)$/i.test(m[1])) { out.push({ ...t, kind: 'text' }); continue; } /* "Crude oil from D-201" is a way in or out, not the machine */ out.push({ ...t, kind: 'tag', s: norm(m[tag]), name: m[3 - tag].trim() }); continue; }
    out.push({ ...t, kind: 'text' });
  }
  return out;
}
const textBox = (t) => { const [w, h] = t.turned ? [t.size, t.w] : [t.w, t.size]; return [t.x - w / 2, t.y - h / 2, t.x + w / 2, t.y + h / 2]; };

// --- 3. Everything on one sheet --------------------------------------------------------
function onSheet({ box, shapes, texts, arrows = [] }) {
  if (shapes.length > MOST_SHAPES) throw unclear('This plan has too many details.');
  const seen = shapes.filter((q) => q.stroke || q.fill === 'dark' || q.fill === 'vivid');
  if (!seen.length) throw unclear('No lines were found in this file.');
  let all = boxOf(seen.flatMap((q) => q.pts)); for (const t of texts) all = join(all, textBox(t));
  if (box) { const page = [box[0], box[1], box[0] + box[2], box[1] + box[3]]; all = [Math.max(all[0], page[0]), Math.max(all[1], page[1]), Math.min(all[2], page[2]), Math.min(all[3], page[3])]; } // what lies beside the page is not seen
  const w = all[2] - all[0], h = all[3] - all[1]; if (!(w > 0 || h > 0)) throw unclear('No lines were found in this file.');
  const k = Math.min((SHEET.w - 60) / w, (SHEET.h - 60) / h), dx = (SHEET.w - w * k) / 2 - all[0] * k, dy = (SHEET.h - h * k) / 2 - all[1] * k, at = ([x, y]) => [x * k + dx, y * k + dy];
  return {
    view: [-dx / k, -dy / k, SHEET.w / k, SHEET.h / k],
    shapes: shapes.map((q) => ({ ...q, pts: q.pts.map(at), w: q.w * k })).filter((q) => { const b = boxOf(q.pts); return longest(b) > 0.4 && b[2] > -5 && b[3] > -5 && b[0] < SHEET.w + 5 && b[1] < SHEET.h + 5; }),
    texts: texts.map((t) => { const [x, y] = at([t.x, t.y]); return { ...t, x, y, size: t.size * k, w: t.w * k }; }),
    arrows: arrows.map((a) => ({ ...a, tip: at(a.tip) })),
  };
}

// The frame, the title block and boxes around whole areas are no machines.
function withoutFrame(shapes, texts, T) {
  const title = { texts: new Set() }, gone = new Set(), level = (q) => segs(ring(q)).every(([a, b]) => Math.abs(a[0] - b[0]) < 0.6 || Math.abs(a[1] - b[1]) < 0.6);
  const all = boxOf(shapes.flatMap((q) => q.pts)), W = all[2] - all[0], H = all[3] - all[1], boxes = new Map(shapes.map((q) => [q, boxOf(q.pts)])), straight = shapes.filter((q) => !q.curved && level(q));
  const frames = straight.filter((q) => { const b = boxes.get(q); return q.closed && b[2] - b[0] > 0.8 * W && b[3] - b[1] > 0.8 * H; });
  // a frame can also be four lines along the edge
  const edge = (q) => { const b = boxes.get(q), thin = 0.012 * SHEET.w; return (b[2] - b[0] > 0.8 * W && b[3] - b[1] < 1 && (b[1] < all[1] + thin || b[3] > all[3] - thin)) || (b[3] - b[1] > 0.8 * H && b[2] - b[0] < 1 && (b[0] < all[0] + thin || b[2] > all[2] - thin)); };
  const rim = straight.filter((q) => !q.closed && edge(q)); if (rim.length >= 4) frames.push(...rim);
  if (frames.length) {
    for (const q of frames) gone.add(q);
    const rects = frames.filter((q) => q.closed).map((q) => boxes.get(q)), inner = rects.length ? rects.reduce((a, b) => (longest(b) < longest(a) ? b : a)) : grow(all, -0.012 * SHEET.w);
    const lines = frames.flatMap((q) => segs(ring(q))), touches = (q, list) => segs(ring(q)).some((s) => list.some((o) => s.some((p) => onSeg(o, p).d < 1.2) || o.some((p) => onSeg(s, p).d < 1.2)));
    for (const q of shapes) if (!gone.has(q) && !holds(grow(inner, -0.5), boxes.get(q)) && !has(grow(inner, -0.5), centre(boxes.get(q)))) gone.add(q); // ruler marks outside
    // whatever hangs on the frame belongs to the title block
    let border = lines; for (let more = true; more;) { const next = straight.filter((q) => !gone.has(q) && touches(q, border)); more = next.length > 0; for (const q of next) gone.add(q); border = next.flatMap((q) => segs(ring(q))); }
    const block = shapes.filter((q) => gone.has(q) && !frames.includes(q)).map((q) => boxes.get(q)).filter((b) => holds(grow(inner, 1.5), b) && longest(b) > 3 * T);
    if (block.length) { const b = block.reduce(join); if ((b[2] - b[0]) * (b[3] - b[1]) < 0.3 * W * H) for (const t of texts) if (has(grow(b, 1), [t.x, t.y])) title.texts.add(t); }
    for (const t of texts) if (!has(inner, [t.x, t.y])) title.texts.add(t), (t.outside = true);
  }
  // A box with several texts that no line leads to: a legend, notes or a title block.
  const tips = shapes.filter((q) => !q.closed && !gone.has(q)).map((q) => ({ q, ends: [q.pts[0], q.pts.at(-1)] }));
  for (const q of straight) if (!gone.has(q) && q.closed && longest(boxes.get(q)) > 5 * T) {
    const b = boxes.get(q), mine = texts.filter((t) => has(b, [t.x, t.y])), [x, y] = centre(b), low = x > all[0] + 0.55 * W && y > all[1] + 0.7 * H;
    if (mine.length < 2 || mine.some((t) => t.kind === 'tag') || texts.some((t) => t.kind === 'tag' && gapOf(textBox(t), b) < 2 * T) || tips.some(({ q: o, ends }) => !holds(grow(b, 1.5), boxes.get(o)) && ends.some((p) => has(grow(b, 0.9 * T), p)))) continue;
    for (const o of shapes) if (holds(grow(b, 1.5), boxes.get(o))) gone.add(o); for (const t of mine) { title.texts.add(t); if (!low) t.outside = true; }
  }
  // A box with many texts and nothing else in the lower corner: a title block without a frame.
  for (const q of straight) if (!gone.has(q) && q.closed) {
    const b = boxes.get(q), [x, y] = centre(b), mine = texts.filter((t) => has(b, [t.x, t.y]));
    if (x > all[0] + 0.55 * W && y > all[1] + 0.65 * H && mine.length > 2 && mine.filter((t) => t.kind === 'tag').length < 2 && !shapes.some((o) => o.curved && o !== q && holds(b, boxes.get(o)))) { for (const o of straight) if (holds(grow(b, 1), boxes.get(o))) gone.add(o); for (const t of mine) title.texts.add(t); }
  }
  // Boxes around several machines: dashed ones, or solid ones with other tagged shapes inside.
  for (const q of shapes) if (!gone.has(q) && q.closed && longest(boxes.get(q)) > 8 * T && (q.dash || texts.filter((t) => t.kind === 'tag' && has(boxes.get(q), [t.x, t.y])).length > 2 && shapes.filter((o) => o !== q && o.closed && longest(boxes.get(o)) > 2.5 * T && holds(boxes.get(q), boxes.get(o))).length > 1)) gone.add(q);
  const real = [...title.texts].filter((t) => !t.outside && t.kind === 'text' && letters(t.s) > 2 && !/^(sheet|page|blatt|seite|scale|date|datum|drawn|gez|rev|title|project|p&id|r&i|pid|name|checked|approved|drawing|no\.?|nr\.?|size)\b/i.test(t.s)), name = real.sort((a, b) => b.size - a.size || a.y - b.y)[0];
  const no = [...title.texts].filter((t) => !t.outside && t !== name).map((t) => /\b[A-Z]{1,4}[- ]?\d[\w-]*\b/.exec(t.s)?.[0]).find(Boolean);
  return { shapes: shapes.filter((q) => !gone.has(q)), texts: texts.filter((t) => !title.texts.has(t)), name: name?.s, drawing: no };
}

// --- 4. Single strokes become whole lines and shapes ---------------------------------------
// Many programs write a rectangle as four lines. Ends that meet are joined, at a
// junction the two that go straight on.
function weld(open, tol, stay = () => false) {
  let parts = open.map((q) => ({ ...q, pts: q.pts.slice() }));
  const ends = parts.flatMap((q) => [{ q, last: false }, { q, last: true }]), P = (e) => e.q.pts.at(e.last ? -1 : 0), next = (e) => (e.last ? e.q.pts.at(-2) : e.q.pts[1]);
  const cells = new Map(), cell = ([x, y]) => [Math.floor(x / tol), Math.floor(y / tol)], nodes = [];
  for (const e of ends) { const [cx, cy] = cell(P(e)); let n = null; for (let i = -1; i < 2 && !n; i++) for (let j = -1; j < 2 && !n; j++) n = (cells.get(`${cx + i},${cy + j}`) || []).find((m) => dist(m.p, P(e)) <= tol) ?? null; if (!n) { n = { p: P(e), ends: [] }; nodes.push(n); const k = `${cx},${cy}`; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(n); } n.ends.push(e); }
  const mate = new Map();
  const boxes = parts.map((q) => grow(boxOf(q.pts), tol)), passes = (n) => parts.some((q, i) => has(boxes[i], n.p) && !n.ends.some((e) => e.q === q) && onPath(q.pts, n.p).d < tol); // two lines that end on a third one both branch off
  for (const n of nodes) {
    const piece = (e) => (e.q.pts.length === 2 && !stay(n.p) ? dist(...e.q.pts) : 0), soft = n.ends.length > 1 && n.ends.flatMap((x, i) => n.ends.slice(i + 1).map((y) => { const [ax, ay] = unit(n.p, next(x)), [bx, by] = unit(n.p, next(y)); return { x, y, v: -(ax * bx + ay * by), k: piece(x) / (piece(y) || Infinity) }; })).filter((c) => c.v > 0.7 && c.v < 0.9998 && c.k > 0.5 && c.k < 2); // the next piece of a circle, whatever else touches it
    const alike = soft && soft.length > 1 ? soft.filter((c) => c.k > 0.97 && c.k < 1.03) : soft; if (alike && alike.length === 1) { mate.set(alike[0].x, alike[0].y); mate.set(alike[0].y, alike[0].x); continue; }
    if (n.ends.length < 2 || stay(n.p) || passes(n)) continue; let free = n.ends.slice(); const straight = (a, b) => { const [ax, ay] = unit(n.p, next(a)), [bx, by] = unit(n.p, next(b)); return -(ax * bx + ay * by); };
    if (free.length > 2) { let best = null; for (const a of free) for (const b of free) if (a !== b && (!best || straight(a, b) > best.v + 1e-6)) best = { a, b, v: straight(a, b) }; free = best && best.v > 0.9 ? [best.a, best.b] : []; } // the others branch off
    if (free.length === 2 && straight(...free) > -0.98) { mate.set(free[0], free[1]); mate.set(free[1], free[0]); }
  }
  const of = (q, last) => ends.find((e) => e.q === q && e.last === last), byPart = new Map(parts.map((q) => [q, {}])); for (const e of ends) byPart.get(e.q)[e.last] = e;
  const used = new Set(), out = [];
  const run = (q, last) => { const trail = []; let e = byPart.get(q)[last]; for (let m; (m = mate.get(e)) && !used.has(m.q);) { used.add(m.q); trail.push(m); e = byPart.get(m.q)[!m.last]; } return trail; };
  for (const q of parts) {
    if (used.has(q)) continue; used.add(q);
    let pts = q.pts.slice(); const bits = [q], add = (trail) => { for (const m of trail) { const p = m.last ? m.q.pts.slice().reverse() : m.q.pts; pts.push(...p.slice(1)); bits.push(m.q); } };
    add(run(q, true)); const back = run(q, false); pts.reverse(); add(back); if (!back.length) pts.reverse();
    const loop = pts.length > 3 && dist(pts[0], pts.at(-1)) <= tol; if (loop) pts.pop();
    out.push({ ...q, pts, closed: loop || q.closed, curved: bits.some((b) => b.curved) || bent(pts, loop || q.closed), w: Math.max(...bits.map((b) => b.w)), dash: bits.some((b) => b.dash) });
  }
  return out;
}

// CAD programs draw circles and round heads as many short straight pieces: at least five in a row that turn the same way by a little.
function bent(pts, closed) {
  const p = closed ? [...pts, ...pts.slice(0, 5)] : pts; let run = 0, before = 0;
  for (let i = 1; i + 1 < p.length; i++) {
    const [ax, ay] = unit(p[i - 1], p[i]), [bx, by] = unit(p[i], p[i + 1]), turn = Math.atan2(ax * by - ay * bx, ax * bx + ay * by), t = Math.abs(turn), ratio = dist(p[i - 1], p[i]) / (dist(p[i], p[i + 1]) || 1);
    const soft = t > 0.02 && t < 0.8 && ratio > 0.3 && ratio < 3.3; run = soft ? (Math.sign(turn) === before ? run + 1 : 1) : 0; before = soft ? Math.sign(turn) : 0; if (run >= 4) return true;
  }
  return false;
}

// CAD programs often draw an open arrowhead as two single strokes. Put them together, before they are taken for branches of the pipe.
function chevrons(open, T) {
  const spots = new Map(), key = (p) => p.map((v) => Math.round(v)).join(), at = (p) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => spots.get(key([p[0] + i, p[1] + j])) || [])).filter((e) => dist(e.p, p) < 0.8);
  for (const q of open) for (const [p, far] of [[q.pts[0], q.pts[1]], [q.pts.at(-1), q.pts.at(-2)]]) { const k = key(p); if (!spots.has(k)) spots.set(k, []); spots.get(k).push({ q, p, far, short: q.pts.length === 2 && !q.curved && dist(p, far) < 1.6 * T }); }
  const gone = new Set(), made = [];
  for (const list of spots.values()) for (const a of list) {
    if (!a.short || gone.has(a.q)) continue; const here = at(a.p).filter((e) => e.q !== a.q && !gone.has(e.q));
    for (const b of here) {
      const L = dist(a.p, a.far); if (!b.short || Math.abs(L - dist(b.p, b.far)) > 0.1 * L) continue;
      const u = unit(a.p, a.far), v = unit(b.p, b.far), cos = u[0] * v[0] + u[1] * v[1]; if (cos < 0.05 || cos > 0.97) continue;
      const mid = unit([0, 0], [u[0] + v[0], u[1] + v[1]]), shaft = here.some((e) => { const w = unit(e.p, e.far); return e !== b && dist(e.p, e.far) > 0.8 * L && w[0] * mid[0] + w[1] * mid[1] > 0.99; }); // the pipe runs between them
      if (!shaft || at(a.far).some((e) => dist(e.far, b.far) < 0.8 && e.q !== a.q)) continue;
      gone.add(a.q); gone.add(b.q); made.push({ ...a.q, pts: [a.far, a.p, b.far] }); break;
    }
  }
  return made.length ? [...open.filter((q) => !gone.has(q)), ...made] : open;
}

// Four single lines that form a rectangle, also if something else touches its corners.
function rectangles(shapes, T) {
  const line = shapes.filter((q) => !q.closed && !q.curved && !q.dash && q.pts.length === 2 && dist(...q.pts) > T), key = (a, b) => `${Math.round(a)} ${Math.round(b)}`, flat = [], tall = new Map();
  for (const q of line) { const [x0, y0, x1, y1] = boxOf(q.pts); if (y1 - y0 < 0.5) flat.push({ q, x0, x1, y: y0 }); else if (x1 - x0 < 0.5) { const k = key(x0, y0); if (!tall.has(k)) tall.set(k, []); tall.get(k).push({ q, x: x0, y0, y1 }); } }
  const from = (x, y) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => tall.get(key(x + i, y + j)) || [])).filter((v) => Math.abs(v.x - x) < 0.7 && Math.abs(v.y0 - y) < 0.7), used = new Set(), out = [];
  for (const a of flat) for (const l of from(a.x0, a.y)) for (const m of from(a.x1, a.y)) {
    if (Math.abs(l.y1 - m.y1) > 0.7) continue; const b = flat.find((f) => f !== a && Math.abs(f.y - l.y1) < 0.7 && Math.abs(f.x0 - a.x0) < 0.7 && Math.abs(f.x1 - a.x1) < 0.7), all = [a, l, m, b].map((x) => x?.q);
    if (!b || all.some((q) => used.has(q))) continue; for (const q of all) used.add(q);
    out.push({ ...a.q, closed: true, w: Math.max(...all.map((q) => q.w)), pts: [[a.x0, a.y], [a.x1, a.y], [a.x1, b.y], [a.x0, b.y]] });
  }
  const slant = line.filter((q) => { const [x0, y0, x1, y1] = boxOf(q.pts); return !used.has(q) && x1 - x0 > 0.5 && y1 - y0 > 0.5; }), at = new Map(), corner = (p) => `${Math.round(p[0] / 1.5)} ${Math.round(p[1] / 1.5)}`; // diamonds
  for (const q of slant) for (const p of q.pts) { if (!at.has(corner(p))) at.set(corner(p), []); at.get(corner(p)).push(q); }
  const next = (q, p) => (at.get(corner(p)) || []).filter((o) => o !== q && !used.has(o)), other = (q, p) => (corner(q.pts[0]) === corner(p) ? q.pts[1] : q.pts[0]);
  for (const a of slant) { if (used.has(a)) continue; const [p, e] = a.pts; found: for (const b of next(a, e)) { const f = other(b, e); for (const c of next(b, f)) { const g = other(c, f); if (c === a) continue; for (const d of next(c, g)) if (![a, b].includes(d) && corner(other(d, g)) === corner(p)) { for (const q of [a, b, c, d]) used.add(q); out.push({ ...a, closed: true, pts: [p, e, f, g] }); break found; } } } }
  return [...shapes.filter((q) => !used.has(q)), ...out];
}

// --- 5. Arrowheads, dots, valves, instruments ----------------------------------------------
function smallParts(closed, texts, T) {
  const arrows = [], dots = [], valves = [], bubbles = [], rest = [], tri = [];
  const facts = closed.map((q) => { const b = boxOf(q.pts), c = q.curved ? [] : corners(q.pts); return { q, b, c, size: longest(b) }; });
  for (const f of facts) {
    const { q, b, c, size } = f, w = b[2] - b[0], h = b[3] - b[1], round = q.curved && Math.abs(w - h) < 0.12 * size && Math.abs(area(q.pts) / (w * h) - Math.PI / 4) < 0.05; f.round = round;
    if (c.length === 4 && size < 5 * T && crossing([c[0], c[1]], [c[2], c[3]]) !== null !== (crossing([c[1], c[2]], [c[3], c[0]]) !== null)) { valves.push({ p: centre(b), b }); continue; } // a bow tie
    if (c.length === 3 && size < 3.5 * T) { tri.push(f); continue; }
    if (c.length === 4 && q.fill === 'dark' && size < 2 * T && area(c) < 0.45 * w * h) { tri.push({ ...f, c: dartOf(c) }); continue; } // an arrowhead with a notch
    if (round && q.fill === 'dark' && size < 1.1 * T) { dots.push(centre(b)); continue; }
    if (round && size > 1.6 * T && size < 7 * T) {
      const mine = texts.filter((t) => has(b, [t.x, t.y])).sort((a, z) => a.y - z.y), all = mine.map((t) => t.s).join(' '), m = /^([A-Z]{2,4})[-\s]*(\d[\w-]*)?$/.exec(all);
      if (m && INSTRUMENT.test(m[1])) { bubbles.push({ letters: m[1], number: m[2] || '', p: centre(b), r: size / 2, b }); for (const t of mine) t.used = true; continue; }
    }
    rest.push(f);
  }
  // Two triangles tip to tip are a valve too. A single filled one is an arrowhead.
  const left = new Set(tri);
  for (const a of tri) for (const b of tri) if (a !== b && left.has(a) && left.has(b) && a.size < 1.6 * b.size && b.size < 1.6 * a.size) {
    const tip = a.c.flatMap((p) => b.c.map((q) => [p, q])).find(([p, q]) => dist(p, q) < 0.7 * T && dist(centre(a.b), centre(b.b)) > 0.45 * a.size && [[a, p], [b, q]].every(([f, x]) => { const o = f.c.filter((y) => y !== x); return Math.abs(dist(o[0], x) - dist(o[1], x)) < 0.25 * f.size; }));
    if (tip) { left.delete(a); left.delete(b); const box = join(a.b, b.b); valves.push({ p: [(tip[0][0] + tip[1][0]) / 2, (tip[0][1] + tip[1][1]) / 2], b: box }); }
  }
  for (const f of [...left]) { const v = valves.find((x) => f.c.some((p) => dist(p, x.p) < 0.5 * T) && gapOf(f.b, x.b) < 1 && f.size < 1.3 * longest(x.b)); if (v) { v.b = join(v.b, f.b); left.delete(f); } } // three ways
  for (const f of left) {
    if (f.q.fill !== 'dark' || f.size > 2.2 * T) { rest.push(f); continue; }
    const tip = f.c.map((p) => { const o = f.c.filter((q) => q !== p); return { p, base: [(o[0][0] + o[1][0]) / 2, (o[0][1] + o[1][1]) / 2], v: Math.abs(dist(o[0], p) - dist(o[1], p)) + (dist(...o) > dist(o[0], p) * 1.45 ? 99 : 0), o }; }).sort((a, b) => a.v - b.v || dist(...a.o) - dist(...b.o))[0]; // equal sides meet at the tip
    arrows.push({ tip: tip.p, base: tip.base, dir: unit(tip.base, tip.p), size: f.size, sure: tip.v < 0.15 * f.size });
  }
  return { arrows, dots, valves, bubbles, rest };
}
const dartOf = (c) => { const i = c.map((p, k) => { const o = c.filter((_, j) => j !== k); return { k, a: area(o) }; }).sort((a, b) => b.a - a.a)[0].k; return c.filter((_, k) => k !== i); }; // without the notch

// The same for open strokes: arrowheads like a V, check valves like an N, butterfly valves between two bars.
function openParts(open, dots, T) {
  const gone = new Set(), arrows = [], valves = [], size = (q) => longest(boxOf(q.pts)), parallel = (a, b) => { const u = unit(...a), v = unit(...b); return Math.abs(u[0] * v[0] + u[1] * v[1]) > 0.985; };
  for (const q of open) {
    if (q.curved || size(q) > 3 * T) continue; const p = q.pts;
    if (p.length === 3 && size(q) < 2.2 * T) { const [a, b, c] = p, u = unit(b, a), v = unit(b, c), cos = u[0] * v[0] + u[1] * v[1], L = dist(a, b); if (Math.abs(L - dist(c, b)) < 0.15 * L && cos > 0.05 && cos < 0.97) { const mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], d = unit(mid, b); if (open.some((o) => o !== q && size(o) > size(q) && onPath(o.pts, mid).d < 0.35 * T)) { gone.add(q); arrows.push({ tip: b, base: null, dir: d, size: size(q) }); } } }
    if (p.length === 4 && parallel([p[0], p[1]], [p[2], p[3]]) && Math.abs(dist(p[0], p[1]) - dist(p[2], p[3])) < 0.15 * dist(p[0], p[1]) && dist(p[1], p[2]) > 1.1 * dist(p[0], p[1])) { const u = unit(p[0], p[1]), v = unit(p[2], p[3]); if (u[0] * v[0] + u[1] * v[1] > 0) { gone.add(q); valves.push({ p: centre(boxOf(p)), b: boxOf(p), name: 'Check valve' }); } }
  }
  const bars = open.filter((q) => !gone.has(q) && q.pts.length === 2 && size(q) > 0.6 * T && size(q) < 2.6 * T);
  for (const a of bars) for (const b of bars) {
    if (a === b || gone.has(a) || gone.has(b) || !parallel(a.pts, b.pts) || Math.abs(dist(...a.pts) - dist(...b.pts)) > 0.1 * dist(...a.pts)) continue;
    const [p, q] = [centre(boxOf(a.pts)), centre(boxOf(b.pts))], g = dist(p, q), u = unit(p, q), v = unit(...a.pts), box = join(boxOf(a.pts), boxOf(b.pts));
    if (g > 0.05 * T && g < 0.6 * T && Math.abs(u[0] * v[0] + u[1] * v[1]) < 0.05 && open.some((o) => o !== a && o !== b && length(o.pts) > dist(...a.pts) && [p, q].some((c) => onPath(o.pts, c).d < 0.35 * T))) { gone.add(a); gone.add(b); continue; } // two flanges in a line
    if (g < 0.6 * T || g > 3 * T || Math.abs(u[0] * v[0] + u[1] * v[1]) > 0.05) continue;
    const mid = open.filter((o) => o !== a && o !== b && holds(grow(box, 1), boxOf(o.pts)) && !parallel([o.pts[0], o.pts.at(-1)], [p, q])), dot = dots.filter((d) => has(box, d)); if (!mid.length) continue;
    for (const o of [a, b, ...mid]) gone.add(o); for (const d of dot) dots.splice(dots.indexOf(d), 1); valves.push({ p: centre(box), b: box, name: 'Valve' });
  }
  return { open: open.filter((q) => !gone.has(q)), arrows, valves };
}

// --- 6. Machines ------------------------------------------------------------------------------
function machines(shapes, T) {
  let groups = shapes.map((f) => ({ parts: [f], b: f.b }));
  const near = (a, b) => a.parts.some((f) => b.parts.some((g) => gapOf(f.b, g.b) < 1.5 && (inside(f.q.pts, g.q.pts[0]) || inside(g.q.pts, f.q.pts[0]) || g.q.pts.some((p) => onPath(ring(f.q), p).d < 1.5) || f.q.pts.some((p) => onPath(ring(g.q), p).d < 1.5) || segs(ring(f.q)).some((s) => segs(ring(g.q)).some((t) => crossing(s, t) !== null)))));
  for (let more = true; more;) { more = false; outer: for (const a of groups) for (const b of groups) if (a !== b && near(a, b)) { groups = groups.filter((g) => g !== b); a.parts.push(...b.parts); a.b = join(a.b, b.b); more = true; break outer; } }
  return groups;
}
const outline = (m) => m.parts.map((f) => ring(f.q));
const covers = (m, p) => has(m.b, p) && outline(m).some((o) => inside(o, p));
const reach = (m, p) => (covers(m, p) ? 0 : Math.min(...outline(m).map((o) => onPath(o, p).d)));

// --- 7. The whole plan ----------------------------------------------------------------------------
export function readPlan(input) {
  end = Date.now() + LONGEST;
  const sheet = onSheet(input), T = Math.min(22, Math.max(7, sheet.texts.length ? median(sheet.texts.map((t) => t.size)) : 12)), uncertain = [], doubt = (where, text) => uncertain.push({ where, text });
  if (!sheet.texts.length) throw unclear('No texts were found in this file. Maybe they were saved as lines.');
  // A coloured line is a line in any colour. A coloured area is an arrowhead or a dot if it is small, otherwise only a background.
  for (const q of sheet.shapes) { if (q.stroke === 'vivid') q.stroke = 'dark'; if (q.fill === 'vivid') q.fill = longest(boxOf(q.pts)) < 2.2 * T ? 'dark' : 'light'; }
  const pale = sheet.shapes.filter((q) => q.stroke === 'light' && q.fill !== 'dark' && !q.closed && dist(q.pts[0], q.pts.at(-1)) > 0.05);
  const texts = sort(sheet.texts), visible = sheet.shapes.filter((q) => q.stroke === 'dark' || q.fill === 'dark' || (q.closed && q.stroke)).map((q) => (q.closed || dist(q.pts[0], q.pts.at(-1)) > 0.05 || q.pts.length < 4 ? q : { ...q, closed: true, pts: q.pts.slice(0, -1) }));
  // Filled strips are thin lines in some programs, large filled areas are background.
  const strokes = visible.flatMap((q) => { const b = boxOf(q.pts), thin = Math.min(b[2] - b[0], b[3] - b[1]); return q.closed && q.fill === 'dark' && !q.stroke && !q.curved && thin < 0.35 * T && longest(b) > 4 * thin ? [{ ...q, closed: false, stroke: 'dark', w: thin, pts: b[2] - b[0] > b[3] - b[1] ? [[b[0], (b[1] + b[3]) / 2], [b[2], (b[1] + b[3]) / 2]] : [[(b[0] + b[2]) / 2, b[1]], [(b[0] + b[2]) / 2, b[3]]] }] : [q]; });
  const { shapes, texts: words, name, drawing } = withoutFrame(rectangles(once(strokes), T), texts, T);
  const solid = shapes.filter((q) => !q.dash).map((q) => (!q.curved && q.pts.length > 5 && bent(q.pts, q.closed) ? { ...q, curved: true } : q)), dashed = shapes.filter((q) => q.dash && !q.closed);
  const loops = weld(chevrons(solid.filter((q) => !q.closed && q.stroke), T), 0.8), closed = [...solid.filter((q) => q.closed), ...loops.filter((q) => q.closed)];
  const small = smallParts(closed, words, T), { open: strokesLeft, arrows: vees, valves: more } = openParts(loops.filter((q) => !q.closed), small.dots, T);
  let open = strokesLeft; const arrows = [...small.arrows, ...vees, ...sheet.arrows], valves = [...small.valves, ...more.filter((v) => !small.valves.some((o) => gapOf(o.b, v.b) < 1))];
  // A check valve drawn as a triangle with a bar at its tip, often with a second bar behind it.
  const open3 = small.rest.filter((f) => f.c.length === 3 && f.size < 3 * T).concat(small.rest.filter((f) => f.c.length === 4 && f.size < 1.5 * T && area(f.c) < 0.45 * (f.b[2] - f.b[0]) * (f.b[3] - f.b[1])).map((f) => Object.assign(f, { c: dartOf(f.c) }))).flatMap((f) => f.c.map((tip) => { const o = f.c.filter((q) => q !== tip), base = [(o[0][0] + o[1][0]) / 2, (o[0][1] + o[1][1]) / 2]; return { f, tip, base, dir: unit(base, tip), size: f.size, even: Math.abs(dist(o[0], tip) - dist(o[1], tip)) }; })).filter((a) => a.even < 0.2 * a.size);
  for (const a of [...arrows, ...open3]) {
    const barAt = (p) => open.find((q) => q.pts.length === 2 && !q.curved && dist(...q.pts) > 0.5 * a.size && dist(...q.pts) < 1.6 * a.size && dist(centre(boxOf(q.pts)), p) < 0.2 * a.size && Math.abs((q.pts[1][0] - q.pts[0][0]) * a.dir[0] + (q.pts[1][1] - q.pts[0][1]) * a.dir[1]) < 0.1 * a.size), bar = barAt(a.tip); if (!bar || (!a.f && !barAt(a.base)) || a.even > 0.1 * a.size) continue; // a filled one alone is an arrow at a flange
    const b = [[a.base, a.tip], bar.pts].map(boxOf).reduce(join); if (words.some((t) => t.kind === 'tag' && /[A-Z]+/.exec(t.s)[0] in TAGS && gapOf(textBox(t), b) < 3 * T && !small.rest.some((f) => f !== a.f && f.size > a.size && gapOf(textBox(t), f.b) < (f.round && f.size < 6 * T ? 8 * T : gapOf(textBox(t), b))))) continue; // a small pump or fan
    if (valves.some((v) => gapOf(v.b, b) < 1)) continue;
    const back = barAt(a.base); open = open.filter((q) => q !== bar && q !== back); if (a.f) small.rest = small.rest.filter((f) => f !== a.f); valves.push({ p: centre(b), b });
  }
  // An arrowhead that is only outlined: slim, small, and the pipe comes in at its base.
  const drawnArrows = arrows.length; // where arrowheads are filled or open, an outlined triangle is rather a reducer
  for (const a of open3) {
    if (!small.rest.includes(a.f) || a.size > 1.8 * T || dist(...a.f.c.filter((q) => q !== a.tip)) > 1.1 * dist(a.f.c.find((q) => q !== a.tip), a.tip)) continue;
    const shaft = open.some((q) => segs(q.pts).some(([p, e]) => { const w = unit(p, e); return Math.abs(w[0] * a.dir[0] + w[1] * a.dir[1]) > 0.99 && onSeg([p, e], a.base).d < 0.25 * T && dist(p, e) > 0.5 * a.size; })); if (!shaft) continue;
    small.rest = small.rest.filter((f) => f !== a.f); arrows.push({ tip: a.tip, base: a.base, dir: a.dir, size: a.size, sure: true, hollow: true });
  }
  const reducers = drawnArrows > arrows.length - drawnArrows;
  // A tank without a lid is a U with both ends free.
  const lonely = (p, me) => !open.some((q) => q !== me && onPath(q.pts, p).d < 0.5 * T) && !closed.some((q) => onPath(ring(q), p).d < 0.5 * T) && !arrows.some((a) => dist(a.tip, p) < 0.5 * T);
  for (const q of open.slice()) {
    const p = upright(q.pts, T), b = boxOf(p); if (p.length !== 4 || q.curved || b[2] - b[0] < 2 * T || b[3] - b[1] < 2 * T) continue;
    if (Math.abs(p[0][1] - p[3][1]) > 0.5 * T || Math.abs(p[1][1] - p[2][1]) > 1 || p[1][1] < p[0][1] + T || Math.abs(p[0][0] - p[1][0]) > 1 || Math.abs(p[2][0] - p[3][0]) > 1 || !lonely(p[0], q) || !lonely(p[3], q)) continue;
    if (!words.some((t) => t.kind === 'tag' && gapOf(textBox(t), b) < 2.5 * T)) continue;
    open = open.filter((o) => o !== q); small.rest.push({ q: { ...q, pts: p, closed: true }, b, c: p, size: longest(b), round: false, lidless: true });
  }

  // A cooling tower is often three strokes on top of a base line. A bypass looks alike, but is never slanted.
  for (const q of open.slice()) {
    const p = q.pts, b = boxOf(p); if (p.length !== 4 || q.curved || Math.min(b[2] - b[0], b[3] - b[1]) < 2 * T || [[p[0], p[1]], [p[2], p[3]]].some(([a, c]) => Math.min(Math.abs(a[0] - c[0]), Math.abs(a[1] - c[1])) < 0.3 * T)) continue;
    if (!open.some((o) => o !== q && [p[0], p[3]].every((e) => onPath(o.pts, e).d < 1.5)) || !words.some((t) => t.kind === 'tag' && has(b, [t.x, t.y]))) continue;
    open = open.filter((o) => o !== q); small.rest.push({ q: { ...q, closed: true }, b, c: p, size: longest(b), round: false });
  }

  // --- machines and what belongs to them ---
  // The tag often stands in a frame of its own beside the symbol. No line leads to such a frame.
  const framed = small.rest.filter((f) => { const b = f.b, [w, h] = [b[2] - b[0], b[3] - b[1]], inside = words.filter((t) => has(b, [t.x, t.y])); return !f.round && f.q.pts.length <= 5 && w > 1.5 * h && h < 6 * T && Math.abs(area(ring(f.q)) - w * h) < 0.02 * w * h && inside.some((t) => t.kind === 'tag') && !open.some((q) => [q.pts[0], q.pts.at(-1)].some((p) => has(grow(b, 1.5 * T), p) && !has(b, p)) && !holds(grow(b, 1), boxOf(q.pts))); });
  const symbols = small.rest.filter((f) => !framed.includes(f) && f.size >= 2 * T && !words.some((t) => t.kind === 'tag' && has(f.b, [t.x, t.y]))), frames = framed.filter((f) => symbols.some((o) => gapOf(o.b, f.b) < 5 * T));
  if (frames.length > 1 && frames.length <= symbols.length) { doubt('Plant', `${frames.slice(0, 8).map((f) => words.find((t) => t.kind === 'tag' && has(f.b, [t.x, t.y])).s).join(', ')}${frames.length > 8 ? ' and more' : ''}: these tags stand in frames beside the symbols. Is each one at the right machine?`); small.rest = small.rest.filter((f) => !frames.includes(f)); open = open.filter((q) => !frames.some((f) => holds(grow(f.b, 1), boxOf(q.pts)))); }
  const chunky = small.rest.filter((f) => f.size >= 2 * T || (f.size >= 1.5 * T && f.round)), bits = small.rest.filter((f) => !chunky.includes(f) && !valves.some((v) => holds(grow(v.b, 1), f.b))), motors = [];
  // What sits on a valve is its drive.
  for (const v of valves) {
    const r = longest(v.b), flat = v.b[2] - v.b[0] > v.b[3] - v.b[1] ? 0 : 1, beside = (b) => Math.abs(centre(b)[flat] - v.p[flat]) <= Math.abs(centre(b)[1 - flat] - v.p[1 - flat]), stem = (b) => open.some((q) => [[q.pts[0], q.pts.at(-1)], [q.pts.at(-1), q.pts[0]]].some(([p, e]) => has(grow(v.b, 1.5), p) && has(grow(b, 1.5), e) && Math.abs(p[flat] - e[flat]) < 0.3 * r)), held = (b) => stem(b) && gapOf(b, v.b) < 2.5 * r && dist(centre(b), v.p) < 4 * r, // on a stem, however long
      sits = (b) => beside(b) && (held(b) || (gapOf(b, v.b) < 1.2 * T && dist(centre(b), v.p) < 2.6 * r)) && dist(centre(b), v.p) > 0.35 * r && longest(b) < 2.2 * r, motor = (b) => words.find((t) => /^M$/.test(t.s) && has(b, [t.x, t.y]));
    const head = [...small.rest].filter((f) => (sits(f.b) || (motor(f.b) && gapOf(f.b, v.b) < 2.5 * T)) && !words.some((t) => t.kind === 'tag' && has(f.b, [t.x, t.y]))), dome = open.filter((q) => q.curved && sits(boxOf(q.pts)));
    for (const f of head) { const t = motor(f.b); if (t) t.used = true; }
    if (head.length || dome.length) v.control = true;
    v.b2 = [...head.map((f) => f.b), ...dome.map((q) => boxOf(q.pts))].reduce(join, v.b); v.head = [...head, ...dome];
    for (const f of head) { for (const l of [chunky, bits]) if (l.includes(f)) l.splice(l.indexOf(f), 1); } open = open.filter((q) => !dome.includes(q));
    const own = open.filter((q) => holds(grow(v.b2, 0.35 * T), boxOf(q.pts)) && longest(boxOf(q.pts)) < 1.6 * r && !along(q, v)); // stem and hand wheel
    const spring = open.filter((q) => q.pts.length > 3 && !q.curved && longest(boxOf(q.pts)) < 2.4 * r && [q.pts[0], q.pts.at(-1)].some((p) => has(grow(v.b, 0.4 * T), p)) && segs(q.pts).filter(([a, b]) => Math.abs(a[0] - b[0]) > 0.5 && Math.abs(a[1] - b[1]) > 0.5).length > 1);
    open = open.filter((q) => !own.includes(q) && !spring.includes(q));
  }
  for (const f of chunky.filter((x) => x.size < 5 * T)) { const t = words.find((w) => /^M$/.test(w.s) && has(f.b, [w.x, w.y])); if (t) { t.used = true; chunky.splice(chunky.indexOf(f), 1); motors.push(f); } } // the motor of an agitator
  function along(q, v) { const wide = v.b[2] - v.b[0] > v.b[3] - v.b[1], b = boxOf(q.pts); return wide ? Math.abs(centre(b)[1] - v.p[1]) < 1.5 && b[3] - b[1] < 1.5 : Math.abs(centre(b)[0] - v.p[0]) < 1.5 && b[2] - b[0] < 1.5; }
  let found = machines(chunky, T);

  // Each machine gets the closest tag that is not clearly a line number.
  const tags = words.filter((t) => t.kind === 'tag' && !t.used), pairs = [], pipeNear = (t) => Math.min(...open.map((q) => onPath(q.pts, [t.x, t.y]).d));
  for (const t of tags) { const b = textBox(t), touching = pipeNear(t); for (const m of found) { const d = has(m.b, [t.x, t.y]) ? 0 : gapOf(b, m.b); if (d < 4.5 * T) pairs.push({ t, m, d: d + (d > 1.2 * T && touching < 1.3 * T ? 2 * T : 0) + (gapOf(b, m.b) ? 0 : longest(m.b) * 0.01) }); } for (const v of valves) { const d = gapOf(b, v.b2); if (d < 3 * T) pairs.push({ t, v, d: d + (/^(pump|compressor)/.test(TAGS[/[A-Z]+/.exec(t.s)[0]] ?? '') && found.some((m) => m.parts.some((f) => f.round) && gapOf(b, m.b) < 4.5 * T) ? 3 : 0.2) * T }); /* P-1 is the pump beside it */ } }
  for (const { t, m, v } of pairs.sort((a, b) => a.d - b.d)) { const o = m || v; if (t.used || o.tag) continue; o.tag = t.s; o.tagAt = t; if (t.name) o.name = t.name; t.used = true; }

  // American plans often list the tags in a row along the edge, each one above or below its machine.
  const rowOf = (t) => tags.filter((o) => Math.abs(o.y - t.y) < 0.5 * T).length > 1, above = (t, m) => t.x > m.b[0] - T && t.x < m.b[2] + T, bareOnes = found.filter((m) => !m.tag), far = tags.filter((t) => !t.used && rowOf(t) && pipeNear(t) > 1.5 * T);
  for (const t of far) {
    const mine = bareOnes.filter((m) => above(t, m)), m = mine[0]; if (mine.length !== 1 || far.filter((o) => above(o, m)).length !== 1) continue;
    m.tag = t.s; m.tagAt = t; if (t.name) m.name = t.name; t.used = true; doubt(m.tag, 'Its tag stands far away from it. Does it belong to this machine?');
  }

  // A tag a little further away, as long as both have nothing closer.
  const spare = () => tags.filter((t) => !t.used), nameless = () => found.filter((m) => !m.tag && longest(m.b) >= 2 * T), nearest = (list, of) => list.map((x) => ({ x, d: of(x) })).sort((a, b) => a.d - b.d)[0];
  for (const t of spare()) { const m = nearest(nameless(), (x) => gapOf(textBox(t), x.b)); if (!m || m.d > 8 * T || nearest(spare(), (x) => gapOf(textBox(x), m.x.b)).x !== t) continue; m.x.tag = t.s; m.x.tagAt = t; if (t.name) m.x.name = t.name; t.used = true; doubt(t.s, 'Its tag stands far away from it. Does it belong to this machine?'); }

  // Parts of one symbol that do not touch: rows of racks, bundles of vessels, a motor on top.
  for (let more = true; more;) {
    more = false;
    outer: for (const a of found) for (const b of found) {
      if (a === b || b.tag || (!a.tag && longest(b.b) > longest(a.b))) continue;
      const g = gapOf(a.b, b.b), [aw, ah, bw, bh] = [a.b[2] - a.b[0], a.b[3] - a.b[1], b.b[2] - b.b[0], b.b[3] - b.b[1]], alike = (Math.abs(aw - bw) < 1.5 && Math.abs(a.b[0] - b.b[0]) < 1.5) || (Math.abs(ah - bh) < 1.5 && Math.abs(a.b[1] - b.b[1]) < 1.5);
      const twin = alike && a.parts.some((f) => Math.abs(f.size - b.parts[0].size) < 1.5), cap = longest(b.b) < 0.4 * longest(a.b);
      const wire = open.some((q) => longest(boxOf(q.pts)) < longest(a.b) && [[q.pts[0], q.pts.at(-1)], [q.pts.at(-1), q.pts[0]]].some(([p, e]) => reach(b, p) < 1.5 && covers(a, e)));
      if (!holds(grow(a.b, 1), b.b) && !(twin && g < 1.7 * T && !open.some((q) => between(q, a, b))) && !(cap && g < 1.2 * T && wire)) continue;
      a.parts.push(...b.parts); a.b = join(a.b, b.b); found = found.filter((m) => m !== b); more = true; break outer;
    }
  }
  function between(q, a, b) { const [p, e] = [q.pts[0], q.pts.at(-1)]; return (reach(a, p) < 1.5 && reach(b, e) < 1.5) || (reach(b, p) < 1.5 && reach(a, e) < 1.5); }
  // Pointed boxes at the end of a line lead to another drawing.
  const flags = found.filter((m) => !m.tag && m.parts.length === 1 && [5, 6, 7].includes(m.parts[0].c.length) && words.some((t) => has(m.b, [t.x, t.y]))); found = found.filter((m) => !flags.includes(m));
  // Without any line, tag or text a shape is decoration.
  found = found.filter((m) => m.tag || words.some((t) => !t.used && t.kind === 'text' && letters(t.s) > 2 && gapOf(textBox(t), m.b) < 1.5 * T) || open.some((q) => [q.pts[0], q.pts.at(-1)].some((p) => reach(m, p) < 0.6 * T)));
  if (!found.length) throw unclear('No machines were found in this plan.');
  const twice = {}; for (const m of found) if (m.tag) { const n = (twice[`#${m.tag}`] = (twice[`#${m.tag}`] || 0) + 1); if (n > 1) { doubt(`${m.tag} (${n})`, `${m.tag} was found twice.`); m.tag += ` (${n})`; } } // before the lines are tied to the names
  if (found.length > MOST_MACHINES) throw unclear(`This plan has ${found.length} symbols, that is too much.`);
  // The shaft of an agitator or a pump leads to the motor.
  open = open.filter((q) => { const [p, e] = [q.pts[0], q.pts.at(-1)]; return !motors.some((f) => [[p, e], [e, p]].some(([a, b]) => (has(f.b, a) || onPath(ring(f.q), a).d < 1.5) && found.some((m) => covers(m, b) || (reach(m, b) < 1.5 && length(q.pts) < 4 * T)))); });
  // Strokes inside a symbol are part of it, also a jacket or a fan close around it.
  const inner = (q, m) => { const b = boxOf(q.pts); if (holds(grow(m.b, 1), b)) { const [p, e] = [q.pts[0], q.pts.at(-1)]; return covers(m, p) || covers(m, e) || onPathBoth(m, p, e) || holds(grow(m.b, 0.5), b); } return longest(b) < 1.25 * longest(m.b) && holds(grow(m.b, 1.7 * T), b) && !words.some((t) => t.kind === 'size' && onPath(q.pts, [t.x, t.y]).d < 1.5 * T) && [q.pts[0], q.pts.at(-1)].every((p) => !others(q, p)) && segs(q.pts).some((s) => outline(m).some((o) => segs(o).some((t) => crossing(s, t) !== null)) || reach(m, s[0]) < 1.5 || reach(m, s[1]) < 1.5); };
  function onPathBoth(m, p, e) { return reach(m, p) < 1.5 && reach(m, e) < 1.5; }
  function others(q, p) { return open.some((o) => o !== q && onPath(o.pts, p).d < 1.5) || valves.some((v) => has(grow(v.b, 2), p)) || arrows.some((a) => dist(a.tip, p) < 2 || (a.base && dist(a.base, p) < 2)) || found.some((m) => reach(m, p) < 1.5 && !holds(grow(m.b, 1.7 * T), boxOf(q.pts))); }
  for (const m of found) { m.lines = open.filter((q) => inner(q, m)); open = open.filter((q) => !m.lines.includes(q)); }
  for (const m of found) for (const q of open.concat(m.lines)) { // a jacket around a vessel, or a nozzle: lines may end there
    if (q.pts.length < 3 || !m.lines.includes(q) && !(has(boxOf(q.pts), centre(m.b)) && longest(boxOf(q.pts)) < 1.5 * longest(m.b)) || ![q.pts[0], q.pts.at(-1)].every((p) => reach(m, p) < (m.lines.includes(q) ? 2 : 1.6 * T))) continue;
    if (m.lines.includes(q) && holds(m.b, boxOf(q.pts))) continue;
    const b = boxOf(q.pts); m.parts.push({ q: { ...q, closed: true }, b, c: [], size: longest(b), extra: true }); m.b = join(m.b, b); open = open.filter((x) => x !== q);
  }
  for (const m of found) { // several strokes that hold together, like the fan on a cooling tower
    const close = (q) => longest(boxOf(q.pts)) < longest(m.b) && holds(grow(m.b, 2.2 * T), boxOf(q.pts)), tip = (q) => [q.pts[0], q.pts.at(-1)], meet = (a, b) => tip(a).some((p) => onPath(b.pts, p).d < 1.5) || tip(b).some((p) => onPath(a.pts, p).d < 1.5);
    for (const q of open.filter((x) => close(x) && tip(x).some((p) => reach(m, p) < 1.5))) {
      const set = new Set([q]); for (const a of set) for (const b of open) if (!set.has(b) && meet(a, b)) set.add(b);
      if (set.size > 1 && [...set].every((x) => close(x) && !tip(x).some((p) => valves.some((v) => has(grow(v.b, 2), p)) || arrows.some((a) => dist(a.tip, p) < 2 || (a.base && dist(a.base, p) < 2)) || found.some((o) => o !== m && reach(o, p) < 1.5)))) open = open.filter((x) => !set.has(x));
    }
  }

  // --- pipes ---
  const signals = []; // thin lines from an instrument to a pipe are no pipes
  open = open.filter((q) => { const hit = small.bubbles.find((b) => [q.pts[0], q.pts.at(-1)].some((p) => dist(p, b.p) < b.r + 0.4 * T)); if (hit) signals.push(q); return !hit; });
  // Dashed or pale lines from one machine to another may be pipes. Leaving them out would be a silent mistake.
  const joins = (p) => found.some((m) => reach(m, p) < 0.9 * T), leads = (p) => arrows.some((a) => dist(a.tip, p) < 0.5 * T) || words.some((t) => !t.used && t.kind === 'text' && letters(t.s) > 2 && gapOf(textBox(t), [...p, ...p]) < 1.5 * T), hangs = (p) => joins(p) || leads(p) || open.some((q) => onPath(q.pts, p).d < 0.35 * T), atHead = (p) => small.bubbles.some((b) => dist(p, b.p) < b.r + 0.8 * T) || valves.some((v) => v.control && has(grow(v.b2, 0.5 * T), p));
  const faint = weld([...dashed, ...pale.map((q) => ({ ...q, pale: true }))], 0.8, joins).filter((q) => { const e = [q.pts[0], q.pts.at(-1)]; return !q.closed && length(q.pts) > 2 * T && e.some(joins) && e.every(hangs) && !e.some(atHead) && !found.some((m) => e.every((p) => reach(m, p) < 0.9 * T)); });
  open.push(...faint);
  let pipes = pipesOf(open, { found, valves, arrows, bits, flags, dots: small.dots, T });
  if (!pipes.length) throw unclear('No lines between the machines were found in this plan.');
  pipes = meeting(pipes, found, arrows, T);
  let ends = pipes.map((q) => [q.pts[0], q.pts.at(-1)].map((p, k) => {
    const m = found.map((x) => ({ x, d: has(x.b, p) ? Math.min(reach(x, p), 0.8 * T) : reach(x, p) })).sort((a, b) => a.d - b.d)[0], on = pipes.filter((o) => o !== q).map((o) => ({ o, ...onPath(o.pts, p) })).sort((a, b) => a.d - b.d)[0], flag = flags.find((f) => reach(f, p) < 0.8 * T);
    if (on && on.d < 0.35 * T && on.d < m.d && !(on.o.done?.has(q))) { (q.done ??= new Set()).add(on.o); return { on: on.o, p: on.p }; }
    if (m && m.d < 0.9 * T) return { m: m.x, p };
    const n = q.pts.at(k ? -2 : 1), u = unit(n, p), ahead = [p[0] + u[0] * 2.2 * T, p[1] + u[1] * 2.2 * T], target = !flag && arrows.some((a) => dist(a.tip, p) < 0.5 * T && a.dir[0] * u[0] + a.dir[1] * u[1] > 0.9) && found.find((x) => outline(x).some((o) => segs(o).some((s) => crossing([p, ahead], s) !== null)));
    if (target) return { m: target, p }; // the arrow stops shortly before it
    return { p, flag, k };
  }));

  // The bar of a flange right at a machine is no line.
  const bar = pipes.filter((q, i) => ends[i][0].m && ends[i][0].m === ends[i][1].m && length(q.pts) < 3 * T && q.pts.length === 2 && !ends.flat().some((e) => e.on === q)); ends = ends.filter((_, i) => !bar.includes(pipes[i])); pipes = pipes.filter((q) => !bar.includes(q));
  // Strokes that touch nothing are part of a legend or of a symbol that is not known here.
  const loose = pipes.filter((q, i) => ends[i].every((e) => !e.m && !e.on) && !ends.flat().some((e) => e.on === q)); if (loose.length) { ends = ends.filter((_, i) => !loose.includes(pipes[i])); pipes = pipes.filter((q) => !loose.includes(q)); }
  if (loose.some((q) => length(q.pts) > 3 * T)) doubt('Plant', `${loose.length} ${loose.length === 1 ? 'line touches nothing and was' : 'lines touch nothing and were'} left out.`);
  for (const [i, q] of pipes.entries()) { // a stroke across the end of a line, both its ends are free: the line ends there
    const on = ends.flat().filter((e) => e.on === q); if (on.length !== 1 || ends[i].some((e) => e.m || e.on) || length(q.pts) > 10 * T || arrows.some((a) => onPath(q.pts, a.tip).d < 0.5 * T)) continue;
    delete on[0].on; q.dropped = true;
  }
  ends = ends.filter((_, i) => !pipes[i].dropped); pipes = pipes.filter((q) => !q.dropped);
  if (!pipes.length) throw unclear('No lines between the machines were found in this plan.');

  // --- texts at pipes, names, open ends ---
  const labels = words.filter((t) => !t.used && (t.kind === 'size' || t.kind === 'tag')), near = [];
  for (const t of labels) pipes.forEach((q, i) => { for (const [a, b] of segs(q.pts)) { const s = onSeg([a, b], [t.x, t.y]), upright = Math.abs(a[0] - b[0]) < Math.abs(a[1] - b[1]), d = s.d - (upright === !!t.turned ? 0 : t.w / 2) ; if (s.d < 2.6 * T + (upright !== !!t.turned ? t.w / 2 : 0)) near.push({ t, i, d: Math.max(0, d) + (upright === !!t.turned ? 0 : 0.5 * T) }); } });
  for (const { t, i } of near.sort((a, b) => a.d - b.d)) { const q = pipes[i]; if (t.used || (t.kind === 'size' && q.dn) || ((t.kind === 'tag' || t.id) && q.id && t.kind !== 'size')) continue; if (t.kind === 'size') { q.dn = t.dn; const rival = near.find((x) => x.t === t && x.i !== i && !pipes[x.i].dn); if (rival && rival.d - near.find((x) => x.t === t && x.i === i).d < 0.6 * T) q.shaky = t.dn; if (t.id && !q.id) q.id = t.id; } else { q.id = t.s; q.named = true; } t.used = true; }
  const free = ends.flat().filter((e) => !e.on && !e.m), plain = words.filter((t) => !t.used && t.kind === 'text' && letters(t.s) > 2 && t.s.length < 45), claims = [];
  for (const t of plain) { const b = textBox(t); const away = /^(to|from|zu[mr]?|vo[mn]|nach|ins?)\s/i.test(t.s), piped = pipes.some((q) => onPath(q.pts, [t.x, t.y]).d < 1.1 * T); for (const m of found) { if (away) break; const d = (piped && !has(m.b, [t.x, t.y]) ? T : 0) + Math.min(gapOf(b, m.b), m.tagAt ? gapOf(b, textBox(m.tagAt)) + 0.3 * T : Infinity); if (d < 2.6 * T) claims.push({ t, m, d }); } for (const e of free) { const d = e.flag ? (has(e.flag.b, [t.x, t.y]) ? 0 : Infinity) : gapOf(b, [...e.p, ...e.p]); if (d < 3.5 * T) claims.push({ t, e, d }); } for (const v of valves) { const d = Math.min(gapOf(b, v.b2), v.tagAt ? gapOf(b, textBox(v.tagAt)) + 0.3 * T : Infinity); if (d < 1.6 * T) claims.push({ t, v, d: d + 0.3 * T }); } }
  for (const { t, m, e, v } of claims.sort((a, b) => a.d - b.d)) { if (t.used) continue; const o = m || e || v; if (o.words && (!o.words.some((w) => Math.abs(w.y - t.y) < 2 * T && Math.abs(w.x - t.x) < 4 * T))) continue; (o.words ??= []).push(t); t.used = true; const more = words.find((w) => !w.used && w.kind === 'text' && letters(w.s) > 2 && w.y > t.y && w.y - t.y < 1.7 * t.size && Math.abs(w.size - t.size) < 0.5 && (Math.abs(w.x - t.x) < 0.3 * T || Math.abs(w.x - w.w / 2 - t.x + t.w / 2) < 0.3 * T)); if (more && m) { o.words.push(more); more.used = true; } }
  for (const o of [...found, ...free, ...valves]) if (o.words && (!o.name || (valves.includes(o) && !o.tagAt?.name))) o.name = o.words.sort((a, b) => a.y - b.y || a.x - b.x).map((t) => t.s).join(' ').slice(0, 60);

  // --- types ---
  const flow = pipes.map((q) => arrowOn(q, pipes, reducers ? arrows.filter((a) => !a.hollow) : arrows, T)); // 1: as drawn, -1: against it, 0: nothing found
  const doubtful = pipes.filter((q, i) => { const mine = flow[i] ? arrows.filter((a) => onPath(q.pts, a.tip).d < 0.5 * T) : []; return mine.length && mine.every((a) => a.hollow && Math.min(dist(a.tip, q.pts[0]), dist(a.tip, q.pts.at(-1))) > T); });
  const wide = Math.max(...pipes.map((q) => q.w)), thin = Math.min(...pipes.map((q) => q.w)), twoWidths = wide > 1.35 * thin && pipes.some((q) => q.w > 1.35 * thin);
  const usedTags = new Set(found.map((m) => m.tag).filter(Boolean));
  found.forEach((m, i) => {
    const at = ends.flatMap((e, k) => e.flatMap((x, j) => (x.m === m ? [{ p: x.p, pipe: k, side: j }] : [])));
    const { type, note } = guessType(m, { lines: at.length, ins: at.filter((a) => flow[a.pipe] && (flow[a.pipe] > 0) === (a.side === 1)).length }); m.type = type; m.at = at;
    const pair = !m.tag && /^(.*\S)\s*[-–]?\s*([A-D])$/.exec(m.name ?? ''), mate = pair && found.slice(0, i).find((o) => o.made && o.made === pair[1]); // "Feed pump A" and "Feed pump B" belong together
    if (mate && !usedTags.has(mate.tag.slice(0, -1) + pair[2])) { m.tag = mate.tag.slice(0, -1) + pair[2]; usedTags.add(m.tag); doubt(m.tag, 'No tag was found. This one is made up.'); }
    if (!m.tag) { let n = i + 1; while (usedTags.has(`M-${n}`)) n++; m.tag = `M-${n}${pair ? pair[2] : ''}`; if (pair) m.made = pair[1]; usedTags.add(m.tag); doubt(m.tag, 'No tag was found. This one is made up.'); }
    if (note) doubt(m.tag, note);
  });

  // --- flow direction: arrows first, then what the machines say ---
  const guessed = flow.map((f) => !f);
  const role = (i, j) => (flow[i] ? ((flow[i] > 0) === (j === 0) ? 'out' : 'in') : null), set = (i, j, way) => { flow[i] = (way === 'out') === (j === 0) ? 1 : -1; };
  for (let more = true; more;) {
    more = false;
    for (const m of found) { // one way in, so the other one is the way out
      const known = m.at.map((a) => role(a.pipe, a.side)), left = m.at.filter((a, k) => !known[k]);
      if (left.length === 1 && m.at.length > 1 && !TYPES[m.type].vessel && new Set(known.filter(Boolean)).size === 1 && m.at.length === 2) { set(left[0].pipe, left[0].side, known.find(Boolean) === 'in' ? 'out' : 'in'); more = true; }
    }
    if (!more) for (const [i, e] of ends.entries()) if (!flow[i]) for (const j of [0, 1]) if (e[j].on && !flow[i]) { // three ways meet: two flow in, so one flows out
      const k = pipes.indexOf(e[j].on), other = ends[k].map((x, s) => ({ x, s })).filter(({ x }) => x.m); if (!flow[k]) continue;
      const mates = other.filter(({ x, s }) => x.m && ends[i][1 - j].m && x.m.type === ends[i][1 - j].m.type && x.m !== ends[i][1 - j].m); // beside a twin it flows as it does there
      if (mates.length) { set(i, 1 - j, role(k, mates[0].s)); more = true; }
    }
    if (!more) for (const [i, e] of ends.entries()) if (!flow[i]) { const hint = e.map((x, j) => (x.m ? { j, ...wayOf(x.m, x.p) } : null)).filter((h) => h?.way).sort((a, b) => b.sure - a.sure)[0]; if (hint) { set(i, hint.j, hint.way); more = true; break; } }
  }
  for (const [i, e] of ends.entries()) if (!flow[i]) flow[i] = e[0].p[0] <= e[1].p[0] ? 1 : -1; // from left to right

  // --- write it down ---
  const ids = pipes.map((q) => q.id), first = (s) => /^(?:\d+[-.])?([A-Z]+)/.exec(s)?.[1]; let count = 0; const taken = new Set([...ids.filter(Boolean), ...usedTags]);
  pipes.forEach((q, i) => { if (ids[i] && ids.indexOf(ids[i]) === i && !usedTags.has(ids[i])) return; const was = ids[i]; do count++; while (taken.has(`L-${count}`)); ids[i] = `L-${count}`; taken.add(ids[i]); if (was) doubt(ids[i], `${was} was found more than once.`); });
  pipes.forEach((q, i) => { if (faint.some((f) => f.pts.some((p) => onPath(q.pts, p).d < 1) && onPath(q.pts, middle(f.pts)).d < 1)) doubt(ids[i], 'It is drawn dashed or very pale. Is it really a pipe?'); });
  pipes.forEach((q, i) => { const k = q.named && ids[i] === q.id && first(q.id); if (k && Object.hasOwn(TAGS, k) && ids.filter((x) => first(x) === k).length < 2) doubt(ids[i], 'This looks like the tag of a machine and not of a line. Is a machine missing here?'); });
  for (const t of labels) if (t.kind === 'size' && !t.used) { const at = near.find((x) => x.t === t), q = at && pipes[at.i]; if (q ? q.dn !== t.dn : letters(t.s) < 12) doubt(q ? ids[at.i] : 'Plant', q ? `DN ${t.dn} is written here too. Which size is right?` : `DN ${t.dn} is written on the drawing, but it is not clear which line it belongs to.`); }
  pipes.forEach((q, i) => { if (q.shaky) doubt(ids[i], `DN ${q.shaky} stands between two lines. Does it belong to this one?`); });
  const sized = pipes.some((q) => q.dn);
  for (const m of found) if (m.type === 'reactor') { // is there a second circuit around it?
    m.jacket = m.parts.some((f) => f.extra) || m.at.some((a) => { const e = ends[a.pipe][1 - a.side]; return JACKET.test(e.name ?? '') || ['tower', 'chiller'].includes(e.m?.type); });
    if (!m.jacket && ['in', 'out'].every((w) => m.at.filter((a) => role(a.pipe, a.side) === w).length > 1)) doubt(m.tag, 'Do all of these lines lead into the vessel, or do two of them belong to a jacket?');
  }
  const ways = new Map(found.map((m) => [m, portsFor(m, m.at.map((a) => ({ ...a, way: role(a.pipe, a.side), away: ends[a.pipe][1 - a.side].m || ends[a.pipe][1 - a.side].on ? '' : ends[a.pipe][1 - a.side].name ?? '', of: ends[a.pipe][1 - a.side].m, said: ends[a.pipe][1 - a.side].m?.name ?? ends[a.pipe][1 - a.side].name ?? '' })), (text) => doubt(m.tag, text))]));
  // Two outlets of one tank that lead through twins to the same place: the twins stand side by side.
  const past = (m) => m.at.filter((a) => role(a.pipe, a.side) === 'out').map((a) => { const seen = new Set(); let i = a.pipe; for (let on; (on = ends[i][1 - (i === a.pipe ? a.side : 0)].on ?? null) && !seen.has(i);) { seen.add(i); i = pipes.indexOf(on); } const e = ends[i].find((x) => x.m && x.m !== m && x.m.type !== m.type); return e?.m ?? null; });
  for (const m of found) if (TYPES[m.type].vessel) {
    const outs = m.at.map((a, k) => ({ k, to: role(a.pipe, a.side) === 'out' ? ends[a.pipe][1 - a.side].m : null })).filter((x) => x.to && x.to.at.length === 2);
    outs.forEach((x, i) => { const y = outs.slice(0, i).find((o) => o.to !== x.to && o.to.type === x.to.type && past(x.to)[0] && past(o.to)[0] === past(x.to)[0]); if (y) ways.get(m)[x.k] = ways.get(m)[y.k]; });
  }
  const psv = valves.filter((v) => /^(PSV|PRV|SRV|SV|RV|PZV)-?\d/.test(v.tag ?? '')), vents = new Set();
  const seated = valves.map((v) => { const s = pipes.map((q, i) => ({ i, ...onPath(q.pts, v.p) })).sort((a, b) => a.d - b.d)[0]; return s && s.d < 1.2 * T ? { v, i: s.i, p: s.p } : null; }).filter(Boolean);
  for (const s of seated) if (psv.includes(s.v)) { const m = ends[s.i].find((e) => e.m && TYPES[e.m.type].vessel)?.m; if (m && ends[s.i].some((e) => !e.m && !e.on)) { m.relief = true; vents.add(s.i); } } // a way out for emergencies, not for the product
  for (const v of psv) if (!seated.some((s) => s.v === v)) { const m = found.filter((x) => TYPES[x.type].vessel).map((x) => ({ x, d: gapOf(x.b, v.b) })).sort((a, b) => a.d - b.d)[0]; if (m?.d < 2.5 * T) m.x.relief = true; }
  const endOf = (i, j) => { const e = ends[i][j]; if (e.m) { const k = e.m.at.findIndex((a) => a.pipe === i && a.side === j); return { tag: e.m.tag, ...ways.get(e.m)[k] }; } if (e.on) return { line: ids[pipes.indexOf(e.on)] }; return { label: e.name || 'Open end' }; };
  const bare = pipes.filter((q, i) => !q.dn && !vents.has(i)).length, many = sized && bare > 3; if (many) doubt('Plant', `${bare} lines have no pipe size. DN 80 is assumed for them.`);
  const lines = pipes.flatMap((q, i) => {
    if (vents.has(i)) return []; const [a, b] = flow[i] > 0 ? [0, 1] : [1, 0], path = flow[i] > 0 ? q.pts : q.pts.slice().reverse();
    if (guessed[i]) doubt(ids[i], 'No arrow was found. The flow direction is a guess.'); else if (doubtful.includes(q)) doubt(ids[i], 'Only a small triangle shows the flow direction here. Is it an arrow?'); if (sized && !q.dn && !many) doubt(ids[i], 'No pipe size was found. DN 80 is assumed.');
    for (const j of [0, 1]) if (!ends[i][j].m && !ends[i][j].on && !ends[i][j].name && !ends[i][j].flag) doubt(ids[i], `Its ${j === a ? 'start' : 'end'} is open.`);
    return [{ id: ids[i], ...(q.dn || !sized ? { dn: q.dn } : { dn: 80 }), ...(twoWidths ? { main: q.w > 1.35 * thin } : {}), from: endOf(i, a), to: endOf(i, b), path }];
  });
  const equipment = found.map((m) => ({ tag: m.tag, type: m.type, name: m.name || TYPES[m.type].label, x: centre(m.b)[0], y: centre(m.b)[1], ...(TYPES[m.type].vessel ? { reliefValve: !!m.relief } : {}), ...(m.type === 'tank' ? { options: { w2: m.b[2] - m.b[0], h2: m.b[3] - m.b[1] } } : {}) }));

  const instruments = small.bubbles.map((b) => { const s = [...signals, ...dashed].map((q) => [q.pts[0], q.pts.at(-1)]).flatMap(([p, e]) => [[p, e], [e, p]]).find(([p]) => dist(p, b.p) < b.r + 0.8 * T); return { ...b, to: s?.[1] ?? pipes.map((q) => onPath(q.pts, b.p)).sort((x, y) => x.d - y.d)[0].p }; });
  let auto = 0; const valveTags = new Set([...taken, ...valves.map((v) => v.tag).filter(Boolean)]);
  const valveList = seated.filter((s) => !vents.has(s.i)).map(({ v, i, p }) => {
    let tag = v.tag;
    if (!tag && v.control) { // the number stands on the instrument beside it: FIC 101 drives FV-101
      const by = instruments.map((n) => ({ n, d: Math.min(dist(n.to, v.p), dist(n.to, centre(v.b2))) })).sort((a, b) => a.d - b.d)[0], made = by && by.d < 3.5 * T && by.n.number ? `${by.n.letters[0]}V-${by.n.number}` : null;
      if (made && !valveTags.has(made)) tag = made; else { do auto++; while (valveTags.has(`CV-${auto}`)); tag = `CV-${auto}`; doubt(tag, 'This control valve has no tag. This one is made up.'); }
    }
    if (tag) valveTags.add(tag);
    if (tag && !v.control && /^(?:\d{1,3}[-.])?[FLTPQX]C?V-?\d/.test(tag)) doubt(tag, 'Its tag says control valve, but no drive was found on it. Is it a hand valve?');
    return { line: ids[i], x: p[0], y: p[1], kind: v.control ? 'control' : 'hand', ...(tag ? { tag, name: (v.words ? v.name : null) || v.name || (v.control ? 'Control valve' : 'Valve') } : {}) };
  });
  for (const v of valves) if (!seated.some((s) => s.v === v) && !psv.includes(v) && v.tag) doubt('Plant', `${v.tag} does not sit on a line and was left out.`);
  const left = words.filter((t) => t.kind === 'tag' && !t.used && !INSTRUMENT.test(/[A-Z]+/.exec(t.s)[0])).map((t) => t.s); // a symbol that was not understood, or a tag that stands too far away
  if (left.length) doubt('Plant', `${left.slice(0, 6).join(', ')}${left.length > 6 ? ` and ${left.length - 6} more` : ''}: ${left.length === 1 ? 'this tag stands' : 'these tags stand'} on the drawing, but it is not clear where ${left.length === 1 ? 'it belongs' : 'they belong'}. Is something missing?`);
  const lone = found.filter((m) => !m.at.length); if (lone.length > found.length / 2) throw unclear('Most machines in this plan are not connected to a line.');

  return {
    plant: { drawn: true, name, drawing, equipment, lines, valves: valveList, instruments: instruments.map((n) => ({ letters: n.letters, number: n.number, x: n.p[0], y: n.p[1], tx: n.to[0], ty: n.to[1] })) },
    uncertain, view: sheet.view,
  };
}

function once(shapes) { // the same line drawn twice, for example as an area and as its border
  const seen = new Set();
  return shapes.filter((q) => { const b = boxOf(q.pts).map((v) => Math.round(v)), k = `${q.closed} ${b} ${q.pts.length} ${q.fill === 'dark'} ${Math.round(q.pts[0][0])} ${Math.round(q.pts[0][1])}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

// --- 8. Pipes -----------------------------------------------------------------------------------
function pipesOf(open, { found, valves, arrows, bits, flags, dots, T }) {
  const tol = 0.25 * T, solid = [...found, ...flags];
  let list = open.map((q) => ({ ...q, pts: q.pts.slice() }));
  // Arrowheads, valves and small fittings interrupt a line. Close the gap.
  const pull = (p, far) => {
    const a = arrows.find((x) => x.base && (dist(x.base, p) < 0.35 * T || (onSeg([x.base, x.tip], p).d < 0.2 * T && dist(x.tip, p) > 0.3))); if (a && (p[0] - far[0]) * a.dir[0] + (p[1] - far[1]) * a.dir[1] > 0) return a.tip;
    const v = valves.find((x) => has(grow(x.b, 0.35 * T), p)); if (v) return v.p;
    const f = bits.find((x) => has(grow(x.b, 0.35 * T), p)); return f ? centre(f.b) : p;
  };
  for (const q of list) for (const last of [false, true]) { const p = q.pts.at(last ? -1 : 0), t = pull(p, q.pts.at(last ? -2 : 1)); if (t !== p) { if (last) q.pts[q.pts.length - 1] = t; else q.pts[0] = t; } }
  for (const v of [...valves, ...bits.map((f) => ({ p: centre(f.b), b: f.b }))]) for (const m of solid) if (reach(m, v.p) < 0.6 * longest(v.b) + 0.3 * T && !covers(m, v.p)) { const here = list.filter((q) => [q.pts[0], q.pts.at(-1)].some((p) => dist(p, v.p) < 0.1)); if (here.length === 1) { const t = outline(m).map((o) => onPath(o, v.p)).sort((a, b) => a.d - b.d)[0].p; list.push({ ...here[0], pts: [v.p, t] }); } } // a valve right at the nozzle
  list = list.filter((q) => dist(q.pts[0], q.pts.at(-1)) > 0.01 || q.pts.length > 2);
  const atMachine = (p) => solid.some((m) => reach(m, p) < 1.2);
  list = weld(list, tol, atMachine);
  // A line is often cut where another one crosses it.
  for (let more = true; more;) {
    more = false;
    outer: for (const a of list) for (const b of list) if (a !== b) for (const [pa, na] of [[a.pts[0], a.pts[1]], [a.pts.at(-1), a.pts.at(-2)]]) for (const [pb, nb] of [[b.pts[0], b.pts[1]], [b.pts.at(-1), b.pts.at(-2)]]) {
      const g = dist(pa, pb); if (g < 0.5 || g > 3.2 * T || atMachine(pa) || atMachine(pb)) continue;
      const u = unit(na, pa), v = unit(pa, pb), w = unit(pb, nb); if (u[0] * v[0] + u[1] * v[1] < 0.995 || v[0] * w[0] + v[1] * w[1] < 0.995 || !list.some((c) => c !== a && c !== b && segs(c.pts).some((s) => { const t = crossing([pa, pb], s); return t !== null && t > 0.2 && t < 0.8; }))) continue;
      const A = pa === a.pts[0] ? a.pts.slice().reverse() : a.pts, B = pb === b.pts[0] ? b.pts : b.pts.slice().reverse(); list = list.filter((q) => q !== a && q !== b); list.push({ ...a, pts: [...A, ...B], w: Math.max(a.w, b.w) }); more = true; break outer;
    }
  }
  // A line ends where a machine begins, also if it was drawn on below the symbol.
  list = list.flatMap((q) => {
    const cuts = [], bare = []; let run = [q.pts[0]];
    for (const s of segs(q.pts)) { const at = [0, 1]; for (const m of solid) for (const o of outline(m)) for (const t of segs(o)) { const x = crossing(s, t); if (x !== null) at.push(x); } at.sort((a, b) => a - b); for (let i = 1; i < at.length; i++) if (at[i] - at[i - 1] > 1e-6) { const f = (v) => [s[0][0] + (s[1][0] - s[0][0]) * v, s[0][1] + (s[1][1] - s[0][1]) * v]; const hidden = solid.some((m) => covers(m, f((at[i] + at[i - 1]) / 2))); if (hidden) { if (run.length > 1) bare.push(run); run = [f(at[i])]; } else run.push(f(at[i])); } }
    if (run.length > 1) bare.push(run);
    return bare.map((pts) => ({ ...q, pts })).concat(cuts);
  });
  // A dot on a crossing connects the two lines.
  for (const d of dots) { const on = list.filter((q) => onPath(q.pts, d).d < 0.3 * T && dist(q.pts[0], d) > 0.4 * T && dist(q.pts.at(-1), d) > 0.4 * T); for (const q of on.slice(1)) { const [a, b] = splitAt(q.pts, d); list = list.filter((x) => x !== q); list.push({ ...q, pts: a }, { ...q, pts: b }); } }
  list = list.filter((q) => !list.some((o) => o !== q && q.pts.every((p) => onPath(o.pts, p).d < 0.3) && (length(o.pts) > length(q.pts) + 0.5 || list.indexOf(o) < list.indexOf(q)))); // drawn on top of another one
  return list.map((q) => ({ ...q, pts: upright(q.pts, T) })).filter((q) => q.pts.length > 1 && length(q.pts) > 0.7 * T && ![q.pts].some((p) => p.length === 2 && dist(...p) < 1.2 * T && !solid.some((m) => reach(m, p[0]) < 1.5 || reach(m, p[1]) < 1.5)));
}
// Two machines on one straight line that share a branch, like two compressors before one tank:
// the arrows on both sides of the branch disagree, or both machines are of one kind.
function meeting(pipes, found, arrows, T) {
  let list = pipes; const kind = (m) => /[A-Z]+/.exec(m.tag ?? '')?.[0], at = (p) => found.find((m) => reach(m, p) < 0.9 * T);
  for (const q of pipes) {
    const [a, b] = [at(q.pts[0]), at(q.pts.at(-1))]; if (!a || !b || a === b) continue;
    const side = list.filter((o) => o !== q).flatMap((o) => [o.pts, o.pts.slice().reverse()].map((pts) => ({ o, pts, ...onPath(q.pts, pts[0]) }))).filter((x) => x.d < 0.35 * T); if (side.length !== 1) continue;
    const [one, two] = splitAt(q.pts, side[0].p); if (length(one) < T || length(two) < T) continue;
    const [f, g] = [one, two].map((pts) => arrowOn({ pts }, list.filter((o) => o !== q), arrows, T)); if (!(f * g < 0) && !(!f && !g && kind(a) && kind(a) === kind(b))) continue;
    list = list.filter((o) => o !== q && o !== side[0].o); list.push({ ...side[0].o, w: Math.max(q.w, side[0].o.w), pts: upright([...one, ...side[0].pts.slice(1)], T) }, { ...q, pts: two.slice().reverse() });
  }
  return list;
}
const middle = (p) => { const [a, b] = segs(p).reduce((s, t) => (dist(...t) > dist(...s) ? t : s)); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }; // of its longest piece
const length = (p) => segs(p).reduce((s, [a, b]) => s + dist(a, b), 0);
function splitAt(pts, p) { let best = null; segs(pts).forEach((s, i) => { const o = onSeg(s, p); if (!best || o.d < best.d) best = { ...o, i }; }); return [[...pts.slice(0, best.i + 1), best.p], [best.p, ...pts.slice(best.i + 1)]]; }
// Small bows over a crossing and nearly straight pieces are drawn straight.
function upright(pts, T) {
  let p = pts.filter((q, i) => !i || dist(q, pts[i - 1]) > 0.05);
  const long = (i) => dist(p[i], p[i + 1]) > 1.2 * T;
  for (let i = 0; i < p.length - 1; i++) for (let j = p.length - 2; j > i; j--) if (long(i) && long(j) && dist(p[i + 1], p[j]) < 2.6 * T && j > i + 2) { const u = unit(p[i], p[i + 1]), v = unit(p[j], p[j + 1]), w = unit(p[i + 1], p[j]); if (u[0] * v[0] + u[1] * v[1] > 0.995 && u[0] * w[0] + u[1] * w[1] > 0.99) { p = [...p.slice(0, i + 1), ...p.slice(j + 1)]; break; } }
  p = p.filter((q, i) => { if (!i || i === p.length - 1) return true; const [a, b] = [unit(p[i - 1], q), unit(q, p[i + 1])]; return a[0] * b[0] + a[1] * b[1] < 0.9999; });
  for (let i = 1; i < p.length; i++) { const [a, b] = [p[i - 1], p[i]]; for (const k of [0, 1]) if (Math.abs(a[k] - b[k]) < 1.5 && Math.abs(a[1 - k] - b[1 - k]) > 3) { if (i < p.length - 1 || p.length === 2) b[k] = a[k]; else a[k] = b[k]; } }
  return p;
}

// Which way the flow goes: the arrows that lie on this line and on no other one.
function arrowOn(q, pipes, arrows, T) {
  let sum = 0;
  for (const a of arrows) {
    const mid = a.base ? [(a.tip[0] + a.base[0]) / 2, (a.tip[1] + a.base[1]) / 2] : [a.tip[0] - a.dir[0], a.tip[1] - a.dir[1]];
    const fit = (path) => segs(path).map((s) => { const u = unit(...s), c = u[0] * a.dir[0] + u[1] * a.dir[1]; return { d: onSeg(s, mid).d, c }; }).filter((x) => x.d < 0.45 * T && Math.abs(x.c) > 0.9).sort((x, y) => x.d - y.d)[0];
    const mine = fit(q.pts); if (mine && !pipes.some((o) => o !== q && fit(o.pts)?.d < mine.d - 0.01)) sum += Math.sign(mine.c);
  }
  return Math.sign(sum);
}

// --- 9. Which connection of the machine a line uses ----------------------------------------------
function portsFor(m, at, say) {
  const [w, h] = [m.b[2] - m.b[0], m.b[3] - m.b[1]], [cx, cy] = centre(m.b), T = TYPES[m.type], [sw, sh] = T.size2({}), marks = T.n2({}), names = T.n3({}), jacket = m.type !== 'reactor' || m.jacket; let ports = portsOf(m.type).map((x) => x.port).filter((x) => jacket || !['ji', 'jo'].includes(x)); // the way out of a reactor is the product, unless a jacket is drawn or named
  const rel = (p) => [(p[0] - cx) / (w / 2 || 1), (p[1] - cy) / (h / 2 || 1)], where = (port) => { const q = marks[port] ?? (port === 'front' ? marks.bot : null) ?? [0, 0]; return [q[0] / (sw / 2), q[1] / (sh / 2)]; };
  const sideOf = ([x, y]) => (Math.abs(x) > Math.abs(y) ? (x < 0 ? 'l' : 'r') : y < 0 ? 't' : 'b'), R = at.map((a) => rel(a.p)), way = Object.fromEntries(portsOf(m.type).map((x) => [x.port, x.way]));
  const half = { hx: [['hi', 'ho'], ['ci', 'co']], stx: [['st', 'sb'], ['ti', 'to']], chiller: [['chi', 'cho'], ['cwi', 'cwo']] }[m.type]; let pair = null;
  if (half && at.length === 4 && at.filter((a) => a.way === 'in').length === 2) { // two circuits: who belongs to whom?
    const ins = at.map((a, i) => i).filter((i) => at[i].way === 'in'), outs = at.map((a, i) => i).filter((i) => at[i].way !== 'in'), S = R.map(sideOf), opp = { l: 'r', r: 'l', t: 'b', b: 't' };
    const fit = (i, o) => (S[i] === opp[S[o]] ? 2 : 0) + (S[i] === S[o] ? 1 : 0) - 0.3 * Math.abs(S[i] === opp[S[o]] ? ('lr'.includes(S[i]) ? R[i][1] - R[o][1] : R[i][0] - R[o][0]) : 0);
    const A = fit(ins[0], outs[0]) + fit(ins[1], outs[1]), B = fit(ins[0], outs[1]) + fit(ins[1], outs[0]); pair = A >= B ? [[ins[0], outs[0]], [ins[1], outs[1]]] : [[ins[0], outs[1]], [ins[1], outs[0]]];
    const cross = (P) => [[P[0][0], P[1][1]], [P[1][0], P[0][1]]], other = cross(pair), hits = (P) => P.reduce((n, [i, o]) => n + sameStream(at[i], at[o]), 0), names = hits(pair) - hits(other);
    // Each side has one way in and one way out: the streams may go straight through or turn back. Only the names can tell.
    const turns = pair.every(([i, o]) => S[i] === opp[S[o]]) && other.every(([i, o]) => S[i] === S[o]), clear = !turns && Math.abs(A - B) >= 0.35 && Math.max(A, B) > 2.5;
    if (names < 0 && (!clear || hits(other) >= 2)) pair = other;
    const strong = pair.some(([i, o]) => sameStream(at[i], at[o]) === 2), loop = [...pair, ...other].some(([i, o]) => at[i].of && at[i].of === at[o].of); // to a machine and back: one stream through a heater or tank, or feed and product of a reactor
    if (names < 0 || ((!clear || loop) && !strong) || hits(other) > 0) say(`Please check which two lines belong together here. Read as one stream: ${pair.map(([i, o]) => [i, o].map((x) => (at[x].of?.tag ?? at[x].said.slice(0, 32)) || 'a line without a name').join(' to ')).join(', and ')}.`);
  } else if (half && at.length === 2 && at[0].way && at[1].way && at[0].way !== at[1].way) { pair = [[0, 1]]; if (m.type === 'chiller' && !at.some((a) => a.of?.type === 'tower' || mediumOf(a.said) === 'cooling')) ports = ports.filter((x) => !half[1].includes(x)); } // one stream, in and out, of a chiller the cold one
  else if (half && at.length > 2) say(at.length === 3 ? 'Only three lines were found here. Please check the connections.' : 'It is not clear which lines belong together here. Please check the connections.');
  let best = null; const pick = Array(at.length).fill(null), limit = Math.min(at.length, 7);
  const cost = (i, port) => { const [x, y] = where(port); return Math.hypot(R[i][0] - x, R[i][1] - y) + (at[i].way && way[port] !== 'any' && way[port] !== at[i].way ? (T.vessel && m.type === 'tank' ? 0.7 : 3) : 0); };
  const go = (i, sum) => {
    if (best && sum >= best.sum) return; if (i === limit) { best = { sum, pick: pick.slice() }; return; }
    for (const port of ports) {
      const again = pick.slice(0, i).filter((p) => p === port).length; pick[i] = port; let extra = again * 2.5;
      if (pair) for (const [a, b] of pair) if (Math.max(a, b) === i) { const [pa, pb] = [pick[a], pick[b]]; if (!half.some((s) => s.includes(pa) && s.includes(pb))) extra += 20; }
      go(i + 1, sum + cost(i, port) + extra);
    }
    pick[i] = null;
  };
  go(0, 0);
  if (m.type === 'column') { // from top to bottom: reflux, feed, vapour from the reboiler
    const ins = at.map((a, i) => i).filter((i) => at[i].way === 'in').sort((a, b) => R[a][1] - R[b][1]);
    if (best && ins.length === 3) ins.forEach((i, k) => { best.pick[i] = ['reflux', 'feed', 'boil'][k]; }); else if (best && ins.length === 2) { const top = R[ins[0]][1] < -0.6, low = R[ins[1]][1] > 0.3; best.pick[ins[0]] = top ? 'reflux' : 'feed'; best.pick[ins[1]] = top && !low ? 'feed' : 'boil'; }
  }
  return at.map((_, i) => { const port = best?.pick[i] ?? ports[0]; return Object.hasOwn(names, port) ? { port } : {}; });
}
