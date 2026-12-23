// How well was a drawing read? The parts of a known answer that were found,
// missed or invented. Used by app/score.mjs and scripts/ai-check.mjs.

// The standby machine is not printed on the test drawings, so it does not count.
const real = (l) => l.filter((x) => !x.standby);

// Which machines hang together, no matter how the reader cut the lines into
// pieces: walk along every line and its branches until a machine is reached.
function links(g) {
  const lines = real(g.lines), tags = new Set(real(g.equipment).map((e) => e.tag)), of = {}, up = new Map(lines.map((l) => [l.id, l.id]));
  const root = (a) => { while (up.get(a) !== a) a = up.get(a); return a; };
  for (const l of lines) for (const E of [l.from, l.to]) if (E.line && up.has(E.line)) up.set(root(l.id), root(E.line));
  for (const l of lines) for (const E of [l.from, l.to]) if (tags.has(E.tag)) (of[root(l.id)] ??= new Set()).add(`${E.tag}${E === l.from ? ' out' : ' in'}`);
  const o = new Set(); for (const s of Object.values(of)) { const m = [...s]; for (const a of m) for (const b of m) if (a.endsWith(' out') && b.endsWith(' in')) o.add(`${a.slice(0, -4)} > ${b.slice(0, -3)}`); } return o;
}
const part = (name, want, have) => {
  const missing = [...want].filter((x) => !have.has(x)), invented = [...have].filter((x) => !want.has(x)), all = want.size + invented.length;
  return { name, of: want.size, found: want.size - missing.length, missing, invented, share: all ? (want.size - missing.length) / all : 1 };
};
const valves = (g) => real(g.valves || []).filter((x) => x.kind === 'control').length;

export function compare(truth, got) {
  const tags = (g) => new Set(real(g.equipment).map((e) => e.tag)), types = (g) => new Set(real(g.equipment).map((e) => `${e.tag} ${e.type}`));
  const machines = part('Machines', tags(truth), tags(got)), kinds = part('Machine types', types(truth), types(got)), connections = part('Connections', links(truth), links(got));
  return { machines, kinds, connections, valves: { read: valves(got), of: valves(truth) }, score: Math.round(((machines.share + kinds.share + 2 * connections.share) / 4) * 100) };
}
