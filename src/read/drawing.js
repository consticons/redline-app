// Reads one sheet from its lines and texts. No AI, no network, always the same result.
// raw: { box, shapes, texts, arrows } from pdf.js or svg.js -> the parts of a plant, format 2
import { median } from './geometry.js';
import { assemble } from './assemble.js';
import { FileError } from './error.js';
import { solid } from './symbols.js';
import { lettering } from './lettering.js';
import { regions } from './regions.js';
import { machinesIn } from './tables.js';
import { things } from './things.js';
import { sortWords } from './words.js';

export function readDrawing(raw, { sheet = 's-1', ids = counter() } = {}) {
  const ink = solid(raw.shapes.map((q) => ({ ...q })).filter((q) => (q.stroke === 'dark' || q.stroke === 'vivid' || (!q.stroke && ['dark', 'vivid'].includes(q.fill))) && q.pts.every(onPaper))); if (ink.length < 3) throw new FileError('No lines were found in this file.', { draw: true });
  raw = { ...raw, texts: legible(raw.texts) }; const drawn = lettering(ink, cadNotes(raw), raw.texts.length > 9 ? median(raw.texts.map((t) => t.size)) : 0), texts = [...raw.texts, ...drawn.texts];
  const size = (texts) => (texts.length ? median(texts.map((t) => t.size)) : Math.max(raw.box?.[2] ?? 1000, raw.box?.[3] ?? 700) / 120);
  const least = Math.max(raw.box?.[2] ?? 1000, raw.box?.[3] ?? 700) / 2000; // no lettering on paper is smaller, only odd files
  const parts = regions({ shapes: drawn.shapes, texts }, Math.max(least, size(texts))), T = Math.max(least, size(parts.texts)), listed = machinesIn(parts.tables), words = sortWords(parts.texts, new Set(listed.keys()));
  const found = things(parts.shapes, words, T, listed); found.arrows.push(...(raw.arrows ?? []));
  const plant = assemble(found, words, listed, T, { sheet, ids });
  return { ...plant, title: parts.title, listed, T, found };
}
// No sheet of paper reaches this far. A file may still say so.
const onPaper = ([x, y]) => Math.abs(x) < 1e7 && Math.abs(y) < 1e7;
// A note of a CAD program stands for one word. One that covers a good part of the sheet would erase the drawing under it.
const cadNotes = ({ notes, box }) => (notes ?? []).filter(({ box: [x0, y0, x1, y1] }) => Math.min(x1 - x0, y1 - y0) < Math.max(box?.[2] ?? 1000, box?.[3] ?? 700) / 15);
// Some programs hide texts that are too small to see.
const legible = (texts) => { const m = texts.length ? median(texts.map((t) => t.size)) : 0; return texts.filter((t) => t.size > 0.12 * m); };
export function counter() { const n = {}; return (k) => `${k}-${(n[k] = (n[k] ?? 0) + 1)}`; }
