// Takes a sheet apart: the frame and its ruler, the title block, tables, and the drawing itself.
// Tables are worth reading: they often say what each machine is.
import { boxOf, centre, flat, grow, has, holds, join, meets, segments, sizeOf, tall, upright, wide } from './geometry.js';

export const boxOfText = (t) => { const [w, h] = t.turned ? [t.size, t.w] : [t.w, t.size]; return [t.x - w / 2, t.y - h / 2, t.x + w / 2, t.y + h / 2]; };

// -> { shapes, texts, tables: [{ box, cells: [{ box, texts }] }], title: { number, name, revision }, frame }
export function regions({ shapes, texts }, T) {
  const boxes = new Map(shapes.map((q) => [q, boxOf(q.pts)])), all = [...boxes.values()].reduce(join, [Infinity, Infinity, -Infinity, -Infinity]), W = wide(all), H = tall(all);
  const level = (q) => !q.curved && segments(q.pts, q.closed).every((s) => flat(s) || upright(s)), gone = new Set();

  // --- the frame: one or more large rectangles, or lines that run along the edge
  const straight = shapes.filter(level), edge = 0.06 * Math.max(W, H);
  const rims = straight.filter((q) => { const b = boxes.get(q); return wide(b) > 0.8 * W && tall(b) > 0.8 * H; });
  const sides = { left: [], right: [], top: [], bottom: [] };
  for (const q of straight) {
    const b = boxes.get(q);
    if (rims.includes(q)) { sides.left.push([b[0], q]); sides.right.push([b[2], q]); sides.top.push([b[1], q]); sides.bottom.push([b[3], q]); continue; }
    if (tall(b) > 0.75 * H && wide(b) < 0.2 * T) { if (b[0] < all[0] + edge) sides.left.push([b[0], q]); if (b[0] > all[2] - edge) sides.right.push([b[0], q]); }
    if (wide(b) > 0.75 * W && tall(b) < 0.2 * T) { if (b[1] < all[1] + edge) sides.top.push([b[1], q]); if (b[1] > all[3] - edge) sides.bottom.push([b[1], q]); }
  }
  let frame = null;
  if (Object.values(sides).every((l) => l.length)) {
    frame = [Math.max(...sides.left.map((s) => s[0])), Math.max(...sides.top.map((s) => s[0])), Math.min(...sides.right.map((s) => s[0])), Math.min(...sides.bottom.map((s) => s[0]))];
    for (const l of Object.values(sides)) for (const [, q] of l) gone.add(q);
    for (const q of shapes) if (!has(grow(frame, -0.05 * T), centre(boxes.get(q)))) gone.add(q); // ruler marks, fold marks
  }
  const outside = new Set(texts.filter((t) => frame && !has(frame, [t.x, t.y])));

  // --- tables: lines that touch each other and enclose texts on all four sides
  const pieces = straight.filter((q) => !gone.has(q)).flatMap((q) => segments(q.pts, q.closed).map(([a, b]) => ({ q, b: boxOf([a, b]), across: Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]) }))).filter((s) => sizeOf(s.b) > 0.4 * T);
  const rim = frame ? [{ b: [frame[0], frame[1], frame[2], frame[1]], across: true }, { b: [frame[0], frame[3], frame[2], frame[3]], across: true }, { b: [frame[0], frame[1], frame[0], frame[3]] }, { b: [frame[2], frame[1], frame[2], frame[3]] }] : [];
  const sheet = parts(pieces, 0.12 * T), found = [];
  for (const part of sheet) {
    if (part.length < 4) continue; const b = part.map((s) => s.b).reduce(join), mine = texts.filter((t) => has(b, [t.x, t.y]) && !outside.has(t)); if (!mine.length) { part.box = b; continue; }
    const cells = new Map(); let held = 0;
    for (const t of mine) { const c = cellOf([...part, ...rim.filter((r) => meets(grow(r.b, 0.3 * T), b))], [t.x, t.y], T); if (!c) continue; held++; const k = c.map((v) => Math.round(v / T * 4)).join(); if (!cells.has(k)) cells.set(k, { box: c, texts: [] }); cells.get(k).texts.push(t); }
    part.box = b; const lines = part.length, full = cells.size;
    if (full >= 3 && held > 0.6 * mine.length && held > 0.22 * lines) found.push({ box: b, cells: [...cells.values()], part });
  }
  const used = new Set(found.map((f) => f.part));
  // An empty table, like one for revisions, touches the frame or another table.
  for (let more = true; more;) { more = false; for (const p of sheet) if (!used.has(p) && p.length > 3 && p.box && grid(p, T) && [...used].some((o) => p.some((s) => o.some((r) => meets(grow(s.b, 0.3 * T), r.b))))) { used.add(p); more = true; } }
  for (const p of used) for (const s of p) gone.add(s.q);
  const inTable = new Set(), low = 14 * T; // a table that hangs on the frame can reach around the drawing, so only its cells count
  for (const p of used) {
    const sides = [...p, ...rim.filter((r) => meets(grow(r.b, 0.3 * T), p.box))], cell = (at) => { const c = has(p.box, at) && cellOf(sides, at, T); return c && (tall(c) < low || wide(c) < low || wide(c) * tall(c) < 0.03 * W * H) ? grow(c, 0.1 * T) : null; };
    for (const t of texts) if (cell([t.x, t.y])) inTable.add(t);
    for (const q of shapes) if (!gone.has(q) && holds(grow(p.box, 0.1 * T), boxes.get(q))) { const c = cell(centre(boxes.get(q))); if (c && holds(c, boxes.get(q))) gone.add(q); }
  }

  return {
    frame, tables: found.map(({ box, cells }) => ({ box, cells })),
    shapes: shapes.filter((q) => !gone.has(q)), texts: texts.filter((t) => !outside.has(t) && !inTable.has(t)),
    title: titleOf(found, frame ?? all, texts.filter((t) => inTable.has(t))),
  };
}

