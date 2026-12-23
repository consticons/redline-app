// From the text of an SVG file, or from the shapes of a PDF page, to a raw graph.
// Runs in a worker in the browser, see index.js, and directly in tests.
import { FileError } from './error.js';
import { readPlan } from './plan.js';
import { readSvg } from './svg.js';

export const isScan = ({ shapes, pictures }) => pictures > 0 && shapes.filter((q) => q.stroke === 'dark' || q.fill === 'dark').length < 12;
const SCAN = 'This file holds a photo or a scan of a drawing. Automatic reading of those is not available yet. You can build the plant in the editor, on top of the picture.';

// -> { found } or { problem, box }, plain data in both cases. Other errors are thrown.
export function understand({ svg, raw }) {
  let box = raw?.box;
  try {
    const plan = raw ?? readSvg(svg); box = plan.box;
    if (isScan(plan)) throw new FileError(SCAN, { draw: true, scan: true });
    return { found: readPlan(plan) };
  } catch (e) { if (e instanceof FileError) return { problem: { message: e.message, draw: e.draw, scan: e.scan }, box }; throw e; }
}
