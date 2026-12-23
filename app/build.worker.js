// Finds places and pipe routes, then builds the solids, away from the page.
import { layout } from './adapter.js';
import { resolve } from '../src/plants/index.js';
import { solids } from '../src/scene/build.js';
import { shade } from '../src/scene/shade.js';

onmessage = ({ data: { graph, gaps } }) => {
  try {
    const { raw, report } = layout(graph, { gaps, onProgress: (progress) => postMessage({ progress }) });
    const plant = resolve(raw), g = solids(plant); let r = g.next(); while (!r.done) r = g.next();
    const { st, sp } = r.value, soft = shadows(plant, r.value);
    postMessage({ raw, report, solids: r.value, shade: soft }, [...(soft ? [soft] : []), ...Object.values(st), ...Object.values(sp)].map((a) => a.buffer));
  } catch (e) { postMessage({ error: e.message }); }
};
// Only for looks: without them the plant is shown all the same.
function shadows(plant, parts) { try { return shade(plant, parts); } catch (e) { console.warn(e); return null; } }