// Pieces that touch each other.
function parts(pieces, tol) {
  const up = pieces.map((_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, order = pieces.map((s, i) => ({ i, b: grow(s.b, tol) })).sort((a, b) => a.b[0] - b.b[0]);
  for (let a = 0; a < order.length; a++) for (let b = a + 1; b < order.length && order[b].b[0] <= order[a].b[2]; b++) if (meets(order[a].b, order[b].b)) up[root(order[a].i)] = root(order[b].i);
  const out = new Map(); pieces.forEach((s, i) => { const r = root(i); if (!out.has(r)) out.set(r, []); out.get(r).push(s); }); return [...out.values()];
}
// The closest line on each side of a point. All four have to be as long as the cell they close.
function cellOf(lines, [x, y], T) {
  let [l, t, r, b] = [-Infinity, -Infinity, Infinity, Infinity]; const e = 0.15 * T;
  for (const { b: s, across } of lines) {
    if (across) { if (s[0] > x + e || s[2] < x - e) continue; if (s[1] <= y && s[1] > t) t = s[1]; if (s[1] >= y && s[1] < b) b = s[1]; }
    else { if (s[1] > y + e || s[3] < y - e) continue; if (s[0] <= x && s[0] > l) l = s[0]; if (s[0] >= x && s[0] < r) r = s[0]; }
  }
  if (![l, t, r, b].every(Number.isFinite)) return null;
  const along = (across, at, from, to) => { const own = lines.filter((s) => !!s.across === across && Math.abs((across ? s.b[1] : s.b[0]) - at) < 2 * e).map((s) => (across ? [s.b[0], s.b[2]] : [s.b[1], s.b[3]])).sort((p, q) => p[0] - q[0]); let to0 = from; for (const [p, q] of own) if (p <= to0 + 3 * e) to0 = Math.max(to0, q); return to0 >= to - 3 * e; };
  return along(true, t, l, r) && along(true, b, l, r) && along(false, l, t, b) && along(false, r, t, b) ? [l, t, r, b] : null;
}
// Several lines of the same length above each other: a table, even if it is empty.
function grid(part, T) {
  const rows = part.filter((s) => s.across && wide(s.b) > 4 * T); return rows.length > 3 && rows.filter((s) => rows.some((o) => o !== s && Math.abs(o.b[0] - s.b[0]) < 0.3 * T && Math.abs(o.b[2] - s.b[2]) < 0.3 * T)).length > 0.6 * rows.length;
}

const SAYS = /^(drawing|drg|dwg|zeichnung|blatt|sheet|page|seite|rev\w*|scale|ma(ß|ss)stab|date|datum|name|drawn|gez\w*|created|checked|gepr\w*|approved|project|projekt|customer|kunde|site|title|titel|no\.?|nr\.?|format|status|document|creator|plant\b|unit|origin|standard|replace\w*)\b/i;
function titleOf(tables, frame, texts) {
  const [cx, cy] = centre(frame), low = tables.filter((t) => { const [x, y] = centre(t.box); return x > cx && y > cy; }).sort((a, b) => b.box[3] - a.box[3] || b.box[2] - a.box[2])[0]; if (!low) return {};
  const mine = texts.filter((t) => has(low.box, [t.x, t.y])).sort((a, b) => b.size - a.size), code = (s) => /\d/.test(s) && /^[A-Z0-9][A-Z0-9 ./_-]{2,30}$/i.test(s) && !/^\d{1,4}[-./]\d{1,2}[-./]\d{1,4}$/.test(s) && !/^\d+([.:/]\d+)?$/.test(s);
  const label = mine.find((t) => /^(drawing|dwg|drg|zeichnungs?)[ -.]*(no|nr|number|nummer)/i.test(t.s)), by = label && mine.filter((t) => t !== label && code(t.s) && t.y > label.y - 2 * label.size && t.y < label.y + 7 * label.size && t.x > label.x - 3 * label.size && Math.abs(t.x - label.x) < 25 * label.size).sort((a, b) => b.size - a.size)[0];
  const words = mine.filter((t) => /\p{L}{4}/u.test(t.s) && !SAYS.test(t.s) && !code(t.s) && !/^p&ids?$/i.test(t.s)), name = words[0], more = name && words.find((t) => t !== name && t.size > 0.9 * name.size && Math.abs(t.y - name.y) < 2.5 * name.size && Math.abs(t.x - name.x) < 20 * name.size);
  const rev = mine.find((t) => /^rev(ision)?\.?[: ]*\w{1,3}$/i.test(t.s));
  return { number: by?.s ?? mine.find((t) => code(t.s) && /[A-Z]/.test(t.s))?.s, name: name && [name, more].filter(Boolean).sort((a, b) => a.y - b.y || a.x - b.x).map((t) => t.s).join(' '), revision: rev && /(\w{1,3})$/.exec(rev.s)[1] };
}
