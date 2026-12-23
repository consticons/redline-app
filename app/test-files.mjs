// Files that people bring along: JSON, SVG and PDF become a drawing graph.
import fs from 'fs';
import { toJson, fromJson } from './files/json.js';
import { derive } from './dependencies.js';
import { check, prepare } from './edit.js';
import { layout, lint } from './adapter.js';
import { model } from './model.js';
import { rank, solve } from '../src/engine/sim.js';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { kindOf } from './files/index.js';
import { aim } from './files/goal.js';
import { openPdf, readPdf } from './files/pdf.js';
import { readPlan } from './files/plan.js';
import { repair } from './files/repair.js';
import { readSvg } from './files/svg.js';

let bad = 0;
const say = (ok, text) => { if (!ok) { bad++; console.log('  !', text); } }, same = (a, b, text) => say(JSON.stringify(a) === JSON.stringify(b), `${text}: ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`);
const refuses = (fn, part, text) => { try { fn(); say(false, `${text} was accepted`); } catch (e) { say(e.name === 'FileError' && e.message.includes(part), `${text}: "${e.message}"`); } };
const read = (f) => fs.readFileSync(f, 'utf8'), clone = structuredClone;
const ranks = (g) => rank(model(derive(g).graph)).map((r) => [r.tag, Math.round(r.lost * 1000)]);
const errors = (g) => lint(derive(g).graph).filter((p) => p.level === 'error').map((p) => `${p.where}: ${p.text}`);

