// Sorts the symbols of a sheet: instruments, arrows to other sheets, machines, valves
// and fittings, drives. Gives each one its tag. What is left are the lines.
import { boxOf, centre, dist, dot, gapOf, grow, has, holds, inside, join, lengthOf, median, mid, nearest, segments, sizeOf, square, tall, unit, wide } from './geometry.js';
import { boxOfText } from './regions.js';
import { typeOfTag } from './types.js';
import { FUNCTION, arrowheads, dashes, glyphType, glyphs, hatching, outlines, pointer, smooth, strokes, twins } from './symbols.js';
import { isValveTag, lettersIn } from './words.js';

const at = (t) => [t.x, t.y];
const MEASURES = { F: 'flow', L: 'level', P: 'pressure', T: 'temperature', Q: 'analysis', A: 'analysis', S: 'speed', G: 'position', W: 'weight', D: 'density' };

export function things(shapes, words, T, listed) {
  let list = dashes(smooth(strokes(shapes, T), T), T); const hatch = hatching(list, T); list = hatch.list;
  const outs = outlines(list, T), eaten = new Set(), eat = (c) => { for (const q of c.of) eaten.add(q); }, used = new Set();
  const within = (c) => words.filter((w) => !used.has(w) && has(c.b, at(w)) && inside(c.poly, at(w)));

  // --- a tag written in two lines in an oval, often with a line that points at its machine
  for (const c of outs) {
    if (!c.curved || c.round || wide(c.b) < 1.35 * tall(c.b) || c.size > 14 * T || c.of.some((q) => eaten.has(q))) continue; const mine = within(c).sort((a, b) => a.y - b.y); if (mine.length !== 2 || !/^[A-Z]{1,4}$/.test(mine[0].s) || !/^\d{2,6}[A-Z]?$/.test(mine[1].s)) continue;
    eat(c); for (const w of mine) used.add(w); for (const q of list) if (holds(grow(c.b, 0.04 * T), q.b)) eaten.add(q);
    const lead = list.filter((q) => !eaten.has(q) && !q.closed && !q.dash).flatMap((q) => [[q.pts[0], q.pts.at(-1), q], [q.pts.at(-1), q.pts[0], q]]).find(([p]) => nearest(c.poly, p, true).d < 0.15 * T); if (lead) eaten.add(lead[2]);
    words.push({ s: `${mine[0].s}-${mine[1].s}`, x: (c.b[0] + c.b[2]) / 2, y: (c.b[1] + c.b[3]) / 2, size: mine[1].size, w: wide(c.b), kind: 'tag', oval: true, lead: lead?.[1] });
  }

  // --- instruments: a small outline around the letters of a function
  const bubbles = [], motors = [], flags = [], notes = [];
  const small = outs.filter((c) => c.size > 1.2 * T && c.size < 11 * T).sort((a, b) => a.area - b.area);
  for (const w of words) {
    const whole = /^([A-Z]{2,6}[+-]{0,2})[-\s]?(\d[\w.]*)$/.exec(w.s), letters = FUNCTION.test(w.s) ? w.s : whole && FUNCTION.test(whole[1]) ? whole[1] : null; if (!letters || used.has(w) || listed.has(w.s)) continue;
    const c = small.find((o) => has(o.b, at(w)) && inside(o.poly, at(w))); if (!c || Math.max(wide(c.b), tall(c.b)) > 4 * Math.min(wide(c.b), tall(c.b)) + 4 * T) continue;
    const same = [c, ...outs.filter((o) => o !== c && o.size < 11 * T && (o.of.some((q) => c.of.includes(q)) || holds(grow(o.b, 0.05 * T), c.b) && o.size < 1.6 * c.size))], b = same.map((o) => o.b).reduce(join), mine = words.filter((x) => !used.has(x) && has(b, at(x))).sort((a, z) => a.y - z.y);
    if (mine.length > 4) continue; const number = whole && whole[1] === letters ? whole[2] : mine.filter((x) => x !== w && /\d/.test(x.s)).map((x) => x.s).join(' ');
    for (const x of mine) used.add(x); same.forEach(eat); for (const q of list) if (holds(grow(b, 0.04 * T), q.b)) eaten.add(q);
    bubbles.push({ kind: 'instrument', b, polys: [c, ...same.slice(1)].map((o) => o.poly), letters, number, loop: /\d[\w.]*$/.exec(number)?.[0], measures: MEASURES[letters[0]] ?? 'other', location: list.some((q) => q.pts.length === 2 && !q.closed && holds(grow(b, 0.1 * T), q.b) && wide(q.b) > 0.7 * wide(b)) ? 'control-room' : 'field' });
  }
  const free = () => outs.filter((c) => !c.of.some((q) => eaten.has(q)));
  for (const c of free()) if (c.round && c.size > 1.2 * T && c.size < 8 * T) { const mine = within(c); if (mine.length === 1 && /^M[~=]?$/.test(mine[0].s)) { used.add(mine[0]); eat(c); motors.push({ kind: 'motor', b: c.b, polys: [c.poly] }); } }

  // --- arrows to other sheets
  for (const c of free()) {
    const dir = c.size > 1.2 * T && c.size < 14 * T && !c.dark && pointer(c); if (!dir) continue; const mine = within(c); if (dir[1] && (c.size > 5 * T || mine.some((w) => w.kind === 'tag'))) continue; if (mine.some((w) => listed.has(w.s))) continue;
    eat(c); for (const w of mine) used.add(w); for (const q of list) if (holds(grow(c.b, 0.04 * T), q.b)) eaten.add(q); flags.push({ kind: 'flag', b: c.b, polys: [c.poly], dir, texts: mine });
  }

  // --- machines: large outlines, and what lies in them
  // a note in a box of its own. A tag framed on its own names a machine, even if no table lists it
  const framed = new Map(); // tag -> its frame
  for (const c of free()) if (c.corners.length === 4 && !c.curved && tall(c.b) < 2.4 * T && wide(c.b) > 1.5 * tall(c.b)) { const mine = words.filter((w) => has(c.b, at(w))); if (mine.length && !mine.some((w) => listed.has(w.s)) && (wide(c.b) > 2.5 * tall(c.b) || mine.every((w) => w.kind === 'text'))) { eat(c); if (mine.length === 1 && mine[0].kind === 'tag' && typeOfTag(mine[0].s) && !isValveTag(mine[0].s)) framed.set(mine[0].s, c.b); if (mine.every((w) => w.kind === 'text')) for (const w of mine) used.add(w); for (const q of list) if (holds(grow(c.b, 0.04 * T), q.b)) eaten.add(q); notes.push({ kind: 'note', b: c.b, polys: [c.poly] }); } }
  // a box around the sign of a pump is not a valve
  const impeller = (c, among) => c.round && !c.dark && c.size > 1.5 * T && among.some((t) => t.dark && t.corners.length === 3 && t.size > 0.65 * c.size && holds(grow(c.b, 0.1 * T), t.b)); // a ring with its impeller
  const wheels = outs.filter((c) => impeller(c, outs));
  // a box with the sign of a valve in it is a valve with all its parts
  const boxed = [], triangles = free().filter((t) => t.corners.length === 3);
  for (const c of free()) if (c.corners.length === 4 && !c.curved && c.size < 8 * T && triangles.filter((t) => holds(grow(c.b, 0.1 * T), t.b)).length > (Math.max(wide(c.b), tall(c.b)) > 2 * Math.min(wide(c.b), tall(c.b)) ? 0 : 1) && !wheels.some((w) => w !== c && holds(c.b, w.b)) && !words.some((w) => listed.has(w.s) && has(c.b, at(w)))) { eat(c); const of = [...c.of]; for (const q of list) if (holds(grow(c.b, 0.06 * T), q.b)) { eaten.add(q); of.push(q); } boxed.push({ kind: 'sign', b: c.b, polys: [c.poly], of, outs: [c], size: c.size, what: { kind: 'valve', type: 'valve-control', sure: 0.6 } }); }
  const rhombus = (c) => c.corners.length === 4 && segments(c.corners, true).every((s) => !square(s));
  let shells = free().filter((c) => c.size >= 4.2 * T && !(rhombus(c) && c.size < 8 * T && !halved(c, list, T)) && Math.min(wide(c.b), tall(c.b)) > 0.8 * T).map((c) => ({ b: c.b, parts: [c] }));
  const named = (s) => new Set(words.filter((w) => !used.has(w) && w.kind === 'tag' && s.parts.some((c) => inside(c.poly, at(w)))).map((w) => w.s));
  const zones = shells.filter((s) => { const inner = shells.filter((o) => o !== s && holds(s.b, o.b)); return (named(s).size > 1 && inner.length > 1) || (s.parts[0].dash && s.size > 8 * T) || inner.filter((o) => named(o).size).length > 1; }); // a box around a part of the plant
  // a box with two pumps or more in it is a pit or a frame around them, and so are its halves
  // (in one box, or in two boxes side by side)
  const boxes = shells.filter((s) => !s.parts[0].round).map((s) => [s, wheels.filter((w) => w !== s.parts[0] && holds(s.b, w.b))]).filter(([, w]) => w.length);
  const pits = boxes.filter(([s, w]) => w.length > 1 || boxes.some(([o, v]) => o !== s && v.some((x) => !w.includes(x)) && gapOf(s.b, o.b) < 0.08 * T)).map(([s]) => s);
  zones.push(...boxes.map(([s]) => s).filter((s) => !zones.includes(s) && pits.some((p) => holds(grow(p.b, 0.05 * T), s.b))));
  shells = shells.filter((s) => !zones.includes(s)); for (const z of zones) eat(z.parts[0]);
  for (let more = true; more;) { more = false; outer: for (const a of shells) for (const b of shells) if (a !== b && (holds(grow(a.b, 0.05 * T), b.b) || a.parts.some((c) => b.parts.some((d) => c.ink === d.ink && !twins(c, d) && gapOf(c.b, d.b) < 0.08 * T && c.poly.concat(mids(c.poly)).some((p) => nearest(d.poly, p, true).d < 0.08 * T))))) { a.parts.push(...b.parts); a.b = join(a.b, b.b); shells = shells.filter((s) => s !== b); more = true; break outer; } }
  const machines = shells.map((s) => { for (const c of s.parts) eat(c); return { kind: 'machine', b: s.b, outs: s.parts, polys: s.parts.map((c) => c.poly), inner: [] }; });
  const absorb = (m) => { for (const q of list) if (!eaten.has(q) && holds(grow(m.b, 0.12 * T), q.b) && q.pts.concat(mids(q.pts)).every((p) => m.polys.some((poly) => inside(poly, p) || nearest(poly, p, true).d < 0.12 * T))) { eaten.add(q); m.inner.push(q); } };
  machines.forEach(absorb);
  // a jacket: an open stroke that begins and ends on the same outline, close to it
  for (const m of machines) {
    const z = grow(m.b, 2.5 * T), like = list.filter((q) => !eaten.has(q) && !q.closed && !q.dash && holds(z, q.b) && m.outs.some((c) => c.ink === q.ink && Math.abs(c.w - q.w) < 0.2 * q.w)), ends = (q) => [q.pts[0], q.pts.at(-1)], on = (p) => m.polys.some((poly) => nearest(poly, p, true).d < 0.12 * T), seen = new Set();
    for (const q of like) {
      if (seen.has(q) || !ends(q).some(on)) continue; const set = [q]; seen.add(q); for (const a of set) for (const b of like) if (!seen.has(b) && ends(a).some((p) => !on(p) && ends(b).some((r) => dist(p, r) < 0.12 * T))) { seen.add(b); set.push(b); }
      const bends = set.reduce((n, x) => n + x.pts.length - 1, 0), loose = set.some((x) => ends(x).some((p) => !on(p) && !set.some((o) => o !== x && ends(o).some((r) => dist(p, r) < 0.12 * T)))), b = set.map((x) => x.b).reduce(join);
      if (loose || bends < 3 || sizeOf(b) > 1.2 * sizeOf(m.b)) continue; for (const x of set) eaten.add(x); m.polys.push([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]); m.b = join(m.b, b); m.jacket = true;
    }
  }

  // --- machines that are named but have no closed outline: whatever hangs together close to the tag
  for (const w of words) {
    if (!(listed.has(w.s) || framed.has(w.s)) || used.has(w) || machines.some((m) => m.polys.some((p) => inside(p, at(w))) || gapOf(framed.get(w.s) ?? boxOfText(w), m.b) < 1.5 * T) || words.some((o) => o !== w && o.s === w.s)) continue;
    const own = framed.get(w.s) ?? boxOfText(w), pool = list.filter((q) => !eaten.has(q) && !q.dash && q.size < 25 * T && gapOf(q.b, own) < 25 * T), done = new Set(); let best = null;
    for (const q of pool) { if (done.has(q)) continue; const set = [q]; done.add(q); for (const a of set) for (const b of pool) if (!done.has(b) && a.ink === b.ink && Math.abs(a.w - b.w) < 0.1 * a.w && gapOf(a.b, b.b) < 0.1 * T && touches(a, b, 0.1 * T)) { done.add(b); set.push(b); } const b = set.map((x) => x.b).reduce(join), d = gapOf(b, own); if (set.length > 4 && sizeOf(b) > 2.4 * T && sizeOf(b) < 30 * T && d < 3 * T && (!best || d < best.d)) best = { b, set, d }; }
    if (!best) continue; for (const q of best.set) eaten.add(q); const [x0, y0, x1, y1] = best.b, poly = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], m = { kind: 'machine', b: best.b, outs: [{ b: best.b, poly, of: best.set, corners: poly, ink: best.set[0].ink, w: best.set[0].w, area: (x1 - x0) * (y1 - y0) }], polys: [poly], inner: best.set }; machines.push(m); absorb(m);
  }

  // --- arrowheads, then small symbols
  const rest = list.filter((q) => !eaten.has(q)), rings = free().filter((c) => c.round && !c.dark && c.size > 1.1 * T), held = new Set(rest.filter((q) => rings.some((c) => !c.of.includes(q) && holds(grow(c.b, 0.05 * T), q.b)))), heads = arrowheads(rest, T, held), left = heads.list, outs2 = free().filter((c) => c.of.every((q) => left.includes(q)));
  const set = glyphs(left, outs2, T); let lines = set.list; const dots = [], bows = [], signs = [...boxed];
  for (const h of hatch.marks) { const b = h.b, k = wide(b) >= tall(b) ? 0 : 1, c = centre(b), ends = lines.filter((q) => !q.closed).flatMap((q) => [[q.pts[0], q.pts[1]], [q.pts.at(-1), q.pts.at(-2)]]), side = (v) => ends.some(([p, n]) => Math.abs(p[k] - v) < 0.3 * T && Math.abs(p[1 - k] - c[1 - k]) < 0.25 * T && Math.abs(n[1 - k] - p[1 - k]) < 0.05 * T);
    if (sizeOf(b) < 4 * T && side(b[k]) && side(b[k + 2])) signs.push({ kind: 'sign', b, of: h.of, outs: [], size: sizeOf(b), what: { kind: 'fitting', type: 'strainer', sure: 0.5 } }); }
  for (const g of set.glyphs) {
    if (g.outs.length === 1 && g.of.length === 1 && g.outs[0].round && g.outs[0].dark && g.size < 1.2 * T) { dots.push(Object.assign(centre(g.b), { r: g.size / 2 })); continue; }
    if (!g.outs.length && g.of.every((q) => q.curved) && g.size < 2 * T) { bows.push(centre(g.b)); continue; }
    if (!g.outs.length && g.of.length === 1 && g.size > 0.5 * T && !g.of[0].curved && g.of[0].pts.length === 2) { lines.push(g.of[0]); continue; } // a single slanted stroke: the line from a text to its pipe, or a pipe
    signs.push({ kind: 'sign', b: g.b, of: g.of, outs: g.outs, size: g.size, what: glyphType(g, T) });
  }
  const bow = signs.filter((s) => s.what.kind === 'valve').map((s) => s.size), V = bow.length ? median(bow) : 0;
  for (const s of [...signs]) { // pumps and small exchangers: a circle with something in it
    const ring = s.outs.filter((c) => c.round && !c.dark && c.size > 0.8 * s.size).sort((a, b) => b.size - a.size)[0], tagged = () => words.some((w) => w.kind === 'tag' && !used.has(w) && (listed.has(w.s) || !isValveTag(w.s)) && gapOf(boxOfText(w), s.b) < 1.6 * T);
    const vessel = s.outs.find((c) => c.curved && !c.round && c.size > 0.8 * s.size && c.size > 2 * T && c.size > 1.5 * V), box = s.outs.find((c) => c.corners.length === 4 && c.size > 0.8 * s.size && c.size > 2.4 * T);
    const pointed = words.some((w) => w.oval && !used.has(w) && (w.lead ? gapOf([...w.lead, ...w.lead], s.b) < T : gapOf(boxOfText(w), s.b) < 4 * T && s.size > 1.9 * T && s.outs.some((c) => c.round && c.size > 1.6 * T))), loose = pointed && s.outs.filter((c) => c.round && !c.dark && c.size > 1.6 * T).sort((a, b) => b.size - a.size)[0];
    const wheel = s.outs.find((c) => impeller(c, s.outs));
    // a pump by its tag, with the sign of one in its ring: the size of the valves says nothing about it
    const spun = ring && s.size >= 1.9 * T && impellerOf(ring, s.of, T) && words.some((w) => w.kind === 'tag' && !used.has(w) && /^(pump|compressor|blower)/.test(typeOfTag(w.s) ?? '') && gapOf(boxOfText(w), s.b) < 1.6 * T);
    if (wheel || loose || spun || (ring && (pointed || (s.size >= 1.9 * T && s.size > 1.3 * V && (s.of.length > 1 || tagged())))) || vessel || (box && !s.what.kind !== 'valve' && tagged())) { signs.splice(signs.indexOf(s), 1); const out = wheel ?? ring ?? (loose || null) ?? vessel ?? box; machines.push({ kind: 'machine', b: s.b, outs: s.outs, polys: [out.poly, ...s.outs.filter((c) => c !== out && !holds(grow(out.b, 0.05 * T), c.b)).map((c) => c.poly)], inner: s.of.filter((q) => !out.of.includes(q)) }); }
  }

  tag(machines, signs, words.filter((w) => !used.has(w)), used, T, listed);
  // the flanges of the nozzles belong to their machine, so that the pipes end at the machine
  for (const s of [...signs]) if (s.what.kind === 'fitting' && !s.tag && s.size < 1.5 * T && machines.some((m) => holds(grow(m.b, 0.25 * T), s.b))) signs.splice(signs.indexOf(s), 1);
  // a local control panel or a junction box is no machine, the lines to it are wires
  for (const m of [...machines]) if (PANEL.test(m.tag ?? m.name ?? '')) { machines.splice(machines.indexOf(m), 1); notes.push({ kind: 'note', b: m.b, polys: m.polys }); }
  for (const m of machines) m.look = looks(m, T);
  return { machines, signs, bubbles, motors, flags, notes, arrows: heads.arrows, dots, bows, hatches: hatch.marks, lines, zones: zones.map((z) => z.b), used };
}
const PANEL = /^(?:LCP|PCP|TCP|UCP|MCP|DLS|MCC|PLC|RTU|VFD|JB)(?![A-Z])/;
// Of the corners of a triangle on a circle, the one that points along an axis.
function apex(tips, e) {
  const p = tips.filter((a, i) => tips.findIndex((b) => dist(a, b) < e) === i), ahead = (a) => p.filter((q) => q !== a).flatMap((q, i, l) => l.slice(i + 1).map((r) => [q, r])).some(([q, r]) => Math.abs(dist(a, q) - dist(a, r)) < e && Math.min(...unit(mid(q, r), a).map(Math.abs)) < 0.1);
  return (p.length > 2 && p.find(ahead)) || tips[0];
}
// A dashed line from one corner of a rhombus to the opposite one, as one stroke or as its dashes: a filter.
function halved(c, strokes, T) {
  const inside = (q, ends) => !q.closed && q.pts.length === 2 && q.pts.every((p) => nearest(ends, p, false).d < 0.1 * T);
  return [0, 1].some((i) => { const ends = [c.corners[i], c.corners[i + 2]], on = strokes.filter((q) => inside(q, ends)); return on.some((q) => q.dash) || on.filter((q) => q.size < 0.35 * c.size).length > 2; });
}
// In a ring, two strokes that meet on it (a pump) or come closer (a compressor). A cross is neither: a steam trap.
function impellerOf(ring, strokes, T) {
  const c = centre(ring.b), r = (wide(ring.b) + tall(ring.b)) / 4, slant = strokes.filter((q) => !q.curved).flatMap((q) => segments(q.pts, q.closed)).filter((l) => !square(l) && dist(...l) > 0.5 * r);
  const on = slant.flatMap((l, i) => l.filter((p) => Math.abs(dist(p, c) - r) < 0.15 * r).map((p) => [p, i]));
  return on.some(([p, i]) => on.some(([q, j]) => j !== i && dist(p, q) < 0.15 * r)) || !!converging(slant, c, r);
}
// Two strokes across a circle that come closer without meeting: a compressor, which pushes to the narrow end.
function converging(slant, c, r) {
  const two = slant.filter((l) => l.every((p) => Math.abs(dist(p, c) - r) < 0.15 * r)); if (two.length !== 2) return null;
  const k = Math.abs(two[0][1][0] - two[0][0][0]) > Math.abs(two[0][1][1] - two[0][0][1]) ? 0 : 1, [a, b] = two.map((l) => l.slice().sort((p, q) => p[k] - q[k]));
  const wide = [0, 1].map((i) => Math.abs(a[i][1 - k] - b[i][1 - k])), level = [0, 1].every((i) => Math.abs((a[i][1 - k] + b[i][1 - k]) / 2 - c[1 - k]) < 0.15 * r && Math.abs(a[i][k] - b[i][k]) < 0.15 * r);
  if (!level || Math.min(...wide) < 0.25 * r || Math.max(...wide) < 1.25 * Math.min(...wide)) return null;
  const way = [0, 0]; way[k] = wide[1] < wide[0] ? 1 : -1; return way;
}
const touches = (a, b, e) => a.pts.some((p) => nearest(b.pts, p, b.closed).d < e) || b.pts.some((p) => nearest(a.pts, p, a.closed).d < e);
const mids = (pts) => segments(pts).map(([a, b]) => mid(a, b));

