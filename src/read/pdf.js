// Reads the lines and texts of a PDF page. pdf.js opens the file, here its
// drawing steps become shapes for plan.js. A page that is only a photo has none.
import { FileError } from './error.js';
import { bezier, paint } from './svg.js';

const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const to = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const MOST = 200_000; // drawing steps

// pdfjs: the library, number: which page. Resolves to { page, pages, close, other }, other(n) gets another page.
export async function openPdf(bytes, pdfjs, { number = 1, ...options } = {}) {
  const task = pdfjs.getDocument({ data: bytes, enableXfa: false, ...options }), close = () => task.destroy(); let doc;
  try { doc = await task.promise; }
  catch (e) { close(); throw new FileError(e?.name === 'PasswordException' ? 'This PDF is protected with a password. Please save it without one.' : 'This PDF is damaged or not complete.'); }
  try { return { page: await doc.getPage(number), pages: doc.numPages, close, other: (n) => doc.getPage(n) }; } catch { close(); throw new FileError('This PDF has no page that can be read.'); }
}

export async function readPdf(page, { OPS }) {
  const viewport = page.getViewport({ scale: 1 }), base = viewport.transform, shapes = [], texts = [];
  let list, content, marks;
  try { [list, content, marks] = await Promise.all([page.getOperatorList({ annotationMode: 0 }), page.getTextContent(), page.getAnnotations?.().catch(() => []) ?? []]); } catch { throw new FileError('This PDF is damaged or not complete.'); }
  if (list.fnArray.length > MOST) throw new FileError('This PDF is too detailed. Redline can read simple plans with up to about 15 machines so far.', { draw: true });

  let s = { m: base, w: 1, dash: false, stroke: 'dark', fill: 'dark' }, pictures = 0; const stack = [];
  const FILL = [OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke], STROKE = [OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke], CLOSE = [OPS.closeStroke, OPS.closeFillStroke, OPS.closeEOFillStroke];
  list.fnArray.forEach((fn, i) => {
    const a = list.argsArray[i];
    if (fn === OPS.save) stack.push(s), (s = { ...s });
    else if (fn === OPS.restore) s = stack.pop() ?? s;
    else if (fn === OPS.transform) s.m = mul(s.m, a);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(s); s = { ...s, m: a?.[0] ? mul(s.m, a[0]) : s.m }; }
    else if (fn === OPS.paintFormXObjectEnd) s = stack.pop() ?? s;
    else if (fn === OPS.setLineWidth) s.w = a[0];
    else if (fn === OPS.setDash) s.dash = a[0]?.length > 0 && Array.from(a[0]).some((v) => v > 0);
    else if (fn === OPS.setGState) { for (const [k, v] of a[0]) { if (k === 'LW') s.w = v; else if (k === 'D') s.dash = v?.[0]?.length > 0; else if (k === 'CA') s.noStroke = v < 0.05; else if (k === 'ca') s.noFill = v < 0.05; } }
    else if (fn === OPS.setStrokeRGBColor) (s.stroke = colour(a)), (s.ink = String(a)); else if (fn === OPS.setFillRGBColor) s.fill = colour(a);
    else if (fn === OPS.setStrokeTransparent) s.stroke = null; else if (fn === OPS.setFillTransparent) s.fill = null;
    else if (fn === OPS.setFillColorN) s.fill = 'light'; // a pattern
    else if ([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, OPS.paintImageXObjectRepeat].includes(fn)) pictures++;
    else if (fn === OPS.constructPath) {
      const [op, [data]] = a, fill = FILL.includes(op) && !s.noFill ? s.fill : null, stroke = STROKE.includes(op) && !s.noStroke ? s.stroke : null; if (!data || (!fill && !stroke)) return;
      const k = Math.sqrt(Math.abs(s.m[0] * s.m[3] - s.m[1] * s.m[2])) || 1;
      for (const q of subpaths(data, s.m)) {
        if (CLOSE.includes(op)) q.closed = true;
        if (fill && !stroke && !q.closed) q.closed = q.pts.length > 2; // a filled area has no open side
        shapes.push({ ...q, stroke, fill, ink: stroke ? s.ink ?? '' : '', w: Math.max(s.w * k, 0.1), dash: s.dash && !!stroke });
      }
    }
  });
  for (const t of joined(content.items.filter((t) => t.str?.trim()).map((t) => { const m = mul(base, t.transform), size = Math.hypot(m[2], m[3]), u = Math.hypot(m[0], m[1]) || 1; return { s: t.str, p: [m[4], m[5]], dir: [m[0] / u, m[1] / u], up: [m[2] / (size || 1), m[3] / (size || 1)], size, w: t.width, bold: /bold/i.test(t.fontName) }; }))) texts.push({ s: t.s.replace(/\s+/g, ' ').trim(), x: t.p[0] + t.dir[0] * t.w / 2 + t.up[0] * t.size * 0.35, y: t.p[1] + t.dir[1] * t.w / 2 + t.up[1] * t.size * 0.35, size: t.size, w: t.w, turned: Math.abs(t.dir[1]) > 0.7, bold: t.bold });
  // AutoCAD draws the letters of its own fonts as lines and keeps what they say as a note.
  const notes = marks.filter((a) => /SHX/.test(a.titleObj?.str ?? '') && a.contentsObj?.str?.trim()).map((a) => { const [x, y, u, v] = a.rect, [p, q] = [to(base, x, y), to(base, u, v)]; return { s: a.contentsObj.str.replace(/%%[uok]/gi, '').replace(/%%c/gi, 'Ø').replace(/%%d/gi, '°').replace(/%%p/gi, '±').replace(/\s+/g, ' ').trim(), box: [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])] }; });
  return { box: [0, 0, viewport.width, viewport.height], shapes, texts, notes, pictures };
}

