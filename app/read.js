// One way in for every drawing: read(input) -> { graph, uncertain[], source }.
// Examples bring a graph, pictures a file. Machine-readable files join here with task 5.
import { readPicture } from './read-picture.js';

export async function read(input, { signal } = {}) {
  if (input.graph) return { graph: await input.graph(), uncertain: [], source: 'example' };
  if (input.file) return { ...(await readPicture(input.file, { signal })), source: 'ai' };
  throw new Error('This kind of drawing cannot be read yet.');
}