console.log('JSON');
for (const id of fs.readdirSync('fixtures')) {
  const g = JSON.parse(read(`fixtures/${id}/graph.json`)), { graph, uncertain } = fromJson(JSON.stringify(g));
  same(uncertain, [], `${id} uncertain`); same(ranks(graph), ranks({ ...g, equipment: g.equipment.filter((e) => !e.standby), lines: g.lines.filter((l) => !l.standby), valves: g.valves.filter((v) => !v.standby) }), `${id} ranking`);
  for (const l of graph.lines) same(l.path, g.lines.find((x) => x.id === l.id).path, `${id} path of ${l.id}`);
  const done = derive(graph).graph, again = fromJson(toJson(done)); // saved and opened again
  same(again.uncertain, [], `${id} saved, uncertain`); same(ranks(again.graph), ranks(graph), `${id} saved, ranking`); same(again.graph.lines.map((l) => [l.from, l.to, l.path]), graph.lines.map((l) => [l.from, l.to, l.path]), `${id} saved, lines`);
  say(again.graph.id !== graph.id && graph.id !== g.id, `${id} keeps its id`);
}
{
  same(fromJson(JSON.stringify({ equipment: [{ tag: 'P-1', type: 'pump', x: 200, y: 300, reserve: true }] })).graph.equipment[0].reserve, true, 'an accepted standby keeps its role');
  const { graph, uncertain } = fromJson(read('tests/plans/well.json')), g = derive(prepare(graph)).graph;
  same(errors(graph), [], 'well'); same(uncertain, [{ where: 'UV-13', text: 'The machine type "uv lamp" is not known here.' }, { where: 'W-6', text: 'No pipe size was found. DN 80 is assumed.' }], 'well, uncertain');
  same(graph.lines.at(-1).to, { label: 'To the village' }, 'well, open end'); same([graph.valves[1].x, graph.valves[1].y], [1400, 700], 'well, valve on its line');
  for (const t of ['F-12', 'UV-13', 'T-10']) say(solve(model(g), new Set([t])).out === 0, `well runs without ${t}`);
  say(solve(model(g), new Set(['P-11A'])).out > 0.99, 'well: the second pump does not take over');
  say(!check(g, uncertain).some((p) => p.level === 'error'), 'well: the editor finds errors'); say(layout(g, { gaps: [2.3] }).raw.eq.length === 6, 'well: no plant');
}
refuses(() => fromJson('{"equipment": ['), 'damaged', 'half a file'); refuses(() => fromJson('[1,2]'), 'no plant', 'a list'); refuses(() => fromJson('null'), 'no plant', 'null');
refuses(() => fromJson('{"equipment":[]}'), 'No machines', 'an empty plant'); refuses(() => fromJson('{"equipment":[{"tag":"P-1","type":"pump"}]}'), 'P-1 has no position', 'a machine without a place');
refuses(() => fromJson('{"equipment":[1]}'), 'not a list', 'numbers as machines');
refuses(() => fromJson(JSON.stringify({ equipment: Array.from({ length: 200 }, (_, i) => ({ tag: `P-${i}`, type: 'pump', x: 1, y: 1 })) })), '127', 'too many parts');
{ // names that could do harm, double tags, lines in a circle
  const pump = (tag, x) => ({ tag, type: 'pump', name: '<img src=x onerror=alert(1)>', x, y: 300 }), { graph, uncertain } = fromJson(JSON.stringify({ equipment: [pump('P-1', 200), pump('P-1', 500), pump('constructor', 800), pump('P.4', 1100), { ...pump('T-9', 1400), type: 'tank', options: { n: 1e9, R: 1e9, evil: 1 } }],
    lines: [{ id: 'A', from: { line: 'B' }, to: { line: 'C' } }, { id: 'B', from: { line: 'C' }, to: { tag: 'P-1' } }, { id: 'C', from: { line: 'A' }, to: { tag: 'P.4', port: 'nose' } }, { id: 'D', from: 'P-1', to: 'P.4', path: [[1, 'x'], null, [NaN, 2]] }], valves: [{ line: 'nowhere', x: 700, y: 300, tag: 'P-1' }, {}] }));
  same(graph.equipment.map((e) => e.tag), ['P-1', 'P-1 (2)', 'M-3', 'P-4', 'T-9'], 'names'); same(graph.equipment[4].options, { n: 12, R: 4 }, 'sizes'); same(errors(graph), [], 'odd names'); say(uncertain.length >= 6, 'odd names are reported');
}
{ // damaged files: a clear message or a graph without errors, nothing else
  let s = 7, refused = 0; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647), pick = (a) => a[Math.floor(rnd() * a.length)], junk = [null, 0, -1, 1e12, '', 'x', 'P-701', [], {}, true, [[1, 2]], { tag: 'E-701' }, { line: 'W-702' }];
  const paths = (x, at = []) => (x && typeof x === 'object' ? Object.keys(x).flatMap((k) => [[...at, k], ...paths(x[k], [...at, k])]) : []);
  for (let i = 0; i < 1500; i++) {
    const g = JSON.parse(read(`fixtures/${pick(['skid', 'pharma'])}/graph.json`));
    for (let k = 0; k <= i % 4; k++) { const p = pick(paths(g)), last = p.at(-1), o = p.slice(0, -1).reduce((x, y) => x?.[y], g); if (o && typeof o === 'object') { if (rnd() < 0.3) delete o[last]; else o[last] = clone(pick(junk)); } }
    try { const r = fromJson(JSON.stringify(g)), e = errors(prepare(r.graph)).filter((t) => !/^Output/.test(t)); say(!e.length, `damaged ${i}: ${e}`); } catch (e) { refused++; say(e.name === 'FileError', `damaged ${i}: ${e.stack}`); }
    if (bad > 12) break;
  }
  console.log(`  1500 damaged files, ${refused} refused`);
}

// --- plans: own drawings in the habits of different programs ---
const end = (E) => (E.tag ? `${E.tag}.${E.port}` : E.line ? `@${E.line}` : E.label), short = (g) => ({ machines: g.equipment.map((e) => `${e.tag} ${e.type}`).sort(), lines: g.lines.map((l) => `${end(l.from)} > ${end(l.to)} ${l.dn}`).sort(), valves: g.valves.map((v) => `${v.tag ?? 'hand'} ${v.kind}`).sort() });
const PLANS = JSON.parse(read('tests/plans/expected.json')), understand = (raw) => { const { plant, uncertain } = readPlan(raw); return aim(repair(plant, uncertain)); };
for (const [file, want] of Object.entries(PLANS)) {
  console.log(file); let r;
  try { if (file.endsWith('.pdf')) { const { page, close } = await openPdf(new Uint8Array(fs.readFileSync(`tests/plans/${file}`)), pdfjs, { verbosity: 0 }); r = understand(await readPdf(page, pdfjs)); await close(); } else r = understand(readSvg(read(`tests/plans/${file}`))); } catch (e) { say(false, `${file}: ${e.stack}`); continue; }
  const got = short(r.graph), g = derive(prepare(r.graph)).graph; for (const k in got) for (const [x, y, text] of [[want[k], got[k], 'missing'], [got[k], want[k], 'invented']]) { const rest = y.slice(); for (const v of x) { const i = rest.indexOf(v); if (i < 0) say(false, `${file}: ${text} ${v}`); else rest.splice(i, 1); } }
  same(r.graph.name, want.name, `${file} name`); same(r.uncertain.map((u) => u.where), want.uncertain, `${file} uncertain`);
  const wrong = check(g, []).filter((p) => p.level === 'error'); same(wrong, [], `${file} errors`); const now = rank(model(g)); say(solve(model(g)).out > 0.99, `${file} does not run`);
  for (const t of want.stops) say(now.find((x) => x.tag === t)?.lost > 0.99, `${file}: runs without ${t}`); for (const t of want.spare) say(now.find((x) => x.tag === t)?.lost < 0.01, `${file}: stops without ${t}`);
  say(layout(g, { gaps: [2.3] }).raw.eq.length === want.machines.length, `${file}: no plant`);
}