// Each tag goes to the closest symbol that can carry it.
function tag(machines, signs, words, used, T, listed) {
  const pairs = [], size = median(signs.map((s) => s.size).concat(2 * T));
  for (const w of words) {
    if (w.kind !== 'tag') continue; const b = boxOfText(w), big = w.size > 1.35 * T, valve = isValveTag(w.s) && !listed.has(w.s);
    if (w.lead) { const o = [...machines, ...signs].map((x) => ({ x, d: gapOf([...w.lead, ...w.lead], x.b) })).sort((p, q) => p.d - q.d)[0]; if (o && o.d < 1.5 * T) { pairs.push({ w, o: o.x, d: -2 * T }); continue; } }
    for (const m of machines) { const d = m.polys.some((p) => inside(p, at(w))) ? 0 : gapOf(b, m.b); if (d < Math.max(4.5 * T, 3 * w.size)) pairs.push({ w, o: m, d: d + (valve && signs.length ? 1.2 * T : 0) - (listed.has(w.s) || big ? T : 0) }); }
    if (!listed.has(w.s) && !big) for (const s of w.oval ? [] : signs) { const d = gapOf(b, s.b), wideWay = w.turned ? Math.abs(w.y - centre(s.b)[1]) : Math.abs(w.x - centre(s.b)[0]); if (d < 2.4 * T) pairs.push({ w, o: s, d: d + 0.15 * wideWay + (s.what.kind === 'valve' ? 0 : 0.4 * T) + (valve ? 0 : 0.6 * T) }); }
  }
  for (const { w, o } of pairs.sort((a, b) => a.d - b.d)) { if (used.has(w) || o.tag) continue; o.tag = w.s; o.word = w; if (w.name) o.name = w.name; used.add(w); }
  // names: words in the symbol, or close to its tag
  for (const w of words.filter((x) => x.kind === 'text' && lettersIn(x.s) > 2)) {
    if (used.has(w)) continue; const b = boxOfText(w), m = machines.map((x) => ({ x, d: x.polys.some((p) => inside(p, at(w))) ? 0 : Math.min(gapOf(b, x.b) + 0.5 * T, x.word ? gapOf(b, boxOfText(x.word)) : Infinity) })).sort((p, q) => p.d - q.d)[0]; if (!m || m.d > 1.7 * T) continue;
    (m.x.words ??= []).push(w); used.add(w);
  }
  for (const m of machines) if (m.words && !m.name) { m.words.sort((a, b) => a.y - b.y || a.x - b.x); m.name = m.words.slice(0, 3).map((w) => w.s).join(' ').slice(0, 80); }
}

