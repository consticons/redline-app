// Pick a drawing. Uploads join here with task 5.
import { el } from '../ui.js';
import { EXAMPLES } from '../examples.js';
import { plantLink } from '../router.js';
import { savedList } from '../saved-list.js';
export const drawings = (_, { signal }) => ({
  title: 'Drawings',
  node: el('section', { class: 'wrap pick' },
    el('div', { class: 'head' }, el('h1', {}, 'Pick a drawing'), el('p', {}, 'Five invented plants. Their results are prepared, not read just now.')),
    savedList(signal),
    el('ul', { class: 'cards' }, EXAMPLES.map((x) => el('li', {}, el('a', { href: plantLink(x.id) },
      el('img', { src: x.image, alt: '', loading: 'lazy', width: 1600, height: 900 }),
      el('b', {}, x.name), el('span', {}, 'Example, prepared result')))))),
});
