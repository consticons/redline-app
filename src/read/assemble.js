// From symbols and lines to a plant: which line is a pipe and which a signal, what each
// machine is, which way it flows, and what all the texts belong to.
import { CATALOG } from '../model/catalog.js';
import { centre, dist, dot, gapOf, lengthOf, nearest, segments, square, tall, unit, wide } from './geometry.js';
import { direct } from './flow.js';
import { boxOfText } from './regions.js';
import { factsToProps } from './tables.js';
import { typeOfFacts, typeOfName, typeOfTag } from './types.js';
import { WASTE, lettersIn, utilityOf } from './words.js';
import { net } from './wires.js';

const at = (t) => [t.x, t.y], round = (p) => p.map((v) => Math.round(v * 100) / 100), other = (c, n) => (c.a === n ? c.b : c.a);

export function assemble(found, words, listed, T, { sheet, ids }) {
  const { machines, signs, bubbles, motors, flags, notes = [], arrows, used } = found, all = [...machines, ...signs, ...bubbles, ...motors, ...flags, ...notes];
  const graph = net(found.lines, all, { dots: found.dots, bows: found.bows, words, T });
  for (const m of machines) decide(m, listed.get(m.tag));

  // --- arrows on lines
  for (const a of arrows) {
    let best = null; const back = [a.tip[0] - a.dir[0] * 0.3 * T, a.tip[1] - a.dir[1] * 0.3 * T];
    for (const x of graph.edges) for (const s of segments(x.pts)) { const along = dot(unit(...s), a.dir); if (Math.abs(along) < 0.95) continue; const d = Math.min(nearest(s, a.tip).d, nearest(s, back).d) + 0.3 * nearest(s, back).d; if (d < 0.4 * T && (!best || d < best.d)) best = { x, d, way: Math.sign(along) }; }
    if (best) best.x.flow += best.way;
  }

  // --- pieces of line from one stop to the next
  let edges = graph.edges.slice();
  const chainsOf = () => {
    const at = new Map(); for (const x of edges) for (const n of [x.a, x.b]) { if (!at.has(n)) at.set(n, []); at.get(n).push(x); }
    const stop = (n) => n.thing || n.keep || at.get(n).length !== 2, seen = new Set(), out = [];
    const walk = (n, x) => { const c = { a: n, edges: [], pts: [n.p], votes: 0, dashed: 0 }; let here = n; for (;;) { seen.add(x); c.edges.push(x); const ahead = x.a === here, pts = ahead ? x.pts : x.pts.slice().reverse(); for (const p of pts.slice(1)) if (dist(p, c.pts.at(-1)) > 1e-6) c.pts.push(p); c.votes += ahead ? x.flow : -x.flow; if (x.dash) c.dashed += lengthOf(x.pts); here = other(x, here); if (stop(here)) break; const next = at.get(here).find((o) => !seen.has(o)); if (!next) break; x = next; } c.b = here; c.length = lengthOf(c.pts); c.dash = c.dashed > 0.5 * c.length; c.w = Math.max(...c.edges.map((e) => e.w)); c.ink = c.edges[0].ink; if (c.pts.length < 2) c.pts.push(here.p); return c; };
    for (const n of at.keys()) if (stop(n)) for (const x of at.get(n)) if (!seen.has(x)) out.push(walk(n, x));
    for (const x of edges) if (!seen.has(x)) out.push(walk(x.a, x)); // a ring without any stop
    return out;
  };
  const drop = (list) => { const s = new Set(list.flatMap((c) => c.edges)); edges = edges.filter((x) => !s.has(x)); };
  let chains = chainsOf();
  const byThing = () => { const m = new Map(); for (const c of chains) for (const n of [c.a, c.b]) if (n.thing) { if (!m.has(n.thing)) m.set(n.thing, []); if (!m.get(n.thing).includes(c)) m.get(n.thing).push(c); } return m; };

  // --- what sits on a valve and moves it
  let own = byThing(); const drives = new Set(), isValve = (t) => t?.kind === 'sign' && (t.what.kind === 'valve' || t.what.sure < 0.5) && !drives.has(t);
  for (const s of [...signs, ...motors]) {
    if (s.kind === 'sign' && (s.what.kind === 'valve' || s.size > 3 * T || !s.outs.some((c) => c.curved && !c.dark && c.size > 0.55 * s.size) || s.outs.some((c) => c.corners.length > 0))) continue;
    const mine = own.get(s) ?? [], link = mine.filter((c) => c.length < 6 * T && !c.dash).map((c) => ({ c, v: (c.a.thing === s ? c.b : c.a).thing })).filter((x) => x.v !== s && x.v?.kind === 'sign' && x.v.what.kind === 'valve').sort((a, b) => a.c.length - b.c.length)[0], v = link?.v ?? signs.filter((x) => x !== s && x.what.kind === 'valve' && gapOf(x.b, s.b) < 0.4 * T)[0]; if (!v) continue;
    drives.add(s); v.drive = s; v.actuator = s.kind === 'motor' ? 'motor' : 'pneumatic'; s.on = v; if (link) drop([link.c]);
  }
  drop(chainsOf().filter((c) => [c.a, c.b].some((n) => n.thing?.kind === 'motor') && [c.a, c.b].some((n) => n.thing?.kind === 'machine'))); // the shaft of a motor
  chains = chainsOf(); own = byThing();

  drop(chains.filter((c) => c.a.thing?.kind === 'note' || c.b.thing?.kind === 'note')); chains = chainsOf(); own = byThing(); // the line to a note

  // --- signals: dashed, or on the way to an instrument
  const talks = (t) => t && (t.kind === 'instrument' || drives.has(t)), style = (c) => `${c.ink} ${c.w.toFixed(2)}`, votes = {}; for (const c of chains) { const v = (votes[style(c)] ??= { n: 0, yes: 0 }); v.n++; if (talks(c.a.thing) || talks(c.b.thing)) v.yes++; }
  const signal = new Set(chains.filter((c) => c.dash || talks(c.a.thing) || talks(c.b.thing) || (votes[style(c)].yes > 1 && votes[style(c)].yes > 0.55 * votes[style(c)].n)));
  const ends = new Map(); for (const c of chains) for (const n of [c.a, c.b]) if (!n.thing) { if (!ends.has(n)) ends.set(n, []); ends.get(n).push(c); }
  for (let more = true; more;) { more = false; for (const [, l] of ends) { const s = l.filter((c) => signal.has(c)), p = l.filter((c) => !signal.has(c)); if (s.length && p.length === 1 && (s.some((c) => style(c) === style(p[0])) || l.length === 2)) { signal.add(p[0]); more = true; } } }
  // A dashed line that no instrument knows, from one machine to another, is a pipe.
  const nets = []; { const seen = new Set(); for (const c of signal) if (!seen.has(c)) { const set = [c]; seen.add(c); for (const x of set) for (const n of [x.a, x.b]) if (!n.thing) for (const o of ends.get(n)) if (signal.has(o) && !seen.has(o)) { seen.add(o); set.push(o); } nets.push(set); } }
  const thick = chains.filter((c) => !signal.has(c)).sort((a, b) => a.w - b.w), usual = thick.length ? thick[Math.floor(thick.length / 2)].w : Infinity;
  const faint = new Set(); for (const set of nets) if (!set.some((c) => [c.a, c.b].some((n) => talks(n.thing)))) { const hit = new Set(set.flatMap((c) => [c.a, c.b]).filter((n) => ['machine', 'flag'].includes(n.thing?.kind)).map((n) => n.thing)); if (hit.size > 1 || set.every((c) => c.w > 0.95 * usual)) for (const c of set) { signal.delete(c); faint.add(c); } }

  const taps = []; // signals are kept for later, then taken out of the net
  for (const set of nets) if (set.some((c) => signal.has(c))) taps.push({ points: [...new Set(set.flatMap((c) => [c.a, c.b]))].filter((n) => n.thing || ends.get(n)?.some((c) => !signal.has(c)) || ends.get(n)?.length === 1), path: set.length === 1 ? set[0].pts : null });
  for (const c of faint) for (const x of c.edges) x.faint = true;
  drop([...signal]); chains = chainsOf();

  // --- the thin line from a text to its pipe, marks, and stubs that lead nowhere
  const labels = words.filter((w) => w.kind === 'line' && !used.has(w)), leads = [];
  const lonely = (n) => !n.thing && chains.filter((c) => c.a === n || c.b === n).length === 1;
  for (const c of chains.slice()) for (const [n, m] of [[c.a, c.b], [c.b, c.a]]) if (lonely(n) && !m.thing && c.pts.length === 2 && !square(c.pts) && c.length < 12 * T) { leads.push({ from: n.p, to: m.p }); drop([c]); }
  for (let again = true; again;) {
    again = false; chains = chainsOf(); own = byThing(); const out = [], free = new Map(); for (const c of chains) for (const n of [c.a, c.b]) free.set(n, (free.get(n) ?? 0) + 1); const end = (n) => !n.thing && free.get(n) === 1;
    for (const c of chains) {
      const [x, y] = [end(c.a), end(c.b)], noted = (n) => notes.some((o) => gapOf([...n.p, ...n.p], o.b) < 1.2 * T);
      if ((x && noted(c.a)) || (y && noted(c.b))) { out.push(c); continue; } // the line to a note
      if ((x && y) || (c.a.thing && c.a.thing === c.b.thing && c.length < 4 * T)) out.push(c); // touches nothing
      else if ((x || y) && c.length < ((x ? c.b : c.a).thing?.kind === 'machine' ? 3.6 : 0.9) * T && (!c.votes || c.length < 0.6 * T)) out.push(c); // a nozzle that is not used
    }
    // marks beside a pipe, such as a gauge drawn as several small signs: they hang on one short stub
    const mark = (t) => t?.kind === 'sign' && t.what.kind === 'fitting' && !t.tag, looked = new Set();
    for (const s of own.keys()) {
      if (!mark(s) || looked.has(s)) continue; const set = [s], mine = new Set(); looked.add(s);
      for (const t of set) for (const c of own.get(t)) { mine.add(c); for (const n of [c.a, c.b]) if (mark(n.thing) && !looked.has(n.thing)) { looked.add(n.thing); set.push(n.thing); } }
      const ways = [...mine].filter((c) => [c.a, c.b].some((n) => !mark(n.thing)));
      // Two gauges that face each other hang on two pipes, each by a stub that is thinner than the pipe.
      const stub = (c) => [c.a, c.b].some((n) => !n.thing && chains.some((o) => o !== c && (o.a === n || o.b === n) && c.w < 0.8 * o.w));
      if ((ways.length === 1 || ways.every(stub)) && [...mine].every((c) => c.length < 5 * T)) out.push(...mine);
    }
    if (out.length) { drop(out); again = true; }
  }

  // --- texts at pipes
  const near = [];
  for (const w of words) {
    if (used.has(w) || !['line', 'size', 'reducer'].includes(w.kind)) continue;
    const lead = w.kind === 'line' && leads.map((l) => ({ l, d: gapOf([...l.from, ...l.from], boxOfText(w)) })).filter((x) => x.d < 1.5 * T).sort((a, b) => a.d - b.d)[0];
    for (const c of chains) for (const s of segments(c.pts)) { if (lead) { const d = nearest(s, lead.l.to).d; if (d < 0.3 * T) near.push({ w, c, d: d - T }); continue; } const n = nearest(s, at(w)), up = Math.abs(s[0][0] - s[1][0]) < Math.abs(s[0][1] - s[1][1]); const d = n.d - (up === !!w.turned ? 0 : w.kind === 'line' ? 99 * T : w.w / 2); if (d < (w.kind === 'line' ? 2.2 : 1.7) * T) near.push({ w, c, d: Math.max(0, d) }); }
  }
  const lines = new Map();
  for (const { w, c } of near.sort((a, b) => a.d - b.d)) { if (used.has(w)) continue; if (w.kind === 'line') { if (c.line) continue; if (!lines.has(w.s)) lines.set(w.s, { id: ids('l'), number: w.s, word: w }); c.line = lines.get(w.s); used.add(w); } else if (w.kind === 'size' && !c.dn && w.dn >= 10) { c.dn = w.dn; c.dnSure = w.printed ? 0.9 : 0.75; used.add(w); } }
  for (let more = true; more;) { more = false; own = byThing(); for (const [t, l] of own) if (t.kind === 'sign' && t.type !== 'valve-3way' && l.length === 2) for (const [x, y] of [l, l.slice().reverse()]) if (x.line && !y.line) { y.line = x.line; more = true; } }

  for (const m of machines) { const l = own.get(m) ?? []; m.at = l; if (CATALOG[m.type]?.ports.in2 && l.length > 2) m.pairs = sidesOf(m, l); }
  for (const s of signs) s.type = s.what.type;
  direct(chains);

  // --- the plant ------------------------------------------------------------------------
  const items = [], pipes = [], signals = [], doubts = [], parts = new Map(), doubt = (on, code, more = {}) => doubts.push({ id: ids('d'), on, code, state: 'decided', ...more }), O = (by, sure, note) => ({ by, sure: Math.round(sure * 100) / 100, ...(note ? { note } : {}) });
  const add = (thing, item) => { const it = { id: ids('i'), ...item, sheet, ...(thing.b ? { at: round(centre(thing.b)), box: round([thing.b[0], thing.b[1], wide(thing.b), tall(thing.b)]) } : { at: round(thing.p) }) }; for (const k of Object.keys(it)) if (it[k] === undefined) delete it[k]; items.push(it); parts.set(thing, it); return it; };
  const tags = {}; for (const x of [...machines, ...signs]) if (x.tag) tags[x.tag] = (tags[x.tag] ?? 0) + 1;

  for (const m of machines) {
    if (!m.tag && !m.at.length) continue; const facts = listed.get(m.tag), props = facts ? factsToProps(facts.facts) : {};
    const it = add(m, { kind: 'equipment', type: m.type, tag: m.tag, name: facts?.name ?? m.name, props: Object.keys(props).length ? props : undefined, origin: { '*': O('drawing', 0.97), type: O(m.sure > 0.9 ? 'drawing' : 'rule', m.sure, m.why) } });
    if (!m.tag) doubt(it.id, 'no-tag'); else if (tags[m.tag] > 1) doubt(it.id, 'tag-twice'); if (m.type === 'unknown') doubt(it.id, 'type-unknown'); else if (m.sure < 0.65) doubt(it.id, 'type-guess', { field: 'type', options: [{ value: m.type, sure: m.sure }] });
  }
  for (const s of signs) {
    if (drives.has(s) || !(own.get(s) ?? []).length) continue; const { kind, type, sure } = s.what, spec = s.tag && /^\d+[A-Z]+\d+(-\d+)?$/.test(s.tag);
    const it = add(s, { kind, type, tag: spec ? undefined : s.tag, printed: spec ? [s.tag] : undefined, actuator: s.actuator, normal: type === 'valve-relief' ? 'closed' : undefined, loop: s.actuator && /\d[\d.]*$/.exec(s.tag ?? '')?.[0] || undefined, origin: { '*': O('drawing', 0.95), type: O('drawing', sure) } });
    if (sure < 0.5) doubt(it.id, 'type-guess', { field: 'type', options: [{ value: type, sure }] });
  }
  for (const b of bubbles) add(b, { kind: 'instrument', type: 'instrument', tag: `${b.letters}${b.number ? ` ${b.number}` : ''}`, letters: b.letters.replace(/[+-]+$/, ''), loop: b.loop, location: b.location, measures: { quantity: b.measures }, origin: { '*': O('drawing', 0.97) } });
  for (const m of motors) { if (drives.has(m)) continue; const host = machines.filter((x) => parts.has(x)).map((x) => ({ x, d: gapOf(x.b, m.b) })).sort((a, b) => a.d - b.d)[0]; if (host && host.d < 6 * T) add(m, { kind: 'equipment', type: 'motor', parent: parts.get(host.x).id, origin: { '*': O('drawing', 0.95) } }); }

  // Places where pipes meet or end.
  const deg = new Map(); for (const c of chains) for (const n of [c.a, c.b]) if (!n.thing) { if (!deg.has(n)) deg.set(n, []); deg.get(n).push(c); }
  const texts = words.filter((w) => !used.has(w) && (w.kind === 'text' || w.kind === 'tag') && lettersIn(w.s) > 1), take = (b, side) => { const l = texts.filter((w) => !used.has(w) && w.kind !== 'line' && gapOf(boxOfText(w), b) < 2.2 * T && (!side || dot(unit(centre(b), at(w)), side) > -0.2)).sort((x, y) => gapOf(boxOfText(x), b) - gapOf(boxOfText(y), b)).slice(0, 4); for (const w of l) used.add(w); return l.sort((x, y) => x.y - y.y || x.x - y.x).map((w) => w.s); };
  const comes = (c, n) => ((c.dir > 0) === (c.a === n)); // the fluid starts here
  const sink = (label) => (WASTE.test(label) ? 'connector-waste' : 'connector-delivery');
  for (const f of flags) {
    const c = (own.get(f) ?? [])[0]; if (!c) continue; const n = c.a.thing === f ? c.a : c.b, away = unit(n.p, centre(f.b)), said = [...f.texts.filter((w) => w.kind === 'text').map((w) => w.s), ...take(f.b, away)], to = said.find((s) => /^(?=.*\d)(?=.*[A-Z])[A-Z0-9][A-Z0-9_.-]{3,}$/.test(s) && !/^[\w=]+-[A-Z]{1,3}\d{2,4}$/.test(s)), label = said.filter((s) => s !== to).join(' ') || c.line?.number || '', starts = comes(c, n);
    f.item = add(f, { kind: 'connector', type: to ? 'connector-sheet' : starts ? 'connector-supply' : sink(label), label: label || undefined, to, tag: f.texts.find((w) => w.kind !== 'text')?.s, ports: [{ id: 'a', role: starts ? 'out' : 'in', at: round(n.p) }], utility: !to && starts ? utilityOf(label) ?? undefined : undefined, origin: { '*': O('drawing', 0.95) } });
  }
  for (const [n, l] of deg) {
    if (l.length > 1) { add(n, { kind: 'junction', type: 'junction' }); continue; }
    const c = l[0], starts = comes(c, n), label = take([...n.p, ...n.p]).join(' '), t = other(c, n).thing, drain = t?.kind === 'sign' && t.what.kind === 'valve' && !starts;
    const it = add(n, { kind: 'connector', type: starts ? 'connector-supply' : drain && !label ? 'connector-waste' : sink(label), label: label || undefined, ports: [{ id: 'a', role: starts ? 'out' : 'in', at: round(n.p) }], utility: starts ? utilityOf(`${label} ${c.line?.number ?? ''}`) ?? undefined : undefined, origin: { '*': O('drawing', 0.9), type: O('rule', 0.6) } }); if (!label) doubt(it.id, 'end-open');
  }

  // Pipes, with a port of its own for each at every symbol.
  const ports = new Map(), nozzles = words.filter((w) => w.kind === 'nozzle');
  const port = (thing, c, p, role) => {
    const it = parts.get(thing); if (!it) return null; if (it.kind === 'connector') return 'a'; it.ports ??= []; const spec = CATALOG[it.type]?.ports ?? {}, circuit = thing.pairs ? thing.pairs.findIndex((x) => x.includes(c)) + 1 || 1 : 1;
    const name = nozzles.map((w) => ({ w, d: gapOf(boxOfText(w), [...p, ...p]) })).filter((x) => x.d < 3 * T).sort((a, b) => a.d - b.d)[0]?.w, taken = (id) => it.ports.some((x) => x.id === id), b = thing.b, y = (p[1] - centre(b)[1]) / (tall(b) / 2);
    let id = Object.keys(spec).find((k) => !taken(k) && spec[k][0] === role && spec[k][1] === circuit && (it.type !== 'column' || (k === 'top' ? y < -0.5 : k === 'bottom' ? y > 0.5 : true)) && (!['drain', 'vent', 'boil', 'reflux'].includes(k))) ?? Object.keys(spec).find((k) => !taken(k) && spec[k][0] === 'any'); if (!id) { let n = 2; while (taken(`${role}_${n}`)) n++; id = taken(role) || spec[role] ? `${role}_${n}` : role; }
    it.ports.push({ id, role, ...(circuit > 1 ? { circuit } : {}), at: round(p), ...(name && it.kind === 'equipment' ? { name: name.s } : {}) }); ports.set(c, id); return id;
  };
  for (const c of chains) {
    const [s, e] = c.dir > 0 ? [c.a, c.b] : [c.b, c.a], pts = c.dir > 0 ? c.pts : c.pts.slice().reverse(), end = (n, role) => { const it = parts.get(n.thing ?? n); if (!it) return null; const id = n.thing ? port(n.thing, c, n.p, role) : it.kind === 'connector' ? 'a' : null; return { item: it.id, ...(id ? { port: id } : {}) }; };
    const from = end(s, 'out'), to = end(e, 'in'); if (!from || !to) continue; const isFaint = c.edges.some((x) => x.faint);
    const pipe = { id: ids('p'), ...(c.line ? { line: c.line.id } : {}), from, to, sheet, path: pts.map(round), ...(c.dn && c.dn !== c.line?.word.dn ? { props: { dn: c.dn } } : {}), origin: { '*': O('drawing', isFaint ? 0.5 : 0.95), from: O(c.by, c.sure), ...(c.dn && c.dn !== c.line?.word.dn ? { 'props.dn': O('drawing', c.dnSure) } : {}) } };
    pipes.push(pipe); c.pipe = pipe; if (c.sure < 0.5) doubt(pipe.id, 'direction-guess', { field: 'from' }); if (isFaint) doubt(pipe.id, 'pipe-guess');
  }

  // Signals: what an instrument measures, and what it moves.
  const target = (n) => { if (n.thing) { const t = drives.has(n.thing) ? n.thing.on : n.thing; if (parts.get(t)) return { id: parts.get(t).id, t }; const m = machines.find((x) => parts.has(x) && gapOf(x.b, t.b) < 0.4 * T); return m ? { id: parts.get(m).id, t: m } : null; } const c = chains.map((x) => ({ x, d: nearest(x.pts, n.p).d })).sort((a, b) => a.d - b.d)[0]; return c?.d < 1.4 * T && c.x.pipe ? { id: c.x.pipe.id } : null; };
  const wired = new Set();
  for (const { points, path } of taps) {
    const heads = points.filter((n) => n.thing?.kind === 'instrument'), rest = points.filter((n) => n.thing?.kind !== 'instrument'), say = (from, to, kind) => { const k = `${from} ${to}`; if (from === to || wired.has(k)) return; wired.add(k); signals.push({ id: ids('s'), from, to, kind, ...(path ? { path: path.map(round) } : {}), origin: { '*': O('drawing', 0.9) } }); };
    for (const n of rest) { const x = target(n); if (!x) continue; for (const h of heads.slice().sort((a, b) => dist(a.p, n.p) - dist(b.p, n.p)).slice(0, drives.has(n.thing) ? 3 : 1)) { const id = parts.get(h.thing).id, moved = x.t?.kind === 'sign' && x.t.what.kind === 'valve' && (x.t.drive || (own.get(x.t) ?? []).length > 1); if (moved || x.t?.kind === 'motor') say(id, x.id, /S|Z/.test(h.thing.letters.slice(1)) && !/C/.test(h.thing.letters) ? 'trips' : 'controls'); else say(x.id, id, 'measures'); } }
    for (let i = 1; i < heads.length; i++) say(parts.get(heads[0].thing).id, parts.get(heads[i].thing).id, 'informs');
  }

  const out = [...lines.values()].map(({ id, number, word }) => { const props = { ...(word.dn ? { dn: word.dn } : {}), ...(word.code ? { fluidCode: word.code } : {}), ...(word.spec ? { spec: word.spec } : {}) }; return { id, number, props, origin: { '*': O('drawing', 0.95) } }; });
  return { items, lines: out, pipes, signals, doubts, left: words.filter((w) => !used.has(w) && w.kind !== 'nozzle') };
}

