// Reads what tables on a drawing say about machines. Three layouts are common:
// one column for each machine, one block for each machine, or one row for each machine.
import { centre, tall, wide } from './geometry.js';

const TAG = /^(?:\d{1,4}[-.])?[A-Z]{1,4}[-–_ ]?\d{1,5}(?:[-–/. ]?(?:[A-H]|\d{1,2}))?$/, HEAD = /^(ident\w*|akz|tag|tag ?no\.?|item|item ?no\.?|pos\.?|position|kks|equipment|equipment (no|number|tag)\.?|apparat\w*|nr\.?|no\.?)$/i, NAME = /^(description|benennung|bezeichnung|name|service|designation|funktion|beschreibung|type|art|equipment name)$/i;
const say = (c) => c.texts.slice().sort((a, b) => a.y - b.y || a.x - b.x).map((t) => t.s).join(' ').trim();
const over = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0.4 * Math.min(wide(a), wide(b)), beside = (a, b) => Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.5 * Math.min(tall(a), tall(b));

// -> Map: tag -> { tag, name, facts: { label: value } }
export function machinesIn(tables) {
  const out = new Map(), put = (tag, name, facts) => { const old = out.get(tag); if (!old) out.set(tag, { tag, name, facts }); else { old.name ??= name; Object.assign(old.facts, facts); } };
  for (const { cells } of tables) {
    const all = cells.map((c) => ({ box: c.box, s: say(c) })), tags = all.filter((c) => TAG.test(c.s)), heads = all.filter((c) => HEAD.test(c.s));
    const headed = tags.map((c) => ({ c, head: heads.filter((h) => beside(h.box, c.box) && h.box[0] < c.box[0]).sort((a, b) => b.box[0] - a.box[0])[0] })).filter((x) => x.head);
    for (const { c, head } of headed) { // the values stand below the tag, their labels below the head
      const next = Math.min(...headed.filter((o) => o.c !== c && over(o.c.box, c.box) && o.c.box[1] > c.box[1] + 1e-6).map((o) => o.c.box[1]), Infinity);
      const values = all.filter((v) => v !== c && over(v.box, c.box) && centre(v.box)[1] > c.box[3] && centre(v.box)[1] < next), facts = {}; let name;
      for (const label of all.filter((l) => over(l.box, head.box) && centre(l.box)[1] > head.box[3] && centre(l.box)[1] < next)) { const v = values.filter((x) => beside(x.box, label.box)).sort((a, b) => a.box[0] - b.box[0]).map((x) => x.s).join(' / '); if (NAME.test(label.s)) name = v || undefined; else facts[label.s] = v; }
      put(c.s, name, facts);
    }
    // One row for each machine: a head with its tags below it.
    for (const head of heads) {
      const below = tags.filter((c) => !headed.some((x) => x.c === c) && over(c.box, head.box) && c.box[1] >= head.box[1]); if (!below.length || headed.some((x) => x.head === head)) continue;
      const titles = all.filter((h) => h !== head && beside(h.box, head.box));
      for (const c of below) { const facts = {}; let name; for (const v of all.filter((x) => x !== c && beside(x.box, c.box))) { const h = titles.find((x) => over(x.box, v.box)); if (h && NAME.test(h.s)) name = v.s; else if (h) facts[h.s] = v.s; } put(c.s, name, facts); }
    }
  }
  return out;
}

const NUMBER = /-?\d+(?:[.,]\d+)?/g, num = (s) => Number(s.replace(',', '.'));
// Labels and values to the names and units of the catalogue. Only what is clear, the rest stays a printed text.
export function factsToProps(facts) {
  const props = {}, all = Object.entries(facts).flatMap(([label, v]) => { // "Design Speed / Design Power": two values in one row
    const l = label.split(/\s+\/\s+/), w = v.split(/\s+\/\s+/); return l.length > 1 && l.length === w.length && l.every((x) => /\p{L}{3}/u.test(x)) ? l.map((x, i) => [x, w[i]]) : [[label, v]];
  });
  const set = (k, v, lo, hi) => { if (Number.isFinite(v) && v >= lo && v <= hi && props[k] === undefined) props[k] = Math.round(v * 1000) / 1000; };
  for (const [label, value] of all) {
    const n = (value.match(NUMBER) ?? []).map(num)[0]; const text = value.replace(/\^/g, '');
    const flow = /(-?\d+(?:[.,]\d+)?)\s*m[³3]\/hr?\b/i.exec(text), volume = /(-?\d+(?:[.,]\d+)?)\s*m[³3](?!\/)/i.exec(text), area = /(-?\d+(?:[.,]\d+)?)\s*m[²2](?!\d)/i.exec(text), speed = /(-?\d+(?:[.,]\d+)?)\s*(1\/min|rpm|u\/min|min-1)/i.exec(text), kw = /(-?\d+(?:[.,]\d+)?)\s*kW\b/i.exec(text), d = /\bd\s*=\s*(\d+)/i.exec(text), h = /\bh\s*=\s*(\d+(?:[.,]\d+)?)\s*(m\b)?/i.exec(text), bar = /(-?\d+(?:[.,]\d+)?)\s*bar/i.exec(text);
    if (flow) set('flow', num(flow[1]), 0.001, 1e6); if (volume) set('volume', num(volume[1]), 0.001, 1e6); if (area) set('area', num(area[1]), 0.001, 1e6); if (speed) set('speed', num(speed[1]), 1, 1e5);
    if (kw) set(/duty|heat|wärme/i.test(label) ? 'heat' : 'power', num(kw[1]), 0.01, 1e6);
    if (d) set('diameter', num(d[1]) / 1000, 0.02, 100); if (h) { if (h[2]) set('head', num(h[1]), 0.1, 5000); else set('height', num(h[1]) / 1000, 0.05, 200); }
    if (/head|förderhöhe/i.test(label) && /\d\s*m$/i.test(text)) set('head', n, 0.1, 5000);
    if (bar && /max/i.test(label)) set('pressureMax', num(bar[1]), -1, 5000); if (bar && /min/i.test(label)) set('pressureMin', num(bar[1]), -1, 5000);
    if (/temp/i.test(label) && /max/i.test(label)) set('temperatureMax', n, -273, 2000); if (/temp/i.test(label) && /min/i.test(label)) set('temperatureMin', n, -273, 2000);
    if (/material|werkstoff/i.test(label) && value && !props.material) props.material = value;
  }
  return props;
}
