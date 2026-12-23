// One plant: shows the drawing being read while the plant is built, then hands
// over to the 3D view, which raises the plant from the drawing.
import { el } from '../ui.js';
import { example } from '../examples.js';
import { buildPlant, GraphError } from '../build.js';
import { read } from '../read.js';
import { derive } from '../dependencies.js';
import { withStandby } from '../standby.js';
import { Reading } from '../reading.js';
import { PlantView } from '../plant-view.js';
import { message } from './message.js';

const LABEL = 'Example, prepared result'; // on every screen that shows one
let view = null; // one WebGL view for the whole visit, browsers only allow a few

export function plant({ id }, app) {
  const ex = example(id);
  if (!ex) return message('This plant is not here', 'It may have been saved in another browser, or the address is mistyped.');
  const quit = new AbortController(), { signal } = quit;
  const reading = new Reading({ name: ex.name, image: ex.image, label: LABEL, text: 'The result for this drawing was prepared by hand. The marks show what is on it.' });
  const node = el('section', { class: 'plant' }, reading.node);

  (async () => {
    try {
      try { view ??= new PlantView(); } catch (e) { console.warn(e); return fail('This browser cannot show 3D', 'Redline needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari.'); }
      const found = await read(ex), graph = withStandby(derive(found.graph).graph); // the drawing is marked while the plant is built
      const built = buildPlant(graph, { signal, onProgress: (p) => reading.progress(p) }).then((r) => { reading.progress(1); return r.plant; });
      const [plant] = await Promise.all([built, reading.play(graph, signal), document.fonts.load('16px B612').catch(() => {})]); // the 3D view writes tags with it
      if (signal.aborted) return;
      node.prepend(view.node);
      if (!(await view.open(plant, graph, app, { flat: true, label: LABEL }))) return;
      await reading.handOver(view.sheetRect());
      if (!signal.aborted) view.unfold({ focus: reading.quick }); // the focus was on Skip, which is gone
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
