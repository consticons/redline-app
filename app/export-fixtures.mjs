// Writes the four example plants as drawing graphs plus the results they must give.
import fs from 'fs';
import { PLANTS } from '../src/plants/index.js';
import * as sim from '../src/engine/sim.js';

const r = (v) => Math.round(v * 1000) / 1000;
const port = (s) => (typeof s === 'string' ? s.split('.')[1] : null);
const end = (tag, n, alt, joint, label) => (tag ? { tag, port: n, ...(alt ? { port2: alt } : {}) } : joint ? { line: joint.id } : { label: label || 'Open end' });

for (const p of PLANTS) {
  const dir = `fixtures/${p.id}`;
  fs.mkdirSync(dir, { recursive: true });
  const graph = {
    id: p.id, name: p.name, drawing: p.drawing, outputName: p.outputName, sheet: { w: 1600, h: 900 },
    equipment: p.eq.filter((e) => !e.hidden).map((e) => {
      const { psv, use, y, ...o } = e.o; // y lifts a machine onto a steel frame, which a drawing does not show
      return { tag: e.tag, type: e.type, name: e.name, x: e.p2[0], y: e.p2[1], ...(e.cat.vessel ? { reliefValve: !!psv } : {}), ...(e.fix ? { standby: true } : {}), ...(Object.keys(o).length ? { options: o } : {}) };
    }),
    lines: p.pipes.map((q) => ({
      id: q.id, dn: q.dn, service: q.svc, main: !!q.main, ...(q.fix ? { standby: true } : {}),
      from: end(q.from, port(q.a), q.a2, q.ja, q.start2), to: end(q.to, port(q.b), q.to2 || q.b2, q.jb, q.end2), path: q.p2,
    })),
    valves: p.valves.map((v) => ({ line: v.on, x: v.p2[0], y: v.p2[1], kind: v.t === 'ctrl' ? 'control' : 'hand', ...(v.listed ? { tag: v.tag, name: v.name } : {}), ...(v.fix ? { standby: true } : {}) })),
    instruments: p.inst.map(([letters, number, x, y, tx, ty]) => ({ letters, number, x, y, tx, ty })),
    services: p.services, needs: p.needs, ...(p.stops ? { stops: p.stops } : {}), product: p.product, why: p.why,
  };
  const b = sim.bottleneck(p);
  const expected = {
    rank: sim.rank(p).map((x) => ({ tag: x.tag, lost: r(x.lost), risk: r(x.score) })),
    rankWithStandby: sim.rank(p, true).map((x) => ({ tag: x.tag, lost: r(x.lost) })),
    noReliefValve: sim.unprotected(p),
    bottleneck: { kind: b.kind, what: b.id || b.tags, reachedAt: r(b.cap) },
    speeds: sim.velocities(p).map((v) => ({ line: v.id, dn: v.dn, speed: r(v.v), shareOfLimit: r(v.use) })),
  };
  fs.writeFileSync(`${dir}/graph.json`, JSON.stringify(graph, null, 1));
  fs.writeFileSync(`${dir}/expected.json`, JSON.stringify(expected, null, 1));
}
