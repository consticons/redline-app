// From the text of an SVG file, or from the shapes of a PDF page, to a graph.
// Two readers take turns: the first one is exact on simple plans and gives up on
// real ones, where the reader in src/read takes over.
// Runs in a worker in the browser, see index.js, and directly in tests.
import { planGraph } from '../../src/read/plan-graph.js';
import { FileError } from './error.js';
import { readPlan } from './plan.js';
import { readSvg } from './svg.js';

export const isScan = ({ shapes, pictures }) => pictures > 0 && shapes.filter((q) => q.stroke === 'dark' || q.fill === 'dark').length < 12;
const SCAN = 'This file holds a photo or a scan of a drawing. Automatic reading of those is not available yet. You can build the plant in the editor, on top of the picture.';

// The first reader is believed if it asks fewer than two questions per machine. On
// simple plans it asks less than that, on real ones far more.
const WEAK = 2, TOO_LARGE = 60_000, NOTES = 200; // questions per machine, shapes, shapes

// -> { found }, { read } or { problem, box }, plain data in all cases. Other errors are thrown.
export function understand({ svg, raw }) {
  let box = raw?.box, plan, found = null, problem = null;
  const fail = (e) => { if (e instanceof FileError || e.name === 'FileError') return { message: e.message, draw: e.draw, scan: e.scan }; throw e; };
  try {
    plan = raw ?? readSvg(svg); box = plan.box;
    if (isScan(plan)) throw new FileError(SCAN, { draw: true, scan: true });
  } catch (e) { return { problem: fail(e), box }; }
  try { found = readPlan(plan); } catch (e) { problem = fail(e); }
  if (found && found.uncertain.length < WEAK * found.plant.equipment.length) return { found };
  if (plan.shapes.length < TOO_LARGE && (found || (plan.texts?.length ?? 0) > 3)) { // without a first reading, a drawing needs texts
    try {
      const read = planGraph(plan);
      if (read?.tooMany && !found) problem = { message: `This plant has ${read.tooMany} machines, lines and valves. Redline can show at most 127.`, draw: true };
      else if (read?.graph && (found || read.tagged > 1)) return { read }; // a jumble of lines is no plant
      // Then "too many details" would be wrong: the drawing has texts and was looked through.
      else if (read?.none && !found && plan.texts.length > 20) problem = { message: 'No machines were found in this drawing. You can build the plant in the editor, on top of the picture.', draw: true };
    }
    catch (e) { if (e.name !== 'FileError') console.error(e); } // the first reading or its message stands
  }
  if (found) return { found };
  // A scan can carry a few drawn lines of its own, such as notes on top of it.
  return { problem: plan.pictures > 0 && plan.shapes.length < NOTES ? { message: SCAN, draw: true, scan: true } : problem, box };
}
