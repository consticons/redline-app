// First screen. Sign-in joins here with task 6. Until accounts are connected
// there is only the way in without one, and no dead button.
import { el } from '../ui.js';
export const start = () => ({
  node: el('section', { class: 'start' },
    el('div', { class: 'start-t' },
      el('h1', {}, 'See what stops when a part fails'),
      el('p', {}, 'Pick a plant drawing. Redline builds the plant in 3D and finds its weakest point.'),
      el('a', { class: 'btn', href: '#/drawings' }, 'Try it without an account')),
    el('img', { src: './start.jpg', alt: '', width: 1200, height: 1200 })),
});
