// Is this a plant that the other parts can work with? First the format, by the
// schema, then what a schema cannot see. Codes are fixed, the texts are for people.
import SCHEMA from './plant.schema.json' with { type: 'json' };
import { CATALOG } from './catalog.js';
import { index, nameOf } from './plant.js';

// The few rules of JSON Schema that plant.schema.json uses. Returns [path, what].
const isA = { object: (v) => !!v && typeof v === 'object' && !Array.isArray(v), array: Array.isArray, string: (v) => typeof v === 'string', number: (v) => typeof v === 'number' && Number.isFinite(v), integer: Number.isInteger, boolean: (v) => typeof v === 'boolean' };
export function mismatches(value, rule = SCHEMA, path = '') {
  if (rule.$ref) return mismatches(value, SCHEMA.$defs[rule.$ref.split('/').at(-1)], path);
  const types = rule.type ? [rule.type].flat() : null, out = [], say = (text) => out.push([path || 'plant', text]);
  if (types && !types.some((t) => isA[t](value))) { say(`has to be ${types.join(' or ')}`); return out; }
  if ('const' in rule && value !== rule.const) say(`has to be ${JSON.stringify(rule.const)}`);
  if (rule.enum && !rule.enum.includes(value)) say(`cannot be ${JSON.stringify(value)?.slice(0, 60)}`);
  if (typeof value === 'number') { if (value < rule.minimum || value > rule.maximum || value <= rule.exclusiveMinimum) say('is out of range'); }
  if (typeof value === 'string' && rule.pattern && !new RegExp(rule.pattern).test(value)) say('has a form that is not allowed');
  if (Array.isArray(value)) {
    if (value.length < rule.minItems || value.length > rule.maxItems) say('has the wrong number of entries');
    value.forEach((v, i) => { const r = rule.prefixItems?.[i] ?? rule.items; if (r) out.push(...mismatches(v, r, `${path}[${isA.object(v) && isA.string(v.id) ? v.id : i}]`)); });
  } else if (isA.object(value)) {
    for (const k of rule.required ?? []) if (!Object.hasOwn(value, k)) say(`needs "${k}"`);
    for (const [k, v] of Object.entries(value)) {
      const r = Object.hasOwn(rule.properties ?? {}, k) ? rule.properties[k] : rule.additionalProperties;
      if (r === false) say(`has an unknown field "${k.slice(0, 40)}"`); else if (r && r !== true) out.push(...mismatches(v, r, path ? `${path}.${k}` : k));
    }
  }
  return out;
}

