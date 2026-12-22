// "Redline finds the fix": adds a second machine next to a weak one, connected
// to the same lines. Returns a new graph, the old one stays as it is.
import { TYPES } from '../src/scene/types.js';

export function suggestStandby(graph, tag) {
  const g = structuredClone(graph), e = g.equipment.find((x) => x.tag === tag);
  if (!e) return null; // a valve, for example: there the fix is a bypass, not a second machine
  const ins = g.lines.filter((l) => l.to.tag === tag && !l.standby), outs = g.lines.filter((l) => l.from.tag === tag && !l.standby);
  const groups = Object.values(g.services).flatMap((s) => s.groups || []).filter((q) => q.m[tag]);
  if (!ins.length && !outs.length || !groups.length) return null; // a compressor may draw air from the room and have no inlet line

  // a free spot below or above
  const [w, h] = TYPES[e.type].size2(e.options || {});
  const free = (y) => y > h / 2 + 20 && y < 880 - h / 2 && g.equipment.every((x) => { const [a, b] = TYPES[x.type].size2(x.options || {}); return Math.abs(x.x - e.x) > (w + a) / 2 + 20 || Math.abs(x.y - y) > (h + b) / 2 + 24; });
  const y = [1, -1, 2, -2, 3, -3].map((k) => e.y + k * (h + 62)).find(free) ?? e.y + h + 62;
  const names = new Set([...g.equipment, ...(g.valves || [])].map((x) => x.tag)), spare = [...'BCDEFGH'].map((c) => tag.replace(/A$/, '') + c).find((n) => !names.has(n));
  g.equipment.push({ ...e, tag: spare, name: `Standby ${e.name[0].toLowerCase()}${e.name.slice(1)}`, y, standby: true });

  const branch = (l, atEnd) => {
    const p = atEnd ? l.path : l.path.slice().reverse(), port = p[p.length - 1], before = p[p.length - 2]; // port on the old machine and the corner before it
    const S = [(port[0] + before[0]) / 2, (port[1] + before[1]) / 2], goal = [port[0], port[1] + (y - e.y)], level = Math.abs(port[1] - before[1]) < 1e-6;
    const side = S[0] + (level ? 0 : (port[0] >= e.x ? 1 : -1) * (w / 2 + 24)); // walk around the old machine
    const path = level ? [S, [S[0], goal[1]], goal] : [S, [side, S[1]], [side, goal[1] + Math.sign(before[1] - port[1]) * 24], [goal[0], goal[1] + Math.sign(before[1] - port[1]) * 24], goal];
    const here = { line: l.id }, there = { ...(atEnd ? l.to : l.from), tag: spare };
    g.lines.push({ id: `${l.id}-${spare}`, dn: l.dn, service: l.service, main: l.main, standby: true, from: atEnd ? here : there, to: atEnd ? there : here, path: atEnd ? path : path.slice().reverse() });
  };
  ins.forEach((l) => branch(l, true)); outs.forEach((l) => branch(l, false));
  for (const q of groups) q.fix = { ...(q.fix || {}), [spare]: q.m[tag] };
  return { graph: g, tag: spare };
}
