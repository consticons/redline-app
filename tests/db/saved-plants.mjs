// Saving in an account: sign-in, REST, storage and policies of a real Supabase.
// Needs a local one with the migrations: npx supabase start. Another one: set
// TEST_SUPABASE_URL, TEST_SUPABASE_KEY and TEST_DB_URL. The accounts made here are deleted at the end.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import test, { after } from 'node:test';
import { promisify } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { FullError, LargeError } from '../../app/storage/store.js';
import { PICTURE_LIMIT, TEXT_LIMIT, supabaseStore } from '../../app/storage/supabase.js';
import { suite } from '../../app/storage/suite.mjs';

const URL_ = process.env.TEST_SUPABASE_URL ?? 'http://127.0.0.1:54321', KEY = process.env.TEST_SUPABASE_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH'; // every local Supabase has this one, it opens nothing by itself
const DB = process.env.TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const sql = async (text) => (await promisify(execFile)('psql', [DB, '-XqAt', '-v', 'ON_ERROR_STOP=1', '-c', text])).stdout.trim();
const connect = () => createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const run = `${process.pid}-${Date.now()}`, password = 'a-password-for-tests', people = []; let made = 0;

const person = async () => { // a new account that is signed in
  const client = connect(), email = `test-${run}-${made++}@example.com`, { data, error } = await client.auth.signUp({ email, password });
  assert.equal(error, null);
  await sql(`update auth.users set email_confirmed_at = now() where email = '${email}'`);
  assert.equal((await client.auth.signInWithPassword({ email, password })).error, null);
  const one = { client, id: data.user.id, email, store: supabaseStore(client, data.user.id) }; people.push(one); return one;
};
after(async () => {
  for (const { client, id } of people) { const { data } = await client.storage.from('drawings').list(`${id}/plants`); if (data?.length) await client.storage.from('drawings').remove(data.map((f) => `${id}/plants/${f.name}`)); }
  await sql(`delete from auth.users where email like 'test-${run}-%@example.com'`);
});
const png = (size = 10) => new Blob([new Uint8Array(size)], { type: 'image/png' });

suite('supabase', async () => { const { client, id, store } = await person(); return { store, again: () => supabaseStore(client, id) }; }, TEXT_LIMIT);

test('people see, change and delete only their own plants', async () => {
  const [anna, ben] = [await person(), await person()], table = ben.client.from('saved_plants');
  await anna.store.put('plants/x', 'secret', 'Anna');
  assert.deepEqual((await table.select()).data, []); assert.deepEqual((await table.select().eq('user_id', anna.id)).data, []);
  assert.deepEqual((await table.update({ body: 'changed' }).eq('user_id', anna.id).select()).data, []);
  assert.deepEqual((await table.delete().eq('user_id', anna.id).select()).data, []);
  for (const write of [table.insert({ user_id: anna.id, id: 'plants/y', body: 'smuggled' }), table.upsert({ user_id: anna.id, id: 'plants/x', body: 'changed' })]) assert.equal((await write).error?.code, '42501');
  await ben.store.put('plants/x', 'of Ben');
  assert.equal((await table.update({ user_id: anna.id, id: 'plants/z' }).eq('id', 'plants/x')).error?.code, '42501', 'nobody can give a row away');
  // The app of Ben with the store of Anna, as if the account had changed in between.
  const wrong = supabaseStore(ben.client, anna.id);
  await assert.rejects(wrong.put('plants/x', 'wrong account')); assert.equal(await wrong.get('plants/x'), undefined);
  assert.deepEqual((await anna.store.list()).map(({ id, title }) => [id, title]), [['plants/x', 'Anna']]); assert.equal(await anna.store.get('plants/x'), 'secret');
});

