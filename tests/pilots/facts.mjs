// What a reading says about a plan, no matter which reader made it: machines, the ways between them and
// instruments. Positions are those of the original page.
// Old readings are drawing graphs (version 1), new ones are plants (version 2, src/model/plant.schema.json).

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function along(path, p) { // how far along a path the point lies
  let best = Infinity, at = 0, run = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]], L = dist(a, b), t = L ? Math.min(1, Math.max(0, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L))) : 0, d = dist(p, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    if (d < best) { best = d; at = run + t * L; } run += L;
  } return at;
}

// Walks from every machine and every open end along the pipes until the next machine.
// edges: [from, to]. stops: nodes where a walk ends. Returns "A>B", with IN and OUT for what lies outside.
function ways(edges, stops, ends) {
  const next = new Map(), into = new Set(), out = new Set(), found = new Set();
  for (const [a, b] of edges) { (next.get(a) ?? next.set(a, []).get(a)).push(b); into.add(b); out.add(a); }
  const label = (n, side) => (stops.has(n) ? stops.get(n) : ends.has(n) ? side : null);
  for (const n of [...stops.keys(), ...[...ends].filter((e) => !into.has(e))]) {
    const from = label(n, 'IN'), seen = new Set([n]), todo = [...(next.get(n) ?? [])];
    while (todo.length) { const m = todo.pop(); if (seen.has(m)) continue; seen.add(m); if (stops.has(m)) { found.add(`${from}>${stops.get(m)}`); continue; } if (ends.has(m) || !next.has(m)) { found.add(`${from}>OUT`); continue; } todo.push(...next.get(m)); }
  }
  for (const w of [...found]) { const [a, b] = w.split('>'); if (a === b || (a === 'IN' && b === 'OUT')) found.delete(w); } return found;
}

function fromGraph(g, view) {
  const place = (x, y) => (view ? [view[0] + (x / 1600) * view[2], view[1] + (y / 900) * view[3]] : [x, y]), machines = g.equipment.filter((e) => !e.standby).map((e) => ({ id: e.tag, tag: e.tag, name: e.name, type: e.type, at: place(e.x, e.y) }));
  const stops = new Map(machines.map((m) => [m.id, m.id])), ends = new Set(), edges = [], lines = g.lines.filter((l) => !l.standby), on = new Map(lines.map((l) => [l.id, []]));
  for (const l of lines) for (const [E, k] of [[l.from, 'a'], [l.to, 'b']]) if (E.line && on.has(E.line)) { const o = lines.find((x) => x.id === E.line); on.get(E.line).push({ node: `${l.id}:${k}`, t: along(o.path, k === 'a' ? l.path[0] : l.path.at(-1)) }); }
  for (const l of lines) {
    const node = (E, k) => { if (E.tag && stops.has(E.tag)) return E.tag; const n = `${l.id}:${k}`; if (!E.line) ends.add(n); return n; }, chain = [node(l.from, 'a'), ...on.get(l.id).sort((p, q) => p.t - q.t).map((p) => p.node), node(l.to, 'b')];
    for (let i = 1; i < chain.length; i++) edges.push([chain[i - 1], chain[i]]);
  }
  return { machines, ways: ways(edges, stops, ends), instruments: (g.instruments ?? []).map((i) => `${i.letters}-${i.number}`), valves: (g.valves ?? []).length, doubts: null };
}

function fromPlant(p, sheet) {
  const here = (i) => !sheet || !i.sheet || i.sheet === sheet, items = p.items.filter(here), machines = items.filter((i) => i.kind === 'equipment' && !i.standby && !i.parent && i.type !== 'motor').map((i) => ({ id: i.id, tag: i.tag, name: [i.name, ...(i.printed ?? [])].filter(Boolean).join(' '), type: i.type, at: i.at, box: i.box }));
  const stops = new Map(machines.map((m) => [m.id, m.id])), ends = new Set(items.filter((i) => i.kind === 'connector').map((i) => i.id)), edges = [];
  for (const e of p.pipes) { edges.push([e.from.item, e.to.item]); if (e.both) edges.push([e.to.item, e.from.item]); }
  for (const l of p.links) edges.push([l.from, l.to]);
  return { machines, ways: ways(edges, stops, ends), instruments: items.filter((i) => i.kind === 'instrument').map((i) => i.tag ?? `${i.letters}-${i.loop}`), valves: items.filter((i) => i.kind === 'valve').length, doubts: p.doubts.length };
}

export const factsOf = (r, { view, sheet } = {}) => (r.format === 'redline' && r.version === 2 ? fromPlant(r, sheet) : fromGraph(r.graph ?? r, view));
