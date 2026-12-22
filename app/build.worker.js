// Finds places and pipe routes, then builds the solids, away from the page.
import { layout } from './adapter.js';
import { resolve } from '../src/plants/index.js';
import { solids } from '../src/scene/build.js';

onmessage = ({ data: { graph, gaps } }) => {
  try {
    const { raw, report } = layout(graph, { gaps, onProgress: (progress) => postMessage({ progress }) });
    const g = solids(resolve(raw)); let r = g.next(); while (!r.done) r = g.next();
    const { st, sp } = r.value;
    postMessage({ raw, report, solids: r.value }, [...Object.values(st), ...Object.values(sp)].map((a) => a.buffer));
  } catch (e) { postMessage({ error: e.message }); }
};
