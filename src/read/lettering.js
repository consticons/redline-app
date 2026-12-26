// CAD programs often draw their letters as lines, so a PDF holds no text for them.
// This reads such letters by comparing their strokes with the usual plotter font.
// The shapes are the Hershey Simplex font, which AutoCAD calls simplex and romans.
// Digitised by Dr. A. V. Hershey, U.S. National Bureau of Standards.
import { Grid, boxOf, centre, crossing, dist, grow, has, holds, join, lengthOf, meets, nearest, segments, tall, wide } from './geometry.js';

// Each letter is 21 high, y runs down. Strokes are parted by |.
export const FONT = {
  0: '6,0 3,1 1,4 0,9 0,12 1,17 3,20 6,21 8,21 11,20 13,17 14,12 14,9 13,4 11,1 8,0 6,0', 1: '0,4 2,3 5,0 5,21', 2: '1,5 1,4 2,2 3,1 5,0 9,0 11,1 12,2 13,4 13,6 12,8 10,11 0,21 14,21',
  3: '2,0 13,0 7,8 10,8 12,9 13,10 14,13 14,15 13,18 11,20 8,21 5,21 2,20 1,19 0,17', 4: '10,21 10,0 0,14 15,14', 5: '12,0 2,0 1,9 2,8 5,7 8,7 11,8 13,10 14,13 14,15 13,18 11,20 8,21 5,21 2,20 1,19 0,17',
  6: '12,3 11,1 8,0 6,0 3,1 1,4 0,9 0,14 1,18 3,20 6,21 7,21 10,20 12,18 13,15 13,14 12,11 10,9 7,8 6,8 3,9 1,11 0,14', 7: '0,0 14,0 4,21', 8: '5,0 2,1 1,2 1,5 2,7 4,8 8,9 11,10 13,12 14,14 14,17 13,19 12,20 9,21 5,21 2,20 1,19 0,17 0,14 1,12 3,10 6,9 10,8 12,7 13,5 13,2 12,1 9,0 5,0',
  9: '13,7 12,10 10,12 7,13 6,13 3,12 1,10 0,7 0,6 1,3 3,1 6,0 7,0 10,1 12,3 13,7 13,12 12,17 10,20 7,21 5,21 2,20 1,18',
  A: '16,21 8,0 0,21|3,14 14,14', B: '9,10 12,11 13,12 14,14 14,17 13,19 12,20 9,21 0,21 0,0 9,0 12,1 13,2 14,4 14,6 13,8 12,9 9,10 0,10', C: '15,5 14,3 12,1 11,0 6,0 4,1 2,3 1,5 0,8 0,13 1,16 2,18 4,20 6,21 11,21 12,20 14,18 15,16',
  D: '0,21 0,0 7,0 10,1 12,3 13,5 14,8 14,13 13,16 12,18 10,20 7,21 0,21', E: '0,21 0,0 13,0|0,10 8,10|0,21 13,21', F: '0,21 0,0 13,0|0,10 8,10', G: '15,5 14,3 12,1 10,0 6,0 4,1 2,3 1,5 0,8 0,13 1,16 2,18 4,20 6,21 10,21 12,20 14,18 15,16 15,13 10,13',
  H: '0,0 0,21|14,0 14,21|0,10 14,10', I: '0,0 0,21', J: '10,0 10,16 9,19 8,20 6,21 4,21 2,20 1,19 0,16 0,14', K: '0,0 0,21|14,0 0,14|5,9 14,21', L: '0,0 0,21 12,21', M: '0,21 0,0 8,21 16,0 16,21', N: '0,21 0,0 14,21 14,0',
  O: '6,0 4,1 2,3 1,5 0,8 0,13 1,16 2,18 4,20 6,21 10,21 12,20 14,18 15,16 16,13 16,8 15,5 14,3 12,1 10,0 6,0', P: '0,21 0,0 9,0 12,1 13,2 14,4 14,7 13,9 12,10 9,11 0,11', Q: '6,0 4,1 2,3 1,5 0,8 0,13 1,16 2,18 4,20 6,21 10,21 12,20 14,18 15,16 16,13 16,8 15,5 14,3 12,1 10,0 6,0|9,17 15,23',
  R: '0,21 0,0 9,0 12,1 13,2 14,4 14,6 13,8 12,9 9,10 0,10|7,10 14,21', S: '14,3 12,1 9,0 5,0 2,1 0,3 0,5 1,7 2,8 4,9 10,11 12,12 13,13 14,15 14,18 12,20 9,21 5,21 2,20 0,18', T: '7,0 7,21|0,0 14,0', U: '0,0 0,15 1,18 3,20 6,21 8,21 11,20 13,18 14,15 14,0',
  V: '0,0 8,21 16,0', W: '0,0 5,21 10,0 15,21 20,0', X: '0,0 14,21|14,0 0,21', Y: '0,0 8,10 8,21|16,0 8,10', Z: '0,0 14,0 0,21 14,21',
};
const crossed = (a, b) => segments(a).some((s) => segments(b).some((r) => crossing(s, r) !== null)); // the strokes of an X
const PLAIN = new Set('1ILTVXO0-./"'); // could also be a piece of a symbol
const dots = (lines, step) => lines.flatMap((pts) => { const out = [pts[0]]; for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], n = Math.max(1, Math.ceil(dist(a, b) / step)); for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); } return out; });
const LETTERS = Object.entries(FONT).map(([s, d]) => { const lines = d.split('|').map((l) => l.split(' ').map((p) => p.split(',').map((v) => v / 21))), b = boxOf(lines.flat()); return { s, lines, w: wide(b), dots: dots(lines, 0.07), long: lines.reduce((n, l) => n + lengthOf(l), 0) }; });

