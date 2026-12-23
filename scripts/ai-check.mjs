// Checks the uploaded function read-drawing with the five examples: how well it
// reads, how long it takes and what it costs. Real readings, real money.
//   node scripts/ai-check.mjs https://PROJECT.supabase.co [example …] [--ja]
// Needs no packages. The text is German, like docs/SETUP_KI.md.
import fs from 'fs';
import { createInterface } from 'node:readline/promises';
import { compare } from '../app/compare.mjs';
import { derive } from '../app/dependencies.js';
import { model } from '../app/model.js';
import { rank } from '../src/engine/sim.js';
import { request } from '../supabase/functions/read-drawing/model.js';

const BUDGET = 2; // dollars for one run
// Dollars for a million tokens in and out: https://platform.claude.com/docs/en/about-claude/pricing (December 2026)
const PRICES = [[/^claude-opus-5-[56]$/, 4, 20], [/^claude-opus-(5|4-[5-8])$/, 5, 25], [/^claude-sonnet-5(-[56])?$/, 2, 10], [/^claude-sonnet-4-6$/, 3, 15], [/^claude-fable-5-2$/, 8, 40]];
const UNKNOWN = [null, 10, 50]; // dearer than every model above
const priceOf = (name) => PRICES.find(([names]) => names.test(name)) ?? UNKNOWN;
const cost = ({ model: name, input, output }) => { const [, i, o] = priceOf(name); return (input * i + output * o) / 1e6; };
// The most one reading can cost: a full answer, declined at its very end, and then
// the same again from a stand-in model, which also gets to read the declined text.
// The question and a picture of this size stay well below 12000 tokens.
const LONGEST = { input: 12_000, output: request('', '').max_tokens };
const mostOf = (name) => { // for a dear model the stand-in can be dear, too
  const standIn = priceOf(name)[2] > 25 ? 'unknown' : 'claude-opus-4-8';
  return cost({ model: name, ...LONGEST }) + cost({ model: standIn, input: LONGEST.input + LONGEST.output, output: LONGEST.output });
};

const EXAMPLES = ['skid', 'cooling', 'pharma', 'distillation', 'hydrogen'];
// Refused by the function itself before it asks the AI, so this costs nothing.
const FREE = ['off', 'visitor', 'day', 'large', 'type', 'bad', 'failed'];
const number = (n) => Number.isFinite(n) && n >= 0;
const WHY = {
  off: 'Die Funktion hat keinen Schlüssel. In Supabase fehlt das Secret ANTHROPIC_API_KEY, oder sein Name ist falsch geschrieben.',
  visitor: 'Dein Tageslimit ist erreicht (sonst 5 Lesungen pro Besucher). Morgen geht es weiter, oder du erhöhst das Secret AI_READINGS_PER_VISITOR.',
  day: 'Das Tageslimit für alle Besucher ist erreicht (sonst 10 Lesungen). Morgen geht es weiter, oder du erhöhst das Secret AI_READINGS_PER_DAY.',
  slow: 'Die KI wurde nicht rechtzeitig fertig. Mit dem bezahlten Tarif von Supabase kannst du das Secret AI_SECONDS auf 380 setzen.',
  nothing: 'Die KI hat auf dem Bild keine Zeichnung erkannt.',
  parts: 'Die KI hat mehr Teile gelesen, als Redline darstellen kann.',
  failed: 'Das Lesen ist fehlgeschlagen. Meist ist der Schlüssel ungültig, das Guthaben leer, oder die Tabelle ai_readings fehlt. Der Grund steht in Supabase unter Edge Functions, read-drawing, Logs.',
  net: 'Die Verbindung zur Funktion ist abgebrochen.',
};
const dollars = (n) => `${n.toFixed(n < 1 ? 3 : 2).replace('.', ',')} Dollar`, seconds = (n) => `${Math.round(n)} Sekunden`, json = (f) => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url)));
const stop = (text) => { console.log(text); process.exit(1); };

const words = process.argv.slice(2), yes = words.includes('--ja'), [where, ...only] = words.filter((w) => w !== '--ja');
if (!where) stop('So geht es: node scripts/ai-check.mjs https://DEIN-PROJEKT.supabase.co');
const wrong = only.find((id) => !EXAMPLES.includes(id));
if (wrong) stop(`Das Beispiel „${wrong}“ gibt es nicht. Es gibt: ${EXAMPLES.join(', ')}.`);
let address; try { address = new URL('/functions/v1/read-drawing', where); } catch { stop(`„${where}“ ist keine Adresse. Sie sieht so aus: https://DEIN-PROJEKT.supabase.co`); }
const examples = only.length ? EXAMPLES.filter((id) => only.includes(id)) : EXAMPLES;
const REPORT = `ki-pruefung${only.length ? `-${examples.join('-')}` : ''}.json`; // a second run for the rest keeps the first report

