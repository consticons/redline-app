// Limits of the AI reading, against a real database. Needs a local Supabase with
// the migrations: npx supabase start. Another database: set TEST_DB_URL.
// Everything is rolled back, except the test with many at once, which clears up after itself.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import test from 'node:test';
import { promisify } from 'node:util';

const DB = process.env.TEST_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', TODAY = "(now() at time zone 'utc')::date";
const sql = async (text) => (await promisify(execFile)('psql', [DB, '-XqAt', '-v', 'ON_ERROR_STOP=1', '-c', text])).stdout.trim().split('\n');
const undone = (text) => sql(`begin; delete from ai_readings; ${text}; rollback;`);
const take = (visitor, own = 2, all = 3) => `select take_ai_reading('${visitor}', ${own}, ${all});`;

test('each visitor and the whole day have a limit, and a refused reading is not counted', async () => {
  assert.deepEqual(await undone(`${take('a')} ${take('a')} ${take('a')} ${take('b')} ${take('b')} ${take('a')} select visitor, readings from ai_readings order by visitor`), ['ok', 'ok', 'visitor', 'ok', 'day', 'day', '|3', 'a|2', 'b|1']);
  assert.deepEqual(await undone(take('a', 0, 5) + take('a', 5, 0)), ['visitor', 'day'], '0 means nobody');
});
test('a new day starts from zero, and old days go', async () => {
  assert.deepEqual(await undone(`insert into ai_readings values (${TODAY} - 1, 'a', 99), (${TODAY} - 8, 'a', 99); ${take('a')} select count(*) from ai_readings where readings = 99`), ['ok', '1']);
});
test('nobody but the function gets in', async () => {
  for (const role of ['anon', 'authenticated']) for (const what of ['select * from ai_readings', "insert into ai_readings values (current_date, 'x', 0)", 'delete from ai_readings', take('x')]) await assert.rejects(undone(`set local role ${role}; ${what}`), /permission denied/, `${role}: ${what}`);
  assert.deepEqual(await undone(`set local role service_role; ${take('x')}`), ['ok']);
  assert.deepEqual(await sql("select relrowsecurity from pg_class where oid = 'ai_readings'::regclass"), ['t']);
  for (const wrong of ["''", 'null']) await assert.rejects(undone(`select take_ai_reading(${wrong}, 1, 1)`), /needed/);
});
test('readings at the same moment do not slip through together', async (t) => {
  const visitor = `test-${process.pid}`, [before = '0'] = await sql(`select coalesce(max(readings), 0) from ai_readings where visitor = '' and day = ${TODAY}`);
  t.after(() => sql(`delete from ai_readings where visitor = '${visitor}'; update ai_readings set readings = ${before} where visitor = '' and day = ${TODAY}`));
  const answers = await Promise.all(Array.from({ length: 24 }, () => sql(take(visitor, 7, 1_000_000))));
  assert.equal(answers.flat().filter((a) => a === 'ok').length, 7);
});
