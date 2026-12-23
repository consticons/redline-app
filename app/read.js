// One way in for every drawing: read(input) -> { graph, uncertain[], source }.
// Examples bring a graph, everything else is a file: JSON, SVG and PDF are read
// here in the browser. Pictures join with task 7.
import { readFile } from './files/index.js';

export async function read(input, { signal } = {}) {
  if (input.graph) return { graph: await input.graph(), uncertain: [], source: 'example' };
  if (input.file) return { ...(await readFile(input.file, { signal })), source: 'file' };
  throw new Error('This kind of drawing cannot be read yet.');
}