// What a machine is. Its name counts most, then the data in the table, the shape and the letters of its tag.
function decide(m, row) {
  const { look } = m, name = typeOfName(row?.name) ?? typeOfName(m.name), facts = row && typeOfFacts(row.facts), letter = typeOfTag(m.tag), group = (t) => CATALOG[t]?.old && ({ stx: 'hx', hdrum: 'tank', reactor: 'tank' }[CATALOG[t].old] ?? CATALOG[t].old), known = look.type !== 'unknown' ? look.type : null;
  const closer = (t) => (known && known !== t && group(known) === group(t) && ['exchanger', 'vessel', 'tank'].includes(t) && !(t === 'tank' && known === 'vessel') ? known : t); // the shape knows which kind of exchanger or vessel
  if (name) return Object.assign(m, { type: name === 'package' && known === 'pump' ? 'pump' : closer(name), sure: 0.97, why: 'By its name' });
  if (facts) return Object.assign(m, { type: closer(facts), sure: letter && group(letter) === group(facts) ? 0.95 : 0.85, why: 'By its data' });
  if (known && letter && group(known) === group(letter)) return Object.assign(m, { type: closer(letter), sure: 0.93, why: 'By its tag and its shape' });
  if (known && look.sure >= 0.7) return Object.assign(m, { type: known, sure: letter ? 0.7 : 0.75, why: 'By its shape' });
  if (letter) return Object.assign(m, { type: letter, sure: known ? 0.6 : 0.65, why: 'By the letters of its tag' });
  return Object.assign(m, { type: known ?? 'unknown', sure: known ? look.sure * 0.8 : 0.2, why: 'By its shape' });
}

