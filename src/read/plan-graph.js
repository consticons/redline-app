// One page as the drawing graph that the app uses today: read, turned into a plant,
// and the plant turned into a graph. -> { graph, uncertain, view } or null if nothing was found.
import { toGraph } from '../model/bridge.js';
import { counter, readDrawing } from './drawing.js';
import { group } from './index.js';

export function planGraph(raw) {
  const ids = counter(), found = readDrawing(raw, { sheet: 's-1', ids }), [, , w, h] = raw.box ?? [0, 0, 1600, 900], t = found.title ?? {};
  if (!found.items.some((i) => i.kind === 'equipment') || !found.pipes.length) return null;
  const plant = { format: 'redline', version: 2, id: `plant-${Math.random().toString(36).slice(2, 10)}`, name: (t.name || 'My plant').slice(0, 80), sources: [], sheets: [{ id: 's-1', size: [w, h], ...(t.number ? { number: t.number } : {}) }], items: found.items, lines: found.lines, pipes: found.pipes, signals: found.signals, links: [], groups: [], doubts: found.doubts };
  group(plant, ids);
  const { graph, uncertain } = toGraph(plant), machines = new Set(graph.equipment.map((e) => e.tag));
  if (!graph.lines.length) return null;
  const { w: W, h: H } = graph.sheet, f = Math.min(W / w, H / h);
  // Only doubts about machines are shown. The others stay in the plant.
  return { graph, tagged: found.items.filter((i) => i.kind === 'equipment' && i.tag).length, uncertain: uncertain.filter((u) => machines.has(u.where)), view: [-(W - w * f) / 2 / f, -(H - h * f) / 2 / f, W / f, H / f] };
}
