// The new 3D view of a plant, to scale along pipe racks. It shows the plant; what a
// failure does is still shown by the other view (plant.js).
import { el } from '../ui.js';
import { find } from '../work.js';
import { derive } from '../dependencies.js';
import { read } from '../read.js';
import { dropStandby } from '../standby.js';
import { plantLink, checkLink } from '../router.js';
import { fromGraph } from '../../src/model/bridge.js';
import { CATALOG } from '../../src/model/catalog.js';
import { Twin } from '../../src/twin/index.js';
import { prepare } from '../../src/twin/prepare.js';
import { message, missing } from './message.js';
import '../../src/twin/twin.css';
import './twin.css';

export async function twin({ id }, app) {
  const src = await find(id);
  if (app.signal.aborted) return null;
  if (!src) return missing();
  const quit = new AbortController(), { signal } = quit;
  const host = el('div', { class: 'tw-stage' }), status = el('p', { class: 'tw-status', role: 'status' }, 'Laying out the plant');
  const about = el('p', { class: 'tw-about', 'aria-live': 'polite' }), tools = el('div', { class: 'tw-tools' });
  const panel = el('div', { class: 'tw-panel' }, about, tools);
  const head = el('div', { class: 'tw-head' }, el('h1', {}, src.name), el('p', {}, 'New 3D view, to scale. The arrangement is a proposal, a drawing does not say where things stand.'));
  const node = el('section', { class: 'tw' }, host, head, status, panel);
  let view = null, watch = null;

  const start = async () => {
    const found = await read({ graph: src.load }), plant = fromGraph(derive(dropStandby(found.graph)).graph, []); // a proposed standby is not in the plant
    const places = await prepare(plant, { signal, onProgress: (p) => { status.textContent = `Laying out the plant, ${Math.round(p * 100)}%`; } });
    if (signal.aborted) return;
    if (!places.report.machines) { node.replaceChildren(message('There is no machine in this plant', 'Add machines to the drawing, then open the 3D view again.', { href: checkLink(src.id.startsWith('p-') ? src.id : src.base), label: 'Check the drawing' }).node); app.night(false); return; }
    try { view = new Twin(host); } catch (e) { console.warn(e); status.textContent = 'This browser cannot show 3D. Redline needs WebGL 2.'; return; }
    let pictures; if (src.image && !src.corrected) { try { pictures = { [plant.sheets[0].id]: await (await fetch(src.image)).blob() }; } catch (e) { console.warn(e); } } // the drawing is then drawn from the plant
    await view.show(plant, places, { pictures });
    if (signal.aborted) return;
    status.remove();

    const items = new Map(plant.items.map((i) => [i.id, i]));
    const idle = () => { about.replaceChildren(`${places.report.machines} machines. ${matchMedia('(pointer:coarse)').matches ? 'Tap' : 'Click'} one to see it.`, ...(places.report.estimated ? [el('span', {}, ` The size of ${places.report.estimated} is estimated.`)] : [])); };
    const show = (pid) => {
      view.pick(pid); const i = pid && items.get(pid), L = pid && places.items[pid];
      if (!i) return idle();
      about.replaceChildren(el('b', {}, i.tag || i.name || 'No tag'), ` ${i.name && i.name !== i.tag ? i.name : CATALOG[i.type]?.label ?? i.type}`,
        ...(L?.text ? [el('span', {}, `${L.text.replace('~ ', '')}${L.assumed.length ? ', estimated' : ', from the drawing'}`)] : []));
    };
    view.on('pick', show);
    const button = (text, onclick, pressed) => el('button', { class: 'tw-btn', 'aria-pressed': pressed, onclick }, text);
    const flat = button('Drawing', () => { const on = flat.getAttribute('aria-pressed') !== 'true'; flat.setAttribute('aria-pressed', String(on)); node.classList.toggle('paper', on); app.night(!on); view.fold(on ? 1 : 0); }, 'false');
    const guess = button('Estimated sizes', () => { const on = guess.getAttribute('aria-pressed') !== 'true'; guess.setAttribute('aria-pressed', String(on)); view.guesses(on); }, 'false');
    const zoom = (text, label, f) => el('button', { class: 'tw-btn tw-zoom', 'aria-label': label, onclick: () => view.zoom(f) }, text);
    tools.replaceChildren(flat, guess, zoom('−', 'Zoom out', 0.8), zoom('+', 'Zoom in', 1.25), button('Reset view', () => { view.home(); show(null); }));
    idle();
    // The plant keeps clear of the texts above and the panel below.
    watch = new ResizeObserver(() => view.inset({ top: head.offsetTop + head.offsetHeight, bottom: panel.offsetHeight + 12 })); watch.observe(panel); watch.observe(head);
  };
  start().catch((e) => { if (signal.aborted) return; console.error(e); node.replaceChildren(message('The plant could not be built', 'Something in this drawing could not be turned into 3D.', { href: checkLink(src.id.startsWith('p-') ? src.id : src.base), label: 'Check the drawing' }).node); app.night(false); });

  return { node, title: src.name, night: true, nav: [['Failures', plantLink(id)], ['All drawings', '#/drawings']], leave() { quit.abort(); watch?.disconnect(); view?.close(); view = null; } };
}
