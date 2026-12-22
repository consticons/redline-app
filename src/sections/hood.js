import { PLANTS } from '../plants/index.js';
export const TRIANGLES = 517244; // all four plants from buildPlant(), standby machines included
export function initHood() {
  const eq = PLANTS.reduce((s, p) => s + p.eq.filter((e) => !e.hidden).length, 0), li = PLANTS.reduce((s, p) => s + p.pipes.length, 0); const f = document.querySelector('#facts');
  for (const [n, t] of [[4, 'plants, each from one short data file'], [eq, 'machines, all built by code'], [li, 'lines, each with a route in 3D and on paper'], [TRIANGLES.toLocaleString('en-US'), 'triangles, none of them from a model file']]) { const d = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span'); b.textContent = typeof n === 'number' ? n : n; s.textContent = t; d.append(b, s); f.append(d); }
  const row = [['k', '{ '], ['s', "id: 'L-201'"], ['k', ', dn: '], ['s', '200'], ['k', ', svc: '], ['s', "'cw'"], ['k', ', main: '], ['s', '1'], ['k', ',\n  a: '], ['r', "'P-201.out'"], ['k', ', b: '], ['r', "'CH-102.cwi'"], ['k', ',\n  p3: '], ['s', "'y3.6 z.9 x-2.1 z4.72 y.92'"], ['k', ',\n  p2: '], ['s', "'y430 x800'"], ['k', ' }']]; const c = document.querySelector('#code'); for (const [k, t] of row) { const s = document.createElement('span'); s.className = k; s.textContent = t; c.append(s); }
}
