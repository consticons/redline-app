// What the calculation knows about a plant, in words, as the input of the AI
// evaluation. The AI never gets the drawing and never has to calculate.
import { prepare } from './index.js';
import { names, assumptions } from './text.js';
import { CATALOG } from '../model/catalog.js';

const SINGLES = 25, PAIRS = 8, MOST = 20, LONG = 55_000; // the function takes 60,000 characters, without the ids

export function facts(plant) {
  const P = prepare(plant), name = names(plant), ix = new Map(plant.items.map((i) => [i.id, i]));
  const label = (id) => name.get(id) ?? (ix.has(id) ? CATALOG[ix.get(id).type]?.label : 'pipe');
  const listed = (kind) => plant.items.filter((i) => i.kind === kind && !i.standby);
  const out = {
    plant: { name: plant.name, output: plant.purpose?.name, operation: plant.operation },
    machines: listed('equipment').map((i) => ({ name: label(i.id), type: CATALOG[i.type]?.label ?? i.type })),
    valves: listed('valve').map((i) => ({ name: label(i.id), type: CATALOG[i.type]?.label ?? i.type, moved: P.net.moves(i.id) })),
    instruments: listed('instrument').map((i) => i.tag).filter(Boolean),
    from_outside: plant.items.filter((i) => i.type === 'connector-supply').map((i) => label(i.id)),
    connections: connections(P.net, label),
    facts: [], assumed: [],
  };
  const short = (list) => (list.length > MOST ? [...list.slice(0, MOST), 'and others'] : list);
  const stops = (r, on) => short(Object.entries(r.states).filter(([id, s]) => s === 'stopped' && !on.includes(id) && ix.get(id)?.kind === 'equipment').map(([id]) => label(id)));
  const slower = (r) => short(Object.entries(r.states).filter(([id, s]) => s === 'reduced' && ix.get(id)?.kind === 'equipment').map(([id]) => label(id)));
  const asked = new Map();
  const add = (kind, causes, extra) => {
    const r = P.fail(causes), on = causes.map((c) => c.on), id = `F${out.facts.length + 1}`;
    out.facts.push({ id, kind, parts: on.map(label), lost_share: Math.round((1 - r.output) * 100), stops: stops(r, on), slower: slower(r), ...extra, ...(r.byHand ? { open_by_hand: r.byHand.map((b) => label(b.on)) } : {}) });
    for (const a of assumptions(plant, r.assumed, name)) if (a.otherwise) asked.set(a.text, a.otherwise);
  };
  for (const row of P.rank().slice(0, SINGLES)) add(row.mode, [{ on: row.on, mode: row.mode, ...(row.mode === 'blocked' ? { left: 0 } : {}) }]);
  for (const pair of P.pairs({ time: 1000 }).slice(0, PAIRS)) add('pair', pair.on.map((on) => ({ on })));
  out.assumed = [...asked].map(([question, what]) => ({ question, what }));
  out.ids = Object.fromEntries(plant.items.filter((i) => i.kind !== 'junction').map((i) => [label(i.id), i.id]));
  const size = () => JSON.stringify(out).length - JSON.stringify(out.ids).length;
  while (size() > LONG && out.connections.length) out.connections.length = Math.floor(out.connections.length / 2);
  while (size() > LONG && out.facts.length > 5) out.facts.pop();
  return out;
}

// Who is piped to whom, past junctions.
function connections(net, label) {
  const found = new Set();
  for (const n of net.nodes) {
    if (n.kind === 'junction' || n.idle) continue;
    const seen = new Set(), todo = n.out.map((e) => e.to);
    while (todo.length) { const m = todo.pop(); if (seen.has(m)) continue; seen.add(m); if (m.kind === 'junction') todo.push(...m.out.map((e) => e.to)); else if (m !== n) found.add(`${label(n.item)} > ${label(m.item)}`); }
  }
  return [...found];
}

// Stored answers belong to one state of the plant.
export function keyOf(input) {
  const text = JSON.stringify(input); let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < text.length; i++) { a = Math.imul(a ^ text.charCodeAt(i), 0x01000193); b = Math.imul(b ^ text.charCodeAt(i), 0x811c9dc5); }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
