// One clear sentence instead of an empty page. again: a button that loads the page once more.
import { el } from '../ui.js';
import { account } from '../account/index.js';
export const message = (title, text, { href = '#/drawings', label = 'See the drawings', again = false } = {}) => ({
  title,
  node: el('section', { class: 'wrap plain', role: 'alert' }, el('h1', {}, title), el('p', {}, text), again ? el('button', { class: 'btn', onclick: () => location.reload() }, 'Try again') : el('a', { class: 'btn', href }, label)),
});
// A plant that is neither in this browser nor in the account.
export const missing = () => (account && !account.user
  ? message('This plant is not here', 'It may be saved in your account. Sign in to look there.', { href: '#/sign-in', label: 'Sign in' })
  : message('This plant is not here', 'It may have been saved in another browser, or the address is mistyped.'));
