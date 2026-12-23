// What kind of machine is it? Its name says it best, then the letters of its tag
// together with the shape of the symbol. What stays open is asked in the editor.

// Words in names, English and German. The first hit counts, so special ones come first.
const WORDS = [
  ['tower', /cooling tower|kühlturm|rückkühl/i], ['chiller', /chiller|kältemaschine|kaltwassersatz|refrigerat/i], ['transformer', /transformer|rectifier|trafo|gleichrichter/i], ['stack', /electroly[sz]|elektroly/i],
  ['hx', /heat exchanger|wärme(über)?tausch|wärmeübertrag|\bcooler\b|\bheater\b|\bkühler\b|erhitzer|vorwärmer|economi[sz]er|pasteuri[sz]|condenser|kondensator|reboiler|verdampfer|evaporator|boiler|kessel|\bchill(ing)? coil\b/i],
  ['pump', /pump/i], ['compressor', /compressor|verdichter|kompressor|blower|gebläse|\bfan\b|ventilator|turbo/i], ['centrifuge', /centrifug|zentrifug|decanter|dekanter/i],
  ['racks', /server|\bracks?\b|data hall/i], ['demin', /water treatment|demin|reverse osmosis|\bRO\b|softener|enthärt|ion exchang|wasseraufbereit/i], ['dryer', /\bdr[iy]er|trockner|adsorber/i],
  ['filter', /filter|strainer|\bsieb|screen/i], ['column', /column|kolonne|distill|destill|absorber|scrubber|wäscher|stripper|rectif/i], ['reactor', /reactor|reaktor|ferment|digester/i],
  ['tank', /tank|vessel|behälter|silo|drum|receiver|buffer|basin|becken|storage|speicher|accumulator|separator|abscheider|trommel|vorlage/i],
];
// Tag letters. '?' behind a type: other things are written like this as well.
const TAGS = {
  P: 'pump', PU: 'pump', PP: 'pump', K: 'compressor', CO: 'compressor', COMP: 'compressor', BL: 'compressor', T: 'tank', TK: 'tank', TA: 'tank', B: 'tank', BE: 'tank', V: 'tank', VE: 'tank', VS: 'tank',
  E: 'hx', HE: 'hx', HX: 'hx', W: 'hx', WT: 'hx?', WA: 'hx?', H: 'hx?', F: 'filter', FI: 'filter', FL: 'filter', R: 'reactor', RE: 'reactor', DR: 'dryer', CT: 'tower', KT: 'tower', CH: 'chiller', KM: 'chiller', TR: 'transformer', TF: 'transformer', EL: 'stack', HALL: 'racks', RACK: 'racks', RO: 'demin', DM: 'demin',
};

function shapeOf(m) {
  const w = m.b[2] - m.b[0], h = m.b[3] - m.b[1], main = m.parts.reduce((a, b) => (b.size > a.size ? b : a)), curved = main.q.curved;
  return { w, h, ratio: h / w, round: !!main.round, curved, tall: h > 1.25 * w, flat: w > 1.35 * h, parts: m.parts.length };
}

// ins: how many lines lead in, as far as arrows say so. lines: how many there are.
export function guessType(m, { lines, ins }) {
  const s = shapeOf(m), letters = /^[A-Z]+/.exec(m.tag ?? '')?.[0] ?? '', word = WORDS.find(([, re]) => re.test(m.name ?? ''))?.[0];
  const vessel = (type) => (type !== 'tank' ? type : s.flat && s.curved ? 'hdrum' : 'tank');
  const exchanger = () => (s.round || (s.flat && s.curved) ? 'stx' : 'hx');
  let type, note = '';
  if (word) type = word === 'hx' ? exchanger() : vessel(word);
  else {
    let said = TAGS[letters]; const open = said?.endsWith('?'); if (open) said = said.slice(0, -1);
    if (letters === 'C') said = s.ratio > 2.2 ? 'column' : s.round ? 'compressor' : null;
    if (letters === 'D') said = s.curved && !s.round ? 'tank' : 'dryer';
    if (letters === 'S') said = s.round ? 'centrifuge' : s.curved ? 'tank' : 'filter';
    if (said === 'tank' && s.ratio > 4.5) said = 'column';
    if (letters === 'WT' && !ins) said = 'demin'; // water starts here
    type = said === 'hx' ? exchanger() : said && vessel(said);
    // circles are pumps, compressors or exchangers, vessels are not round
    if (type && (open || ['C', 'D', 'S'].includes(letters)) && type !== 'column') note = `Is this a ${NAMES[type]}? The tag does not say it clearly.`;
    else if (type === 'tank' && s.round && s.w < 80) note = 'Is this a tank? It is drawn as a small circle.';
    else if (['pump', 'compressor'].includes(type) && s.tall && s.curved && !s.round) note = `Is this a ${NAMES[type]}? It is drawn like a vessel.`;
    if (!type) { type = 'generic'; note = 'This symbol was not recognised. Which machine is it?'; }
  }
  // Some types have no way in or out, because they are the start or the end of the examples.
  if (type === 'transformer' && lines > 1) { type = 'generic'; note = 'This symbol was not recognised. Which machine is it?'; }
  return { type, note };
}
const NAMES = { pump: 'pump', compressor: 'compressor', tank: 'tank', hdrum: 'drum', hx: 'heat exchanger', stx: 'heat exchanger', column: 'column', demin: 'water treatment unit', dryer: 'dryer', centrifuge: 'centrifuge', filter: 'filter' };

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
