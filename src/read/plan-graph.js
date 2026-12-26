// One page as the drawing graph that the app uses today: read, turned into a plant,
// and the plant turned into a graph. -> { graph, uncertain, view } or null if nothing was found.
import { toGraph } from '../model/bridge.js';
import { counter, readDrawing } from './drawing.js';
import { group } from './index.js';

export function planGraph(raw) {
  const ids = counter(), found = readDrawing(raw, { sheet: 's-1', ids }), [, , w, h] = raw.box ?? [0, 0, 1600, 900], t = found.title ?? {};
  if (!found.items.some((i) => i.kind === 'equipment')) return { none: true };
  if (!found.pipes.length) return null;
  const plant = { format: 'redline', version: 2, id: `plant-${Math.random().toString(36).slice(2, 10)}`, name: (t.name || 'My plant').slice(0, 80), sources: [], sheets: [{ id: 's-1', size: [w, h], ...(t.number ? { number: t.number } : {}) }], items: found.items, lines: found.lines, pipes: found.pipes, signals: found.signals, links: [], groups: [], doubts: found.doubts };
  group(plant, ids);
  const { graph, uncertain, ids: from } = toGraph(plant), machines = new Set(graph.equipment.map((e) => e.tag));
  // How many spares have to run is only a guess here, so the app asks and shows its answer as assumed.
  const guessed = new Set(plant.groups.flatMap((g) => g.items)), own = new Set(plant.items.filter((i) => i.props?.capacity).map((i) => i.id));
  for (const e of graph.equipment) if (guessed.has(from.get(e.tag)) && !own.has(from.get(e.tag))) delete e.capacity;
  headers(graph); loops(graph);
  const lost = connected(graph); fit(graph, uncertain, MOST - ROOM);
  if (!graph.lines.length) return null;
  const parts = graph.equipment.length + graph.lines.length + graph.valves.length; if (parts > MOST) return { tooMany: parts };
  const { w: W, h: H } = graph.sheet, f = Math.min(W / w, H / h);
  return { graph, tagged: found.items.filter((i) => i.kind === 'equipment' && i.tag).length, uncertain: [...uncertain.filter((u) => machines.has(u.where)), ...summed(uncertain.filter((u) => !machines.has(u.where))), ...lost], view: [-(W - w * f) / 2 / f, -(H - h * f) / 2 / f, W / f, H / f] };
}
// A large sheet has hundreds of doubts about its lines. Each kind is said once, with how often.
function summed(notes) {
  const count = new Map(); for (const u of notes) count.set(u.text, (count.get(u.text) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).map(([text, n]) => ({ where: 'Plant', text: n > 1 ? `${text} (${n} places)` : text }));
}

// The plant view cannot build a header with two open ends. Such a header starts or
// ends at one of its branches instead: the branch and one half of the header become
// one line, the other half keeps the open end and joins it. What is connected to
// what stays the same.
export function headers(graph) {
  const open = (E) => !E.tag && !E.line, byId = new Map(graph.lines.map((l) => [l.id, l]));
  const hangs = (l, on, seen = new Set()) => on.includes(l.id) || [l.from, l.to].some((E) => E.line && !seen.has(E.line) && seen.add(E.line) && hangs(byId.get(E.line), on, seen));
  for (let changed = true; changed;) {
    changed = false;
    for (const a of graph.lines) {
      if (!open(a.from) || !open(a.to)) continue;
      // A branch that feeds the header is taken first, then one that leads somewhere.
      const branches = ['to', 'from'].flatMap((end) => graph.lines.map((b) => [b, end])).filter(([b, end]) => { const E = b[end === 'to' ? 'from' : 'to']; return b !== a && b[end].line === a.id && !(E.line && hangs(byId.get(E.line), [a.id, b.id])); });
      const useful = branches.find(([b, end]) => !open(b[end === 'to' ? 'from' : 'to'])), pick = useful ?? branches[0];
      if (!pick) continue;
      const [b, end] = pick, feeds = end === 'to', whole = a.path, [head, tail, at] = cut(whole, feeds ? b.path.at(-1) : b.path[0]);
      // What hangs on the branch goes with it, into the line that now holds its path.
      const onB = graph.lines.flatMap((c) => (c === a || c === b ? [] : ['from', 'to'].filter((side) => c[side].line === b.id).map((side) => [c, side])));
      for (const c of graph.lines) for (const side of ['from', 'to']) if (c !== a && c !== b && c[side].line === a.id) { const t = cut(whole, side === 'from' ? c.path[0] : c.path.at(-1))[2]; if (feeds ? t < at : t > at) c[side] = { line: b.id }; }
      if (feeds) { a.path = [...b.path, ...tail.slice(1)]; b.path = head; [a.from, b.from, b.to] = [b.from, a.from, { line: a.id }]; }
      else { a.path = [...head.slice(0, -1), ...b.path]; b.path = tail; [a.to, b.to, b.from] = [b.to, a.to, { line: a.id }]; }
      for (const [c, side] of onB) c[side] = { line: a.id };
      // The half that keeps the open end is a piece of the header and keeps its size and medium.
      for (const k of ['dn', 'medium', 'main', 'service']) if (a[k] === undefined) delete b[k]; else b[k] = a[k];
      if (!feeds && graph.goal === a.id) graph.goal = b.id; // the open outlet moved there
      for (const v of graph.valves) if (v.line === a.id || v.line === b.id) v.line = away(a.path, v) <= away(b.path, v) ? a.id : b.id;
      if (!useful) { // the branch ends in the open too: the header takes it in, and it is gone as a line of its own
        for (const c of graph.lines) for (const side of ['from', 'to']) if (c !== b && c[side].line === b.id) c[side] = { line: a.id };
        for (const v of graph.valves) if (v.line === b.id) v.line = a.id;
        graph.lines = graph.lines.filter((l) => l !== b);
      }
      changed = true;
      if (!useful) break; // the list of lines has changed
    }
  }
}
// A loop that leaves a line and comes back to it can be too small to be built.
// What branches off the loop is joined to the line itself, so that it can be built.
export function loops(graph) {
  const onto = new Map(graph.lines.filter((l) => l.from.line && l.from.line === l.to.line).map((l) => [l.id, l.from.line]));
  for (const l of graph.lines) for (const side of ['from', 'to']) for (let n = 0; n < onto.size && onto.has(l[side].line) && onto.get(l[side].line) !== l.id; n++) l[side] = { line: onto.get(l[side].line) };
  // A loop with no valve and no takeoff has nothing that could fail, and may have no length in 3D.
  const used = new Set([...graph.valves.map((v) => v.line), ...graph.lines.flatMap((l) => [l.from.line, l.to.line])]);
  graph.lines = graph.lines.filter((l) => !onto.has(l.id) || used.has(l.id));
}
// The point of a path that is closest to q: how far off it is, and how far along.
function near(path, [x, y]) {
  let best = { off: Infinity }, run = 0;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1], dx = path[i][0] - ax, dy = path[i][1] - ay, long = Math.hypot(dx, dy), t = long ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / long ** 2)) : 0, off = Math.hypot(x - ax - t * dx, y - ay - t * dy);
    if (off < best.off) best = { off, i, at: run + t * long, point: [ax + t * dx, ay + t * dy] };
    run += long;
  }
  return best;
}
const cut = (path, q) => { const { i, at, point } = near(path, q); return [[...path.slice(0, i), point], [point, ...path.slice(i)], at]; };
const away = (path, v) => near(path, [v.x, v.y]).off;

