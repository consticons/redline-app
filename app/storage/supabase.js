// Keeps things in the account of a user. The database lets people see only their
// own rows. The user is named in every call all the same, so that nothing of one
// account lands in another one after somebody else has signed in.
import { FullError, LargeError } from './store.js';

const TABLE = 'saved_plants', BUCKET = 'drawings';
export const TEXT_LIMIT = 1_000_000, PICTURE_LIMIT = 10_000_000; // bytes, the same limits stand in supabase/migrations
export const PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];

export function supabaseStore(client, user) {
  let last = Promise.resolve();
  const next = (work) => { const mine = last.then(work); last = mine.catch(() => {}); return mine; }; // two calls at once may arrive in any order
  const table = () => client.from(TABLE), bucket = () => client.storage.from(BUCKET), path = (id) => `${user}/${id}`;
  const check = ({ data, error }) => {
    if (error?.message?.includes('saved_plants_full')) throw new FullError(error.message);
    if (error) throw new Error(error.message);
    return data;
  };
  // Reading is not tried again and again in the background (retry). The screen says at once that it failed.
  return {
    get: (id) => next(async () => check(await table().select('body').eq('user_id', user).eq('id', id).maybeSingle().retry(false))?.body),
    put: (id, text, title = '') => next(async () => {
      if (new TextEncoder().encode(text).length > TEXT_LIMIT) throw new LargeError('This plant is too large.');
      check(await table().upsert({ user_id: user, id, title, body: text }));
    }),
    remove: (id) => next(async () => { check(await table().delete().eq('user_id', user).eq('id', id)); }),
    list: (start = '') => next(async () => (check(await table().select('id, title, saved_at').eq('user_id', user).like('id', `${start.replace(/[\\%_]/g, '\\$&')}%`).order('saved_at', { ascending: false }).retry(false)) ?? [])
      .map(({ id, title, saved_at }) => ({ id, title, at: Date.parse(saved_at) }))),
    picture: (id) => next(async () => {
      const { data, error } = await bucket().download(path(id));
      if (!error) return data;
      const status = Number(error.statusCode ?? error.status ?? error.originalError?.status);
      if (status === 404 || (status === 400 && !/fetch/i.test(error.message))) return undefined; // the service answers 400 for "not found"
      throw new Error(error.message);
    }),
    putPicture: (id, blob) => next(async () => {
      if (blob.size > PICTURE_LIMIT) throw new LargeError('This drawing is too large.');
      check(await bucket().upload(path(id), blob, { upsert: true, contentType: blob.type }));
    }),
    removePicture: (id) => next(async () => { check(await bucket().remove([path(id)])); }),
  };
}
