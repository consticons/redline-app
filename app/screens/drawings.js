// Upload a drawing or pick one of the examples.
import { el } from '../ui.js';
import { EXAMPLES } from '../examples.js';
import { plantLink } from '../router.js';
import { savedList } from '../saved-list.js';
import { upload } from './upload.js';

export function drawings(_, { signal }) {
  const node = el('section', { class: 'wrap pick' }), own = upload(node);
  node.append(
    el('div', { class: 'head' }, el('h1', {}, 'Upload your drawing'), el('p', {}, 'The drawing becomes a plant in 3D. Then you can stop a machine and see what happens.')),
    own.node, savedList(signal),
    el('h2', {}, 'Or pick an example'), el('p', {}, 'Five invented plants. Their results are prepared, not read just now.'),
    el('ul', { class: 'cards' }, EXAMPLES.map((x) => el('li', {}, el('a', { href: plantLink(x.id) },
      el('img', { src: x.image, alt: '', loading: 'lazy', width: 1600, height: 900 }),
      el('b', {}, x.name), el('p', {}, x.about), el('span', {}, 'Example, prepared result'))))));
  return { title: 'Drawings', node, leave: own.leave };
}
