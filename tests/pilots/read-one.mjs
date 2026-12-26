// Reads one plan like the app does and says what came out. One process per plan, so that a crash or a
// drawing that takes forever only costs this one.
// app: the path a file takes in the app (app/files). new: the reader in src/read on its own.
// node tests/pilots/read-one.mjs app|new plan.pdf answer.json key   -> one line of JSON
import fs from 'fs';
import path from 'path';
import { factsOf } from './facts.mjs';
import { compare } from './compare.mjs';

const [reader, file, answers, key] = process.argv.slice(2), truth = JSON.parse(fs.readFileSync(answers))[key], started = Date.now(), r = { plan: key };

async function app() { // app/files/index.js without the parts that need a browser: the pictures and the worker
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), { kindOf } = await import('../../app/files/index.js'), { openPdf, readPdf } = await import('../../app/files/pdf.js'), { understand } = await import('../../app/files/understand.js'), { repair } = await import('../../app/files/repair.js'), { aim } = await import('../../app/files/goal.js');
  const bytes = new Uint8Array(fs.readFileSync(file)), kind = kindOf(bytes); let what;
  if (kind === 'picture') throw new Error('Pictures cannot be read without the AI service.');
  if (kind === 'svg') what = { svg: new TextDecoder().decode(bytes) }; else { const { page, close } = await openPdf(bytes, pdfjs, { verbosity: 0, number: 1 }); what = { raw: await readPdf(page, pdfjs) }; close(); }
  if (!truth.seite) truth.seite = what.raw?.box?.[2] ?? 1600;
  const { found, read, problem } = understand(what); if (problem) throw Object.assign(new Error(problem.message), { name: 'FileError' });
  const { graph, uncertain } = aim(read ?? repair(found.plant, found.uncertain)); r.fragen = uncertain.length; r.leser = read ? 'zweiter' : 'erster'; return { reading: { graph }, facts: factsOf({ graph }, { view: read ? read.view : found.view }) };
}
async function fresh() { // src/read, see docs/ARCHITECTURE.md
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'), { read } = await import('../../src/read/index.js'), { plant } = await read([{ name: path.basename(file), bytes: new Uint8Array(fs.readFileSync(file)) }], { pdfjs });
  if (!truth.seite) truth.seite = plant.sheets[0]?.size[0] ?? 1600;
  r.fragen = plant.doubts.length; return { reading: plant, facts: factsOf(plant) };
}

// Does the plant react as an engineer would expect? answer.ausfall: key -> 'alles', 'nicht alles', 'nicht nichts' or 'trifft A B'
async function failures(reading, who) {
  let lose, hit;
  if (reader === 'app') { const { prepare } = await import('../../app/edit.js'), { derive } = await import('../../app/dependencies.js'), { model } = await import('../../app/model.js'), { solve } = await import('../../src/engine/sim.js'), m = model(derive(prepare(reading.graph)).graph); r.normal = solve(m).out; lose = (id) => 1 - solve(m, new Set([id])).out; hit = null; }
  else { const { fail } = await import('../../src/failures/index.js').catch(() => ({})); if (!fail) return {}; // no failure model for plants yet
    r.normal = fail(reading, []).output; const go = (id) => fail(reading, [{ on: id, mode: 'stops' }]); lose = (id) => 1 - go(id).output; hit = (id) => Object.entries(go(id).states).filter(([, s]) => s !== 'runs').map(([i]) => i); }
  const o = {}; for (const [k, says] of Object.entries(truth.ausfall ?? {})) {
    const id = who[k]; if (!id) { o[k] = 'Maschine fehlt'; continue; }
    const mine = truth.l.filter((w) => w.split('>').includes(k)), lost = mine.filter((w) => r.liste.wegFehlt.includes(w) || r.liste.wegVerkehrt.includes(w)); if (lost.length * 2 > mine.length) { o[k] = 'nicht bewertet, die Anschlüsse sind falsch gelesen'; continue; } // a right answer would be luck
    try { if (says.startsWith('trifft')) { if (!hit) { o[k] = 'nicht prüfbar'; continue; } const h = hit(id); o[k] = says.split(' ').slice(1).every((x) => who[x] && h.includes(who[x])) ? 'richtig' : 'falsch'; continue; }
      const v = lose(id); o[k] = (says === 'alles' ? v > 0.95 : says === 'nicht alles' ? v < 0.95 : v > 0.05) ? 'richtig' : `falsch: ${Math.round(v * 100)} % Verlust`; } catch (e) { o[k] = `Fehler: ${e.message}`; }
  } return o;
}

try {
  const { reading, facts } = await (reader === 'app' ? app() : fresh()); r.gelesen = true; Object.assign(r, compare(truth, facts), { ventile: facts.valves });
  try { r.ausfall = await failures(reading, r.zuordnung); } catch (e) { r.ausfallFehler = e.message; }
} catch (e) { r.gelesen = false; r.meldung = e.message; if (e.name !== 'FileError' && !/Redline|cannot be read/.test(e.message)) r.absturz = e.stack?.split('\n').slice(0, 3).join(' '); Object.assign(r, compare(truth.seite ? truth : { ...truth, seite: 1600 }, { machines: [], ways: new Set(), instruments: [] })); }
r.sekunden = Math.round((Date.now() - started) / 100) / 10; console.log(JSON.stringify(r)); process.exit(0);
