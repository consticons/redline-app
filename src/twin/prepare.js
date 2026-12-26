// Places, routes and triangles, worked out in a worker so that the page stays smooth.
//   prepare(plant, { signal, onProgress }) -> what Twin.show() takes as places
export function prepare(plant, { signal, onProgress } = {}) {
  return new Promise((ok, no) => {
    signal?.throwIfAborted(); const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), end = (f, v) => { w.terminate(); signal?.removeEventListener('abort', stop); f(v); }, stop = () => end(no, signal.reason); signal?.addEventListener('abort', stop);
    w.onmessage = ({ data: d }) => { if (d.places) end(ok, d.places); else if (d.error) end(no, new Error(d.error)); else onProgress?.(d.progress); }; w.onerror = (e) => end(no, new Error(e.message || 'The worker did not start.')); w.postMessage(plant);
  });
}
