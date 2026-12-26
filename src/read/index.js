// Reads drawings into one plant, format 2 (docs/ARCHITECTURE.md). All in the browser, no AI.
// read(files, { signal, onProgress }) -> { plant, pictures }
//   files: [{ name, bytes }] where bytes is a Uint8Array of a PDF or SVG file
//   pictures: one per sheet, the raw lines and texts it was read from
import { CATALOG } from '../model/catalog.js';
import { counter, readDrawing } from './drawing.js';
import { FileError } from './error.js';
import { openPdf, readPdf } from './pdf.js';
import { readSvg } from './svg.js';

const MOST = 30; // sheets

export async function read(files, { signal, onProgress, pdfjs, pdf = {} } = {}) {
  if (!files.length) throw new FileError('There is no file to read.');
  const plant = { format: 'redline', version: 2, id: `plant-${Math.random().toString(36).slice(2, 10)}`, name: 'My plant', sources: [], sheets: [], items: [], lines: [], pipes: [], signals: [], links: [], groups: [], doubts: [] }, ids = counter(), pictures = [];
  let failed = null;
  const sheet = (raw, source, page) => {
    const id = ids('s'); let found;
    try { found = readDrawing(raw, { sheet: id, ids }); } catch (e) { if (e.name !== 'FileError') throw e; failed ??= e; return; } // a title page or a list
    if (!found.items.some((i) => i.kind === 'equipment')) { failed ??= new FileError('No machines were found in this drawing.', { draw: true }); if (!found.pipes.length) return; }
    for (const k of ['items', 'lines', 'pipes', 'signals', 'doubts']) plant[k].push(...found[k]);
    const [, , w, h] = raw.box ?? [0, 0, 1000, 700], t = found.title ?? {};
    plant.sheets.push({ id, source, page, ...(t.number ? { number: t.number } : {}), ...(t.name ? { title: t.name } : {}), ...(t.revision ? { revision: t.revision } : {}), size: [w, h] });
    pictures.push({ sheet: id, raw });
  };
  for (const [n, file] of files.entries()) {
    signal?.throwIfAborted(); const head = new TextDecoder('latin1').decode(file.bytes.subarray(0, 1024)), source = ids('src');
    if (head.includes('%PDF-')) {
      const lib = pdfjs ?? (await import('pdfjs-dist')), doc = await openPdf(file.bytes.slice(), lib, { verbosity: 0, ...pdf });
      try {
        for (let page = 1; page <= Math.min(doc.pages, MOST); page++) { signal?.throwIfAborted(); onProgress?.({ file: n, page, pages: doc.pages }); sheet(await readPdf(page === 1 ? doc.page : await doc.other(page), lib), source, page); }
      } finally { doc.close(); }
      plant.sources.push({ id: source, kind: 'pdf', file: file.name, readBy: 'geometry' });
    } else if (/<(?:[\w-]+:)?svg[\s>]/i.test(new TextDecoder().decode(file.bytes.subarray(0, 4096)))) {
      onProgress?.({ file: n, page: 1, pages: 1 }); sheet(readSvg(new TextDecoder().decode(file.bytes)), source, 1); plant.sources.push({ id: source, kind: 'svg', file: file.name, readBy: 'geometry' });
    } else throw new FileError('This kind of file cannot be read. Please use a PDF or an SVG file.');
  }
  if (!plant.items.some((i) => i.kind === 'equipment')) throw failed ?? new FileError('No machines were found in this drawing.', { draw: true });
  link(plant, ids); group(plant, ids);
  const title = plant.sheets.map((s) => s.title).find(Boolean), file = files[0].name?.replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' ').trim();
  plant.name = (title || file || 'My plant').slice(0, 80);
  return { plant, pictures };
}

// A pipe that leaves one sheet and comes in on another one.
export function link(plant, ids) {
  const clean = (s) => (s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, ''), sheets = new Map(plant.sheets.map((s) => [s.id, clean(s.number)])), arrows = plant.items.filter((i) => i.type === 'connector-sheet' || (i.kind === 'connector' && i.tag)), used = new Set();
  const out = arrows.filter((a) => a.ports?.[0]?.role === 'in'), back = arrows.filter((a) => a.ports?.[0]?.role === 'out');
  for (const a of out) {
    const b = back.filter((x) => !used.has(x) && x.sheet !== a.sheet).map((x) => ({ x, v: (a.tag && a.tag === x.tag ? 4 : 0) + (clean(a.to) && clean(a.to) === sheets.get(x.sheet) ? 2 : 0) + (clean(x.to) && clean(x.to) === sheets.get(a.sheet) ? 2 : 0) + (a.label && clean(a.label) === clean(x.label) ? 1 : 0) })).filter((o) => o.v >= 2).sort((p, q) => q.v - p.v)[0]?.x;
    if (!b) continue; used.add(b); plant.links.push({ id: ids('k'), from: a.id, to: b.id, origin: { '*': { by: 'drawing', sure: 0.9 } } });
  }
}

// Machines with the same name and a letter behind it do the same job: one of them is the spare.
export function group(plant, ids) {
  const same = new Map();
  for (const i of plant.items) {
    const m = i.kind === 'equipment' && /^(.*\d)\s*[-./ ]?\s*([A-H])(?:\/[A-H])*$/.exec(i.tag ?? ''); if (!m) continue;
    const key = `${CATALOG[i.type].old} ${m[1].replace(/[-./ ]/g, '')}`; if (!same.has(key)) same.set(key, []); same.get(key).push(i);
  }
  for (const list of same.values()) {
    if (list.length < 2) continue; const id = ids('r'), needed = Math.max(1, list.length - 1);
    plant.groups.push({ id, items: list.map((i) => i.id), needed, origin: { '*': { by: 'rule', sure: 0.7 } } });
    plant.doubts.push({ id: ids('d'), on: id, code: 'group-guess', state: 'decided' });
  }
}
