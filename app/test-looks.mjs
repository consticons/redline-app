// What only makes the 3D plant look right: posts under the pipes and soft shadows.
import fs from 'fs'; import { layout, MAX_PARTS } from './adapter.js'; import { derive } from './dependencies.js'; import { resolve } from '../src/plants/index.js';
import { solids, assemble, applyAO } from '../src/scene/build.js'; import { shade } from '../src/scene/shade.js';
let bad = 0; const check = (ok, text) => { if (!ok) { bad++; console.log('  ', text); } };

function look(name, graph, full = true) {
  const raw = layout(graph, { gaps: [1.7] }).raw, plant = resolve(raw), posts = raw.props.flatMap((p) => p.o.posts.map((q) => ({ ...q, x: q.x + p.at[0] })));
  check(raw.eq.length + raw.pipes.length + raw.valves.length + raw.props.length <= MAX_PARTS, `${name}: too many parts`);
  if (!full) return posts;
  const g = solids(plant); let r = g.next(); while (!r.done) r = g.next(); const b = assemble(plant, r.value), soft = shade(plant, r.value);
  check(applyAO(b, soft) && soft.some((v) => v < 120) && soft.some((v) => v > 240), `${name}: no soft shadows`);
  for (const p of posts) {
    for (const e of b.els) if (e?.kind === 'eq' && !e.hidden) check(!(p.x > e.box.min.x && p.x < e.box.max.x && p.z > e.box.min.z && p.z < e.box.max.z && e.box.min.y < p.top), `${name}: a post stands in ${e.tag}`);
    const runs = plant.pipes.flatMap((q) => q.p3.slice(1).map((c, i) => ({ q, lo: c.map((v, k) => Math.min(v, q.p3[i][k])), hi: c.map((v, k) => Math.max(v, q.p3[i][k])) })));
    for (const { q, lo, hi } of runs) check(!(p.x > lo[0] - q.r && p.x < hi[0] + q.r && p.z > lo[2] - q.r && p.z < hi[2] + q.r && lo[1] - q.r < p.top - 0.03), `${name}: a post stands in ${q.id}`);
    for (const [k, off, y] of p.arms) { const x = p.x + (k ? off : 0), z = p.z + (k ? 0 : off); check(runs.some(({ q, lo, hi }) => Math.abs(lo[1] - q.r - y) < 0.01 && x > lo[0] - 0.02 && x < hi[0] + 0.02 && z > lo[2] - 0.02 && z < hi[2] + 0.02), `${name}: an arm holds nothing`); }
  }
  return posts;
}
for (const id of ['skid', 'cooling', 'pharma', 'distillation', 'hydrogen']) { const n = look(id, derive(JSON.parse(fs.readFileSync(new URL(`../fixtures/${id}/graph.json`, import.meta.url)))).graph).length; check(n > 3, `${id}: only ${n} posts`); }
const pump = (i) => ({ tag: `P-${i}`, type: 'pump', name: 'Pump', x: 80 + (i % 12) * 130, y: 100 + Math.floor(i / 12) * 160 }), line = (i, a, b) => ({ id: `L-${i}`, dn: 100, service: 's', main: true, from: { tag: `P-${a}`, port: 'out' }, to: { tag: `P-${b}`, port: 'in' }, path: [[0, 0], [1, 1]] });
look('one machine', { name: 'x', equipment: [pump(0)], lines: [], services: {}, product: 's' });
check(look('a full stage', { name: 'x', equipment: Array.from({ length: 60 }, (_, i) => pump(i)), lines: Array.from({ length: 67 }, (_, i) => (i < 59 ? line(i, i, i + 1) : line(i, 0, 1))), services: {}, product: 's' }, false).length === 0, 'posts without room for them');
console.log(bad ? `${bad} findings` : 'posts and shadows: fine'); if (bad) process.exit(1);
