// Turns the model's answer into a drawing graph (app/drawing.schema.json). The
// answer is not trusted: every name, number and reference is checked, repaired
// where that is possible, and what was repaired is reported as uncertain.
import { Validator } from '@cfworker/json-schema';
import SCHEMA from '../../../app/drawing.schema.json' with { type: 'json' };
import { TYPES } from '../../../src/scene/types.js';
import { ANSWER } from './model.js';
import { KINDS, portIn } from './kinds.js';

const W = 1600, H = 900; // the sheet of a drawing graph
const MOST = 127; // machines, lines and valves together, as MAX_PARTS in app/adapter.js
const DN = 80, THIN = 3; // assumed where the drawing gives no pipe size
const clamp = (v, max) => Math.min(max, Math.max(0, v)), r1 = (v) => Math.round(v * 10) / 10;
const clean = (s, most) => [...s.replace(/[\p{C}\p{Z}]+/gu, ' ').trim()].slice(0, most).join('').trim(); // no control or invisible characters, and no half ones
const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01;

export class ReadingError extends Error { constructor(reason) { super(reason); this.reason = reason; } }
const check = (schema, value, what) => {
  const { valid, errors } = new Validator(schema, '2020-12').validate(value);
  if (!valid) throw new Error(`${what} does not fit the schema: ${errors.at(-1)?.keyword}`); // not what or where: names from the drawing can stand there
};

export function toGraph(answer, { width, height }) {
  check(ANSWER, answer, 'the answer');
  if (!answer.drawing || !answer.machines.length) throw new ReadingError('nothing');
  if (answer.machines.length + answer.lines.length + answer.valves.length > MOST) throw new ReadingError('parts');

  // The picture sits in the middle of the sheet, as large as possible.
  const k = Math.min(W / width, H / height), dx = (W - width * k) / 2, dy = (H - height * k) / 2;
  const at = (x, y) => [r1(clamp(x * k + dx, W)), r1(clamp(y * k + dy, H))];
  const uncertain = [], doubt = (where, text) => { const t = clean(text, 200); if (t) uncertain.push({ where, text: t }); };

  // --- names: every one exists once, and none is empty ---
  const taken = new Set();
  const nameOf = (raw, fallback) => {
    const wanted = clean(raw, 40).replaceAll('.', '-'); // a dot separates tag and port in the engine
    const usable = wanted && !(wanted in {}), start = usable ? wanted : fallback; let name = start;
    for (let n = 2; taken.has(name); n++) name = `${start} (${n})`;
    taken.add(name);
    return { name, note: !usable ? 'No tag was read here. This one is made up.' : name !== wanted ? `${wanted} was read twice.` : wanted !== clean(raw, 40) ? `${clean(raw, 40)} is printed, but a tag cannot contain a dot.` : '' };
  };

  const machineBy = new Map(), lineBy = new Map(); // what the model calls it -> what we made of it
  const equipment = answer.machines.map((m, i) => {
    const { name: tag, note } = nameOf(m.tag, `M-${i + 1}`), [w, h] = TYPES[m.type].size2({}), [cx, cy] = at(m.x, m.y);
    const x = Math.min(W - w / 2, Math.max(w / 2, cx)), y = Math.min(H - h / 2, Math.max(h / 2, cy)); // its ports have to lie on the sheet too
    const e = { tag, type: m.type, name: clean(m.name, 80) || TYPES[m.type].label, x, y, ...(TYPES[m.type].vessel ? { reliefValve: m.relief } : {}) };
    for (const key of [m.tag, clean(m.tag, 40), `#${i + 1}`]) if (key && !machineBy.has(key)) machineBy.set(key, e);
    doubt(tag, note); doubt(tag, m.doubt); if (m.type === 'generic' && !m.doubt.trim()) doubt(tag, 'This symbol was not recognised.');
    return e;
  });

  // --- lines ---
  const sized = answer.lines.some((l) => l.dn >= THIN);
  const lines = answer.lines.map((l, i) => {
    const { name: id, note } = nameOf(l.id, `L-${i + 1}`), dn = l.dn >= THIN && l.dn <= 3000 ? r1(l.dn) : DN;
    const line = { id, dn, service: '', main: l.main, from: {}, to: {}, path: l.path.filter((p) => p.length >= 2).map(([x, y]) => at(x, y)) };
    for (const key of [l.id, clean(l.id, 40)]) if (key && !lineBy.has(key)) lineBy.set(key, line);
    doubt(id, note); doubt(id, l.doubt); if (sized && dn !== r1(l.dn)) doubt(id, `No pipe size was read, DN ${DN} is assumed.`);
    return line;
  });
  if (lines.length && !sized) doubt('Plant', `No pipe sizes were read. DN ${DN} is assumed for all lines.`);

  const used = new Set(); // ports that already have a line
  const connect = (E, line, side) => {
    const e = E.kind === 'machine' && (machineBy.get(E.ref) ?? machineBy.get(clean(E.ref, 40))), on = E.kind === 'line' && (lineBy.get(E.ref) ?? lineBy.get(clean(E.ref, 40)));
    if (e) {
      const ports = Object.keys(KINDS[e.type][1]), tip = side === 'from' ? line.path[0] : line.path.at(-1); let port = E.port;
      if (!ports.includes(port)) { // the closest one, better one that is still free
        const far = (p) => (tip ? Math.hypot(...place(e, p).map((v, i) => v - tip[i])) : 0) + (used.has(`${e.tag} ${p}`) ? 1000 : 0);
        port = ports.reduce((a, b) => (far(b) < far(a) ? b : a));
        if (ports.length > 1) doubt(line.id, `It is not clear where it is connected to ${e.tag}.`);
      }
      used.add(`${e.tag} ${port}`);
      return { end: { tag: e.tag, ...portIn(e.type, port) }, p: place(e, port) };
    }
    if (on && on !== line) return { end: { line: on.id }, on };
    if (E.kind !== 'open') doubt(line.id, `Its ${side === 'from' ? 'start' : 'end'} was not found.`);
    return { end: { label: (E.kind === 'open' && clean(E.ref, 40)) || 'Open end' } };
  };
  const ends = lines.map((line, i) => { const a = connect(answer.lines[i].from, line, 'from'), b = connect(answer.lines[i].to, line, 'to'); line.from = a.end; line.to = b.end; return [a, b]; });

  // Lines that only hang on each other would never reach a machine.
  for (const line of lines) {
    const seen = new Set([line]);
    for (const next of [...seen]) walk(next);
    function walk(l) { for (const side of ['from', 'to']) { const up = l[side].line && lines.find((x) => x.id === l[side].line); if (!up) continue; if (up === line) { l[side] = { label: 'Open end' }; doubt(l.id, 'It is not clear what it is connected to.'); } else if (!seen.has(up)) { seen.add(up); walk(up); } } }
  }

  // --- paths: from port to port, only level and upright pieces ---
  lines.forEach((line, i) => {
    const [a, b] = ends[i], centre = [W / 2, H / 2]; let path = line.path;
    const start = a.p ?? path[0], stop = b.p ?? path.at(-1), some = start ?? stop ?? centre;
    if (path.length < 2) doubt(line.id, 'Its route was not read. This one is made up.');
    path = [start ?? [some[0] - 60, some[1]], ...path.slice(1, -1), stop ?? [some[0] + 60, some[1]]];
    line.path = square(path);
  });
  // Branches start exactly on the line they belong to. That line has to be in place first.
  const settled = new Set();
  const settle = (line) => {
    if (settled.has(line)) return; settled.add(line);
    const p = line.path.slice(), on = (E) => { const up = E.line && lines.find((x) => x.id === E.line); if (up) settle(up); return up; }, from = on(line.from), to = on(line.to);
    if (from) p[0] = nearest(from.path, p[0]); if (to) p[p.length - 1] = nearest(to.path, p.at(-1));
    if (from || to) line.path = square(p);
  };
  lines.forEach(settle);

  const valves = answer.valves.flatMap((v) => {
    const p = at(v.x, v.y), known = lineBy.get(v.line) ?? lineBy.get(clean(v.line, 40)), away = (l) => Math.hypot(...nearest(l.path, p).map((c, i) => c - p[i]));
    if (!lines.length) return [];
    const line = known ?? lines.reduce((a, b) => (away(b) < away(a) ? b : a)), [x, y] = nearest(line.path, p);
    const tag = clean(v.tag, 40) ? nameOf(v.tag, 'HV') : null, where = tag?.name ?? line.id;
    doubt(where, tag?.note ?? ''); doubt(where, v.doubt); if (!known) doubt(where, tag ? 'It is not clear which line it sits in.' : 'It is not clear if a valve sits in this line.');
    return [{ line: line.id, x, y, kind: v.kind, ...(tag ? { tag: tag.name, name: clean(v.name, 80) || tag.name } : {}) }];
  });
  const instruments = answer.instruments.slice(0, 200).map((n) => { const [x, y] = at(n.x, n.y), [tx, ty] = at(n.tx, n.ty); return { letters: clean(n.letters, 6), number: clean(n.number, 10), x, y, tx, ty }; });

  const goal = machineBy.get(answer.goal)?.tag ?? lineBy.get(answer.goal)?.id;
  if (!goal && answer.goal.trim()) doubt('Plant', 'It is not clear where the output arrives.');
  const graph = {
    id: `read-${crypto.randomUUID()}`, name: clean(answer.name, 80) || 'My plant', drawing: clean(answer.number, 40) || 'IMPORT-100', outputName: clean(answer.output, 80) || 'Output',
    sheet: { w: W, h: H }, equipment, lines, valves, instruments,
    ...(goal ? { goal } : {}), services: {}, needs: {}, product: '', // the app derives these, app/dependencies.js
  };
  check(SCHEMA, graph, 'the graph');
  return { graph, uncertain };
}

