// What a sign-in service has to do (see supabase.js):
//   user -> { id, email, store } or undefined
//   watch(changed, signal)        calls back whenever somebody else, or nobody, is signed in
//   signUp(email, password)       -> 'in', or 'mail' if the address has to be confirmed first
//   signIn(email, password), signOut(), setPassword(password)
//   confirmAgain(email)           sends the link that confirms the address once more
//   forgot(email)                 sends a link to a new password, does not say whether there is an account
// Everything that fails does so with an AccountError. Its message is meant for the visitor.
const WORDS = {
  invalid_credentials: 'Email and password do not fit together.',
  email_not_confirmed: 'This address is not confirmed yet. Open the link in our email first.',
  user_already_exists: 'There is an account with this address already. Sign in instead.',
  email_exists: 'There is an account with this address already. Sign in instead.',
  email_address_invalid: 'This email address is not accepted.',
  email_address_not_authorized: 'We cannot send an email to this address yet.',
  validation_failed: 'Check the email address.',
  weak_password: 'This password is too easy to guess. Choose a longer one.',
  same_password: 'This is your old password. Choose another one.',
  signup_disabled: 'New accounts are not possible right now.',
  user_banned: 'This account is locked.',
  over_email_send_rate_limit: 'Too many emails for now. Try again later.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes.',
  reauthentication_needed: 'Your sign-in is too old for that. Ask for a new link.',
  session_not_found: 'You are not signed in any more. Ask for a new link.',
  otp_expired: 'This link does not work any more.',
  offline: 'No answer. Check your connection and try again.',
};
export class AccountError extends Error {
  constructor(code) { super(Object.hasOwn(WORDS, code) ? WORDS[code] : 'That did not work. Try again in a moment.'); this.name = 'AccountError'; this.code = code; }
}

// Links in emails lead to the app with something at the end of the address
// (location.hash). Returns undefined if it is one of our own routes.
export function readArrival(hash) {
  if (hash.startsWith('#/')) return undefined;
  const said = new URLSearchParams(hash.slice(1)), access_token = said.get('access_token'), refresh_token = said.get('refresh_token'), reset = said.get('type') === 'recovery';
  if (access_token && refresh_token) return { tokens: { access_token, refresh_token }, reset };
  const error = said.get('error_code') ?? said.get('error');
  return error ? { reset, error } : undefined;
}
