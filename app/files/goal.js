// What is the plant for? derive() finds that out if the product ends somewhere.
// In a closed loop it does not: then the machine that most others work for is
// taken, and the editor asks. Returns what readFile() returns.
import { derive } from '../dependencies.js';
import { model } from '../model.js';
import { rank, solve } from '../../src/engine/sim.js';

const ASIDE = /return|vent|drain|condensate|waste|flare|exhaust|sewer|rücklauf|kondensat|abwasser|abluft|abgas|entlüft/i; // leaves the plant, but is not what it is for
const LAST = ['hx', 'stx', 'tank', 'hdrum', 'filter', 'pump']; // rarely the purpose, the later the less

export function aim({ graph, uncertain, ...rest }) {
  if (graph.goal) return { graph, uncertain, ...rest };
  const look = (goal) => { try { const g = derive({ ...graph, ...(goal ? { goal } : {}) }).graph, m = model(g); if (!g.product || solve(m).out < 0.5) return null; return { goal: goal ?? g.goal, count: rank(m).filter((r) => r.lost > 0.005).length }; } catch { return null; } };
  const now = look(), line = now && graph.lines.find((l) => l.id === now.goal), last = now && graph.equipment.find((e) => e.tag === now.goal);
  if (now?.count && !ASIDE.test(line?.to.label ?? last?.name ?? '')) return { graph, uncertain, ...rest };
  const open = graph.lines.filter((l) => l.to.label !== undefined && !ASIDE.test(l.to.label)).map((l) => l.id), fed = graph.equipment.filter((e) => !ASIDE.test(e.name) && graph.lines.some((l) => l.to.tag === e.tag));
  const worth = (id) => LAST.indexOf(fed.find((e) => e.tag === id)?.type), best = [...open, ...fed.map((e) => e.tag)].map(look).filter((x) => x?.count).sort((a, b) => b.count - a.count || worth(a.goal) - worth(b.goal))[0];
  if (!best) return { graph, uncertain, ...rest };
  return { graph: { ...graph, goal: best.goal }, uncertain: [...uncertain, { where: 'Plant', text: `The drawing does not say what the plant is for. ${best.goal} is assumed, you can change it.` }], ...rest };
}
