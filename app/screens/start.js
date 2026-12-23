// First screen. Until accounts are connected there is only the way in without
// one, and no dead button.
import { el } from '../ui.js';
import { account } from '../account/index.js';
const ways = () => (!account ? [el('a', { class: 'btn', href: '#/drawings' }, 'Try it without an account')]
  : account.user ? [el('a', { class: 'btn', href: '#/drawings' }, 'Go to your plants')]
    : [el('a', { class: 'btn', href: '#/sign-up' }, 'Create account'), el('a', { class: 'btn ghost', href: '#/sign-in' }, 'Sign in'), el('a', { class: 'btn ghost', href: '#/drawings' }, 'Try it without an account')]);
export const start = (_, { signal }) => {
  const box = el('div', { class: 'ways' }, ways());
  account?.watch(() => box.replaceChildren(...ways()), signal); // on a slow network it turns out later who is signed in
  return { node: el('section', { class: 'start' },
    el('div', { class: 'start-t' },
      el('h1', {}, 'See what stops when a part fails'),
      el('p', {}, 'Upload a plant drawing or pick an example. Redline builds the plant in 3D and finds its weakest point.'),
      box),
    el('img', { src: './start.jpg', alt: '', width: 1200, height: 1200 })) };
};
