// One way in for every drawing: read(input) -> { graph, uncertain[], source }.
// So far there are only examples. Files join here with task 5, images with task 7.
export async function read(input) {
  if (input.graph) return { graph: await input.graph(), uncertain: [], source: 'example' };
  throw new Error('This kind of drawing cannot be read yet.');
}