// 1. Is it there? This costs nothing.
let state;
try { const r = await fetch(address, { signal: AbortSignal.timeout(30_000) }); state = r.ok ? await r.json() : r.status; } catch { stop(`${address.origin} antwortet nicht. Stimmt die Adresse, und ist das Supabase-Projekt aktiv?`); }
if (typeof state?.ready !== 'boolean') stop(`Unter ${address} antwortet die Funktion nicht richtig${typeof state === 'number' ? ` (Fehler ${state})` : ''}. Ist sie hochgeladen?`);
if (!state.model) stop('Hochgeladen ist eine ältere Fassung der Funktion, die nicht sagt, was sie verbraucht. Lade sie neu hoch, siehe docs/SETUP_KI.md.');
if (!state.ready) stop(WHY.off);

// 2. What it may cost, before anything is paid.
let most = mostOf(state.model);
console.log(`Die Funktion ist bereit. Modell: ${state.model}.`);
console.log(`Geprüft wird mit ${examples.length === 1 ? 'einem Beispiel' : `${examples.length} Beispielen`}: ${examples.join(', ')}.`);
if (priceOf(state.model) === UNKNOWN) console.log('Den Preis dieses Modells kennt das Skript nicht. Es rechnet vorsichtig mit 10 Dollar je Million Token hinein und 50 heraus.');
console.log(`\nHöchstmögliche Kosten: ${dollars(Math.min(BUDGET, most * examples.length))}. Eine einzelne Lesung kostet höchstens ${dollars(most)}, normal deutlich weniger.`);
console.log(`Vor jeder Lesung wird gerechnet: Könnten damit ${BUDGET} Dollar überschritten werden, hört das Skript auf.`);
if (most > BUDGET) stop(`Mit diesem Modell könnte schon eine einzige Lesung mehr als ${BUDGET} Dollar kosten. Es wurde nichts gelesen. Ohne das Secret AI_MODEL gilt wieder das übliche Modell.`);
if (!yes) {
  if (!process.stdin.isTTY) stop('Zum Starten ohne Nachfrage --ja anhängen. Es wurde nichts gelesen.');
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  ask.on('SIGINT', () => stop('\nAbgebrochen. Es wurde nichts gelesen.'));
  let said; try { said = await ask.question('\nEnter startet, Strg+C bricht ab. '); } catch { stop('\nAbgebrochen. Es wurde nichts gelesen.'); }
  ask.close(); if (!/^\s*(j|ja|y|yes)?\s*$/i.test(said)) stop('Abgebrochen. Es wurde nichts gelesen.');
}

