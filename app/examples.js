// The five example drawings. Their graphs are prepared by hand, the app must
// never present them as something it has just read.
const graphs = import.meta.glob('../fixtures/*/graph.json', { import: 'default' });
const images = import.meta.glob('../fixtures/*/drawing.png', { import: 'default', eager: true, query: '?url' });

export const EXAMPLES = [
  ['skid', 'Heating skid'],
  ['cooling', 'Data center cooling'],
  ['pharma', 'Pharma bioreactor'],
  ['distillation', 'Distillation column'],
  ['hydrogen', 'Hydrogen electrolysis'],
].map(([id, name]) => ({ id, name, image: images[`../fixtures/${id}/drawing.png`], graph: graphs[`../fixtures/${id}/graph.json`] }));

export const example = (id) => EXAMPLES.find((x) => x.id === id);
