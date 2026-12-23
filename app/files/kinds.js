// What kind of machine is it? Its name says it best, then the letters of its tag
// together with the shape of the symbol. What stays open is asked in the editor.

// Words in names, English and German. The first hit counts, so special ones come first.
// The end of a name decides: a "Boiler feed water tank" is a tank.
const LAST = /(?<!react(or|ion) )(tank|vessel|drum|behälter|silo)( [\dA-H]+)?$/i;
// In the same way a "Boiler feed pump" is a pump and a "Pump strainer" a filter.
const ENDS = [['pump', /pumpe?$/i], ['compressor', /(compressor|verdichter|kompressor|blower|gebläse|\bfan|ventilator)$/i], ['filter', /(filter|strainer)$/i], ['hx', /((heat|rich|effluent|overhead|tower|\bplate|tube) exchanger|wärmetauscher|wärmeübertrager|cooler|(?<!rück)kühler|heater|erhitzer|condenser|kondensator)$/i]];
const WORDS = [['generic', /\bflare|fackel|homogeni[sz]|engine|turbine|bhkw|\bburner|brenner|\boven\b|ofen\b|furnace|roaster|röster|\bpress(e)?$|extruder|ejector|ejektor|weigher|waage|\bscale$|\bmotor\b|\bmill\b|mühle|conveyor/i], ['tower', /cooling tower|kühlturm|rückkühl/i], ['chiller', /chiller|kältemaschine|kaltwassersatz|refrigerat/i], ['transformer', /transformer|rectifier|trafo|gleichrichter/i], ['stack', /electroly[sz]|elektroly/i],
  ['hx', /heat exchanger|wärme(über)?tausch|wärmeübertrag|\bcooler\b|\bheater\b|\bkühler\b|erhitzer|vorwärmer|economi[sz]er|pasteuri[sz]er|pasteurisier|condenser|kondensator|reboiler|verdampfer|evaporator|vapori[sz]er|boiler|kessel|\bchill(ing)? coil\b/i],
  ['pump', /pump/i], ['compressor', /compressor|verdichter|kompressor|blower|gebläse|\bfan\b|ventilator|turbo/i], ['centrifuge', /centrifug|zentrifug|decanter|dekanter/i],
  ['racks', /server|\bracks?\b|data hall/i], ['demin', /water treatment|demin|reverse osmosis|(?<!\p{L})RO(?!\p{L})|softener|enthärt|ion exchang|wasseraufbereit/iu], ['dryer', /\bdr[iy]er|trockner|adsorber/i],
  ['filter', /filter|strainer|baghouse|dust collector|schmutzfänger|\bsieb|screen|rechen/i], ['column', /column|kolonne|distill|destill|absorber|scrubber|wäscher|stripper|rectif/i], ['reactor', /reactor|reaktor|ferment|digester|faulturm|crystalli[sz]|kristallis/i],
  ['tank', /tank|vessel|behälter|silo|drum|receiver|buffer|basin|becken|storage|speicher|accumulator|separator|abscheider|trommel|vorlage|gefäß|weiche|thicken|eindicker|clarifier|klär|sandfang|grit|trenner|header|sammler|\bstore\b|holder|speicher|\bpot$/i],
];
// Tag letters. '?' behind a type: other things are written like this as well.
// Vessels in which something happens: "Reaction vessel", but not "Reactor feed tank".
const MIXED = /(faul|gär|ferment\w*|digest\w*|reakt\w*|react\w*|stirred|rühr|biolog\w*)[ -]?(tank|vessel|drum|behälter|kessel(reaktor)?)( [\dA-H]+)?$/i;
// What a word alone says, for files written by hand: "heat exchanger" -> hx
export const typeOfWord = (s) => (MIXED.test(s) ? 'reactor' : LAST.test(s) ? 'tank' : ENDS.find(([, re]) => re.test(s))?.[0] ?? WORDS.find(([, re]) => re.test(s))?.[0] ?? 'generic');
export const TAGS = {
  P: 'pump', PU: 'pump', PP: 'pump', K: 'compressor', CO: 'compressor', COMP: 'compressor', BL: 'compressor', T: 'tank', TK: 'tank', TA: 'tank', B: 'tank', BE: 'tank', V: 'tank', VE: 'tank', VS: 'tank',
  E: 'hx', HE: 'hx', HX: 'hx', W: 'hx', WT: 'hx?', WA: 'hx?', H: 'hx?', F: 'filter', FI: 'filter', FL: 'filter', R: 'reactor', RE: 'reactor', DR: 'dryer', CT: 'tower', KT: 'tower', CH: 'chiller', KM: 'chiller', TR: 'transformer', TF: 'transformer', EL: 'stack', HALL: 'racks', RACK: 'racks', RO: 'demin', DM: 'demin',
};

