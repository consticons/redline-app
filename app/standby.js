// "Redline finds the fix": adds a second machine next to a weak one, connected
// to the same lines. Returns a new graph, the old one stays as it is.
import { TYPES } from '../src/scene/types.js';
import { low } from '../src/names.js';
import { model } from './model.js';
import { MAX_PARTS } from './adapter.js';
import * as sim from '../src/engine/sim.js';

export function suggestStandby(graph, tag) {
  const g = structuredClone(graph), e = g.equipment.find((x) => x.tag === tag);
  if (!e) return null; // a valve, for example: there the fix is a bypass, not a second machine
  const ins = g.lines.filter((l) => l.to.tag === tag && !l.standby), outs = g.lines.filter((l) => l.from.tag === tag && !l.standby);
  const groups = Object.values(g.services).flatMap((s) => s.groups || []).filter((q) => q.m[tag]);
  if (!ins.length && !outs.length || !groups.length) return null; // a compressor may draw air from the room and have no inlet line

  // a free spot below or above
  const [w, h] = TYPES[e.type].size2(e.options || {});
  const apart = (y, dx, dy) => g.equipment.every((x) => { const [a, b] = TYPES[x.type].size2(x.options || {}); return Math.abs(x.x - e.x) > (w + a) / 2 + dx || Math.abs(x.y - y) > (h + b) / 2 + dy; }), free = (y, dx = 20, dy = 24) => y > h / 2 + 20 && y < 880 - h / 2 && apart(y, dx, dy);
  const spots = [1, -1, 1.5, -1.5, 2, -2, 2.5, -2.5, 3, -3, 4, -4, 5, -5].map((k) => e.y + k * (h + 62)), below = spots[0], close = Array.from({ length: 170 }, (_, i) => e.y + (i % 2 ? -5 : 5) * (i >> 1));
  const y = spots.find((v) => free(v)) ?? close.find((v) => free(v, 12, 20)) ?? close.find((v) => free(v, 6, 8)) ?? (below <= 880 && apart(below, 0, 0) ? below : null); // rather at the edge than none, but never on top of another machine
  if (y === null) return null; // a tall column, for example: a second one does not fit on the sheet
  const names = new Set([...g.equipment, ...(g.valves || [])].map((x) => x.tag)), spare = [...'BCDEFGH'].map((c) => tag.replace(/[A-H]$/, '') + c).find((n) => !names.has(n));
  if (!spare) return null;
  const { reserve, ...same } = e;
  g.equipment.push({ ...same, tag: spare, name: /^Standby /.test(e.name) ? e.name : `Standby ${low(e.name)}`.replace(/ (\d+|[A-H])$/, ''), y, standby: true });

  const branch = (l, atEnd) => {
    const p = atEnd ? l.path : l.path.slice().reverse(), port = p[p.length - 1], before = p[p.length - 2]; // port on the old machine and the corner before it
    const S = [(port[0] + before[0]) / 2, (port[1] + before[1]) / 2], goal = [port[0], port[1] + (y - e.y)], level = Math.abs(port[1] - before[1]) < 1e-6;
    const side = S[0] + (level ? 0 : (port[0] >= e.x ? 1 : -1) * (w / 2 + 24)); // walk around the old machine
    const path = level ? [S, [S[0], goal[1]], goal] : [S, [side, S[1]], [side, goal[1] + Math.sign(before[1] - port[1]) * 24], [goal[0], goal[1] + Math.sign(before[1] - port[1]) * 24], goal];
    const here = { line: l.id }, there = { ...(atEnd ? l.to : l.from), tag: spare };
    g.lines.push({ id: `${l.id}-${spare}`, dn: l.dn, service: l.service, main: l.main, standby: true, from: atEnd ? here : there, to: atEnd ? there : here, path: atEnd ? path : path.slice().reverse() });
  };
  ins.forEach((l) => branch(l, true)); outs.forEach((l) => branch(l, false));
  if (g.equipment.length + g.lines.length + (g.valves || []).length > MAX_PARTS) return null; // the view could not show the plant any more
  for (const q of groups) q.fix = { ...(q.fix || {}), [spare]: q.m[tag] };
  for (const k of ['needs', 'stops']) if (g[k]?.[tag]) g[k][spare] = g[k][tag].slice(); // the same machine needs the same things
  return { graph: g, tag: spare };
}

// A graph carries at most one proposal at a time: parts marked `standby`.
export function dropStandby(graph) { // the plant without the proposal
  const g = structuredClone(graph);
  const gone = g.equipment.filter((e) => e.standby).map((e) => e.tag);
  for (const k of ['equipment', 'lines', 'valves']) g[k] &&= g[k].filter((x) => !x.standby);
  for (const k of ['needs', 'stops']) for (const t of gone) if (g[k]) delete g[k][t];
  for (const s of Object.values(g.services)) for (const q of s.groups || []) delete q.fix;
  return g;
}
export function keepStandby(graph) { // the proposal becomes a normal part of the plant
  const g = structuredClone(graph);
  for (const e of g.equipment) if (e.standby) e.reserve = true; // it still only steps in for a partner that is down
  for (const k of ['equipment', 'lines', 'valves']) for (const x of g[k] || []) delete x.standby;
  const branches = new Set(Object.values(g.services).flatMap((s) => s.groups || []).flatMap((q) => Object.keys(q.m)));
  for (const [k, s] of Object.entries(g.services)) for (const q of s.groups || []) if (q.fix) {
    q.m = { ...q.m, ...q.fix }; q.spare = [...(q.spare || []), ...Object.keys(q.fix)]; delete q.fix;
    if (!branches.has(k)) for (const e of g.equipment) if (e.tag in q.m) e.capacity ??= q.m[e.tag]; // one more machine must not change what each of them can carry
  }
  return g;
}
export const hasStandby = (graph) => graph.equipment.some((e) => e.standby);

// Prepares the fix for the weakest machine, so that it can be shown without a wait.
export function withStandby(graph, can = () => true) { // can(graph, tag): is a second machine something to propose here?
  if (hasStandby(graph)) return graph;
  for (const r of sim.rank(model(graph))) { if (r.lost < 0.005) break; const s = can(graph, r.tag) && suggestStandby(graph, r.tag); if (s) return s.graph; }
  return graph;
}
