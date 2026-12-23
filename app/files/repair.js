// Turns something that looks like a drawing graph into one that the editor and
// the 3D stage can work with. It comes from a file, so nothing in it is trusted.
// What can be repaired is repaired and reported as uncertain, never silently.
import { TYPES } from '../../src/scene/types.js';
import { SHEET } from '../../src/plants/index.js';
import { MAX_PARTS } from '../adapter.js';
import { endAt, nearest, pickPort, portsOf, settle, sizeOf } from '../edit.js';
import { FileError } from './error.js';
import { typeOfWord } from './kinds.js';

const ROLES = ['must', 'one', 'share', 'extra']; // answers about streams that meet
const DN = 80; // assumed where no pipe size is known
const isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const list = (x, what) => { if (x === undefined || x === null) return []; if (!Array.isArray(x) || !x.every(isObject)) throw new FileError(`This file is damaged: "${what}" is not a list.`); return x; };
const clean = (s, most) => (typeof s === 'string' || typeof s === 'number' ? [...String(s).replace(/[\p{C}\p{Z}]+/gu, ' ').trim()].slice(0, most).join('').trim() : '');
const number = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const within = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const point = (p) => (Array.isArray(p) && number(p[0]) !== null && number(p[1]) !== null ? [within(p[0], 0, SHEET.w), within(p[1], 0, SHEET.h)] : null);
// Sizes of a machine. Anything else would only slow the 3D stage down or break it.
const OPTIONS = { R: [0.3, 4], h: [1, 14], fy: [0.3, 14], ly: [0.3, 14], ry: [0.3, 14], gy: [0.3, 14], y: [0, 12], w2: [30, 500], h2: [30, 700], n: [1, 12] };
const TIDY = 0.5; // an end this close to its port sits on it

