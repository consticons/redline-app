// What does Redline find in a file? node app/read-file.mjs plan.pdf [graph.json]
import fs from 'fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { check, prepare } from './edit.js';
import { derive } from './dependencies.js';
import { aim } from './files/goal.js';
import { kindOf } from './files/index.js';
import { fromJson } from './files/json.js';
import { openPdf, readPdf } from './files/pdf.js';
import { readPlan } from './files/plan.js';
import { repair } from './files/repair.js';
import { readSvg } from './files/svg.js';

const [file, out] = process.argv.slice(2), bytes = new Uint8Array(fs.readFileSync(file)), kind = kindOf(bytes), text = new TextDecoder().decode(bytes);
const shapes = async () => { if (kind === 'svg') return readSvg(text); const { page, close } = await openPdf(bytes, pdfjs, { verbosity: 0 }), r = await readPdf(page, pdfjs); await close(); return r; };
try {
  if (!['json', 'svg', 'pdf'].includes(kind)) throw new Error(`Not a JSON, SVG or PDF file: ${kind}`);
  let r; if (kind === 'json') r = fromJson(text); else { const { plant, uncertain } = readPlan(await shapes()); r = repair(plant, uncertain); }
  const { graph: g, uncertain } = aim(r), end = (E) => (E.tag ? `${E.tag}.${E.port}` : E.line ? `line ${E.line}` : `"${E.label}"`);
  if (out) fs.writeFileSync(out, JSON.stringify(g, null, 1));
  console.log(`${g.name} (${g.drawing})`); for (const e of g.equipment) console.log(`  ${e.tag}: ${e.type}, ${e.name}${e.reliefValve ? ', with relief valve' : ''}`);
  for (const l of g.lines) console.log(`  ${l.id} DN ${l.dn}: ${end(l.from)} > ${end(l.to)}`); for (const v of g.valves) console.log(`  ${v.tag ?? 'valve without a tag'} (${v.kind}) in ${v.line}`);
  console.log(`  instruments: ${g.instruments.map((i) => `${i.letters}-${i.number}`).join(', ') || 'none'}`); for (const u of uncertain) console.log(`  ? ${u.where}: ${u.text}`);
  for (const p of check(derive(prepare(g)).graph, [])) console.log(`  ${p.level}: ${p.where}: ${p.text}`);
} catch (e) { console.log(e.name === 'FileError' ? `Refused: ${e.message}` : e.stack); process.exitCode = 1; }
