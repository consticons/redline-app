// One plant: shows the drawing being read while the plant is built, then hands
// over to the 3D view, which raises the plant from the drawing.
import { el } from '../ui.js';
import { find } from '../work.js';
import { sheetImage, fonts } from '../sheet.js';
import { checkLink } from '../router.js';
import { buildPlant, GraphError } from '../build.js';
import { read } from '../read.js';
import { derive } from '../dependencies.js';
import { withStandby } from '../standby.js';
import { Reading } from '../reading.js';
import { PlantView } from '../plant-view.js';
import { message } from './message.js';

let view = null; // one WebGL view for the whole visit, browsers only allow a few

export function plant({ id }, app) {
  const src = find(id); // an example, or your corrected version of it
  if (!src) return message('This plant is not here', 'It may have been saved in another browser, or the address is mistyped.');
  const quit = new AbortController(), { signal } = quit;
  const reading = new Reading({ name: src.name, image: src.image, label: src.label, text: src.corrected ? 'This is the drawing with your corrections. The plant is built from it.' : 'The result for this drawing was prepared by hand. The marks show what is on it.' });
  if (src.corrected) reading.quick = reading.skip.disabled = true; // you have just seen everything on it
  const node = el('section', { class: 'plant' }, reading.node);

  (async () => {
    try {
      if (!view) await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); // show the drawing first, starting 3D can block the page for a moment
      if (signal.aborted) return;
      try { view ??= new PlantView(); } catch (e) { console.warn(e); return fail('This browser cannot show 3D', 'Redline needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari. The drawing can still be checked and corrected here.', { href: checkLink(src.base), label: 'Check the drawing' }); }
      view.onLost = () => { const gone = view; view = null; quit.abort(); gone?.close(); stop('The 3D view stopped', 'The browser took the graphics memory away, often because too much is open at once. Close other tabs and try again.', { again: true }); };
      if (src.corrected) { await fonts(); reading.img.src = sheetImage(await src.load()); }
      const found = await read({ graph: src.load }), graph = withStandby(derive(found.graph).graph); // the drawing is marked while the plant is built
      const built = buildPlant(graph, { signal, onProgress: (p) => reading.progress(p) }).then((r) => { reading.progress(1); return r.plant; });
      const [plant] = await Promise.all([built, reading.play(graph, signal), document.fonts.load('16px B612').catch(() => {})]); // the 3D view writes tags with it
      if (signal.aborted) return;
      node.prepend(view.node);
      if (!(await view.open(plant, graph, app, { flat: true, label: src.label }))) return;
      await reading.handOver(view.sheetRect());
      if (!signal.aborted) view.unfold({ focus: reading.quick && !src.corrected }); // the focus was on Skip, which is gone
    } catch (e) {
      if (signal.aborted) return;
      if (e instanceof GraphError) return fail('This drawing has a problem', e.message);
      console.error(e);
      fail('The plant could not be built', 'Something in this drawing could not be turned into 3D. Try another one.');
    }
  })();

  function stop(...what) { app.night(false); node.replaceChildren(message(...what).node); }
  function fail(...what) { if (!signal.aborted) stop(...what); }
  return { node, title: src.name, nav: [[['Check', el('span', { class: 'wide-only' }, ' the drawing')], checkLink(src.base)], ['All drawings', '#/drawings']], leave() { quit.abort(); view?.close(); } };
}