function shapeOf(m) {
  const own = m.parts.filter((f) => !f.extra), box = own.map((f) => f.b).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]), w = box[2] - box[0], h = box[3] - box[1], main = own.reduce((a, b) => (b.size > a.size ? b : a)), curved = main.q.curved;
  return { w, h, ratio: h / w, round: !!main.round, curved, tall: h > 1.25 * w, flat: w > 1.35 * h, parts: m.parts.length };
}

// ins: how many lines lead in, as far as arrows say so. lines: how many there are.
// Two lines across the ends of a long box: the tube sheets of a shell and tube exchanger.
function sheets(m, { w, h }) {
  if (Math.max(w, h) < 1.4 * Math.min(w, h)) return false; const k = w > h ? 0 : 1, long = Math.max(w, h), wide = Math.min(w, h), at = [];
  for (const q of [...(m.lines || []), ...m.parts.map((f) => f.q).filter((x) => x.pts.length === 4)]) for (let i = 1; i < q.pts.length; i++) { const [a, b] = [q.pts[i - 1], q.pts[i]]; if (Math.abs(a[k] - b[k]) < 1 && Math.abs(a[1 - k] - b[1 - k]) > 0.8 * wide) at.push((a[k] - m.b[k]) / long); }
  return at.some((v) => v > 0.04 && v < 0.3) && at.some((v) => v > 0.7 && v < 0.96);
}

