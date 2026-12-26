import { layout } from './layout.js';
import { mesh, buffers } from './mesh.js';
onmessage = ({ data: plant }) => {
  try { const places = layout(plant, { onProgress: (progress) => postMessage({ progress }) }); places.mesh = mesh(plant, places); postMessage({ places }, [...new Set(buffers(places.mesh))]); } catch (e) { postMessage({ error: e.message }); }
};