// --- what cannot be understood has to be said ---
const problems = (raw) => { const r = understand(raw), g = derive(prepare(r.graph)).graph; return { graph: r.graph, said: check(g, r.uncertain).map((p) => `${p.where}: ${p.text}`) }; }, says = (list, part, text) => say(list.some((t) => t.includes(part)), `${text}: nobody says "${part}"`);
{ // a cooler made of loose strokes, a pale pipe, a machine tag without a machine
  const { graph, said } = problems(readSvg(read('tests/plans/brine-odd.svg')));
  for (const [part, text] of [['E-53', 'an unknown cooler'], ['F-57: This looks like the tag of a machine', 'a tag at a pipe'], ['drawn dashed or very pale', 'a pale pipe'], ['Unknown symbol', 'an ejector'], ['Its start is open', 'a pipe that begins at nothing']]) says(said, part, text);
  same(graph.equipment.find((e) => e.tag === 'CT-55')?.type, 'tower', 'a tower of three strokes');
}
for (const file of ['dairy.svg', 'reactor-feed.svg', 'boiler-cad.svg']) { // each long pipe once dashed and once pale: it has to stay, or the check step has to say something new
  const raw = () => readSvg(read(`tests/plans/${file}`)), before = problems(raw()), links = (g) => g.lines.map((l) => `${l.from.tag ?? ''}>${l.to.tag ?? ''}`).sort().join();
  raw().shapes.forEach((q, i) => { if (q.closed || !q.stroke || Math.hypot(...q.pts[0].map((v, k) => v - q.pts.at(-1)[k])) < 30) return; for (const change of [{ dash: true }, { stroke: 'light' }]) { const x = raw(); Object.assign(x.shapes[i], change); let now; try { now = problems(x); } catch (e) { say(e.name === 'FileError', `${file}: ${e.stack}`); continue; } say(links(now.graph) === links(before.graph) || now.said.some((t) => !before.said.includes(t)), `${file}: line ${i} ${JSON.stringify(change)} is lost and nobody says so`); } });
}

