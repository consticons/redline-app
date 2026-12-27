// Checks the measuring tool itself: a perfect reading has to score 100, a known fault has to be found.
import { compare } from './compare.mjs';
import { factsOf } from './facts.mjs';

let bad = 0; const same = (a, b, text) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log(`  ! ${text}: ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`); } };
const truth = { breite: 1000, seite: 2000, m: [['T1', 'tank', 'T-1', 100, 300], ['PA', 'pumpe', 'P-1A', 300, 200], ['PB', 'pumpe', 'P-1B', 300, 400], ['E1', 'tauscher', null, 600, 300, 'Cooler']], l: ['IN>T1', 'T1>PA', 'T1>PB', 'PA>E1', 'PB>E1', 'E1>OUT'], frei: [], mess: ['PI-1'] };
const item = (id, type, x, y, more) => ({ id, kind: 'equipment', type, at: [x * 2, y * 2], ...more }), node = (id, kind = 'junction') => ({ id, kind, type: kind }), pipe = (from, to) => ({ id: `${from}-${to}`, from: { item: from }, to: { item: to } });
const plant = () => ({ format: 'redline', version: 2, sheets: [], links: [], doubts: [], items: [item('t', 'tank', 100, 300, { tag: 'T-1' }), item('a', 'pump', 300, 200, { tag: 'P-1A' }), item('b', 'pump', 300, 400, { tag: 'P-1B' }), item('e', 'exchanger', 600, 300, { name: 'Cooler' }), node('j'), node('k'), node('v', 'valve'), node('i', 'connector'), node('o', 'connector'), { id: 'pi', kind: 'instrument', letters: 'PI', loop: '1' }], pipes: [pipe('i', 't'), pipe('t', 'j'), pipe('j', 'a'), pipe('j', 'b'), pipe('a', 'v'), pipe('v', 'k'), pipe('b', 'k'), pipe('k', 'e'), pipe('e', 'o')] });

let r = compare(truth, factsOf(plant())); same([r.stimmt, r.handgriffe, r.messRichtig], [100, 0, 1], 'a perfect reading');
let p = plant(); p.pipes[5] = pipe('k', 'v'); p.pipes[4] = pipe('v', 'a'); r = compare(truth, factsOf(p)); same(r.liste.wegFehlt, ['PA>E1'], 'a pipe the wrong way round');
p = plant(); p.items[1].tag = 'P-9'; r = compare(truth, factsOf(p)); same([r.gefunden, r.liste.nameFalsch], [4, ['PA:P-9']], 'a wrong tag'); same(r.wegeRichtig, 6, 'a wrong tag does not hide the pipes');
p = plant(); p.items.push(item('x', 'tank', 900, 900, { tag: 'N1' })); r = compare(truth, factsOf(p)); same(r.liste.erfunden, ['N1:tank'], 'an invented machine');
p = plant(); p.items[3].type = 'column'; r = compare(truth, factsOf(p)); same(r.liste.artFalsch, ['E1:column'], 'a wrong type');
p = plant(); p.items = p.items.filter((i) => i.id !== 'b'); p.pipes = p.pipes.filter((q) => !q.id.includes('b')); r = compare(truth, factsOf(p)); same([r.liste.fehlt, r.liste.wegFehlt], [['PB'], ['T1>PB', 'PB>E1']], 'a missing machine');

// The same plant as an old drawing graph: branches in the order in which they lie on a line.
const eq = (tag, type, x, y, name) => ({ tag, type, x, y, name }), line = (id, from, to, ...path) => ({ id, from, to, path });
const graph = { equipment: [eq('T-1', 'tank', 160, 270), eq('P-1A', 'pump', 480, 180), eq('P-1B', 'pump', 480, 360), eq('M-1', 'hx', 960, 270, 'Cooler')], instruments: [], lines: [line('1', { label: 'in' }, { tag: 'T-1' }, [0, 270], [160, 270]), line('2', { tag: 'T-1' }, { tag: 'P-1A' }, [160, 270], [300, 270], [300, 180], [480, 180]), line('3', { line: '2' }, { tag: 'P-1B' }, [300, 270], [300, 360], [480, 360]), line('4', { tag: 'P-1A' }, { tag: 'M-1' }, [480, 180], [700, 180], [700, 270], [960, 270]), line('5', { tag: 'P-1B' }, { line: '4' }, [480, 360], [700, 360], [700, 270]), line('6', { tag: 'M-1' }, { label: 'out' }, [960, 270], [1500, 270])] };
r = compare({ ...truth, mess: [] }, factsOf({ graph }, { view: [0, 0, 2000, 2000] })); same([r.stimmt, r.wegeRichtig], [100, 6], 'an old graph');
console.log(bad ? `${bad} faults` : 'The measuring tool works.'); process.exitCode = bad ? 1 : 0;
