// "Upload your drawing": a file is read in the browser, what was found is marked
// on the drawing, then the check step opens. Reading a file never sends it anywhere.
import '../upload.css';
import { el, icon } from '../ui.js';
import { read } from '../read.js';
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
  const node = el('div', { class: 'up' }, icon('M10 13V3M6 7L10 3L14 7M3 13V17H17V13'), el('div', {}, el('b', {}, 'Drop a drawing here'), el('p', {}, 'PDF or SVG with real lines and texts, up to about 15 machines. Or a JSON file from Redline. The file stays in this browser.')), button, input, said);
  const over = (on) => node.classList.toggle('over', on), hasFile = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  const drag = (e) => { if (hasFile(e)) { e.preventDefault(); over(true); } }, drop = (e) => { if (!hasFile(e)) return; e.preventDefault(); over(false); const f = e.dataTransfer.files[0]; if (f && !quit) open(f); }, away = (e) => { if (!e.relatedTarget) over(false); };
  addEventListener('dragover', drag); addEventListener('drop', drop); addEventListener('dragleave', away); // anywhere on the page, next to the box is no reason to leave the app

  async function open(file) {
    quit?.abort(); const mine = (quit = new AbortController()), { signal } = mine; let url = null;
    said.replaceChildren(el('p', { role: 'status' }, 'Reading the file')); button.disabled = true;
    try {
      const found = await read({ file }, { signal }); signal.throwIfAborted();
      await fonts(); signal.throwIfAborted();
      url = found.picture ? URL.createObjectURL(found.picture) : null;
      const id = await add({ graph: found.graph, uncertain: found.uncertain, label: found.label, picture: found.picture }), n = found.uncertain.length; signal.throwIfAborted();
      const reading = new Reading({ name: found.graph.name, image: url ?? sheetImage(found.graph), label: found.label, text: n ? `${n} ${n === 1 ? 'thing is' : 'things are'} not certain. You can check them in the next step.` : 'You can check everything in the next step.' });
      reading.node.classList.add('own'); before = [...screen.childNodes]; screen.classList.add('up-reading'); screen.replaceChildren(reading.node); scrollTo(0, 0);
      await reading.play(found.graph, signal); signal.throwIfAborted();
      location.hash = checkLink(id);
    } catch (e) {
      if (signal.aborted) return;
      if (before.length) { screen.classList.remove('up-reading'); screen.replaceChildren(...before); before = []; }
      const known = ['FileError', 'ReadError'].includes(e.name); if (!known) console.error(e);
      fail(known ? e.message : 'This file could not be read. Please try another one.', e);
    } finally { if (url) URL.revokeObjectURL(url); button.disabled = false; if (quit === mine) quit = null; }
  }
  function fail(text, { draw, picture }) {
    const box = el('div', { class: 'up-error', role: 'alert' }, el('p', {}, text), draw ? el('button', { class: 'btn ghost', onclick: () => byHand(picture) }, 'Build it in the editor') : null);
    said.replaceChildren(box);
  }
  async function byHand(picture) { // an empty sheet, with the picture below it
    try { const id = await add({ graph: { id: `file-${crypto.randomUUID()}`, name: 'My plant', drawing: 'IMPORT-100', outputName: 'Output', sheet: { w: 1600, h: 900 }, equipment: [], lines: [], valves: [], instruments: [], services: {}, needs: {}, product: '' }, uncertain: [], label: 'Built by you', picture: picture ?? null }); location.hash = checkLink(id); }
    catch (e) { console.error(e); fail('The editor could not be opened. Please try again.', {}); }
  }
  return { node, leave() { quit?.abort(); removeEventListener('dragover', drag); removeEventListener('drop', drop); removeEventListener('dragleave', away); } };
}