// The two sides of a heat exchanger: which two lines belong together.
function sidesOf(m, l) {
  const p = (c) => (c.a.thing === m ? c.a : c.b).p, code = (c) => { const s = c.line?.number; if (!s) return null; return /\.(\d{4,})/.exec(s)?.[1] ?? c.line.word.code?.replace(/[a-z]$/, ''); }, [cx, cy] = centre(m.b), w = wide(m.b) / 2, h = tall(m.b) / 2;
  const like = (a, b) => { const [u, v] = [code(a), code(b)]; let s = u && v ? (u === v ? 5 : -5) : 0; const [q, r] = [p(a), p(b)], far = dist(q, r) / Math.hypot(2 * w, 2 * h);
    if (m.type === 'exchanger-plate') s += far * 2; else if (Math.max(w, h) > 1.25 * Math.min(w, h)) { const k = w >= h ? 0 : 1, face = (x) => Math.abs(x[k] - [cx, cy][k]) > 0.97 * [w, h][k]; s += face(q) === face(r) ? 1.5 : -1; s += face(q) && face(r) ? 1 : 1 - Math.abs(q[k] - r[k]) / [w, h][k]; } else s += dot(unit([cx, cy], q), unit([cx, cy], r)) < -0.8 ? 1.5 : 0; return s; };
  let best = null; const [first, ...rest] = l;
  if (l.length > 6) return undefined;
  for (let bits = 0; bits < 1 << rest.length; bits++) { const A = [first, ...rest.filter((_, i) => bits & (1 << i))], B = l.filter((c) => !A.includes(c)); if (!B.length) continue; let s = -Math.abs(A.length - B.length) * 0.8; for (const g of [A, B]) { let sum = 0, n = 0; for (let i = 0; i < g.length; i++) for (let j = 0; j < i; j++) { sum += like(g[i], g[j]); n++; } s += n ? sum / n : -0.5; } if (!best || s > best.s) best = { s, pairs: [A, B] }; }
  return best.pairs;
}