// Pipes that reach no machine, not even over another pipe, carry nothing that the
// plant could show. They would each have to be corrected by hand.
export function connected(graph) {
  const up = new Map(graph.lines.map((l) => [l.id, l.id])), root = (id) => { while (up.get(id) !== id) id = up.get(id); return id; };
  for (const l of graph.lines) for (const E of [l.from, l.to]) if (E.line && up.has(E.line)) up.set(root(l.id), root(E.line));
  const used = new Set(graph.lines.filter((l) => l.from.tag || l.to.tag).map((l) => root(l.id)));
  const lines = graph.lines.length, valves = graph.valves.length;
  graph.lines = graph.lines.filter((l) => used.has(root(l.id)));
  const left = new Set(graph.lines.map((l) => l.id)); graph.valves = graph.valves.filter((v) => left.has(v.line));
  const gone = lines - graph.lines.length;
  return gone ? [{ where: 'Plant', text: `${gone} lines and ${valves - graph.valves.length} valves that reach no machine are left out.` }] : [];
}
// The plant view shows at most 127 parts. Large sheets have far more hand valves
// than anything else, so these are left out, those without a tag first.
const MOST = 127, ROOM = 10; // room for the standby machines that the failure view adds
export function fit(graph, uncertain, most = MOST) {
  const over = graph.equipment.length + graph.lines.length + graph.valves.length - most; if (over <= 0) return;
  const hand = graph.valves.filter((v) => v.kind === 'hand').sort((a, b) => !!a.tag - !!b.tag).slice(0, over), gone = new Set(hand);
  if (!hand.length) return;
  graph.valves = graph.valves.filter((v) => !gone.has(v));
  uncertain.push({ where: 'Plant', text: `${hand.length} hand valves are left out, the plant view shows at most ${MOST} parts, standby machines included.` });
}
