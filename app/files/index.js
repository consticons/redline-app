// Opens a file that somebody brings along. What it is, is decided by its content
// and not by its name. Everything happens in the browser, nothing is sent.
// readFile(file) -> { graph, uncertain, picture }, or a FileError.
import { FileError, PageChoice } from './error.js';
import { aim } from './goal.js';
import { fromJson } from './json.js';
import { repair } from './repair.js';

const LARGEST = 40_000_000, LARGEST_TEXT = 12_000_000; // bytes
const NAMES = { json: 'your file', svg: 'your SVG file', pdf: 'your PDF file' };

export function kindOf(bytes) {
  const b = bytes.subarray(0, 4096), is = (...codes) => codes.every((c, i) => c === null || b[i] === c), text = new TextDecoder().decode(b).replace(/^\uFEFF/, '').trimStart();
  if (is(0x89, 0x50, 0x4e, 0x47) || is(0xff, 0xd8, 0xff) || is(0x52, 0x49, 0x46, 0x46, null, null, null, null, 0x57, 0x45, 0x42, 0x50) || is(0x47, 0x49, 0x46, 0x38) || is(0x42, 0x4d) || is(0x49, 0x49, 0x2a, 0) || is(0x4d, 0x4d, 0, 0x2a)) return 'picture';
  if (text.slice(0, 1024).includes('%PDF-')) return 'pdf';
  if (/^[{[]/.test(text)) return 'json';
  if (/^</.test(text) && /<(?:[\w-]+:)?svg[\s>]/i.test(text)) return 'svg';
  if (/^AC10\d\d/.test(text) || /^0\s+SECTION/.test(text)) return 'cad';
  return null;
}

// page: which one of a PDF. Without it a PDF with several pages ends in a PageChoice.
// signal: to stop early. Errors may carry a picture, to build the plant by hand on top of it.
export async function readFile(file, { signal, page } = {}) {
  if (!file.size) throw new FileError('This file is empty.');
  if (file.size > LARGEST) throw new FileError('This file is too large. Please use one with less than 40 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer()), kind = kindOf(bytes); signal?.throwIfAborted();
  if (kind === 'cad') throw new FileError('CAD files cannot be read directly. Please save the drawing as a PDF or an SVG file.');
  if (kind === 'picture') throw new FileError('Automatic reading of pictures and scans is not available yet. You can build the plant in the editor, on top of the picture.', { draw: true, scan: true });
  if (!kind) throw new FileError('This kind of file cannot be read. Please use a PDF, an SVG file or a JSON file from Redline.');
  if (kind !== 'pdf' && file.size > LARGEST_TEXT) throw new FileError('This file is too large. Please use one with less than 12 MB.');
  const name = (file.name || '').replace(/(\.(drawio|vsdx?|dwg))?\.[^.]*$/i, '').replace(/[_-]+/g, ' ').trim(), found = kind === 'pdf' ? await fromPdf(bytes, signal, page) : kind === 'svg' ? await fromSvg(new TextDecoder().decode(bytes), signal) : { ...fromJson(new TextDecoder().decode(bytes)), picture: null };
  signal?.throwIfAborted();
  if (found.graph.name === 'My plant' && name) found.graph.name = name.slice(0, 80);
  return { ...aim(found), kind, label: `Read from ${NAMES[kind]}` };
}

// what: { svg: text } or { raw: shapes }. picture(view) draws the part of the page that lies on the sheet.
async function understand(what, picture, signal) {
  const { found, read, problem, box } = await away(what, signal);
  if (read) return { graph: read.graph, uncertain: read.uncertain, picture: await picture(read.view) };
  if (!problem) return { ...repair(found.plant, found.uncertain), picture: await picture(found.view) };
  const e = new FileError(problem.message, problem); if (e.draw) e.picture = await picture(wholePage(box)).catch(() => null);
  throw e;
}
function away(what, signal) { // in a worker, so that the page keeps moving and a reading can be stopped
  return new Promise((ok, no) => {
    signal?.throwIfAborted();
    const w = new Worker(new URL('./plan.worker.js', import.meta.url), { type: 'module' }), stop = () => end(no, signal.reason), end = (f, v) => { w.terminate(); signal?.removeEventListener('abort', stop); f(v); };
    signal?.addEventListener('abort', stop);
    w.onmessage = ({ data: d }) => (d.error ? end(no, new Error(d.error)) : end(ok, d));
    w.onerror = (e) => end(no, new Error(e.message || 'The worker did not start.'));
    w.postMessage(what);
  });
}
function wholePage(box) { const [x, y, w, h] = box ?? [0, 0, 1600, 900], W = Math.max(w, (h * 16) / 9), H = (W * 9) / 16; return [x - (W - w) / 2, y - (H - h) / 2, W, H]; }

async function fromSvg(text, signal) {
  return understand({ svg: text }, async (view) => {
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), root = doc.documentElement; if (root.localName !== 'svg') return null;
    // It is only ever shown as a picture, where nothing runs. This keeps it harmless if it is saved, too.
    for (const n of [...root.querySelectorAll('script,iframe,object,embed,audio,video')]) n.remove();
    for (const n of [root, ...root.querySelectorAll('*')]) for (const a of [...n.attributes]) if (/^on/i.test(a.localName) || (/href$/i.test(a.name) && !/^(#|data:image\/(png|jpeg|gif|webp))/i.test(a.value.trim()))) n.removeAttributeNode(a);
    for (const [k, v] of Object.entries({ viewBox: view.join(' '), width: 2560, height: 1440, preserveAspectRatio: 'xMidYMid meet' })) root.setAttribute(k, v);
    return new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' });
  }, signal);
}

const SMALL = 12, WIDE = 320; // pages with a small picture, and its width
async function small(page) {
  const { width, height } = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: Math.min(WIDE / width, WIDE / height) }), canvas = document.createElement('canvas'); canvas.width = viewport.width; canvas.height = viewport.height;
  await page.render({ canvas, viewport, background: '#fff', annotationMode: 0 }).promise; return new Promise((done) => canvas.toBlob(done, 'image/png'));
}
async function fromPdf(bytes, signal, number) {
  const [pdfjs, { default: worker }, { openPdf, readPdf }] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url'), import('./pdf.js')]); // large, so only when it is needed
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const { page, pages, close, other } = await openPdf(bytes, pdfjs, { verbosity: 0, number });
  try {
    signal?.throwIfAborted();
    if (pages > 1 && !number) { const pictures = []; for (let n = 1; n <= Math.min(pages, SMALL); n++) { pictures.push(await other(n).then(small).catch(() => null)); signal?.throwIfAborted(); } throw new PageChoice(pages, pictures); }
    const found = await understand({ raw: await readPdf(page, pdfjs) }, async (view) => {
      const canvas = document.createElement('canvas'), scale = 2560 / view[2]; canvas.width = 2560; canvas.height = 1440;
      await page.render({ canvas, viewport: page.getViewport({ scale, offsetX: -view[0] * scale, offsetY: -view[1] * scale }), background: '#fff', annotationMode: 0 }).promise;
      return new Promise((done) => canvas.toBlob(done, 'image/png'));
    }, signal);
    if (pages > 1) found.uncertain.push({ where: 'Plant', text: `This PDF has ${pages} pages. Only page ${number} was read.` });
    return found;
  } finally { close(); }
}
