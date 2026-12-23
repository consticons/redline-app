// The store in the browser, and the words around accounts.
import assert from 'node:assert/strict';
import test from 'node:test';
import 'fake-indexeddb/auto';
import { localStore } from './storage/local.js';
import { suite } from './storage/suite.mjs';
import { AccountError, readArrival } from './account/account.js';

let made = 0;
suite('local', async () => { const name = `test-${made++}`; return { store: localStore(name), again: () => localStore(name) }; });

test('local: a browser without storage rejects, and works again later', async (t) => {
  const store = localStore('blocked'), { mock } = t.mock.method(indexedDB, 'open', () => { throw new Error('not allowed'); });
  await assert.rejects(store.put('one', '1'), /not allowed/); await assert.rejects(store.get('one'), /not allowed/);
  mock.restore(); await store.put('one', '1'); assert.equal(await store.get('one'), '1');
});
test('the links in the emails are told apart from our own routes', () => {
  for (const ours of ['', '#', '#/', '#/plant/skid', '#access_token=a', '#nothing=1']) assert.equal(readArrival(ours), undefined, ours);
  const tokens = { access_token: 'a', refresh_token: 'b' };
  assert.deepEqual(readArrival('#access_token=a&expires_in=3600&refresh_token=b&type=signup'), { tokens, reset: false });
  assert.deepEqual(readArrival('#access_token=a&refresh_token=b&type=recovery'), { tokens, reset: true });
  assert.deepEqual(readArrival('#error=access_denied&error_code=otp_expired&error_description=x'), { reset: false, error: 'otp_expired' });
});
test('an error always has words for the visitor', () => {
  assert.match(new AccountError('invalid_credentials').message, /do not fit/);
  for (const code of ['something new', 'constructor', undefined]) assert.match(new AccountError(code).message, /did not work/);
});
