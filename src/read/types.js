// What is it? Names in English and German, tag letters and the data in a table say it.
// Everything ends in a type of src/model/catalog.js.
import { CATALOG } from '../model/catalog.js';

// The first hit counts, so special names come before general ones.
const NAMES = [
  ['cooling-tower', /cooling tower|kühlturm|rückkühl/i], ['chiller', /chiller|kältemaschine|kaltwassersatz|refrigerat(ion|or) (unit|package)/i],
  ['pump-vacuum', /vacuum (pump|unit|system|station)|vakuum(pumpe|station|anlage|aggregat)/i], ['pump-displacement', /(displacement|gear|screw|piston|plunger|diaphragm|membrane|metering|dosing|reciprocating|rotary|lobe|peristaltic) pump|(verdränger|zahnrad|schrauben|kolben|membran|dosier|exzenterschnecken|schlauch|drehkolben)pumpe/i],
  ['pump', /pump(e|en|s)?\b|\bpump/i], ['blower', /blower|gebläse|\bfan\b|ventilator|lüfter/i], ['compressor', /compress|verdichter|kompressor/i], ['ejector', /ejector|ejektor|strahler/i],
  ['column', /column|kolonne|distillation|destillation|rectif|rektifi|stripper|\btower\b/i], ['scrubber', /scrubber|wäscher|absorber|quench/i],
  ['reactor', /react(or|ion)|reaktor|rührwerks?(behälter|kessel)|stirred|agitat(ed|or)|ferment|digester|faulturm|crystalli[sz]er|kristallis/i],
  ['exchanger-plate', /plate.{0,12}exchang|plattenwärme/i], ['exchanger-air', /air(-| )?cool(er|ed)|luftkühler|fin.?fan/i], ['evaporator', /(?<!umlauf)verdampfer|evaporator|vapori[sz]er/i], ['heater-electric', /electric(al)? heater|elektro(erhitzer|heizer)/i],
  ['boiler', /(?<!re)\bboiler|steam generator|dampferzeuger|dampfkessel|(heiz|brennwert|gas|öl|pellet|biomasse)[- ]?kessel/i], ['furnace', /furnace|fired heater|\bofen|industrieofen|incinerat|burner|brenner/i],
  ['exchanger', /exchang|cooler|(?<!rück)kühler\b|heater|erhitzer|vorwärmer|wärme(über)?t(ausch|rag)|condenser|kondensator|reboiler|umlaufverdampfer|economi[sz]er|pasteuri[sz]er|\bcoil\b/i],
  ['centrifuge', /centrifug|zentrifug|decanter|dekanter/i], ['cyclone', /cyclone|zyklon/i], ['membrane', /reverse osmosis|umkehrosmose|membran|ultrafilt/i], ['water-treatment', /water treatment|demin|softener|enthärt|ion exchang|ionentausch|wasseraufbereit/i],
  ['dryer', /\bdr[iy]er|trockner/i], ['filter', /filter|strainer|baghouse|dust collector|schmutzfänger|\bsieb\b/i], ['mixer', /mixer|mischer|kneader|kneter/i], ['mill', /\bmill\b|mühle|crusher|brecher|grinder/i],
  ['separator', /separator|abscheider|knock.?out|decant(er)? vessel|scheider|trenner/i], ['electrolyser', /electroly[sz]|elektroly/i], ['transformer', /transformer|rectifier|trafo|gleichrichter/i],
  ['turbine', /turbine/i], ['generator', /generator/i], ['flare', /\bflare\b|fackel/i], ['chimney', /chimney|\bstack\b|kamin|schornstein/i], ['conveyor', /conveyor|förder(band|schnecke)|screw feeder/i],
  ['silo', /\bsilo\b|hopper|bunker/i], ['drum', /\bdrum\b|trommel|accumulator|receiver/i], ['tank', /tank|lagerbehälter|storage/i], ['vessel', /vessel|behälter|kessel|vorlage|gefäß|\bpot\b|speicher|sammler|hydraulische weiche|low.loss header/i],
  ['consumer', /heizkreis|heating circuit|verbraucher|\bconsumer|fußbodenheizung|heizkörper/i], // a pump or an exchanger of a heating circuit is named above
  ['package', /package|\bunit\b|station|anlage|aggregat|skid/i],
];
const END = /(tank|vessel|drum|pump|pumpe|behälter|filter|cooler|kühler|heater|erhitzer|exchanger|condenser|kondensator|column|kolonne|reactor|reaktor|compressor|verdichter|blower|gebläse|separator|abscheider|silo)( [A-Z]?\d*[A-H]?)?$/i;
// A "boiler feed water tank" is a tank: the last word of a name decides, if it is the name of a machine.
export function typeOfName(name) {
  const s = (name ?? '').trim(); if (!s) return null;
  if (/(react|rühr|ferment|stirred|digest)\w*[ -]?(tank|vessel|behälter|kessel)/i.test(s) && !/feed|vorlage/i.test(s)) return 'reactor';
  const end = END.exec(s)?.[1], hit = NAMES.find(([, re]) => re.test(end ?? s))?.[0], all = NAMES.find(([, re]) => re.test(s))?.[0];
  return end && all && CATALOG[all].old === CATALOG[hit]?.old ? all : hit ?? null;
}

