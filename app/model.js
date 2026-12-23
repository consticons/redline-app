// What sim.js needs to know about a plant, straight from the graph and without
// building anything in 3D. Good enough for solve() and rank().
import { TYPES } from '../src/scene/types.js';

export function model(graph) {
  const eq = graph.equipment.map((e) => ({ tag: e.tag, name: e.name, type: e.type, cat: TYPES[e.type], fix: !!e.standby, mtbf: e.mtbf }));
  return {
    eq, by: Object.fromEntries(eq.map((e) => [e.tag, e])),
    valves: (graph.valves || []).map((v) => ({ tag: v.tag, name: v.name || v.tag, listed: !!v.tag })),
    services: graph.services, needs: graph.needs || {}, stops: graph.stops, product: graph.product,
  };
}
