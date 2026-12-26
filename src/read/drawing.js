// Reads one sheet from its lines and texts. No AI, no network, always the same result.
// raw: { box, shapes, texts, arrows } from pdf.js or svg.js -> the parts of a plant, format 2
import { median } from './geometry.js';
import { assemble } from './assemble.js';
import { FileError } from './error.js';
import { regions } from './regions.js';
import { machinesIn } from './tables.js';
import { things } from './things.js';
import { sortWords } from './words.js';

export function readDrawing(raw, { sheet = 's-1', ids = counter() } = {}) {
  const ink = raw.shapes.filter((q) => q.stroke === 'dark' || q.stroke === 'vivid' || (!q.stroke && ['dark', 'vivid'].includes(q.fill))); if (ink.length < 3) throw new FileError('No lines were found in this file.', { draw: true });
  const size = (texts) => (texts.length ? median(texts.map((t) => t.size)) : Math.max(raw.box?.[2] ?? 1000, raw.box?.[3] ?? 700) / 120);
  const parts = regions({ shapes: ink, texts: raw.texts }, size(raw.texts)), T = size(parts.texts), listed = machinesIn(parts.tables), words = sortWords(parts.texts, new Set(listed.keys()));
  const found = things(parts.shapes, words, T, listed); found.arrows.push(...(raw.arrows ?? []));
  const plant = assemble(found, words, listed, T, { sheet, ids });
  return { ...plant, title: parts.title, listed, T, found };
}
export function counter() { const n = {}; return (k) => `${k}-${(n[k] = (n[k] ?? 0) + 1)}`; }
