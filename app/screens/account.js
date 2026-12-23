// Sign-in and everything around it. Only reachable while Supabase is connected.
import { el } from '../ui.js';
import { account, AccountError, signIn, signOut, signUp } from '../account/index.js';

const SHORTEST = 8; // shorter passwords are refused before anything is sent, Supabase has its own rule on top

// Where people go once they are signed in: back to where they were, otherwise to the drawings.
let goal = '#/drawings';
export const remember = (hash) => { if (/^#\/(plant|check|drawings)\b/.test(hash)) goal = hash; };
// Said once on the next of these screens, for example that a link is too old.
let news = '';
export const announce = (text) => { news = text; };
const tell = () => { const t = news; news = ''; return t; };

let typed = ''; // the address, so that nobody types it twice on the way from one form to the next. Never the password.
let sending = false; // a form is on its way, and goes on by itself

const EMAIL = { name: 'email', label: 'Email', autocomplete: 'email' };
const NEW = { name: 'password', label: 'Password', autocomplete: 'new-password', hint: `At least ${SHORTEST} characters.`, shortest: SHORTEST };
const link = (href, text) => el('a', { href }, text);
const go = (hash) => { location.replace(hash); return null; }; // for a screen that has nothing to show
const page = (title, lead, ...box) => [el('div', {}, el('h1', { tabindex: -1 }, title), el('p', {}, lead)), el('div', { class: 'entry-b' }, box)];
const screen = (title, signal, draw) => { const node = el('section', { class: 'wrap entry' }); draw(node, signal); return { node, title }; };

function form(root, { title, lead, submit, fields, more, send }) {
  const said = tell(), problem = el('p', { class: 'entry-p', role: 'alert' }, said), button = el('button', { type: 'submit', class: 'btn' }, submit); problem.hidden = !said;
  const inputs = fields.map(({ name, label, autocomplete, hint, shortest = 1 }) => {
    const input = el('input', { id: name, name, type: name, autocomplete, required: true, maxlength: 200, 'aria-describedby': hint ? `${name}-hint` : null });
    if (name === 'email') input.value = typed;
    return { name, input, shortest, row: el('div', { class: 'field' }, el('label', { for: name }, label), input, hint ? el('small', { id: `${name}-hint` }, hint) : null) };
  });
  const fail = (text, input = button) => { problem.textContent = text; problem.hidden = false; input.focus(); };
  const box = el('form', { novalidate: true }, problem, inputs.map((x) => x.row), button, el('p', { class: 'more' }, more)); let busy = false;
  box.addEventListener('submit', async (e) => {
    e.preventDefault(); if (busy) return;
    for (const { name, input, shortest } of inputs) {
      if (name === 'email') input.value = input.value.trim();
      if (!input.value) return fail(name === 'email' ? 'Type your email address.' : 'Type a password.', input);
      if (!input.validity.valid) return fail('Check the email address.', input);
      if (input.value.length < shortest) return fail(`The password needs at least ${shortest} characters.`, input);
    }
    const values = Object.fromEntries(inputs.map(({ name, input }) => [name, input.value])); if (values.email) typed = values.email;
    busy = sending = true; problem.hidden = true; button.setAttribute('aria-disabled', 'true'); button.textContent = 'One moment';
    try { await send(values); } catch (err) {
      if (!(err instanceof AccountError)) console.error(err);
      if (box.isConnected) fail(err instanceof AccountError ? err.message : new AccountError('').message);
    } finally { busy = sending = false; button.removeAttribute('aria-disabled'); button.textContent = submit; }
  });
  root.replaceChildren(...page(title, lead, box));
}

// After an email was sent. There is nothing to do here but to open it.
function mailSent(root, text, again) {
  const said = el('p', { role: 'status' }), resend = again && el('button', { class: 'btn ghost', onclick: async () => {
    if (resend.getAttribute('aria-disabled')) return; resend.setAttribute('aria-disabled', 'true');
    said.textContent = await again().then(() => 'Sent again.', (e) => e.message); resend.removeAttribute('aria-disabled');
  } }, 'Send it again');
  root.replaceChildren(...page('Check your email', text, el('h2', {}, typed), el('p', {}, 'Nothing there? Look in the spam folder.'), resend, resend && said, el('p', { class: 'more' }, link('#/sign-in', 'Back to sign in'))));
  root.querySelector('h1').focus();
}
const confirmFirst = (root) => mailSent(root, 'Open the link in it, and your account is ready.', () => account.confirmAgain(typed));

// For people without an account, or signed out. Whoever is signed in goes on.
const out = (title, draw) => (_, { signal }) => {
  if (account.user) return go(goal);
  account.watch(() => { if (account.user && !sending) location.replace(goal); }, signal); // on a slow network it turns out later that somebody is signed in
  return screen(title, signal, draw);
};

export const signInScreen = out('Sign in', (root, signal) => form(root, {
  title: 'Welcome back', lead: 'Your saved plants are waiting.', submit: 'Sign in',
  fields: [EMAIL, { name: 'password', label: 'Password', autocomplete: 'current-password' }],
  more: [link('#/forgot', 'Forgot your password?'), link('#/sign-up', 'Create account')],
  async send({ email, password }) {
    try { await signIn(email, password); } catch (e) {
      if (signal.aborted) return;
      if (e.code === 'email_not_confirmed') return confirmFirst(root);
      throw e;
    }
    if (!signal.aborted) location.hash = goal;
  },
}));
export const signUpScreen = out('Create account', (root, signal) => form(root, {
  title: 'Keep your plants', lead: 'With an account your saved plants are there on every device.', submit: 'Create account',
  fields: [EMAIL, NEW], more: [link('#/sign-in', 'I have an account')],
  async send({ email, password }) { const how = await signUp(email, password); if (signal.aborted) return; if (how === 'in') location.hash = goal; else confirmFirst(root); },
}));
export const forgotScreen = (_, { signal }) => {
  typed ||= account.user?.email ?? '';
  return screen('A new password', signal, (root) => form(root, {
    title: 'A new password', lead: 'We send you a link. It leads to a new password.', submit: 'Send the link',
    fields: [EMAIL], more: [account.user ? link('#/account', 'Back') : link('#/sign-in', 'Back to sign in')],
    async send({ email }) { await account.forgot(email); if (!signal.aborted) mailSent(root, 'If there is an account with this address, a link is on its way.'); },
  }));
};
// The link from the email has signed the visitor in already.
export const newPasswordScreen = (_, { signal }) => (!account.user ? go('#/forgot') : screen('Choose a new password', signal, (root) => form(root, {
  title: 'Choose a new password', lead: account.user.email, submit: 'Save password', fields: [{ ...NEW, label: 'New password' }], more: [link(goal, 'Keep the old one')],
  async send({ password }) { await account.setPassword(password); if (!signal.aborted) location.hash = goal; },
})));
export const accountScreen = (_, { signal }) => (!account.user ? go('#/sign-in') : screen('Your account', signal, (root) => {
  const said = tell(), left = el('div', { role: 'alert' }); let anyway = false; const leave = el('button', { class: 'btn', onclick: async () => {
    if (leave.getAttribute('aria-disabled')) return; leave.setAttribute('aria-disabled', 'true');
    leave.textContent = 'One moment'; const open = await signOut(anyway); // it finishes first what is still being saved
    if (open.length) {
      anyway = true; left.replaceChildren(...open.map((text) => el('p', { class: 'entry-p' }, text)));
      leave.textContent = 'Sign out anyway'; leave.removeAttribute('aria-disabled'); return;
    }
    typed = ''; goal = '#/drawings'; location.hash = '#/';
  } }, 'Sign out');
  root.replaceChildren(...page('Your account', account.user.email, said ? el('p', { class: 'entry-p', role: 'alert' }, said) : null,
    el('h2', {}, 'What is stored'),
    el('p', {}, 'The plants you save. A drawing of your own is only stored if you tick the box for that plant.'),
    el('p', {}, 'When you sign out, plants that are open here and not saved are removed from this browser.'),
    left, el('div', { class: 'ways' }, leave, el('a', { class: 'btn ghost', href: '#/forgot' }, 'Change password'))));
}));