test('people reach only their own drawings', async () => {
  const [anna, ben] = [await person(), await person()], bucket = ben.client.storage.from('drawings'), path = `${anna.id}/plants/x`;
  await anna.store.put('plants/x', ''); await anna.store.putPicture('plants/x', png(7)); await ben.store.put('plants/x', ''); await ben.store.putPicture('plants/x', png(3));
  assert.ok((await bucket.download(path)).error); assert.ok((await bucket.createSignedUrl(path, 60)).error);
  assert.deepEqual((await bucket.list(`${anna.id}/plants`)).data, []);
  assert.ok((await bucket.upload(path, png(), { upsert: true })).error); assert.ok((await bucket.upload(`${anna.id}/plants/new`, png())).error);
  await bucket.remove([path]); assert.ok((await bucket.move('x', path)).error); assert.ok((await bucket.move(`${ben.id}/plants/x`, `${anna.id}/plants/y`)).error); assert.ok((await bucket.copy(`${ben.id}/plants/x`, `${anna.id}/plants/y`)).error);
  assert.equal((await anna.store.picture('plants/x')).size, 7, 'still there and unchanged');
  const open = connect().storage.from('drawings'); assert.ok((await open.download(path)).error); assert.ok((await open.upload('x', png())).error);
  assert.equal((await fetch(open.getPublicUrl(path).data.publicUrl)).ok, false, 'the bucket is private');
});

test('a drawing needs its plant, the right type and a fair size', async () => {
  const { store } = await person();
  await assert.rejects(store.putPicture('plants/none', png()), 'no plant, no drawing');
  await store.put('plants/x', '');
  await assert.rejects(store.putPicture('plants/x', new Blob(['<p>'], { type: 'text/html' })));
  await assert.rejects(store.putPicture('plants/x', png(PICTURE_LIMIT + 1)), LargeError);
  await store.putPicture('plants/x', png(PICTURE_LIMIT)); assert.equal((await store.picture('plants/x')).size, PICTURE_LIMIT);
  assert.equal(await sql("select public || ' ' || file_size_limit from storage.buckets where id = 'drawings'"), `false ${PICTURE_LIMIT}`, 'the server says the same');
  await store.remove('plants/x'); await store.removePicture('plants/x'); assert.equal(await store.picture('plants/x'), undefined, 'can still be deleted after its plant');
});

test('one account cannot fill the storage by deleting plants', async () => {
  const { client, id, store } = await person(); await store.put('plants/x', ''); await store.putPicture('plants/x', png());
  await sql(`insert into storage.objects (bucket_id, name, owner_id) select 'drawings', '${id}/plants/gone' || n, '${id}' from generate_series(1, 99) as n`);
  await store.putPicture('plants/x', png(5)); // one that is there can still be replaced
  await store.put('plants/y', ''); await assert.rejects(store.putPicture('plants/y', png()));
  await client.storage.from('drawings').remove([`${id}/plants/gone1`]); await store.putPicture('plants/y', png());
});

test('nobody gets in without an account', async () => {
  const table = connect().from('saved_plants');
  for (const call of [table.select(), table.insert({ id: 'x', body: 'x' }), table.update({ body: 'x' }).eq('id', 'x'), table.delete().eq('id', 'x')]) assert.equal((await call).error?.code, '42501');
});
test('every table in public has row level security', async () => {
  assert.equal(await sql("select string_agg(relname, ', ') from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity"), '');
});

test('the server sets the time, and one account has limits', async () => {
  const { client, store } = await person(), table = client.from('saved_plants');
  const { data } = await table.insert({ id: 'early', body: '', saved_at: '2001-01-01' }).select('saved_at').single();
  assert.ok(Date.parse(data.saved_at) > Date.now() - 60_000);
  const large = 'ä'.repeat(TEXT_LIMIT / 2 + 1); await assert.rejects(store.put('large', large), LargeError);
  assert.equal((await table.insert({ id: 'large', body: large })).error?.code, '23514', 'the database says the same');
  assert.equal((await table.insert(Array.from({ length: 98 }, (_, i) => ({ id: `r${i}`, body: '' })))).error, null);
  const both = await Promise.all([table.insert({ id: 'a', body: '' }), table.insert({ id: 'b', body: '' })]); // two at once for the last place
  assert.equal(both.filter(({ error }) => !error).length, 1);
  await assert.rejects(store.put('one more', ''), FullError);
  await store.put('early', 'can still be changed'); await store.remove('r0'); await store.put('one more', '');
  assert.equal((await store.list()).length, 100);
});
test('deleting an account deletes its plants', async () => {
  const { id, store } = await person(); await store.put('plants/x', 'text');
  await sql(`delete from auth.users where id = '${id}'`);
  assert.equal(await sql(`select count(*) from public.saved_plants where user_id = '${id}'`), '0');
});
