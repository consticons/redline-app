// The five example drawings. Their graphs are prepared by hand, the app must
// never present them as something it has just read.
const graphs = import.meta.glob('../fixtures/*/graph.json', { import: 'default' });
const images = import.meta.glob('../fixtures/*/drawing.png', { import: 'default', eager: true, query: '?url' });

export const EXAMPLES = [
  ['skid', 'Heating skid', 'Six machines heat water. The quickest to try.'],
  ['cooling', 'Data center cooling', 'Two chillers and two towers keep the servers cool.'],
  ['pharma', 'Pharma bioreactor', 'A living culture that needs sterile air all the time.'],
  ['distillation', 'Distillation column', 'Heat splits a solvent from what is left at the bottom.'],
  ['hydrogen', 'Hydrogen electrolysis', 'Three stacks make hydrogen, one compressor stores it.'],
].map(([id, name, about]) => ({ id, name, about, image: images[`../fixtures/${id}/drawing.png`], graph: graphs[`../fixtures/${id}/graph.json`] }));

export const example = (id) => EXAMPLES.find((x) => x.id === id);
