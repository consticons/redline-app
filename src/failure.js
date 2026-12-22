// Plays a failure on the stage: T runs from 0 to cascade.end. With r and H the
// flow comes back again, starting at the standby machine.
import { clamp } from './story.js';
export const SPEED = 9;
export function playFailure(stage, c, T, { keep = null, r = null, H = 0 } = {}) {
  const b = stage.b, X = stage.x, heal = r && H > 0;
  for (let i = 1; i < b.els.length; i++) { const e = b.els[i], x = X[i];
    if (e.kind === 'pipe') { const p = c?.pipes[e.tag]; x.inv = 0; if (heal && p) { const q = r.pipes[e.tag]; x.inv = 1; x.s0 = q.s; x.reach = Math.max(0, H - q.t) * SPEED; x.flow = 1; } else if (p && T > p.t) { x.s0 = p.s; x.reach = (T - p.t) * SPEED; x.flow = 0; } else { x.reach = 0; x.flow = 1; } }
    else { const t = c?.eq[e.tag]; let f = t === undefined || !c ? 0 : clamp((T - t) * 4); if (heal && r.eq[e.tag] !== undefined) f *= 1 - clamp((H - r.eq[e.tag]) * 4); if (keep === e.tag) f = 1; x.fail = f; x.run += ((f > 0.5 ? 0 : 1) - x.run) * 0.12; } }
}
export const reasons = (pl, sol, tag, t) => { if (t === tag) return 'Failed'; const need = [...(pl.needs[t] || []), ...(pl.stops?.[t] || [])].find((s) => sol.svc[s] < 0.05); return need ? `No ${pl.services[need].name.toLowerCase()}` : 'Stopped'; };
