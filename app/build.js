// Drawing graph in, finished plant for the 3D stage out. The work happens in a
// worker, because finding pipe routes can take many seconds.
import { lint } from './adapter.js';
import { resolve } from '../src/plants/index.js';

const made = new WeakMap(); // the same graph object is only built once
let count = 0;

export class GraphError extends Error {
  constructor(problems) { super(problems.map((p) => `${p.where}: ${p.text}`).join(' ')); this.name = 'GraphError'; this.problems = problems; }
}

// Resolves to { plant, report }. report lists pipes that still touch something.
export async function buildPlant(graph, { onProgress, signal } = {}) {
  const errors = lint(graph).filter((p) => p.level === 'error');
  if (errors.length) throw new GraphError(errors);
  let done = made.get(graph);
  if (!done) {
    done = await inWorkers(graph, { onProgress, signal });
    made.set(graph, done);
  }
  // The stage remembers plants by id, so everything shown gets one of its own.
  return { plant: Object.assign(resolve({ ...done.raw, id: `build-${++count}` }), { solids: done.solids, shade: done.shade }), report: done.report };
}

// Machines closer together or further apart: every spacing is a separate try, and
// the first one without contact wins. They run side by side where there is room.
const GAPS = [1.7, 2.3, 3];
async function inWorkers(graph, { onProgress, signal }) {
  const tries = (navigator.hardwareConcurrency || 1) >= 4 ? GAPS.map((g) => [g]) : [GAPS];
  const quit = new AbortController(), stop = () => quit.abort(signal.reason), laid = tries.map(() => 0);
  signal?.throwIfAborted(); signal?.addEventListener('abort', stop);
  try {
    const jobs = tries.map((gaps, i) => inWorker(graph, gaps, { signal: quit.signal, onProgress: (p) => { laid[i] = p; onProgress?.(Math.min(...laid)); } }));
    jobs.forEach((j) => j.catch(() => {})); // an early winner stops the others
    let best = null;
    for (const j of jobs) { const r = await j; if (!best || r.report.length < best.report.length) best = r; if (!r.report.length) break; }
    return best;
  } finally { quit.abort(); signal?.removeEventListener('abort', stop); }
}

function inWorker(graph, gaps, { onProgress, signal }) {
  return new Promise((ok, no) => {
    signal?.throwIfAborted();
    const w = new Worker(new URL('./build.worker.js', import.meta.url), { type: 'module' });
    const stop = () => end(no, signal.reason), end = (f, v) => { w.terminate(); signal?.removeEventListener('abort', stop); f(v); };
    signal?.addEventListener('abort', stop);
    w.onmessage = ({ data: d }) => { if ('progress' in d) onProgress?.(d.progress); else if (d.error) end(no, new Error(d.error)); else end(ok, d); };
    w.onerror = (e) => end(no, new Error(e.message || 'The worker did not start.'));
    w.postMessage({ graph, gaps });
  });
}
