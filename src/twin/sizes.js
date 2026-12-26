// How big every machine is, in metres, and where that number comes from.
//
// A P&ID rarely gives sizes. What it does give is used. Everything else is worked
// out from the pipes that are connected: the size of a pipe says how much flows
// through it, and that says how big a pump, a drum or a column has to be. These are
// the usual rules of thumb of plant design, good for a first picture, not for building.
// docs/TWIN.md lists them with their sources.
//
// `by` says where each number comes from, in the words of plant.schema.json. Two
// of them are given here: `rule` was worked out from pipe sizes that are known,
// `typical` is the usual size of such a machine, because nothing says more.
const GUESSES = new Set(['rule', 'typical']);
export const estimated = (by) => GUESSES.has(by);

const LIQUID = 1.5, GAS = 18; // usual speed in a pipe, m/s
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v) => Math.round(v * 20) / 20; // nobody believes a guess in millimetres
const area = (d) => (Math.PI / 4) * d * d;
const cylinder = (volume, ratio) => Math.cbrt((4 * volume) / (Math.PI * ratio)); // diameter, if it is ratio times as long
const hold = (dn, minutes) => area(dn) * LIQUID * 60 * minutes; // m3 that flow through in this time

// Outer diameter of steel pipes in millimetres by nominal size, EN 10220 row 1.
const OUTER = [[0, 5], [15, 21.3], [20, 26.9], [25, 33.7], [32, 42.4], [40, 48.3], [50, 60.3], [65, 76.1], [80, 88.9], [100, 114.3], [125, 139.7], [150, 168.3], [200, 219.1], [250, 273], [300, 323.9], [350, 355.6], [400, 406.4], [450, 457], [500, 508], [600, 610], [700, 711], [800, 813], [900, 914], [1000, 1016]];
export const PIPE = 80; // nominal size if nobody knows it
export function outer(dn) { // in metres
  if (!(dn > 0)) dn = PIPE;
  const i = OUTER.findIndex((row) => dn <= row[0]);
  if (i < 1) return dn * 0.001016;
  const [a, b] = [OUTER[i - 1], OUTER[i]];
  return (a[1] + ((b[1] - a[1]) * (dn - a[0])) / (b[0] - a[0])) / 1000;
}

