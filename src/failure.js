// Plays a failure on the stage: T runs from 0 to cascade.end. With r and H the
// flow comes back again, starting at the standby machine.
import { clamp } from './story.js'; import { low } from './names.js'; import { setOf, solve, nameOf } from './engine/sim.js';
export const SPEED = 9;
export function playFailure(stage, c, T, { keep = null, r = null, H = 0 } = {}) {
  const b = stage.b, X = stage.x, heal = r && H > 0, stays = setOf(keep);
  for (let i = 1; i < b.els.length; i++) { const e = b.els[i], x = X[i];
    if (e.kind === 'pipe') { const p = c?.pipes[e.tag]; x.inv = 0; if (heal && p && r.pipes[e.tag]) { const q = r.pipes[e.tag]; x.inv = 1; x.s0 = q.s; x.reach = Math.max(0, H - q.t) * SPEED; x.flow = 1; } else if (p && T > p.t) { x.s0 = p.s; x.reach = (T - p.t) * SPEED; x.flow = 0; } else { x.reach = 0; x.flow = 1; } }
    else { const t = c?.eq[e.tag]; let f = t === undefined || !c ? 0 : clamp((T - t) * 4); if (heal && r.eq[e.tag] !== undefined) f *= 1 - clamp((H - r.eq[e.tag]) * 4); if (stays.has(e.tag)) f = 1; x.fail = f; x.run += ((f > 0.5 ? 0 : 1) - x.run) * 0.12; } }
}
// The part whose failure alone stops this machine. Asked for every label in every picture, so the answer is kept.
const causes = new WeakMap();
function causeOf(pl, sol, down, t) {
  let known = causes.get(sol); if (!known) causes.set(sol, (known = new Map()));
  if (!known.has(t)) known.set(t, [...down].find((d) => solve(pl, new Set([d]), sol.fixed).eq[t] < 0.05));
  return known.get(t);
}
// Why a machine stopped, in a few words: the first of its services that went down.
export const reasons = (pl, sol, tag, t) => {
  if (setOf(tag).has(t)) return 'Failed';
  const S = pl.services, mine = (k) => S[k].groups.some((g) => t in g.m), when = (k) => sol.died?.[k]?.order ?? 0;
  const dead = [...(pl.needs[t] || []), ...(pl.stops?.[t] || [])].filter((k) => sol.svc[k] < 0.05).sort((a, b) => mine(a) - mine(b) || when(a) - when(b)), k = dead[0];
  if (!k) return 'Stopped';
  if (/^Flow from /.test(S[k].name)) { const from = causeOf(pl, sol, setOf(tag), t); return from ? `Waits for ${low(nameOf(pl, from))}` : 'Stopped'; } // a drawing gives its flows no names of their own
  const outlet = [S[k].upstream || []].flat().some(mine); // the way out of this machine
  return outlet || sol.died?.[k]?.blocked && mine(k) ? 'Nothing takes its flow' : `No ${low(S[k].name)}`;
};
