// Compares what was read from a plan with an answer that a person took from the picture.
// The answer: { m: [[key, sort, tag or null, x, y, name]], l: ['A>B'], frei, egal, mess, breite, seite }
//   x, y in a picture of `breite` pixels, `seite` is the width of the page in its own units.
//   frei: ways that count neither as right nor as wrong, null: only missing ways count.
//   egal: places where an extra machine is not counted as invented.
const SORT = {
  pumpe: ['pump', 'pump-displacement', 'pump-vacuum'], tank: ['tank', 'vessel', 'drum', 'hdrum', 'sphere', 'silo', 'gas-storage', 'bullets'], tauscher: ['hx', 'stx', 'exchanger', 'exchanger-plate', 'exchanger-air', 'heater-electric', 'evaporator'],
  kessel: ['boiler', 'furnace'], heizer: ['hx', 'stx', 'boiler', 'furnace', 'heater-electric', 'exchanger', 'exchanger-plate'], verdampfer: ['hx', 'stx', 'evaporator', 'exchanger', 'exchanger-plate', 'heater-electric'], verdichter: ['compressor', 'blower', 'package'],
  filter: ['filter', 'membrane', 'water-treatment', 'demin', 'strainer'], separator: ['separator', 'cyclone', 'tank', 'vessel', 'drum', 'hdrum', 'filter'], kolonne: ['column', 'scrubber'], reaktor: ['reactor', 'mixer', 'tank', 'vessel'], mischer: ['mixer'],
  membran: ['membrane', 'filter', 'water-treatment', 'demin'], verbraucher: ['consumer', 'racks', 'package', 'hx', 'exchanger', 'exchanger-air', 'heater-electric'], generator: ['generator', 'motor', 'package', 'turbine'], behälter: ['tank', 'vessel', 'mixer', 'package', 'reactor'], unbekannt: null,
};
export const plain = (s) => (s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function compare(truth, facts) {
  const k = truth.breite ? truth.seite / truth.breite : 0, reach = truth.seite * 0.022, want = truth.m.map(([key, sort, tag, x, y, name]) => ({ key, sort, tag, name, at: x === undefined ? null : [x * k, y * k] }));
  const free = new Set(facts.machines), pair = new Map(), take = (w, h) => { pair.set(w.key, h); free.delete(h); };
  for (const w of want) if (w.tag) { const same = [...free].filter((h) => h.tag && plain(h.tag) === plain(w.tag)); if (same.length) take(w, w.at ? same.reduce((a, b) => (near(b.at, w.at) < near(a.at, w.at) ? b : a)) : same[0]); }
  // Without its tag a machine still counts as found if something stands in its place.
  const close = []; for (const w of want) if (!pair.has(w.key) && w.at) for (const h of free) { const inBox = h.box && w.at[0] >= h.box[0] && w.at[0] <= h.box[0] + h.box[2] && w.at[1] >= h.box[1] && w.at[1] <= h.box[1] + h.box[3] && h.box[2] < truth.seite * 0.25, d = near(h.at, w.at); if (d < reach * (w.tag || w.name ? 1.6 : 1) || inBox) close.push([d, w, h]); }
  for (const [, w, h] of close.sort((a, b) => a[0] - b[0])) if (!pair.has(w.key) && free.has(h)) take(w, h);
  for (const w of want) if (!pair.has(w.key) && !w.at && w.name) { const h = [...free].find((x) => plain(x.name).includes(plain(w.name))); if (h) take(w, h); }
  const spots = (truth.egal ?? []).map(([x, y]) => [x * k, y * k]), invented = [...free].filter((h) => !spots.some((s) => near(s, h.at) < reach || (h.box && s[0] >= h.box[0] && s[0] <= h.box[0] + h.box[2] && s[1] >= h.box[1] && s[1] <= h.box[1] + h.box[3])));
  const key = new Map([...pair].map(([w, h]) => [h.id, w])), found = want.filter((w) => pair.has(w.key));
  const typed = found.filter((w) => !SORT[w.sort] || SORT[w.sort].includes(pair.get(w.key).type)), named = found.filter((w) => w.tag && plain(pair.get(w.key).tag) === plain(w.tag)), labels = want.filter((w) => w.tag);
  const got = new Set(), loose = new Set(); for (const w of facts.ways) { const [a, b] = w.split('>').map((n) => (n === 'IN' || n === 'OUT' ? n : key.get(n))); if (a && b) got.add(`${a}>${b}`); else loose.add(w); }
  const right = truth.l.filter((w) => got.has(w)), missing = truth.l.filter((w) => !got.has(w)), turn = (w) => { const [a, b] = w.split('>'); return a === 'IN' ? `${b}>OUT` : b === 'OUT' ? `IN>${a}` : `${b}>${a}`; }, turned = missing.filter((w) => got.has(turn(w)) && !truth.l.includes(turn(w)));
  const ok = new Set(truth.l.concat(truth.frei ?? [])), wrong = truth.frei === null ? [] : [...got].filter((w) => !ok.has(w)), backwards = new Set(turned.map(turn)), extra = wrong.filter((w) => !backwards.has(w));
  const seen = new Set(facts.instruments.map(plain)), gauges = truth.mess ?? [];
  const list = { fehlt: want.filter((w) => !pair.has(w.key)).map((w) => w.key), erfunden: invented.map((h) => `${h.tag ?? h.name ?? '?'}:${h.type}`), artFalsch: found.filter((w) => !typed.includes(w)).map((w) => `${w.key}:${pair.get(w.key).type}`), nameFalsch: found.filter((w) => w.tag && !named.includes(w)).map((w) => `${w.key}:${pair.get(w.key).tag ?? '-'}`), wegFehlt: missing.filter((w) => !turned.includes(w)), wegVerkehrt: turned, wegErfunden: extra };
  const work = Object.values(list).reduce((s, l) => s + l.length, 0), size = want.length + truth.l.length;
  return { maschinen: want.length, gefunden: found.length, art: typed.length, schilder: labels.length, schildRichtig: named.length, wege: truth.l.length, wegeRichtig: right.length, messstellen: gauges.length, messRichtig: gauges.filter((m) => seen.has(plain(m))).length, handgriffe: work, stimmt: size ? Math.max(0, Math.round(100 * (1 - work / size))) : work ? 0 : 100, liste: list, zuordnung: Object.fromEntries([...pair].map(([w, h]) => [w, h.id])) };
}