// How each type is built and how its size follows from the pipes.
//   form  standing (d, h), lying (d, l) or block (l, w, h). l runs away from the pipe rack, w along it.
//   size  dn and gas are the biggest liquid and gas pipe in metres, any is the bigger one
//   fixed the pipes say nothing about this size
const standing = (size, more) => ({ form: 'standing', size, ...more }), lying = (size, more) => ({ form: 'lying', size, ...more }), block = (size, more) => ({ form: 'block', size, ...more });
const keep = (minutes, ratio, lo, hi) => ({ dn }) => { const d = clamp(cylinder(hold(dn, minutes) / 0.8, ratio), lo, hi); return { d, h: d * ratio }; };
const box = (l0, k, lo, hi, w, h, top = 9) => ({ any }) => { const l = clamp(l0 + k * any, lo, hi); return { l, w: l * w, h: Math.min(top, l * h) }; };
const same = (l, w, h) => block(() => ({ l, w, h }), { fixed: true });
export const FORMS = {
  'pump': block(box(0.65, 8.5, 0.8, 5, 0.42, 0.52)),
  'pump-displacement': block(box(0.8, 9, 0.9, 5, 0.45, 0.5)),
  'pump-vacuum': block(box(1, 6, 1.1, 4, 0.5, 0.6)),
  'compressor': block(box(1.8, 7, 2, 7, 0.5, 0.55, 3.4)),
  'blower': block(box(1.1, 4.5, 1.2, 6, 0.75, 0.85, 3.6)),
  'ejector': block(box(0.7, 5, 0.8, 3, 0.35, 0.9)),
  'conveyor': same(3, 6, 2),
  'tank': standing(({ dn }) => { const v = hold(dn, 30) / 0.8, ratio = v > 400 ? 0.8 : 1.4, d = clamp(cylinder(v, ratio), 1, 30); return { d, h: clamp(d * ratio, 1.6, 16) }; }), // half an hour of flow
  'vessel': standing(keep(8, 2.5, 0.7, 4.5)), // eight minutes
  'drum': lying(({ dn }) => { const d = clamp(cylinder(hold(dn, 5) * 2, 3.5), 0.6, 4); return { d, l: d * 3.5 }; }), // five minutes, half full
  'sphere': standing(({ dn }) => { const d = clamp(cylinder(hold(dn, 90), 1), 5, 20); return { d, h: d * 1.15 }; }),
  'gas-storage': lying(({ any }) => { const d = clamp(any * 12 + 0.8, 1.2, 3.5); return { d, l: d * 4.5 }; }, { count: 3 }),
  'silo': standing(({ any }) => { const d = clamp(1.6 + any * 8, 2, 6); return { d, h: d * 3 }; }, { fixed: true }),
  'exchanger': lying(({ dn, gas }) => { const d = clamp(Math.max(dn * 3, gas * 2.2) + 0.2, 0.3, 2); return { d, l: (d < 0.45 ? 3.05 : 4.88) + d }; }), // tubes of 10 or 16 feet
  'exchanger-plate': block(({ dn }) => { const h = clamp(1.1 + dn * 5, 1.2, 3.2); return { h, w: h * 0.5, l: h * 1.05 }; }),
  'exchanger-air': block(box(3, 14, 4, 11, 0.6, 0.5, 5)),
  'heater-electric': lying(({ any }) => { const d = clamp(any * 3 + 0.2, 0.3, 1.2); return { d, l: d * 5 }; }),
  'furnace': block(({ any }) => { const w = clamp(2.4 + any * 14, 3, 9); return { l: w, w, h: w * 2 }; }),
  'boiler': block(box(3.2, 16, 4, 11, 0.5, 0.52, 5.5)),
  'cooling-tower': block(({ dn }) => { const w = clamp(Math.sqrt((area(dn) * LIQUID * 3600) / 10), 2, 16); return { l: w, w, h: clamp(2.2 + w * 0.6, 3, 12) }; }), // 10 m3 of water per hour on every m2
  'chiller': block(box(2.4, 9, 2.6, 6.5, 0.42, 0.5, 2.8)),
  'evaporator': standing(({ dn, gas }) => { const d = clamp(gas ? gas * 4 : dn * 8, 0.7, 4.5); return { d, h: clamp(d * 4, 4, 14) }; }),
  'reactor': standing(keep(25, 1.8, 1.2, 5)),
  'column': standing(({ dn, gas }) => { const d = clamp(gas ? gas * 4.4 : dn * 8, 0.6, 6); return { d, h: 5 + 20 * 0.61 + d * 0.5 }; }, { typical: ['h'] }), // 20 trays, 0.61 m apart
  'scrubber': standing(({ dn, gas }) => { const d = clamp(gas ? gas * 3.8 : dn * 7, 0.6, 5); return { d, h: clamp(4 + d * 3, 5, 16) }; }),
  'mixer': standing(keep(3, 1.3, 0.6, 3)),
  'separator': standing(({ dn, gas }) => { const d = clamp(Math.max(cylinder(hold(dn, 5) * 2, 3), gas * 3.5), 0.6, 4); return { d, h: d * 3 }; }),
  'cyclone': standing(({ any }) => { const d = clamp(any * 2.6, 0.5, 3); return { d, h: d * 4 }; }),
  'centrifuge': block(box(1.2, 6.5, 1.3, 3.3, 0.9, 1.1)),
  'filter': standing(({ dn, gas }) => { const d = clamp(Math.max(dn, gas * 0.6) * 4 + 0.1, 0.3, 1.8); return { d, h: clamp(d * 2.4, 1, 3) }; }),
  'membrane': block(box(3.2, 14, 3.5, 7, 0.4, 0.5, 2.6)),
  'water-treatment': block(box(2.6, 10, 2.8, 8, 0.6, 0.7, 3.2)),
  'dryer': block(({ any }) => { const h = clamp(1.8 + any * 9, 2, 5.5); return { h, w: h * 0.8, l: h * 0.45 }; }),
  'mill': same(2.4, 2, 2.2),
  'electrolyser': same(4.8, 1.9, 2.4),
  'turbine': block(box(2, 8, 2.4, 9, 0.45, 0.5, 4)),
  'generator': same(3, 1.6, 1.9),
  'motor': same(1.1, 0.6, 0.7),
  'transformer': same(3.2, 2.6, 3),
  'flare': standing(({ any }) => ({ d: clamp(any * 1.2, 0.2, 1.2), h: 30 }), { typical: ['h'] }),
  'chimney': standing(({ any }) => ({ d: clamp(any * 1.3, 0.4, 3), h: 25 }), { typical: ['h'] }),
  'consumer': same(4, 6, 3),
  'package': same(3, 3.4, 2.6),
  'unknown': same(2, 1.9, 2),
};
export const formOf = (type) => FORMS[type] || FORMS.unknown;
const DIMS = { standing: ['d', 'h'], lying: ['d', 'l'], block: ['l', 'w', 'h'] }, FIELD = { d: 'diameter', h: 'height', l: 'length', w: 'width' };

