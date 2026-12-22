// One plant: loads the graph, builds it, then hands over to the 3D view.
import { el } from '../ui.js';
import { example } from '../examples.js';
import { buildPlant, GraphError } from '../build.js';
import { PlantView } from '../plant-view.js';
import { message } from './message.js';

let view = null; // one WebGL view for the whole visit, browsers only allow a few

export function plant({ id }, app) {
  const ex = example(id);
  if (!ex) return message('This plant is not here', 'It may have been saved in another browser, or the address is mistyped.');
  const quit = new AbortController(), { signal } = quit;
  const fill = el('u'), say = el('span', {}, 'Building the plant');
  const wait = el('div', { class: 'load', role: 'status' }, el('div', { class: 'load-in' }, say, el('i', {}, fill)));
  const node = el('section', { class: 'plant' }, wait);

  (async () => {
    try {
      try { view ??= new PlantView(); } catch (e) { console.warn(e); return fail('This browser cannot show 3D', 'Redline needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari.'); }
      const graph = await ex.graph();
      const { plant: built } = await buildPlant(graph, { signal, onProgress: (p) => (fill.style.transform = `scaleX(${p})`) });
      fill.style.transform = 'none';
      await document.fonts.load('16px B612').catch(() => {}); // the drawing is painted with it
      if (signal.aborted) return;
      node.prepend(view.node);
      if (!(await view.open(built, app))) return;
      wait.classList.add('done');
    } catch (e) {
      if (signal.aborted) return;
      if (e instanceof GraphError) return fail('This drawing has a problem', e.message);
      console.error(e);
      fail('The plant could not be built', 'Something in this drawing could not be turned into 3D. Try another one.');
    }
  })();

  function fail(title, text) { if (signal.aborted) return; app.night(false); node.replaceChildren(message(title, text).node); }
  return { node, title: ex.name, nav: [['All drawings', '#/drawings']], leave() { quit.abort(); view?.close(); } };
}
