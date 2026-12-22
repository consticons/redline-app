// One clear sentence instead of an empty page.
import { el } from '../ui.js';
export const message = (title, text, { href = '#/drawings', label = 'See the drawings' } = {}) => ({
  title,
  node: el('section', { class: 'wrap plain', role: 'alert' }, el('h1', {}, title), el('p', {}, text), el('a', { class: 'btn', href }, label)),
});