const family = (t) => ({ hdrum: 'tank', reactor: 'tank', bullets: 'tank', stx: 'hx', chiller: 'hx', tower: 'hx', demin: 'filter', dryer: 'filter' })[t] ?? t; // these are easily named for each other, that needs no question
// A name can speak of several machines, like "Reactor product separator" or "Kondensator
// Kältemaschine". The tag decides between them, otherwise the last word, with a question.
function byWords(name, tagSays) {
  const hits = WORDS.flatMap(([type, re]) => { const x = re.exec(name); return x ? [{ type, at: x.index }] : []; });
  const type = hits.find((h) => h.type === tagSays)?.type ?? hits.reduce((a, b) => (!a || b.at > a.at ? b : a), null)?.type;
  return { type, first: hits.some((h) => h.type === tagSays && !h.at), open: new Set(hits.map((h) => h.type)).size > 1 && type !== tagSays };
}
export function guessType(m, { lines, ins }) {
  const s = shapeOf(m), letters = /^(?:\d+[-.])?([A-Z]+)/.exec(m.tag ?? '')?.[1] ?? '', said = byWords(m.name ?? '', TAGS[letters]?.replace('?', '')), word = LAST.test(m.name ?? '') ? 'tank' : said.first ? said.type : ENDS.find(([, re]) => re.test((m.name ?? '').replace(/( [\dA-H]+)$/, '')))?.[0] ?? said.type;
  const vessel = (type) => (type !== 'tank' ? type : s.flat && s.curved ? 'hdrum' : 'tank');
  const exchanger = () => (s.round || (s.flat && s.curved) || sheets(m, s) ? 'stx' : 'hx');
  let type, note = '';
  const tagSays = TAGS[letters]?.replace('?', ''), end = LAST.test(m.name ?? ''), mixes = MIXED.test(m.name ?? '');
  if (word === 'hx' && s.tall && s.curved && !s.round && TAGS[letters] === 'tank') type = 'tank'; // "Pasteurizer feed tank" is no exchanger
  else if (mixes) { type = 'reactor'; if (tagSays !== 'reactor') note = 'Is this a reactor? The tag does not say it clearly.'; }
  else if (end && tagSays && tagSays !== 'tank' && !TAGS[letters].endsWith('?')) { type = vessel('tank'); note = `Is this a tank? Its tag looks like a ${NAMES[tagSays] ?? 'different machine'}.`; }
  else if (word === 'generic') { type = word; note = ''; }
  else if (word) { type = word === 'hx' ? exchanger() : vessel(word); if (/(?<!re)boiler|kessel/i.test(m.name) && type !== 'tank' && word === 'hx') note = 'Redline has no boiler yet. It is treated as a heat exchanger.'; }
  else {
    let said = TAGS[letters]; const open = said?.endsWith('?'); if (open) said = said.slice(0, -1);
    if (letters === 'C' || (letters === 'K' && s.ratio > 2.2 && !s.round)) said = s.ratio > 2.2 ? 'column' : s.round ? 'compressor' : null;
    if (letters === 'D') said = s.curved && !s.round ? 'tank' : 'dryer';
    if (letters === 'S') said = s.round ? 'centrifuge' : s.curved ? 'tank' : 'filter';
    if (said === 'tank' && s.ratio > 4.5) said = 'column';
    if (letters === 'WT' && !ins) said = 'demin'; // water starts here
    type = said === 'hx' ? exchanger() : said && vessel(said);
    // circles are pumps, compressors or exchangers, vessels are not round
    if (type && (open || ['C', 'D', 'S'].includes(letters)) && type !== 'column') note = `Is this a ${NAMES[type]}? The tag does not say it clearly.`;
    else if (type === 'tank' && s.round && s.w < 80) note = 'Is this a tank? It is drawn as a small circle.';
    else if (letters === 'PU' && !s.round && /\p{L}{3}/u.test(m.name ?? '')) note = 'Is this a pump? It is not drawn as a circle, and its name does not say so.';
    else if (['pump', 'compressor'].includes(type) && s.tall && s.curved && !s.round) note = `Is this a ${NAMES[type]}? It is drawn like a vessel.`;
    else if (type && type !== 'generic' && /\p{L}{3}/u.test(m.name ?? '') && !(letters.length > 1 && !open) && !(['tank', 'hdrum'].includes(type) && s.curved && !/(er|or)( [\dA-H]+)?$/i.test(m.name))) note = `Is this a ${NAMES[type] ?? 'machine of this type'}? Its name does not say so, only its tag.`; // tanks are mostly named after what is in them
    if (!type) { type = 'generic'; note = ''; }
  }
  // "Separator" can be a vessel or a centrifuge, the symbol and the tag know better.
  if (type === 'tank' && /separator$/i.test(m.name ?? '') && (s.round || letters === 'S')) { type = 'centrifuge'; note = 'Is this a centrifuge? A separator can also be a vessel.'; }
  if (word && !note && type !== 'generic' && tagSays && !TAGS[letters].endsWith('?') && family(tagSays) !== family(type)) note = `Is this a ${NAMES[type] ?? 'machine of this type'}? Its name says so, but its tag looks like a ${NAMES[tagSays] ?? 'different machine'}.`;
  if (said.open && !note && word === said.type && !end && type !== 'generic') note = `Is this a ${NAMES[type] ?? 'machine of this type'}? Its name speaks of more than one machine.`;
  if (type === 'demin' && ins) { type = 'filter'; note ||= 'Redline has no water treatment with a way in yet. It is treated as a filter.'; } // in Redline water treatment has no way in, it is where the water comes from
  // Some types have no way in or out, because they are the start or the end of the examples.
  if (type === 'transformer' && lines > 1) { type = 'generic'; note = ''; }
  return { type, note };
}
const NAMES = { reactor: 'reactor', tower: 'cooling tower', chiller: 'chiller', pump: 'pump', compressor: 'compressor', tank: 'tank', hdrum: 'drum', hx: 'heat exchanger', stx: 'heat exchanger', column: 'column', demin: 'water treatment unit', dryer: 'dryer', centrifuge: 'centrifuge', filter: 'filter' };

// Which way the flow goes at this place of a machine, if the type says it.
export function wayOf(m, p) {
  const x = (p[0] - (m.b[0] + m.b[2]) / 2) / ((m.b[2] - m.b[0]) / 2), y = (p[1] - (m.b[1] + m.b[3]) / 2) / ((m.b[3] - m.b[1]) / 2);
  if (m.type === 'pump') return y < -0.6 ? { way: 'out', sure: 3 } : Math.abs(y) < 0.3 ? { way: x < 0 ? 'in' : 'out', sure: 1 } : {};
  if (['tank', 'reactor', 'hdrum'].includes(m.type)) return y > 0.85 ? { way: 'out', sure: 2 } : y < -0.85 ? { way: 'in', sure: 2 } : {};
  if (m.type === 'column') return Math.abs(y) > 0.9 ? { way: 'out', sure: 2 } : {};
  if (['transformer'].includes(m.type)) return { way: 'out', sure: 2 };
  if (m.type === 'bullets') return { way: 'in', sure: 2 };
  return {};
}
