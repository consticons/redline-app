// How well was a drawing read? Compares a reading with the known answer.
// node app/score.mjs cooling my-reading.json
import fs from 'fs';
const [id, file] = process.argv.slice(2), read = (f) => JSON.parse(fs.readFileSync(f));
const truth = read(`fixtures/${id}/graph.json`), got = read(file);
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
const compare = (name, want, have) => {
  const miss = [...want].filter((x) => !have.has(x)), extra = [...have].filter((x) => !want.has(x)), hit = want.size - miss.length;
  console.log(`${name}: ${hit} of ${want.size} found, ${extra.length} invented`); if (miss.length) console.log('   missing ', miss.join(', ')); if (extra.length) console.log('   invented', extra.join(', '));
  return want.size + extra.length ? hit / (want.size + extra.length) : 1;
};
const a = compare('Machines', new Set(real(truth.equipment).map((e) => e.tag)), new Set(real(got.equipment).map((e) => e.tag)));
const b = compare('Machine types', new Set(real(truth.equipment).map((e) => `${e.tag} ${e.type}`)), new Set(real(got.equipment).map((e) => `${e.tag} ${e.type}`)));
const c = compare('Connections', links(truth), links(got));
const v = (g) => real(g.valves || []).filter((x) => x.kind === 'control').length;
console.log(`Control valves: ${v(got)} read, ${v(truth)} on the drawing`);
console.log(`Score ${Math.round(((a + b + 2 * c) / 4) * 100)} of 100`);