// 3. Read one after the other.
let spent = 0, ended = ''; const results = [];
let saved = false;
const save = () => { try { fs.writeFileSync(REPORT, JSON.stringify({ date: new Date().toISOString(), model: state.model, dollars: spent, results }, null, 1)); saved = true; } catch { saved = false; } };
process.on('SIGINT', () => stop(`\nAbgebrochen. Bis dahin sind es ${dollars(spent)}. Die Lesung, die gerade lief, kann noch dazukommen, höchstens ${dollars(most)}.`));
const restFrom = (id) => `Den Rest prüfst du so, mit einer neuen Grenze von ${BUDGET} Dollar:\nnode scripts/ai-check.mjs ${address.origin} ${examples.slice(examples.indexOf(id)).join(' ')}`;
for (const id of examples) {
  if (spent + most > BUDGET) { ended = `Abgebrochen vor ${id}: Bisher sind es ${dollars(spent)}, und eine weitere Lesung könnte über ${BUDGET} Dollar führen.\n${restFrom(id)}`; break; }
  console.log(`\n${id}: wird gelesen, das dauert ein bis zwei Minuten …`);
  const start = performance.now(); let answer, refused = false;
  try {
    const r = await fetch(address, { method: 'POST', body: fs.readFileSync(new URL(`../fixtures/${id}/drawing-scan.jpg`, import.meta.url)), headers: { 'content-type': 'image/jpeg' }, signal: AbortSignal.timeout(420_000) });
    const got = await r.json();
    refused = !r.ok && FREE.includes(got?.error); // from the first sign of the AI on, everything comes with status 200. Other errors come from the servers in between, and by then the AI can have started.
    answer = got?.graph || got?.error ? got : { error: refused ? 'failed' : 'net' };
    if (!(Array.isArray(answer.usage) && answer.usage.length && answer.usage.every((u) => number(u?.input) && u.input > 0 && number(u.output)) && answer.usage.some((u) => u.output > 0))) answer.usage = undefined;
  } catch { answer = { error: 'net' }; }
  const time = (performance.now() - start) / 1000, { graph, uncertain, usage, error } = answer;
  // Without a number it could have been the most possible, unless the AI was never asked.
  const known = !!usage || refused, price = usage ? usage.reduce((sum, u) => sum + cost(u), 0) : known ? 0 : most;
  spent += price;
  const result = { id, seconds: time, dollars: price, costKnown: known, usage, error }; results.push(result);
  const paid = known ? dollars(price) : `Kosten unbekannt, gerechnet wird mit ${dollars(price)}`;
  if (graph) try {
    const { machines, kinds, connections, valves, score } = compare(json(`fixtures/${id}/graph.json`), graph), should = json(`fixtures/${id}/expected.json`).rank[0].tag;
    let weakest; try { weakest = rank(model(derive(graph).graph))[0]?.tag; } catch { /* counts as wrong */ }
    Object.assign(result, { score, weakest, weakestExpected: should, machines, kinds, connections, valves, uncertain, graph });
    console.log(`  ${score} von 100 Punkten, ${seconds(time)}, ${paid}`);
    for (const [name, p] of [['Maschinen', machines], ['Maschinentypen', kinds], ['Verbindungen', connections]]) console.log(`  ${name}: ${p.found} von ${p.of} richtig${p.missing.length ? `. Fehlt: ${p.missing.join(', ')}` : ''}${p.invented.length ? `. Erfunden: ${p.invented.join(', ')}` : ''}`);
    console.log(`  Regelventile: ${valves.read} gelesen, ${valves.of} auf der Zeichnung. Unsicher: ${uncertain?.length ?? 0}`);
    console.log(`  Schwächste Stelle: ${weakest === should ? `${should}, richtig` : `${weakest ?? 'keine'}, richtig wäre ${should}`}`);
  } catch { delete result.score; result.error = 'damaged'; console.log(`  Die Antwort ist beschädigt und lässt sich nicht vergleichen, ${seconds(time)}, ${paid}`); }
  else console.log(`  Nicht gelesen, ${seconds(time)}, ${paid}\n  ${WHY[error] ?? WHY.failed}`);
  save();
  if (usage?.some((u) => priceOf(u.model) === UNKNOWN)) console.log('  Den Preis des Modells, das geantwortet hat, kennt das Skript nicht. Gerechnet ist vorsichtig hoch.');
  // Without a number the next one would only fail the same way, or nobody knows what it cost.
  if (!usage) { if (id !== examples.at(-1)) ended = `Abgebrochen nach ${id}, weil die nächste Lesung wohl genauso enden würde.\nIst das behoben: ${restFrom(id)}`; break; }
}

// 4. All together.
const read = results.filter((r) => 'score' in r), mean = (f) => read.reduce((sum, r) => sum + f(r), 0) / read.length;
console.log(`\n${ended ? `${ended}\n\n` : ''}Ergebnis: ${read.length} von ${examples.length} gelesen.`);
if (read.length) {
  console.log(`Qualität: im Schnitt ${Math.round(mean((r) => r.score))} von 100 Punkten, schwächste Stelle bei ${read.filter((r) => r.weakest === r.weakestExpected).length} von ${read.length} richtig.`);
  console.log(`Dauer: im Schnitt ${seconds(mean((r) => r.seconds))}, am längsten ${seconds(Math.max(...read.map((r) => r.seconds)))}.`);
}
console.log(`Kosten: ${results.every((r) => r.costKnown) ? '' : 'höchstens '}${dollars(spent)}, gerechnet mit den Preisen vom Dezember 2026. Was wirklich abgebucht wurde, steht auf platform.claude.com.`);
if (results.length) console.log(saved ? `Alles steht auch in ${REPORT}.` : `Die Datei ${REPORT} ließ sich nicht schreiben.`);
process.exitCode = read.length === examples.length ? 0 : 1;