const far = (from, lines) => from.reduce((n, p) => n + Math.min(...lines.map((l) => nearest(l, p).d)), 0) / from.length;
// lines: strokes of one letter with a height of 1 -> { s, off }
function letter(lines) {
  const w = wide(boxOf(lines.flat())), long = lines.reduce((n, l) => n + lengthOf(l), 0), mine = dots(lines, 0.07); let best = null, next = null;
  for (const c of LETTERS) { if (Math.abs(c.w - w) > 0.16 || Math.abs(c.long - long) > 0.22 * c.long) continue; const off = (far(mine, c.lines) + far(c.dots, lines)) / 2; if (!best || off < best.off) (next = best), (best = { s: c.s, off }); else if (!next || off < next.off) next = { s: c.s, off }; }
  return best && best.off < 0.045 ? best : null;
}

// notes: texts that the program kept beside its drawn letters, { s, box }
// -> { texts, shapes: what is left }
export function lettering(shapes, notes = [], T) {
  const from = T ? 0.45 * T : 4, to = T ? 4 * T : 40, e = (q) => 0.02 * T + 0.02, pool = shapes.filter((q) => q.stroke && !q.dash && !(q.fill && q.fill !== 'light')).map((q) => ({ q, pts: q.closed ? [...q.pts, q.pts[0]] : q.pts, b: boxOf(q.pts) })), gone = new Set(), texts = [];
  const small = pool.filter((x) => Math.max(wide(x.b), tall(x.b)) < 1.3 * to), grid = new Grid(2 * (T || 8)); for (const x of small) grid.add(x.b, x);
  // letters: strokes that touch
  const seen = new Set(), groups = [];
  for (const x of small) {
    if (seen.has(x)) continue; const g = [x]; seen.add(x); let b = x.b;
    for (const a of g) for (const o of grid.near(grow(a.b, 0.05))) if (!seen.has(o) && o.q.ink === a.q.ink && Math.abs(o.q.w - a.q.w) < 0.1 * a.q.w && (o.pts.some((p) => nearest(a.pts, p).d < e()) || a.pts.some((p) => nearest(o.pts, p).d < e()) || crossed(a.pts, o.pts))) { seen.add(o); g.push(o); b = join(b, o.b); }
    if (g.length < 7 && Math.max(wide(b), tall(b)) < 1.3 * to) groups.push({ g, b, ink: x.q.ink });
  }
  for (const turned of [false, true]) {
    const flip = ([x, y]) => (turned ? [-y, x] : [x, y]), marks = [];
    for (const c of groups) {
      if (c.done) continue; const lines = c.g.map((x) => x.pts.map(flip)), b = boxOf(lines.flat()), h = tall(b), w = wide(b);
      if (h >= from && h <= to && w < 1.2 * h) { const l = letter(lines.map((pts) => pts.map(([x, y]) => [(x - b[0]) / h, (y - b[1]) / h]))); if (l) { marks.push({ c, b, h, s: l.s, off: l.off }); continue; } }
      marks.push({ c, b, h, s: null });
    }
    // rows of letters of one height
    const lead = marks.filter((m) => m.s).sort((a, b) => a.b[0] - b.b[0]), byLine = new Grid(4 * (T || 8)); for (const m of marks) byLine.add(m.b, m);
    for (const m of lead) {
      if (m.c.done || m.row) continue; const row = [m]; m.row = true; let h = m.h;
      for (;;) {
        const last = row.at(-1), [, y0, x1, y1] = [0, m.b[1], last.b[2], m.b[3]], zone = [x1 - 0.02 * h, y0 - 0.1 * h, x1 + 1.35 * h, y1 + 0.1 * h];
        const next = [...byLine.near(zone)].filter((o) => !o.c.done && !o.row && !row.includes(o) && o.c.ink === m.c.ink && o.b[0] > x1 - 0.05 * h && o.b[0] < x1 + 1.35 * h && ((o.s && Math.abs(o.h - h) < 0.06 * h && Math.abs(o.b[3] - y1) < 0.06 * h) || sign(o, y0, y1, h))).sort((a, b) => a.b[0] - b.b[0])[0];
        if (!next) break; next.say = next.s && Math.abs(next.h - h) < 0.06 * h ? next.s : sign(next, y0, y1, h); row.push(next); next.row = true;
      }
      for (const x of row) x.row = false; while (row.length > 1 && !row.at(-1).s && row.at(-1).say === '-') row.pop();
      const say = row.map((x) => x.say ?? x.s), sure = say.filter((s) => !PLAIN.has(s)).length, whole = say.join(''); if (!(/[A-Z0-9]{2}|[A-Z0-9][-.][A-Z0-9]|^\d+(\/\d+)?(''|")/.test(whole) && (sure > 0 || (/\d/.test(whole) && /''|"/.test(whole)) || new Set(say).size > 3)) || !/[^I1"']/.test(whole)) continue;
      let s = say[0]; for (let i = 1; i < row.length; i++) { const both = say[i] === "'" && say[i - 1] === "'"; if (both) { s = s.slice(0, -1) + '"'; continue; } s += (row[i].b[0] - row[i - 1].b[2] > 0.66 * h ? ' ' : '') + say[i]; }
      s = s.split(' ').map(plain).join(' ');
      const b = row.map((x) => x.b).reduce(join), c = centre(b), [x, y] = turned ? [c[1], -c[0]] : c; for (const r of row) { r.c.done = true; for (const g of r.c.g) gone.add(g.q); }
      texts.push({ s, x, y, size: 1.35 * h, w: wide(b), turned, drawn: true });
    }
  }
  // What the program wrote down itself is right, the letters only say where it stands.
  for (const { s, box } of notes) {
    const mine = texts.filter((t) => has(grow(box, 1), [t.x, t.y])), bare = (l) => l.replace(/[^A-Z0-9]/gi, '').toUpperCase(), all = mine.slice().sort((a, b) => (a.turned && b.turned ? a.x - b.x || b.y - a.y : a.y - b.y || a.x - b.x)); if (mine.length && bare(all.map((t) => t.s).join('')) === bare(s)) { if (mine.length === 1) mine[0].s = s; continue; }
    const [w, h] = [wide(box), tall(box)], turned = mine.length ? mine[0].turned : h > 1.6 * w && s.length > 2, [L, H] = turned ? [h, w] : [w, h], rows = Math.max(1, Math.round(Math.sqrt((H * s.length * 0.75) / L)));
    for (const t of mine) texts.splice(texts.indexOf(t), 1); for (const x of pool) if (holds(grow(box, 0.5), x.b)) gone.add(x.q);
    texts.push({ s, x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, size: Math.min(H / rows, H) * 0.9, w: L, turned, drawn: true });
  }
  return { texts, shapes: shapes.filter((q) => !gone.has(q)) };
}
// Small marks that stand between letters.
function sign(m, y0, y1, h) {
  const b = m.b, w = wide(b), t = tall(b), [, y] = centre(b), up = (y - y0) / (y1 - y0);
  if (t < 0.08 * h && w > 0.2 * h && w < 1.1 * h && up > 0.35 && up < 0.65) return '-';
  if (w < 0.2 * h && t < 0.25 * h && up > 0.85) return '.';
  if (w < 0.12 * h && t > 0.15 * h && t < 0.5 * h && up < 0.35) return "'";
  if (t > 0.9 * h && w > 0.3 * h && m.c.g.length === 1 && m.c.g[0].pts.length === 2) return '/';
  return null;
}
// O and 0, I and 1 look the same: what stands beside them decides.
function plain(word) {
  return word.replace(/[A-Z0-9]+/g, (p) => { const digits = (p.match(/[2-9]/g) ?? []).length + (p.match(/[01]/g) ?? []).length, letters = (p.match(/[A-HJ-NP-Z]/g) ?? []).length; return !letters && /\d/.test(p) ? p.replace(/O/g, '0').replace(/I/g, '1') : digits <= 1 && letters > 1 ? p.replace(/0/g, 'O').replace(/1/g, 'I') : p; });
}