// given: (field) -> { value, by } or null, for diameter, height, length, width, volume.
// pipes: [{ dn, gas, known }] of the connected pipes, known: somebody wrote the size down.
// orientation turns a vessel that is known to stand or to lie.
export function sizeOf(type, given = () => null, pipes = [], orientation) {
  const F = formOf(type), big = (list) => Math.max(0, ...list.map((p) => p.dn || 0)) / 1000;
  const gas = big(pipes.filter((p) => p.gas)), dn = big(pipes.filter((p) => !p.gas)) || gas * 0.4 || PIPE / 1000, sized = pipes.some((p) => p.known);
  let guess = F.size({ dn, gas, any: Math.max(dn, gas) }), form = F.form;
  if (form === 'standing' && orientation === 'horizontal') { form = 'lying'; guess = { d: guess.d, l: guess.h }; }
  else if (form === 'lying' && orientation === 'vertical') { form = 'standing'; guess = { d: guess.d, h: guess.l }; }
  const dims = DIMS[form], long = form === 'standing' ? 'h' : 'l', out = {}, by = {}, count = F.count || 1;
  const ask = (field, lo, hi) => { const g = given(field); return g && g.value > lo && g.value < hi && !estimated(g.by) ? g : null; };
  for (const k of dims) {
    const g = ask(FIELD[k], 0.05, 200) ?? (k === long && form !== 'block' ? ask(k === 'h' ? 'length' : 'height', 0.05, 200) : null);
    if (g) { out[k] = g.value; by[k] = g.by; }
  }
  const V = form !== 'block' && ask('volume', 0.005, 3e5);
  if (V) {
    const each = V.value / count;
    if (out.d && !out[long]) { out[long] = each / area(out.d); by[long] = V.by; }
    else if (out[long] && !out.d) { out.d = Math.sqrt(each / out[long] / (Math.PI / 4)); by.d = V.by; }
    else if (!out.d) { const ratio = guess[long] / guess.d; out.d = cylinder(each, ratio); out[long] = out.d * ratio; by.d = by[long] = 'rule'; } // the volume is right, the shape is a guess
  }
  const known = dims.find((k) => out[k] !== undefined), grow = known ? clamp(out[known] / guess[known], 0.2, 5) : 1;
  for (const k of dims) if (out[k] === undefined) { // the rest keeps its proportions
    const alone = F.typical?.includes(k);
    out[k] = round(guess[k] * (alone ? 1 : grow));
    by[k] = F.fixed || alone || !(sized || known) ? 'typical' : 'rule';
  }
  return { form, count, ...out, by, assumed: dims.filter((k) => estimated(by[k])).map((k) => FIELD[k]) };
}

const num = (v) => (v < 10 ? v.toFixed(1) : Math.round(v).toString());
// "Ø 1.2 × 17 m", with ~ in front if any of it is a guess
export function sizeText(s) {
  const text = s.form === 'standing' ? `Ø ${num(s.d)} × ${num(s.h)} m` : s.form === 'lying' ? `Ø ${num(s.d)} × ${num(s.l)} m` : `${num(s.l)} × ${num(s.w)} × ${num(s.h)} m`;
  return (s.count > 1 ? `${s.count} × ` : '') + (s.assumed.length ? '~ ' : '') + text;
}
// How much ground it takes: along the rack, away from it, and how high it is, feet and all.
export function footprint(s) {
  if (s.form === 'standing') return { w: s.d, l: s.d, h: s.h + Math.min(1.2, s.d * 0.3 + 0.3) };
  if (s.form === 'lying') return { w: s.d * s.count + (s.count - 1) * s.d * 0.3, l: s.l, h: s.d + 0.9 };
  return { w: s.w, l: s.l, h: s.h };
}