function place(e, name) { // where a port lies on the sheet
  const { port, port2 } = portIn(e.type, name), [x, y] = TYPES[e.type].n2({})[port2 ?? port];
  return [r1(e.x + x), r1(e.y + y)];
}
function square(path) {
  const o = [path[0]];
  for (const p of path.slice(1)) {
    const q = o.at(-1), dx = Math.abs(p[0] - q[0]), dy = Math.abs(p[1] - q[1]);
    if (dx > 0.01 && dy > 0.01) o.push(dx > dy ? [p[0], q[1]] : [q[0], p[1]]);
    o.push(p);
  }
  const level = (a, b) => Math.abs(a[1] - b[1]) < 0.01, once = o.filter((p, i) => !i || i === o.length - 1 || !same(p, o[i - 1]));
  const r = once.filter((p, i) => !i || i === once.length - 1 || level(once[i - 1], p) !== level(p, once[i + 1]));
  return r.length > 1 && !(r.length === 2 && same(...r)) ? r : [path[0], [r1(clamp(path[0][0] + (path[0][0] > W - 40 ? -30 : 30), W)), path[0][1]]];
}
function nearest(path, p) {
  let best = null;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1], [bx, by] = path[i], L = (bx - ax) ** 2 + (by - ay) ** 2, t = L ? clamp(((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)) / L, 1) : 0;
    const q = [r1(ax + (bx - ax) * t), r1(ay + (by - ay) * t)], d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (!best || d < best.d) best = { q, d };
  }
  return best.q;
}
