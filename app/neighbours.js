// What stands before and after a part, following the pipes over their branches.
// Returns { before, after }, each a list of { tag } for a part or { label } for a way out of the drawing.
export function neighbours(g, tag) {
  const lines = g.lines, on = (id) => lines.filter((l) => l.from.line === id || l.to.line === id), valve = (g.valves || []).find((v) => v.tag === tag), at = valve && lines.find((l) => l.id === valve.line);
  // way: which end the flow comes from. A pipe that joins this one also brings something, one that leaves it also takes something.
  const follow = (first, way) => {
    const back = way === 'from' ? 'to' : 'from', seen = new Set(), found = new Map(), todo = [...first];
    while (todo.length) {
      const l = todo.pop(); if (!l || seen.has(l)) continue; seen.add(l);
      const E = l[way]; if (E.tag) { if (E.tag !== tag) found.set(E.tag, { tag: E.tag }); } else if (E.line) todo.push(lines.find((x) => x.id === E.line)); else if (E.label && E.label !== 'Open end') found.set(` ${E.label}`, { label: E.label });
      todo.push(...on(l.id).filter((x) => x[back].line === l.id));
    }
    return [...found.values()];
  };
  return { before: follow(at ? [at] : lines.filter((l) => l.to.tag === tag), 'from'), after: follow(at ? [at] : lines.filter((l) => l.from.tag === tag), 'to') };
}
