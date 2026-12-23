// Redline JSON: a drawing graph as in app/drawing.schema.json, either on its own
// or in the wrapper that the export writes.
import { FileError } from './error.js';
import { repair } from './repair.js';

export function fromJson(text) {
  let data;
  try { data = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new FileError('This JSON file is damaged or not complete.'); }
  const graph = data?.graph ?? data;
  if (!graph || typeof graph !== 'object' || !('equipment' in graph)) throw new FileError('This JSON file holds no plant from Redline.');
  return repair(graph, data.uncertain);
}

// What a saved file looks like. The proposed standby machine is left out, it is not part of the plant.
export function toJson(graph, uncertain = []) {
  const { derived, ...whole } = graph, rest = derived ? { ...whole, services: {}, needs: {}, stops: {}, product: '' } : whole; // worked out again when the file is opened
  return `${JSON.stringify({ format: 'redline', version: 1, graph: { ...rest, equipment: graph.equipment.filter((e) => !e.standby).map(({ before, ...e }) => e), lines: graph.lines.filter((l) => !l.standby).map((l) => ({ ...l, from: plain(l.from), to: plain(l.to), drawn: undefined })), valves: graph.valves.filter((v) => !v.standby).map((v) => ({ ...v, drawn: undefined })) }, ...(uncertain.length ? { uncertain } : {}) }, null, 1)}\n`;
}
const plain = ({ before, ...E }) => E; // notes of the editor