export function repair(input, doubts = []) {
  if (!isObject(input)) throw new FileError('This file holds no plant.');
  const all = { machines: list(input.equipment, 'equipment'), lines: list(input.lines, 'lines'), valves: list(input.valves, 'valves') };
  const real = (l) => l.filter((x) => x.standby !== true); // a proposed fix is not part of the drawing
  const machines = real(all.machines), rawLines = real(all.lines), rawValves = real(all.valves);
  if (!machines.length) throw new FileError('No machines were found in this file.', { draw: true });
  const parts = machines.length + rawLines.length + rawValves.length;
  if (parts > MAX_PARTS) throw new FileError(`This plant has ${parts} machines, lines and valves. Redline can show at most ${MAX_PARTS}.`);

  const uncertain = [], doubt = (where, text) => { if (text && !uncertain.some((u) => u.where === where && u.text === text)) uncertain.push({ where, text }); };

  // --- names: every one exists once, none is empty ---
  const taken = new Set(), renamed = new Map();
  const nameOf = (raw, fallback, what = 'tag') => {
    const read = clean(raw, 40), wanted = read.replaceAll('.', '-'), usable = wanted && !(wanted in Object.prototype), start = usable ? wanted : fallback;
    let name = start; for (let n = 2; taken.has(name); n++) name = `${start} (${n})`;
    taken.add(name);
    return { name, note: !usable ? `No ${what} was found. This one is made up.` : name !== wanted ? `${wanted} was found twice.` : wanted !== read ? `It was called ${read}, but a tag cannot contain a dot.` : '' };
  };
  const by = new Map(), lineBy = new Map(), key = (s) => clean(s, 40);
  const equipment = machines.map((m, i) => {
    const { name: tag, note } = nameOf(m.tag, `M-${i + 1}`), kind = clean(m.type, 40).toLowerCase(), type = Object.hasOwn(TYPES, kind) && portsOf(kind).length ? kind : typeOfWord(kind), T = TYPES[type];
    if (number(m.x) === null || number(m.y) === null) throw new FileError(`${tag} has no position on the drawing (x and y).`);
    const e = { tag, type, name: clean(m.name, 80) || T.label, x: 0, y: 0 }, options = {};
    for (const [k, v] of Object.entries(isObject(m.options) ? m.options : {})) { if (OPTIONS[k] && number(v) !== null) options[k] = within(k === 'n' ? Math.round(v) : v, ...OPTIONS[k]); else if (['flip', 'rail'].includes(k) && typeof v === 'boolean') options[k] = v; }
    if (Object.keys(options).length) e.options = options;
    if (m.reserve === true) e.reserve = true;
    for (const k of ['bypass', 'needed', 'output']) if (typeof m[k] === 'boolean') e[k] = m[k]; // answers given in the check step
    if (number(m.bypass) > 0) e.bypass = within(m.bypass, 0.001, 1);
    const [w, h] = sizeOf(e); e.x = within(m.x, w / 2, SHEET.w - w / 2); e.y = within(m.y, h / 2, SHEET.h - h / 2);
    if (m.x < 0 || m.y < 0 || m.x > SHEET.w || m.y > SHEET.h) doubt(tag, 'It lay outside the sheet.');
    if (T.vessel) e.reliefValve = m.reliefValve === true;
    if (number(m.capacity) > 0) e.capacity = within(m.capacity, 0.001, 100);
    if (number(m.mtbf) > 0) e.mtbf = within(m.mtbf, 0.01, 1000);
    doubt(tag, note); if (type !== kind) doubt(tag, clean(m.type, 40) ? `The machine type "${clean(m.type, 40)}" is not known here.${type === 'generic' ? '' : ` It is treated as: ${T.label}.`}` : 'This symbol was not recognised.');
    if (!by.has(key(m.tag))) by.set(key(m.tag), e); renamed.set(m, tag);
    return e;
  });
  const lines = rawLines.map((r, i) => {
    const { name: id, note } = nameOf(r.id, `L-${i + 1}`, 'line number'), dn = number(r.dn) >= 3 && r.dn <= 3000 ? r.dn : DN;
    const l = { id, dn, service: '', from: {}, to: {}, path: [], ...(typeof r.main === 'boolean' ? { main: r.main } : {}), ...(clean(r.medium, 40) ? { medium: clean(r.medium, 40) } : {}) };
    if (clean(r.id, 40)) doubt(id, note); // many drawings do not number their lines, that needs no attention
    if (dn !== r.dn && rawLines.some((x) => number(x.dn) >= 3)) doubt(id, `No pipe size was found. DN ${DN} is assumed.`);
    if (key(r.id) && !lineBy.has(key(r.id))) lineBy.set(key(r.id), l); renamed.set(r, id);
    return l;
  });
  if (lines.length && !rawLines.some((x) => number(x.dn) >= 3)) doubt('Plant', `No pipe sizes were found. DN ${DN} is assumed for all lines.`);
  const g = { id: `file-${crypto.randomUUID()}`, name: clean(input.name, 80) || 'My plant', drawing: clean(input.drawing, 40) || 'IMPORT-100', outputName: clean(input.outputName, 80) || 'Output', sheet: { ...SHEET }, equipment, lines, valves: [], instruments: [], services: {}, needs: {}, product: '' };

  // --- ends: at a machine, on another line, or open ---
  const raws = new Map(lines.map((l, i) => [l, rawLines[i]]));
  for (const l of lines) for (const side of ['from', 'to']) {
    const r = raws.get(l)[side], E = typeof r === 'string' ? (by.has(key(r)) ? { tag: r } : lineBy.has(key(r)) ? { line: r } : { label: r }) : isObject(r) ? r : {};
    const e = by.get(key(E.tag)), on = lineBy.get(key(E.line));
    if (e) { l[side] = { tag: e.tag, port: '' }; Object.assign(l, { [`${side}Port`]: E }); continue; }
    if (on && on !== l) { l[side] = { line: on.id }; continue; }
    if (key(E.tag) || key(E.line)) doubt(l.id, `Its ${side === 'from' ? 'start' : 'end'} points at ${key(E.tag) || key(E.line)}, which is not there.`);
    l[side] = { label: clean(E.label, 40) || 'Open end' };
  }
  for (const l of lines) { // lines that only hang on each other never reach a machine
    const seen = new Set(), walk = (x) => { for (const side of ['from', 'to']) { const up = x[side].line && lines.find((o) => o.id === x[side].line); if (!up) continue; if (up === l) { x[side] = { label: 'Open end' }; doubt(x.id, 'It is not clear what it is connected to.'); } else if (!seen.has(up)) { seen.add(up); walk(up); } } };
    walk(l);
  }
  for (const l of lines) l.path = (Array.isArray(raws.get(l).path) ? raws.get(l).path : []).map(point).filter(Boolean);
  for (const l of lines) for (const side of ['from', 'to']) if (l[side].tag) {
    const e = equipment.find((x) => x.tag === l[side].tag), E = l[`${side}Port`], names = TYPES[e.type].n3(e.options || {}), marks = TYPES[e.type].n2(e.options || {});
    const known = Object.hasOwn(names, E.port ?? '');
    if (known) l[side] = Object.hasOwn(marks, E.port2 ?? '') && (Object.hasOwn(marks, E.port) ? E.port2 !== E.port : true) ? { tag: e.tag, port: E.port, port2: E.port2 } : endAt(e, E.port);
    else {
      l[side] = pickPort(g, e, side, l, side === 'from' ? l.path[0] : l.path.at(-1));
      if (clean(E.port, 20)) doubt(l.id, `${e.tag} has no connection called "${clean(E.port, 20)}".`);
    }
  }
  // Without a named connection, twins behind one tank share its outlet. Two outlets would mean that both are needed.
  const next = (l) => { const on = lines.filter((x) => x.from.tag === l.to.tag); return on.length === 1 ? on[0].to.tag ?? on[0].to.line ?? null : null; }, typeOfTag = (t) => equipment.find((e) => e.tag === t);
  const joined = (a, b) => { const [p, q] = [next(a), next(b)], own = (x) => lines.find((y) => y.from.tag === x.to.tag)?.id; return p && (p === q || p === own(b) || q === own(a)); };
  lines.forEach((l, i) => { const e = typeOfTag(l.from.tag); if (!e || !TYPES[e.type].vessel || l.fromPort?.port) return; const twin = lines.slice(0, i).find((o) => o.from.tag === l.from.tag && o.to.tag && o.to.tag !== l.to.tag && typeOfTag(o.to.tag).type === typeOfTag(l.to.tag)?.type && joined(o, l)); if (twin) l.from = { ...twin.from }; });
  for (const l of lines) { delete l.fromPort; delete l.toPort; }

  // --- paths: only level and upright pieces, from port to port ---
  const spot = (E, seen = 0) => { const e = equipment.find((x) => x.tag === E.tag), on = lines.find((x) => x.id === E.line); return e ? [e.x, e.y] : on && seen < 9 ? on.path[0] ?? spot(on.from, seen + 1) ?? spot(on.to, seen + 1) : null; };
  const bare = lines.filter((l) => l.path.length < 2);
  for (const l of bare) { const a = spot(l.from) ?? spot(l.to) ?? [800, 450], b = spot(l.to); l.path = b && b !== a ? [a, b] : [a, [within(a[0] + 140, 0, SHEET.w), a[1]]]; if (l.from.label !== undefined && spot(l.to)) l.path = [[within(a[0] - 140, 0, SHEET.w), a[1]], a]; }
  const drawn = new Map(input.drawn === true ? lines.map((l) => [l, l.path.map((p) => p.slice())]) : []); // app/drawn.js, with its slanted pieces
  for (const l of lines) l.path = square(l.path);
  for (const l of lines) settle(g, l, { fresh: bare.includes(l) });
  for (const l of lines) for (const [side, i] of [['from', 0], ['to', -1]]) if (l[side].line) { const on = lines.find((x) => x.id === l[side].line); if (nearest(on.path, l.path.at(i)).d > TIDY) settle(g, l, { fresh: true }); }

  for (const [l, path] of drawn) if (String(path) !== String(l.path)) l.drawn = { path, now: String(l.path) };

  // --- valves sit on a line, instruments anywhere ---
  const seats = [], along = (path, part) => { let rest = part * path.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0); for (let i = 1; i < path.length; i++) { const [a, b] = [path[i - 1], path[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d && rest <= d) return [Math.round(a[0] + ((b[0] - a[0]) * rest) / d), Math.round(a[1] + ((b[1] - a[1]) * rest) / d)]; rest -= d; } return path.at(-1); };
  g.valves = rawValves.flatMap((r) => {
    if (!lines.length) return [];
    const at = point([r.x, r.y]), known = lineBy.get(key(r.line)), line = known ?? (at && lines.reduce((a, b) => (nearest(b.path, at).d < nearest(a.path, at).d ? b : a))) ?? lines[0];
    let [x, y] = nearest(line.path, at ?? middle(line.path)).p; const before = seats.filter((v) => v.line === line);
    for (let k = 1; k < 9 && before.some((v) => Math.hypot(v.p[0] - x, v.p[1] - y) < 20); k++) [x, y] = along(line.path, k / 9); // the path is not the drawn one: two valves must not sit on each other
    seats.push({ line, p: [x, y] }); const tag = clean(r.tag, 40) ? nameOf(r.tag, 'V') : null, where = tag?.name ?? line.id;
    if (!known) doubt(where, tag ? 'It is not clear which line it sits in.' : 'It is not clear if a valve sits in this line.');
    if (tag) { doubt(where, tag.note); renamed.set(r, tag.name); }
    const kind = r.kind ?? r.type, control = /^(control|regel)/i.test(kind);
    if (tag && !control && !/^(hand|manual)/i.test(kind) && /^(?:\d{1,3}-)?[FLTPQX]C?V-?\d/.test(tag.name)) doubt(tag.name, 'Its tag says control valve, but the file does not. Is it a hand valve?');
    return [{ line: line.id, x, y, ...(input.drawn === true && at && Math.hypot(at[0] - x, at[1] - y) > 1 ? { drawn: { at, now: `${x},${y}` } } : {}), kind: control ? 'control' : 'hand', ...(tag ? { tag: tag.name, name: clean(r.name, 80) || tag.name } : {}), ...(number(r.capacity) > 0 ? { capacity: r.capacity } : {}), ...(typeof r.bypass === 'boolean' ? { bypass: r.bypass } : number(r.bypass) > 0 ? { bypass: within(r.bypass, 0.001, 1) } : {}) }];
  });
  g.instruments = (Array.isArray(input.instruments) ? input.instruments : []).filter(isObject).slice(0, 200).flatMap((n) => { const a = point([n.x, n.y]), b = point([n.tx, n.ty]); return a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) > 1 ? [{ letters: clean(n.letters, 6), number: clean(n.number, 10), x: a[0], y: a[1], tx: b[0], ty: b[1] }] : []; });

  // --- what a saved plant knows besides the drawing ---
  const goal = by.get(key(input.goal))?.tag ?? lineBy.get(key(input.goal))?.id; if (goal) g.goal = goal;
  const partOf = (t) => by.get(key(t))?.tag ?? g.valves.find((v) => key(v.tag) === key(t))?.tag ?? lineBy.get(key(t))?.id;
  const answers = (Array.isArray(input.answers) ? input.answers : []).filter((a) => isObject(a) && Array.isArray(a.tags) && a.tags.every((t) => partOf(t)) && (a.kind === 'alone' ? Array.isArray(a.loads) && a.loads.every((x) => number(x) > 0) && a.loads.length === a.tags.length : a.kind === 'streams' ? Array.isArray(a.roles) && a.roles.every((r) => ROLES.includes(r)) && a.roles.length === a.tags.length : a.kind === 'outlet' && ['one', 'share', 'only'].includes(a.value))).slice(0, 200);
  if (answers.length) g.answers = answers.map((a) => ({ kind: a.kind, tags: a.tags.map(partOf), ...(a.kind === 'alone' ? { loads: a.loads.map((x) => within(x, 0.001, 100)) } : a.kind === 'streams' ? { roles: [...a.roles] } : { value: a.value }) }));
  if (isObject(input.media)) { g.media = {}; for (const [k, m] of Object.entries(input.media)) if (clean(k, 40) === k && !(k in {}) && isObject(m) && clean(m.name, 80)) g.media[k] = media(m); }
  // Hand-made services carry names, flows and shares. derive() takes those over and works out the rest.
  const same = [...renamed].every(([raw, name]) => clean(raw.tag ?? raw.id, 40) === name || !clean(raw.tag ?? raw.id, 40));
  if (input.derived !== true && same && isObject(input.services) && Object.entries(input.services).every(([k, s]) => clean(k, 40) === k && !(k in {}) && proper(s, taken))) {
    for (const [k, s] of Object.entries(input.services)) g.services[k] = { ...media(s), groups: s.groups.map((q) => ({ name: clean(q.name, 80), m: { ...q.m }, ...(q.bypass === true ? { bypass: true } : {}) })) };
    lines.forEach((l, i) => { const s = clean(rawLines[i].service, 40); if (Object.hasOwn(g.services, s)) l.service = s; });
    if (Object.hasOwn(g.services, clean(input.product, 40))) g.product = clean(input.product, 40);
  }
  if (isObject(input.why)) { const why = Object.entries(input.why).filter(([t, s]) => by.get(t)?.tag === t && clean(s, 300)); if (why.length) g.why = Object.fromEntries(why.map(([t, s]) => [t, clean(s, 300)])); }

  for (const d of Array.isArray(doubts) ? doubts : []) if (isObject(d) && clean(d.where, 60) && clean(d.text, 200)) doubt(clean(d.where, 60), clean(d.text, 200));
  return { graph: g, uncertain };
}

const media = (m) => ({ name: clean(m.name, 80), ...(number(m.flow) > 0 ? { flow: m.flow } : {}), ...(['water', 'gas'].includes(m.medium) ? { medium: m.medium } : {}) });
const proper = (s, tags) => isObject(s) && clean(s.name, 80) && Array.isArray(s.groups) && s.groups.every((q) => isObject(q) && isObject(q.m) && !Object.keys(q.m).some((t) => !tags.has(t) || !(number(q.m[t]) > 0)));
const middle = (path) => { const [a, b] = path.slice(1).map((q, i) => [path[i], q]).sort((s, t) => Math.hypot(t[1][0] - t[0][0], t[1][1] - t[0][1]) - Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]))[0]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
function square(path) {
  const o = [path[0]];
  for (const p of path.slice(1)) { const q = o.at(-1), dx = Math.abs(p[0] - q[0]), dy = Math.abs(p[1] - q[1]); if (dx > 0.01 && dy > 0.01) o.push(dx > dy ? [p[0], q[1]] : [q[0], p[1]]); if (dx > 0.01 || dy > 0.01) o.push(p); }
  return o.length > 1 ? o : [path[0], [path[0][0] + (path[0][0] > SHEET.w - 40 ? -30 : 30), path[0][1]]];
}
