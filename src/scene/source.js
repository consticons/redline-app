// Where the 3D views get their plants from: a worker, or small steps on the
// page if the browser does not allow one. Each plant is built only once.
import { PLANTS } from '../plants/index.js'; import { solids, assemble, applyAO } from './build.js';
const jobs = {}; let worker = null, dead = typeof Worker === 'undefined';
export const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
const wait = () => { let ok, no; const p = new Promise((a, b) => { ok = a; no = b; }); p.catch(() => {}); return { p, ok, no }; };

function hire() {
  if (worker || dead) return worker;
  try { worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); } catch { dead = true; return null; }
  worker.onmessage = ({ data: d }) => { const j = jobs[d.id]; if (d.solids) j.solids.ok(d.solids); else j.ao.ok(d.ao); };
  worker.onerror = () => { dead = true; worker = null; for (const j of Object.values(jobs)) { j.solids.no(); j.ao.no(); } };
  return worker;
}
async function onPage(pl) { const g = solids(pl); let t = performance.now(), r; while (!(r = g.next()).done) if (performance.now() - t > 10) { await breathe(); t = performance.now(); } return r.value; }
const readAO = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).then((j) => j && Uint8Array.from(atob(j.ao), (x) => x.charCodeAt(0))).catch(() => null);

// Lets go of a plant that is no longer shown.
export const forget = (id) => { delete jobs[id]; };

export function plantSource(pl, base) {
  if (jobs[pl.id]) return jobs[pl.id].out;
  const url = new URL(`${base}ao/${pl.id}.json`, document.baseURI).href, j = (jobs[pl.id] = { solids: wait(), ao: wait() }), own = PLANTS.includes(pl), w = own ? hire() : null; // own plants have baked soft shadows, others bring theirs along (shade.js) or have none
   if (w) w.postMessage({ id: pl.id, ao: url });
  const data = w ? j.solids.p.catch(() => onPage(pl)) : pl.solids ? Promise.resolve(pl.solids) : onPage(pl), ao = w ? j.ao.p.catch(() => readAO(url)) : own ? readAO(url) : Promise.resolve(pl.shade ?? null);
  j.out = data.then((d) => { const b = assemble(pl, d); b.aoData = ao.then((u) => u && applyAO(b, u)); return b; }); return j.out;
}