const colour = (a) => (typeof a[0] === 'string' ? paint(a[0]) : paint(`rgb(${[...a].slice(0, 3)})`));

// Programs often write a line of text in several pieces, some letter by letter.
function joined(items) {
  const out = [];
  for (const t of items) {
    const o = out.at(-1), e = o && [t.p[0] - o.p[0], t.p[1] - o.p[1]], ahead = o && e[0] * o.dir[0] + e[1] * o.dir[1] - o.w, off = o && Math.abs(e[0] * o.dir[1] - e[1] * o.dir[0]);
    if (o && o.dir[0] * t.dir[0] + o.dir[1] * t.dir[1] > 0.99 && Math.abs(o.size - t.size) < 0.2 * o.size && off < 0.25 * o.size && ahead > -0.5 * o.size && ahead < 1.1 * o.size) { o.s += (ahead > 0.15 * o.size && !/\s$/.test(o.s) ? ' ' : '') + t.s; o.w += ahead + t.w; }
    else out.push({ ...t });
  }
  return out;
}

function subpaths(d, m) { // the packed path of pdf.js: 0 move, 1 line, 2 curve, 3 quadratic, 4 close
  const out = []; let cur = null, p = [0, 0];
  for (let i = 0; i < d.length;) {
    const op = d[i++], next = () => to(m, d[i++], d[i++]);
    if (op === 0) { p = next(); cur = { pts: [p], closed: false, curved: false }; out.push(cur); }
    else if (op === 4) { if (cur) { cur.closed = true; const start = cur.pts[0]; cur = null; p = start; } }
    else {
      if (!cur) { cur = { pts: [p], closed: false, curved: false }; out.push(cur); }
      if (op === 1) cur.pts.push((p = next()));
      else if (op === 2) { const b = next(), c = next(), e = next(); cur.pts.push(...bezier(p, b, c, e)); cur.curved = true; p = e; }
      else if (op === 3) { const b = next(), e = next(), k = (x) => [0, 1].map((n) => x[n] + ((b[n] - x[n]) * 2) / 3); cur.pts.push(...bezier(p, k(p), k(e), e)); cur.curved = true; p = e; }
      else break;
    }
  }
  return out.filter((q) => q.pts.length > 1 && q.pts.flat().every(Number.isFinite));
}
