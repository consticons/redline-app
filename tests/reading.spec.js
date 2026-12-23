// The way of a picture in a real browser: the app's own code makes the sheet and
// sends it, the edge function's own code answers, and only the AI is a stand-in.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import { build } from 'vite';
import { answerFor, fakeClient, stream } from '../app/fake-ai.mjs';
import { handler } from '../supabase/functions/read-drawing/handler.js';
import { ask } from '../supabase/functions/read-drawing/model.js';
import { pictureOf } from '../supabase/functions/read-drawing/picture.js';

const URL_ = 'https://project.test', CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
let code; // app/read.js as the app would load it, with a Supabase project set
test.beforeAll(async () => {
  Object.assign(process.env, { VITE_SUPABASE_URL: `${URL_}/`, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' });
  const out = await build({ configFile: false, logLevel: 'error', build: { write: false, lib: { entry: 'app/read.js', formats: ['iife'], name: 'reader' } } });
  code = [out].flat()[0].output[0].code;
});

const skid = JSON.parse(fs.readFileSync('fixtures/skid/graph.json')), files = { png: 'fixtures/skid/drawing.png', jpg: 'fixtures/skid/drawing-scan.jpg' };
async function open(page, service) {
  const sent = [], serve = service && handler({ take: async () => 'ok', ...service });
  await page.route(`${URL_}/**`, async (route) => {
    const q = route.request(); if (!serve) return route.abort(); if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const body = q.postDataBuffer(); if (q.method() === 'POST') sent.push({ body, key: q.headers().apikey, url: q.url() });
    const r = await serve(new Request(q.url(), { method: q.method(), headers: q.headers(), ...(body ? { body } : {}) }));
    return route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: await r.text() });
  });
  await page.goto('/'); await page.addScriptTag({ content: code });
  return sent;
}
const read = (page, bytes, type = '') => page.evaluate(async ([data, t]) => {
  const file = new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], 'plan', { type: t });
  try { const r = await window.reader.read({ picture: file }); const b = await createImageBitmap(r.picture); return { ...r, picture: [b.width, b.height, r.picture.type] }; } catch (e) { return { reason: e.reason, message: e.message }; }
}, [Buffer.from(bytes).toString('base64'), type]);
const ai = (answer) => ({ read: (type, data, signal) => ask(fakeClient(() => stream(JSON.stringify(answer))), type, data, { signal }) });

test('a scan is put on a 16:9 sheet, sent and comes back as a graph', async ({ page }) => {
  const sent = await open(page, ai(answerFor(skid)));
  for (const [i, file] of Object.values(files).entries()) {
    const r = await read(page, fs.readFileSync(file));
    expect(r.source).toBe('ai'); expect(r.uncertain).toEqual([]); expect(r.picture.slice(0, 2)).toEqual([2560, 1440]);
    expect(r.graph.equipment.map((e) => e.tag)).toEqual(skid.equipment.filter((e) => !e.standby).map((e) => e.tag));
    expect(sent[i].key).toBe('sb_publishable_test'); expect(sent[i].url).toBe(`${URL_}/functions/v1/read-drawing`); expect(sent[i].body.length).toBeLessThan(5_000_000);
    expect(pictureOf(new Uint8Array(sent[i].body))).toMatchObject({ width: 2560, height: 1440 });
  }
});

test('every way it can fail gives a clear message', async ({ page }) => {
  const scan = fs.readFileSync(files.jpg), none = await open(page, {}); // no key set
  expect(await read(page, scan)).toMatchObject({ reason: 'off', message: expect.stringContaining('not available yet') });
  expect(none).toEqual([]); // the drawing never left the browser
  expect(await read(page, Buffer.from('%PDF-1.7'), 'image/png')).toMatchObject({ reason: 'type' });
  await page.unrouteAll(); await open(page, ai({ ...answerFor(skid), drawing: false })); expect(await read(page, scan)).toMatchObject({ reason: 'nothing' });
  await page.unrouteAll(); await open(page, { ...ai({}), take: async () => 'visitor' }); expect(await read(page, scan)).toMatchObject({ reason: 'visitor' });
  await page.unrouteAll(); await open(page, null); await page.route(`${URL_}/**`, (r) => r.fulfill({ status: 500, headers: CORS, body: '{}' })); expect(await read(page, scan)).toMatchObject({ reason: 'net' });
  await page.unrouteAll(); await open(page, null); expect(await read(page, scan)).toMatchObject({ reason: 'net' });
});
