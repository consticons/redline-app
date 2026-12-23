// "Upload your drawing": a file is read in the browser, what was found is marked
// on the drawing, then the check step opens. Reading a file never sends it anywhere.
// Only a picture or a scan goes to an AI service, if that is switched on, and only
// after somebody pressed the button that says so.
import '../upload.css';
import { el, icon } from '../ui.js';
import { read } from '../read.js';
import { canReadPictures, toSheet } from '../read-picture.js';
import { add } from '../work.js';
import { Reading } from '../reading.js';
import { sheetImage, fonts } from '../sheet.js';
import { checkLink } from '../router.js';

const TYPES = '.pdf,.svg,.json,.png,.jpg,.jpeg,.webp';

// screen: the node of the whole page. While a file is read, the drawing takes its place.
export function upload(screen) {
  let quit = null, before = [];
  const input = el('input', { type: 'file', accept: TYPES, 'aria-label': 'Choose a drawing', tabindex: -1, onchange: () => { const f = input.files[0]; input.value = ''; if (f) open(f); } });
  const button = el('button', { class: 'btn', onclick: () => input.click() }, 'Choose a file'), said = el('div', { class: 'up-said' });
  const node = el('div', { class: 'upl' }, icon('M10 13V3M6 7L10 3L14 7M3 13V17H17V13'), el('div', {}, el('b', {}, matchMedia('(hover:none)').matches ? 'Open a drawing' : 'Drop a drawing here'), el('p', {}, 'PDF or SVG with real lines and texts, up to about 15 machines. Or a JSON file from Redline. The file stays in this browser.')), button, input, said);
  const over = (on) => node.classList.toggle('over', on), hasFile = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  const drag = (e) => { if (hasFile(e)) { e.preventDefault(); over(true); } }, drop = (e) => { if (!hasFile(e)) return; e.preventDefault(); over(false); const f = e.dataTransfer.files[0]; if (f && !quit) open(f); }, away = (e) => { if (!e.relatedTarget) over(false); };
  addEventListener('dragover', drag); addEventListener('drop', drop); addEventListener('dragleave', away); // anywhere on the page, next to the box is no reason to leave the app

  const open = (file) => start({ file }, 'Reading the file');
  // input: what read() takes
  async function start(input, text) {
    quit?.abort(); const mine = (quit = new AbortController()), { signal } = mine; let url = null;
    said.replaceChildren(el('p', { role: 'status' }, text)); button.disabled = true;
    try {
      const found = await read(input, { signal }); signal.throwIfAborted();
      await fonts(); signal.throwIfAborted();
      url = found.picture ? URL.createObjectURL(found.picture) : null;
      const id = await add({ graph: found.graph, uncertain: found.uncertain, label: found.label, picture: found.picture }), n = found.uncertain.length; signal.throwIfAborted();
      const reading = new Reading({ name: found.graph.name, image: url ?? sheetImage(found.graph), label: found.label, own: !!url, text: n ? `${n} ${n === 1 ? 'thing is' : 'things are'} not certain. You can check them in the next step.` : 'You can check everything in the next step.' });
      reading.node.classList.add('own'); before = [...screen.childNodes]; screen.classList.add('up-reading'); screen.replaceChildren(reading.node); scrollTo(0, 0);
      await reading.play(found.graph, signal); signal.throwIfAborted();
      location.hash = checkLink(id);
    } catch (e) {
      if (signal.aborted) return;
      if (before.length) { screen.classList.remove('up-reading'); screen.replaceChildren(...before); before = []; }
      if (e.name === 'PageChoice') return choosePage(input.file, e);
      const known = ['FileError', 'ReadError'].includes(e.name); if (!known) console.error(e);
      let { picture, scan } = e; if (input.picture) picture = input.picture; // reading it did not work, the picture is still good
      if (scan && !picture) try { picture = await toSheet(input.file); } catch (why) { if (signal.aborted) return; return fail(why.name === 'ReadError' ? why.message : 'This picture could not be opened. Please try another one.', {}); }
      const service = scan && (await canReadPictures()); if (signal.aborted) return;
      if (service) askFirst(picture); else fail(known ? e.message : 'This file could not be read. Please try another one.', { draw: e.draw || !!input.picture, picture, again: input.page && input.file });
    } finally { if (url) URL.revokeObjectURL(url); button.disabled = false; if (quit === mine) quit = null; }
  }
  function fail(text, { draw, picture, again }) {
    const box = el('div', { class: 'up-error', role: 'alert' }, el('p', {}, text), draw ? el('button', { class: 'btn ghost', onclick: () => byHand(picture) }, 'Build it in the editor') : null, again ? el('button', { class: 'btn ghost', onclick: () => start({ file: again }, 'Reading the file') }, 'Choose another page') : null);
    said.replaceChildren(box);
  }
  function choosePage(file, { message, pages, pictures }) {
    const go = (page) => start({ file, page }, `Reading page ${page}`), rest = pages > pictures.length;
    const field = rest ? el('input', { class: 'up-number', type: 'number', min: 1, max: pages, inputmode: 'numeric', 'aria-label': 'Page number', placeholder: `1 to ${pages}` }) : null;
    const list = pictures.map((blob, i) => { const url = blob && URL.createObjectURL(blob), done = () => URL.revokeObjectURL(url); return el('button', { class: 'up-page', onclick: () => go(i + 1) }, url ? el('img', { src: url, alt: '', onload: done, onerror: done }) : null, `Page ${i + 1}`); });
    said.replaceChildren(el('div', { class: 'up-ask', role: 'group', 'aria-label': 'Choose a page' }, el('p', { role: 'status' }, message), el('div', { class: 'up-pages' }, ...list),
      rest ? el('form', { class: 'up-other', onsubmit: (e) => { e.preventDefault(); const n = Number(field.value); if (Number.isInteger(n) && n >= 1 && n <= pages) go(n); else field.focus(); } }, el('span', {}, 'Another page'), field, el('button', { class: 'btn ghost' }, 'Read this page')) : null));
  }
  function askFirst(picture) {
    said.replaceChildren(el('div', { class: 'up-ask', role: 'group', 'aria-label': 'Read this picture' }, el('p', { role: 'status' }, 'This is a photo or a scan. To read it, the picture is sent to an AI service. It can take a few minutes.'),
      el('button', { class: 'btn', onclick: () => start({ picture }, 'Reading the picture. This can take a few minutes.') }, 'Send and read'), el('button', { class: 'btn ghost', onclick: () => byHand(picture) }, 'Build it in the editor')));
  }
  async function byHand(picture) { // an empty sheet, with the picture below it
    try { const id = await add({ graph: { id: `file-${crypto.randomUUID()}`, name: 'My plant', drawing: 'IMPORT-100', outputName: 'Output', sheet: { w: 1600, h: 900 }, equipment: [], lines: [], valves: [], instruments: [], services: {}, needs: {}, product: '' }, uncertain: [], label: 'Built by you', picture: picture ?? null }); location.hash = checkLink(id); }
    catch (e) { console.error(e); fail('The editor could not be opened. Please try again.', {}); }
  }
  return { node, leave() { quit?.abort(); removeEventListener('dragover', drag); removeEventListener('drop', drop); removeEventListener('dragleave', away); } };
}