// What the letters in front of a tag usually mean. No drawing has to follow it, so other hints come first.
const LETTERS = {
  P: 'pump', PU: 'pump', PP: 'pump', PA: 'pump', KP: 'pump', K: 'compressor', CO: 'compressor', V: 'vessel', VE: 'vessel', D: 'drum', B: 'vessel', BA: 'vessel', BE: 'vessel', T: 'tank', TK: 'tank', TA: 'tank',
  E: 'exchanger', HE: 'exchanger', HX: 'exchanger', W: 'exchanger', WT: 'exchanger', WA: 'exchanger', H: 'exchanger', HA: 'exchanger', R: 'reactor', RE: 'reactor', RA: 'reactor', KA: 'column', KO: 'column', F: 'filter', FI: 'filter', FA: 'filter', S: 'separator', SA: 'separator', SPR: 'separator', SEP: 'separator', FS: 'filter', HEX: 'exchanger', HW: 'vessel', HT: 'exchanger', GFT: 'tank', ET: 'vessel', VP: 'evaporator', AC: 'compressor', BLR: 'boiler', CP: 'pump', EV: 'evaporator', CT: 'cooling-tower',
  DR: 'dryer', TR: 'transformer', CT: 'cooling-tower', KT: 'cooling-tower', CH: 'chiller', KM: 'chiller', BL: 'blower', GB: 'blower', M: 'mixer', FL: 'flare', EL: 'electrolyser', RO: 'membrane', J: 'ejector', X: 'package', PK: 'package', Z: 'centrifuge',
};
export const lettersOf = (tag) => /([A-Z]{1,5})[-–_ .]?\d/.exec((tag ?? '').replace(/^=?[A-Z0-9]+[-.](?=[A-Z]{1,3}\d)/, ''))?.[1] ?? '';
export const typeOfTag = (tag) => LETTERS[lettersOf(tag)] ?? null;

// The rows of a data sheet tell a pump from a tank without naming either.
const FACTS = [['pump-displacement', /displacer/i], ['pump', /impeller|wheel|laufrad|npsh|casing|gehäuse|förderhöhe|head\b.*(m|flow)?/i], ['exchanger-plate', /plates?\b|platten/i], ['exchanger', /heat transfer|tubes?\b|rohrlänge|wärme(über|leistung)|duty/i], ['column', /\btrays?\b|böden|packing|packung/i], ['vessel', /capacity|volume|volumen|inhalt|nominal diameter/i]];
export function typeOfFacts(facts) { const all = Object.keys(facts).join(' | '); return FACTS.find(([, re]) => re.test(all))?.[0] ?? null; }
