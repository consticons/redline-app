// One plant: shows the drawing being read while the plant is built, then hands
// over to the 3D view, which raises the plant from the drawing. What the drawing does
// not say is decided by Redline and stands beside the plant, where it can be changed.
import { el } from '../ui.js';
import { find, sheetOf, saveDraft, dropDraft } from '../work.js';
import { sheetImage, fonts } from '../sheet.js';
import { checkLink, plantLink, twinLink } from '../router.js';
import { buildPlant, GraphError } from '../build.js';
import { read } from '../read.js';
import { derive } from '../dependencies.js';
import { withStandby } from '../standby.js';
import { Reading } from '../reading.js';
import { PlantView, canHaveStandby } from '../plant-view.js';
import { SavePanel } from '../save-panel.js';
import { remember } from './account.js';
import { message, missing } from './message.js';

let view = null; // one WebGL view for the whole visit, browsers only allow a few

export async function plant({ id }, app) {
  const src = await find(id); // an example, your corrected version of it, or a plant of your own
  if (app.signal.aborted) return null;
  if (!src) return missing();
  const quit = new AbortController(), { signal } = quit, editor = checkLink(src.id.startsWith('p-') ? src.id : src.base), ready = (graph) => withStandby(graph, canHaveStandby);
  const reading = new Reading({ name: src.name, image: src.image ?? '', label: src.label, own: !!src.image && !src.base && !src.corrected, text: src.corrected ? 'This is the drawing with your corrections. The plant is built from it.' : !src.base ? `The marks show what was found on your drawing. ${src.kept?.uncertain?.length ? 'Where it is not clear, Redline decides. You see its decisions beside the plant.' : ''}`.trim() : 'The result for this drawing was prepared by hand. The marks show what is on it.' });
  if (src.corrected || src.isSaved) reading.quick = reading.skip.disabled = true; // you have seen everything on it before
  const node = el('section', { class: 'plant' }, reading.node);

  (async () => {
    try {
      if (!view) await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); // show the drawing first, starting 3D can block the page for a moment
      if (signal.aborted) return;
      try { view ??= new PlantView(); } catch (e) { console.warn(e); return fail('This browser cannot show 3D', 'Redline needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari. The drawing can still be looked at and corrected here.', { href: editor, label: 'Open the drawing' }); }
      view.onLost = () => { const gone = view, here = !signal.aborted; view = null; if (!here) return; quit.abort(); gone?.close(); stop('The 3D view stopped', 'The browser took the graphics memory away, often because too much is open at once. Close other tabs and try again.', { again: true }); };
      if (src.corrected) { await fonts(); reading.img.src = sheetImage(await src.load()); } else if (!src.image) reading.img.src = await sheetOf(src);
      const found = await read({ graph: src.load }), graph = ready(derive(found.graph).graph); // the drawing is marked while the plant is built
      const built = buildPlant(graph, { signal, onProgress: (p) => reading.progress(p) }).then((r) => { reading.progress(1); return r.plant; });
      const [plant] = await Promise.all([built, reading.play(graph, signal), document.fonts.load('16px B612').catch(() => {})]); // the 3D view writes tags with it
      if (signal.aborted) return;
      node.prepend(view.node);
      if (!(await view.open(plant, graph, app, { flat: true, label: src.label }))) return;
      await reading.handOver(view.sheetRect());
      if (signal.aborted) return;
      view.panel.open({ uncertain: src.kept?.uncertain, example: !!src.base, decide, link: (tag) => checkLink(src.id.startsWith('p-') ? src.id : src.base, tag) });
      new SavePanel(src, view, { signal, renamed: () => { remember(location.hash); app.nav(nav()); } });
      view.unfold({ focus: reading.quick && !src.corrected && !src.isSaved }); // the focus was on Skip, which is gone
    } catch (e) {
      if (signal.aborted) return;
      // Too many parts for this view is no dead end: the new 3D view has no limit.
      if (e instanceof GraphError && e.problems.every((p) => / Redline can show at most /.test(p.text))) return fail('This plant is too large for the failure view', 'The new 3D view can show it.', { href: twinLink(src.id), label: 'Open the new 3D view' });
      if (e instanceof GraphError) return fail('This drawing has a problem', e.message, { href: editor, label: 'Correct the drawing' });
      console.error(e);
      fail('The plant could not be built', 'Something in this drawing could not be turned into 3D. You can look at it in the editor.', { href: editor, label: 'Open the drawing' });
    }
  })();

  // One of Redline's decisions is confirmed or turned round. It is kept in this browser at once, like a correction in the editor.
  // Decisions are about the drawing (view.drawn). A standby added on screen is only a proposal and is never kept by them.
  async function decide(option) {
    const { panel } = view, was = { graph: view.graph, drawn: view.drawn, uncertain: panel.uncertain, fixed: view.fixed, kept: src.kept, isSaved: src.isSaved, id: src.id };
    let lost = '';
    if (option.chosen) { view.drawn = option.change(view.drawn).graph; const n = option.change(view.graph); view.graph = n.graph; panel.uncertain = n.uncertain; }
    else { const n = option.change(); if (!(await view.replace(ready(n.graph)))) return; panel.uncertain = n.uncertain; if (was.fixed) lost = ' The standby you added was taken out again.'; }
    const now = view.graph;
    if (signal.aborted) return;
    const kept = await keep(); if (signal.aborted) return;
    if (!kept) lost += ' This browser keeps nothing, so it is gone when you close this page.';
    panel.look(); view.refresh();
    panel.say((option.chosen ? 'Noted.' : 'Changed. The plant was built again with it.') + lost, async () => {
      panel.say('');
      if (option.chosen && view.graph === now) { view.graph = was.graph; view.drawn = was.drawn; } else if (!(await view.replace(ready(was.drawn)))) return;
      panel.uncertain = was.uncertain; if (signal.aborted) return; await back(was); if (signal.aborted) return; panel.look(); view.refresh();
    });
  }
  async function keep() {
    const kept = await saveDraft(src, { graph: view.drawn, uncertain: view.panel.uncertain, corrected: true }); if (signal.aborted) return kept;
    await show(src.work); return kept;
  }
  // Undo: what was stored before the decision is stored again, so nothing counts as corrected that was not.
  async function back(was) {
    if (was.kept && !was.isSaved) await saveDraft(src, was.kept); else await dropDraft(src.work);
    if (!signal.aborted) await show(was.id);
  }
  async function show(id) {
    const found = await find(id); if (signal.aborted || !found) return;
    for (const k of Object.keys(src)) delete src[k];
    Object.assign(src, found); view.label.textContent = src.label;
    if (location.hash !== plantLink(src.id)) { history.replaceState(null, '', plantLink(src.id)); remember(location.hash); }
  }

  function stop(...what) { app.night(false); node.replaceChildren(message(...what).node); }
  function fail(...what) { if (!signal.aborted) stop(...what); }
  const nav = () => [[[el('span', { class: 'wide-only' }, 'New '), '3D'], twinLink(src.id)], [['Correct', el('span', { class: 'wide-only' }, ' the drawing')], editor], ['All drawings', '#/drawings']];
  return { node, title: src.name, nav: nav(), leave() { quit.abort(); if (view && node.contains(view.node)) view.close(); } };
}