{ // written by hand, without connections and with a capital letter: two pumps behind one tank back each other up
  const m = (tag, type, x, y) => ({ tag, type, x, y }), { graph, uncertain } = fromJson(JSON.stringify({ equipment: [m('T-1', 'tank', 200, 400), m('P-2A', 'Pump', 500, 300), m('P-2B', 'pump', 500, 500), m('F-3', 'filter', 900, 400)], lines: [['T-1', 'P-2A'], ['T-1', 'P-2B'], ['P-2A', 'F-3'], ['P-2B', 'F-3'], ['F-3', 'Garden']].map(([from, to], i) => ({ id: `${i + 1}`, from, to, dn: 100 })) }));
  same(uncertain, [], 'twins, uncertain'); const now = rank(model(derive(prepare(graph)).graph)); for (const t of ['P-2A', 'P-2B']) say(now.find((r) => r.tag === t).lost < 0.01, `twins: ${t} has no backup`);
}
{ // a control valve and types in plain words
  const { graph, uncertain } = fromJson(JSON.stringify({ equipment: [{ tag: 'T-1', type: 'tank', x: 200, y: 400 }, { tag: 'HX-1', type: 'Heat exchanger', x: 700, y: 400 }], lines: [{ id: 'A', from: 'T-1', to: 'HX-1', dn: 50 }], valves: [{ tag: 'FV-9', line: 'A', type: 'control', x: 400, y: 400 }, { tag: 'LV-8', line: 'A', x: 500, y: 400 }] }));
  same([graph.equipment[1].type, ...graph.valves.map((v) => v.kind)], ['hx', 'control', 'hand'], 'plain words'); same(uncertain.map((u) => u.where), ['HX-1', 'LV-8'], 'plain words, uncertain');
}
{ // the name says something else than the tag
  const named = (tag, name) => problems(readSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 200"><g fill="none" stroke="#000"><path d="M20 60h80v80h-80zM300 60h100v80h-100zM100 100h200M400 100h200"/></g><path d="M300 100l-9-3v6zM600 100l-9-3v6z"/><g font-size="11" text-anchor="middle"><text x="60" y="100">TK-1</text><text x="350" y="95">${tag}</text><text x="350" y="110">${name}</text><text x="640" y="104">Outlet</text></g></svg>`));
  for (const [tag, name] of [['B-4', 'Burner'], ['P-9', 'Press'], ['E-6', 'Extruder'], ['F-5', 'Deaerator'], ['V-8', 'Granulator'], ['R-2', 'Tumbler'], ['F-1', 'Filter vessel'], ['S-1', 'Milk separator'], ['P-5', 'Sand filter']]) { const { said } = named(tag, name); say(said.some((t) => t.startsWith(`${tag}: `)), `${tag} ${name} is taken for something else and nobody says so`); }
  same(named('R-1', 'Reaction vessel').graph.equipment[1].type, 'reactor', 'a reaction vessel');
  for (const [tag, name, type] of [['V-31', 'Reactor product separator', 'tank'], ['T-32', 'Reaktorvorlage', 'tank'], ['E-7', 'Kondensator Kältemaschine', 'hx'], ['F-5', 'Dryer dust collector', 'filter'], ['P-3', 'Pumpe Kühlturm', 'pump'], ['R-22', 'Rührkessel', 'reactor'], ['T-38', 'Reactor feed tank', 'tank'], ['P-7', 'Boiler feed pump', 'pump']]) { const r = named(tag, name); same([r.graph.equipment[1].type, r.said.some((t) => t.startsWith(`${tag}: `))], [type, false], `${tag} ${name}`); }
  say(named('C-1', 'Compressor suction scrubber').said.some((t) => t.startsWith('C-1: ')), 'a name with two machines and a tag that does not decide');
  const { graph } = named('V-3', 'NH3 receiver'); same(graph.equipment.map((e) => `${e.tag} ${e.name}`), ['TK-1 Tank', 'V-3 NH3 receiver'], 'a formula is no tag');
}

{ // the tags stand in frames of their own beside the symbols
  const { graph } = understand(readSvg(read('tests/plans/air-frames.svg'))); same(graph.equipment.map((e) => `${e.tag} ${e.type}`).sort(), ['D-201 dryer', 'E-201 hx', 'F-201 filter', 'F-202 filter', 'K-201A compressor', 'K-201B compressor', 'V-201 tank', 'V-202 tank'], 'framed tags'); same(graph.lines.length, 14, 'framed tags, lines');
}
{ // 65-PP-108 is a line of DN 65, check valves with two bars, and arrows to other sheets that name a machine there
  const of = (file) => understand(readSvg(read(`tests/plans/${file}`))).graph, waste = of('waste-water.svg'), palm = of('palm-oil.svg');
  same(waste.lines.map((l) => `${l.id} ${l.dn}`).slice(0, 4), ['PP-101 100', 'PP-102 100', 'PP-103 80', 'PP-113 25'], 'line numbers with a size'); same(waste.equipment.length, 10, 'line numbers are no machines');
  same(of('pool.svg').valves.filter((v) => v.line === 'L-5').length, 2, 'a check valve beside a hand valve');
  same([palm.equipment.length, palm.lines[0].from.label], [11, 'Crude oil from D-201'], 'a machine on another sheet');
}
same(understand(readSvg(read('tests/plans/small-pump.svg'))).graph.equipment.map((e) => e.tag).sort(), ['P-1', 'T-1', 'T-2'], 'a small pump drawn as a triangle with a bar is no check valve');
{ // the check valves stand right below the tags of the pumps
  const { graph } = understand(readSvg(read('tests/plans/ship.svg'))); same([graph.equipment.filter((e) => /^P-1[AB]$/.test(e.tag)).map((e) => e.type), graph.equipment.length, graph.lines.length], [['pump', 'pump'], 12, 22], 'ship');
}
{ // 150-W-103 is a line of DN 150, 150-P-201 a pump in area 150, and K-5 at a valve no compressor
  const of = (file) => understand(readSvg(read(`tests/plans/${file}`))).graph, geo = of('geothermal.svg');
  same([geo.equipment.length, new Set(geo.lines.map((l) => l.dn)).size > 3], [10, true], 'one-letter line numbers'); same(of('area-pumps.svg').equipment.map((e) => e.tag), ['100-P-101', '150-P-201', '200-P-301'], 'pumps with an area in front'); same(of('valve-k5.svg').equipment.some((e) => e.type === 'compressor'), false, 'a valve K-5');
}
// Many CAD programs write a drawing as nothing but single straight strokes, also circles and arrowheads. It has to read the same.
for (const file of ['ship.svg', 'boiler-cad.svg', 'compressed-air.svg', 'cooling.inkscape.svg', 'waste-water.svg', 'biodiesel.svg', 'reactor-feed.svg']) {
  const raw = readSvg(read(`tests/plans/${file}`)), short = (g) => [g.equipment.map((e) => `${e.tag} ${e.type}`).sort(), g.lines.map((l) => `${l.from.tag ?? l.from.label ?? ''}>${l.to.tag ?? l.to.label ?? ''}`).sort(), g.valves.length], before = short(understand(raw).graph);
  const strokes = readSvg(read(`tests/plans/${file}`)); strokes.shapes = strokes.shapes.flatMap((q) => { if ((!q.stroke && q.fill !== 'dark') || (q.fill === 'dark' && (q.curved || q.pts.length > 4))) return [q]; const p = q.closed ? [...q.pts, q.pts[0]] : q.pts; return p.slice(1).map((b, k) => ({ ...q, stroke: 'dark', fill: null, closed: false, curved: false, pts: [p[k], b] })); });
  same(short(understand(strokes).graph), before, `${file} as single strokes`);
}
{ // a reducer drawn as an outlined triangle does not turn the line round
  const { graph, uncertain } = understand(readSvg(read('tests/plans/reducer.svg'))), l = graph.lines.find((x) => x.from.tag === 'T-2' && x.to.tag); same(l?.to.tag, 'T-1', 'reducer'); say(uncertain.some((u) => u.where === l?.id), 'reducer: nobody asks');
}
{ // an exchanger with four lines: straight through, unless supply and return of the same medium say something else
  const four = (top, right, bottom, [bx, by], tank) => understand(readSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 420"><g fill="none" stroke="#000"><path d="M20 160h80v80h-80zM400 160h100v80h-100zM400 240l100-80M100 200h300M450 60v100M500 200h200M${bx} ${by}V340${tank ? '' : 'H640'}"/>${tank ? `<rect x="410" y="340" width="80" height="60"/>` : ''}</g><path d="M400 200l-9-3v6zM450 160l-3-9h6zM700 200l-9-3v6z${tank ? 'M450 340l-3-9h6z' : 'M640 340l-9-3v6z'}"/><g font-size="11" text-anchor="middle"><text x="60" y="205">T-1</text><text x="450" y="205">E-1</text><text x="450" y="50">${top}</text><text x="745" y="204">${right}</text><text x="${tank ? 450 : 690}" y="${tank ? 372 : 344}">${bottom}</text></g></svg>`)).graph.lines;
  const half = (l, side) => ({ hi: 'h', ho: 'h', ci: 'c', co: 'c' })[l[side].port], of = (lines) => { const e = (side) => lines.find((l) => l[side].tag === 'E-1' && (side === 'to' ? l.from.tag === 'T-1' : true)), into = e('to'), outs = lines.filter((l) => l.from.tag === 'E-1'); return outs.find((l) => half(l, 'from') === half(into, 'to')); };
  same(of(four('Steam', 'Hot water', 'T-2', [450, 240], true)).to.label, 'Hot water', 'steam heats water'); same(of(four('Glycol supply', 'Chilled water', 'T-2', [450, 240], true)).to.label, 'Chilled water', 'glycol cools water');
  // Each stream enters and leaves on the same side: the position alone does not say it, so the names decide or the check step asks.
  const turned = (a, b, c, d) => { const { graph, uncertain } = understand(readSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 400"><g fill="none" stroke="#000"><path d="M400 120h100v160h-100zM400 280l100-160M200 150h200M400 250h-200M700 250h-200M500 150h200"/></g><path d="M400 150l-9-3v6zM200 250l9-3v6zM500 250l9-3v6zM700 150l-9-3v6z"/><g font-size="12"><text x="435" y="312">E-1</text><text x="195" y="154" text-anchor="end">${a}</text><text x="195" y="254" text-anchor="end">${b}</text><text x="705" y="254">${c}</text><text x="705" y="154">${d}</text></g></svg>`)), port = (name) => { const l = graph.lines.find((x) => x.from.label === name || x.to.label === name); return (l.from.port ?? l.to.port)[0]; }; return { together: port(a) === port(b), asked: uncertain.some((u) => u.where === 'E-1' && /belong together/.test(u.text)) }; };
  same(turned('Primary supply', 'Primary return', 'Network A', 'Network B').together, true, 'primary supply and return'); same(turned('Eiswasser', 'Eiswasser Rücklauf', 'Milch', 'Milch zum Füller').together, true, 'ice water');
  { // feed and product of a reactor: what goes in and what comes out are two streams, although both lines lead to the same machine
    const { uncertain } = understand(readSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 400"><g fill="none" stroke="#000"><path d="M400 120h100v160h-100zM400 280l100-160M720 100h80v200h-80zM200 150h200M400 250h-200M720 250h-220M500 150h220"/></g><path d="M400 150l-9-3v6zM200 250l9-3v6zM500 250l9-3v6zM720 150l-9-3v6z"/><g font-size="12"><text x="435" y="312">E-1</text><text x="745" y="332">R-1</text><text x="195" y="154" text-anchor="end">Naphtha</text><text x="195" y="254" text-anchor="end">To product separator</text></g></svg>')); say(uncertain.some((u) => u.where === 'E-1' && /belong together/.test(u.text)), 'feed and product of a reactor: nobody asks');
  }
  same(turned('Gas hot', 'Gas cold', 'Air in', 'Air out').together, true, 'short names'); same(turned('Flash steam', 'Condensate to boiler', 'Makeup', 'Drain').asked, true, 'steam that does not become this condensate');
  same(turned('Thermal fluid', 'Fluid 7', 'Juice', 'Beer').asked, true, 'two streams that only the names could tell apart');
  same(of(four('Cooling water', 'CW return', 'Product', [450, 240], false)).to.label, 'Product', 'cooling water leaves beside the product');
}

// --- files that are no plan ---
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">${body}</svg>`, plan = (body) => () => understand(readSvg(svg(body))), kind = (s) => kindOf(typeof s === 'string' ? new TextEncoder().encode(s) : new Uint8Array(s));
refuses(plan(''), 'No lines', 'an empty SVG'); refuses(plan('<path d="M10 10H100" stroke="#000"/>'), 'No texts', 'an SVG without text'); refuses(plan('<text x="9" y="50">Hello world</text><path d="M10 10H100" stroke="#000"/>'), 'No machines', 'an SVG without machines');
refuses(() => readSvg('<svg><g></svg>'), 'damaged', 'an open tag'); refuses(() => readSvg('<svg viewBox="0 0 1 1"><g'), 'damaged', 'half an SVG'); refuses(() => readSvg('<html></html>'), 'not an SVG', 'a web page');
refuses(() => readSvg(svg(`<g id="a"><circle r="1"/></g>${Array.from({ length: 12 }, (_, i) => `<g id="b${i}">${`<use href="#${i ? `b${i - 1}` : 'a'}"/>`.repeat(10)}</g>`).join('')}`)), 'too large', 'an SVG that multiplies itself'); refuses(() => readSvg(svg('<g id="a"><use href="#a"/></g>')), 'too large', 'an SVG in a circle');
for (const bytes of ['%PDF-1.7 nothing', '%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj']) try { await openPdf(new TextEncoder().encode(bytes), pdfjs, { verbosity: 0 }); say(false, 'a damaged PDF was accepted'); } catch (e) { say(e.name === 'FileError', `damaged PDF: ${e}`); }
same([kind('{"a":1}'), kind('\uFEFF <?xml version="1.0"?><!-- x --><svg:svg >'), kind('%PDF-1.7'), kind([0x89, 0x50, 0x4e, 0x47]), kind([0xff, 0xd8, 0xff]), kind('AC1032'), kind('<html>'), kind('PK')], ['json', 'svg', 'pdf', 'picture', 'picture', 'cad', null, null], 'kinds of files');

console.log(bad ? `${bad} problems with files` : 'all files pass');
process.exit(bad ? 1 : 0);