export function check(plant) {
  const wrong = mismatches(plant);
  if (wrong.length) return wrong.map(([path, text]) => ({ level: 'error', on: /\[([^\]]+)\]/.exec(path)?.[1] ?? plant?.id ?? '', code: 'format', text: `${path} ${text}.` }));
  const out = [], say = (level, on, code, text) => out.push({ level, on, code, text }), ids = new Set([plant.id]);
  for (const list of ['sources', 'sheets', 'items', 'lines', 'pipes', 'signals', 'links', 'groups', 'doubts']) for (const x of plant[list]) { if (ids.has(x.id)) say('error', x.id, 'id-twice', 'This id exists twice.'); ids.add(x.id); }
  const ix = index(plant), known = (x, id, what) => { if (id !== undefined && !ids.has(id)) say('error', x.id, 'missing-ref', `${what} "${id}" is not in the plant.`); }, is = (list, x, id, what) => { if (id !== undefined && !(list === 'items' ? ix.item(id) : list === 'sheets' ? ix.sheet(id) : ix.line(id))) say('error', x.id, 'missing-ref', `${what} "${id}" is not in the plant.`); };
  const clear = new Set(plant.doubts.map((d) => `${d.on} ${d.code}`));

  for (const s of plant.sheets) if (s.source !== undefined && !plant.sources.some((x) => x.id === s.source)) say('error', s.id, 'missing-ref', `The source "${s.source}" is not in the plant.`);
  for (const list of ['items', 'lines', 'pipes', 'signals', 'links', 'groups']) for (const x of plant[list]) {
    if (list !== 'signals' && list !== 'links') is('sheets', x, x.sheet, 'The sheet');
    for (const k of Object.keys(x.props ?? {})) if (!x.origin?.[`props.${k}`] && !x.origin?.['*']) say('error', x.id, 'no-origin', `Nobody says where the value "${k}" comes from.`);
    for (const o of Object.values(x.origin ?? {})) is('sheets', x, o.sheet, 'The sheet');
  }
  const tags = new Map();
  for (const e of plant.items) {
    const c = CATALOG[e.type], pipes = ix.pipesAt(e.id);
    if (!c) say('error', e.id, 'type', `The type "${e.type}" is not in the catalogue.`); else if (c.kind !== e.kind) say('error', e.id, 'type', `${c.label} is ${c.kind}, not ${e.kind}.`);
    if (new Set((e.ports ?? []).map((p) => p.id)).size !== (e.ports ?? []).length) say('error', e.id, 'port-twice', 'Two of its ports have the same id.');
    is('items', e, e.parent, 'The parent');
    for (let up = e, n = 0; up?.parent; up = ix.item(up.parent)) if (n++ > 50) { say('error', e.id, 'parent-circle', 'It is a part of itself.'); break; }
    if (e.tag && e.kind !== 'instrument') { if (tags.has(e.tag)) { if (!clear.has(`${e.id} tag-twice`) && !clear.has(`${tags.get(e.tag)} tag-twice`)) say('warn', e.id, 'tag-twice', `${e.tag} is there more than once.`); } else tags.set(e.tag, e.id); }
    if (e.kind === 'equipment' && !pipes.length && !e.parent && e.type !== 'motor' && !ix.signalsAt(e.id).length) say('warn', e.id, 'not-connected', `${nameOf(e)} has no pipe.`);
    if (e.kind === 'junction' && pipes.length < 3) say('warn', e.id, 'junction-few', 'A junction with fewer than three pipes.');
    if ((e.kind === 'valve' || e.kind === 'fitting') && pipes.length === 2 && !pipes.some((p) => p.both) && pipes[0].to.item === e.id === (pipes[1].to.item === e.id)) say('warn', e.id, 'flow-clash', `The flow in front of ${nameOf(e)} and behind it does not fit.`);
  }
  for (const p of plant.pipes) {
    is('lines', p, p.line, 'The line');
    for (const side of ['from', 'to']) {
      const item = ix.item(p[side].item), { port } = p[side];
      if (!item) say('error', p.id, 'missing-ref', `The item "${p[side].item}" is not in the plant.`);
      else if (item.kind === 'instrument') say('error', p.id, 'pipe-at-instrument', `A pipe ends at the instrument ${nameOf(item)}. An instrument has signals only.`);
      else if (port !== undefined && !item.ports?.some((q) => q.id === port)) say('error', p.id, 'port', `${nameOf(item)} has no port "${port}".`);
    }
    if (p.from.item === p.to.item) say('warn', p.id, 'to-itself', 'This pipe starts and ends at the same part.');
  }
  const used = new Set(); // two pipes at one port would be a junction that nobody drew
  for (const p of plant.pipes) for (const side of ['from', 'to']) { const { item, port } = p[side], k = `${item} ${port}`; if (port === undefined) continue; if (used.has(k)) say('error', p.id, 'port-shared', 'Another pipe is at the same port. Use a junction or a second port.'); used.add(k); }
  for (const s of plant.signals) for (const [id, what] of [[s.from, 'The start'], [s.to, 'The end']]) if (!ix.item(id) && !ix.pipe(id)) say('error', s.id, 'missing-ref', `${what} "${id}" is no item or pipe of the plant.`);
  for (const e of plant.items) if (e.kind === 'connector' && ix.pipesAt(e.id).length > 1) say('warn', e.id, 'connector-many', 'More than one pipe ends at this connector.');
  const linked = new Set();
  for (const k of plant.links) if (ix.item(k.from)?.sheet && ix.item(k.from).sheet === ix.item(k.to)?.sheet) say('warn', k.id, 'link-same-sheet', 'Both connectors of this link are on the same sheet.');
  for (const k of plant.links) for (const id of [k.from, k.to]) { const e = ix.item(id); if (e?.type !== 'connector-sheet') say('error', k.id, 'link', 'A link joins two connectors to other sheets.'); if (linked.has(id)) say('error', k.id, 'link-twice', 'This connector has two links.'); linked.add(id); }
  for (const r of plant.groups) { for (const id of r.items) is('items', r, id, 'The item'); if (r.needed > r.items.length) say('error', r.id, 'group', 'More are needed than there are.'); if (new Set(r.items).size < r.items.length) say('error', r.id, 'group-twice', 'An item is twice in this group.'); }
  for (const d of plant.doubts) known(d, d.on, 'The part');
  for (const id of plant.purpose?.at ?? []) if (!ix.item(id)) say('error', plant.id, 'missing-ref', `The output "${id}" is not in the plant.`);
  return out;
}
