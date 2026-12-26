// Small plants for the tests, written as rows of parts along the flow:
//   sample({ T1: 'tank', P1: 'pump', T2: 'tank' }, ['T1 P1 T2'])
// `E1.2` is side 2 of a heat exchanger. A part can be `{ type, ... }` with more
// fields. Names nobody described are junctions.
import { CATALOG } from '../model/catalog.js';

export function sample(parts, rows, more = {}) {
  const origin = { '*': { by: 'drawing', sure: 1 } }, items = new Map(), pipes = [];
  const add = (id, part) => { const { type, ...rest } = typeof part === 'string' ? { type: part } : part; items.set(id, { id, tag: id, kind: CATALOG[type].kind, type, ports: [], origin, ...rest }); };
  for (const id in parts) add(id, parts[id]);
  for (const row of rows) { const [way, dn] = row.split('@'), stops = way.trim().split(/\s+/);
    for (let i = 1; i < stops.length; i++) { const id = `${stops[i - 1]}-${stops[i]}`.replaceAll('.', '_') + (pipes.some((p) => p.id === `${stops[i - 1]}-${stops[i]}`.replaceAll('.', '_')) ? `_${pipes.length}` : '');
      const end = (text, role) => { const [item, side] = text.split('.'); if (!items.has(item)) add(item, 'junction'); const it = items.get(item); if (it.kind === 'junction') return { item }; const port = `${role}${it.ports.length}`; it.ports.push({ id: port, role, circuit: Number(side ?? 1) }); return { item, port }; };
      pipes.push({ id, from: end(stops[i - 1], 'out'), to: end(stops[i], 'in'), props: { dn: Number(dn ?? 50) }, origin }); } }
  return { format: 'redline', version: 2, id: 'sample', name: 'Sample', sources: [], sheets: [], items: [...items.values()], lines: [], pipes, signals: [], links: [], groups: [], doubts: [], ...more };
}
export const group = (needed, ...items) => ({ id: `g-${items.join('-')}`, items, needed, origin: { '*': { by: 'drawing', sure: 1 } } });
export const signal = (from, kind, to) => ({ id: `${from}-${kind}-${to}`, from, to, kind });
export const drawn = { '*': { by: 'drawing', sure: 1 } };