// What the shape of a machine says about it. -> { type, sure, out: direction the fluid leaves a pump in }
function looks(m, T) {
  const main = m.outs.reduce((a, b) => (b.area > a.area ? b : a)), b = main.b, w = wide(b), h = tall(b), [cx, cy] = centre(b), inner = [...m.inner, ...m.outs.filter((c) => c !== main).flatMap((c) => (c.of.length === 1 ? c.of : [{ pts: [...c.poly, c.poly[0]], curved: c.curved }]))], segs = inner.filter((q) => !q.curved).flatMap((q) => segments(q.pts, q.closed)), slant = segs.filter((s) => !square(s) && dist(...s) > 0.12 * Math.min(w, h));
  const across = segs.filter(([p, q]) => Math.abs(p[1] - q[1]) < 0.02 * T + 1e-3 && Math.abs(p[0] - q[0]) > 0.45 * w), along = segs.filter(([p, q]) => Math.abs(p[0] - q[0]) < 0.02 * T + 1e-3 && Math.abs(p[1] - q[1]) > 0.45 * h), levels = (l, k) => new Set(l.map((s) => Math.round((s[0][k] / T) * 5))).size;
  const zigzag = inner.some((q) => !q.curved && q.pts.length > 3 && segments(q.pts).filter((s) => !square(s)).length > 1);
  if (!main.curved && main.corners.length === 4 && segments(main.corners, true).every((s) => !square(s)) && halved(main, m.inner, T)) return { type: 'filter', sure: 0.85 };
  if (main.round) {
    const r = (w + h) / 4, tips = slant.flatMap(([p, q]) => [p, q]).filter((p, i, l) => Math.abs(dist(p, [cx, cy]) - r) < 0.12 * r && l.some((o, j) => j !== i && dist(o, p) < 0.12 * r)); // two strokes that meet on the circle
    if (tips.length && !zigzag) { const u = unit([cx, cy], apex(tips, 0.12 * r)), out = [[1, 0], [-1, 0], [0, 1], [0, -1]].reduce((a, d) => (dot(d, u) > dot(a, u) ? d : a)); return { type: 'pump', sure: 0.85, out }; }
    const way = !zigzag && converging(slant, [cx, cy], r); if (way) return { type: 'compressor', sure: 0.8, out: way };
    return zigzag || slant.length > 2 ? { type: 'exchanger', sure: 0.8 } : { type: 'unknown', sure: 0.2 };
  }
  const X = slant.filter(([p, q]) => Math.abs(p[0] - q[0]) > 0.6 * w && Math.abs(p[1] - q[1]) > 0.6 * h).length; if (X >= 2 && !main.curved) return { type: 'exchanger-plate', sure: 0.7 };
  if (main.curved && h > 1.9 * w && levels(across, 1) >= 4) return { type: 'column', sure: 0.85 };
  if ((w > 1.2 * h && levels(across, 1) >= 3) || (h > 1.2 * w && levels(along, 0) >= 3)) return { type: 'exchanger', sure: 0.8 };
  if (zigzag && !main.curved) return { type: 'exchanger', sure: 0.7 };
  if (main.curved) return h > 4.5 * w ? { type: 'column', sure: 0.6 } : w > 1.35 * h ? { type: 'drum', sure: 0.6 } : { type: 'vessel', sure: 0.6 };
  return { type: 'unknown', sure: 0.2 };
}
