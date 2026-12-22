// Builds plants away from the page, so scrolling and clicking never wait for it.
import { PLANTS } from '../plants/index.js'; import { solids } from './build.js';
onmessage = ({ data: { id, ao } }) => {
  const g = solids(PLANTS.find((p) => p.id === id)); let r = g.next(); while (!r.done) r = g.next(); const d = r.value;
  postMessage({ id, solids: d }, [...Object.values(d.st), ...Object.values(d.sp)].map((a) => a.buffer));
  // the soft shading comes afterwards, it is not needed for the first picture
  fetch(ao).then((q) => (q.ok ? q.json() : Promise.reject())).then((j) => { const u = Uint8Array.from(atob(j.ao), (x) => x.charCodeAt(0)); postMessage({ id, ao: u }, [u.buffer]); }).catch(() => postMessage({ id, ao: null }));
};
