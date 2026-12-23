// One clear sentence instead of an empty page. again: a button that loads the page once more.
import { el } from '../ui.js';
export const message = (title, text, { href = '#/drawings', label = 'See the drawings', again = false } = {}) => ({
  title,
  node: el('section', { class: 'wrap plain', role: 'alert' }, el('h1', {}, title), el('p', {}, text), again ? el('button', { class: 'btn', onclick: () => location.reload() }, 'Try again') : el('a', { class: 'btn', href }, label)),
});
