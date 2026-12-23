// One way in for every drawing: read(input) -> { graph, uncertain[], source }.
//   graph     an example brings its prepared result
//   file      JSON, SVG or PDF, read here in the browser. Pictures and scans end in a
//             FileError with scan: true, because reading them sends them away.
//             page: which page of a PDF, without it several pages end in a PageChoice.
//   picture   a picture that somebody agreed to send to the AI service
import { readFile } from './files/index.js';
import { readPicture } from './read-picture.js';

export async function read(input, { signal } = {}) {
  if (input.graph) return { graph: await input.graph(), uncertain: [], source: 'example' };
  if (input.file) return { ...(await readFile(input.file, { signal, page: input.page })), source: 'file' };
  if (input.picture) return { ...(await readPicture(input.picture, { signal })), label: 'Read from your picture by AI', source: 'ai' };
  throw new Error('This kind of drawing cannot be read yet.');
}
