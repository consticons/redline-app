// Bringing a drawing along: a file becomes a graph, the check step opens with the
// file as its background, and the plant can be built from it.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import { answerFor } from '../app/fake-ai.mjs';
import { CONNECTED, SUPABASE, FakeSupabase } from './fake-supabase.js';
import { correct } from './helpers.js';

let problems;
test.beforeEach(({ page }) => { problems = []; page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver|KHR_parallel/.test(m.text()) && problems.push(m.text())); page.on('pageerror', (e) => problems.push(e.message)); });
test.afterEach(() => expect(problems).toEqual([]));

const press = (page, name) => page.getByRole('button', { name, exact: true }).click(), choose = (page, file) => page.getByLabel('Choose a drawing').setInputFiles(file);
const shot = async (page, info, name) => { expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0); await page.screenshot({ path: info.outputPath(`${name}.png`) }); };
const sheet = (page) => page.locator('.editor img').first();
const checking = async (page) => { await correct(page); await expect(sheet(page)).toBeVisible(); expect(await sheet(page).evaluate(async (img) => { await img.decode(); return img.naturalWidth / img.naturalHeight; })).toBeCloseTo(16 / 9, 2); };
const ready = async (page) => { await expect(page.locator('.read')).toHaveCount(0, { timeout: 90_000 }); await expect(page.locator('.fold input')).toHaveValue('100'); };

test('an SVG file becomes a plant that can fail', async ({ page }, info) => {
  await page.goto('/#/drawings'); await shot(page, info, '1-upload');
  await choose(page, 'tests/plans/brew-water.svg'); await expect(page.locator('.read')).toContainText('Read from your SVG file'); await expect(page.locator('.read-sheet path[opacity="1"]').first()).toBeAttached(); await shot(page, info, '2-reading');
  await checking(page); await expect(page.locator('.editor')).toContainText('B101'); await shot(page, info, '3-check');
  await press(page, 'Build the plant'); await ready(page); await page.waitForTimeout(1500); await shot(page, info, '4-plant');
  await press(page, 'Stop the weakest point'); await expect(page.locator('.meter b')).toHaveText('0%'); await shot(page, info, '5-stopped');
  await page.goto('/#/drawings'); await expect(page.getByRole('region', { name: 'Your plants' })).toContainText('Brauwasseraufbereitung');
});

test('an unusual PDF is corrected, built, stopped, fixed and saved', async ({ page }, info) => {
  await page.goto('/#/drawings'); await choose(page, 'tests/plans/resin-turned.pdf'); await expect(page.locator('.read')).toContainText('not clear'); await press(page, 'Skip'); await checking(page); await shot(page, info, '1-check');
  await page.locator('.ed-problem button', { hasText: 'P-3 was found twice' }).click(); await page.locator('.ed-panel [data-k="tag"]').fill('P-7'); await page.locator('.ed-panel [data-k="tag"]').press('Enter'); await shot(page, info, '2-renamed'); await page.locator('.ed-back').click();
  await page.locator('.ed-problem', { hasText: 'belong to a jacket' }).getByRole('button', { name: 'It is right' }).click(); await expect(page.locator('.ed-problem', { hasText: 'belong to a jacket' })).toHaveCount(0);
  await press(page, 'Build the plant'); await ready(page); await page.waitForTimeout(1500); await shot(page, info, '3-plant');
  await press(page, 'Stop the weakest point'); await expect(page.locator('.meter b')).toHaveText('0%'); await shot(page, info, '4-stopped');
  await page.getByRole('button', { name: /^Add a standby/ }).click(); await expect(page.locator('.meter b')).toHaveText('100%'); await page.waitForTimeout(1500); await shot(page, info, '5-fixed');
  await press(page, 'Save'); await page.goto('/#/drawings'); await expect(page.getByRole('region', { name: 'Your plants' })).toBeVisible(); await shot(page, info, '6-saved');
});

test('what the reader did not understand is listed beside the drawing', async ({ page }, info) => {
  await page.goto('/#/drawings'); await choose(page, 'tests/plans/brine-odd.svg'); await press(page, 'Skip'); await checking(page);
  for (const text of ['E-53', 'very pale', 'tag of a machine', 'Unknown symbol']) await expect(page.locator('.ed-problems')).toContainText(text); await shot(page, info, '1-check');
});

test('a PDF file can be dropped anywhere', async ({ page }, info) => {
  await page.goto('/#/drawings');
  const data = await page.evaluateHandle((b) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], 'plan.pdf')); return d; }, fs.readFileSync('tests/plans/osmosis.pdf').toString('base64'));
  await page.dispatchEvent('h1', 'dragover', { dataTransfer: data }); await expect(page.locator('.upl')).toHaveClass(/over/); await page.dispatchEvent('h1', 'drop', { dataTransfer: data });
  await expect(page.locator('.read')).toContainText('Read from your PDF file'); await press(page, 'Skip'); await checking(page); await expect(page.locator('.editor')).toContainText('RO-101'); await shot(page, info, '1-check');
  await press(page, 'Build the plant'); await ready(page); await page.waitForTimeout(1500); await shot(page, info, '2-plant');
});

test('a plant goes out as JSON and comes back', async ({ page }, info) => {
  await page.goto('/#/plant/skid'); await press(page, 'Skip'); await ready(page); await shot(page, info, '1-plant');
  const [file] = await Promise.all([page.waitForEvent('download'), press(page, 'Download as a JSON file')]); const path = info.outputPath('plant.json'); await file.saveAs(path);
  expect(file.suggestedFilename()).toMatch(/^[\w-]+\.json$/); expect(JSON.parse(fs.readFileSync(path)).format).toBe('redline');
  await page.goto('/#/drawings'); await choose(page, path); await expect(page.locator('.read')).toContainText('Read from your file'); await checking(page); await shot(page, info, '2-check');
  await press(page, 'Build the plant'); await ready(page); await press(page, 'Stop the weakest point'); await expect(page.locator('.meter b')).toHaveText('0%');
});

test('files that cannot be read get a clear message', async ({ page }, info) => {
  await page.goto('/#/drawings'); const alert = page.locator('.upl').getByRole('alert');
  for (const [name, text, says] of [['a.json', '{"equipment": [', 'damaged'], ['a.dwg', 'AC1032', 'CAD files'], ['a.txt', 'hello', 'cannot be read'], ['a.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>', ''], ['a.pdf', '%PDF-1.7 nothing', 'PDF'], ['empty.svg', '', 'empty']]) {
    await choose(page, { name, mimeType: '', buffer: Buffer.from(text) }); await expect(alert).toContainText(says); await expect(alert).toHaveText(/.{12}/);
  }
  await choose(page, 'fixtures/skid/drawing-scan.jpg'); await expect(alert).toContainText('not available yet'); await alert.scrollIntoViewIfNeeded(); await shot(page, info, '1-scan');
  await press(page, 'Build it in the editor'); await expect(page).toHaveURL(/#\/check\/p-/); await expect(sheet(page)).toBeVisible(); await shot(page, info, '2-by-hand');
});

test('a very detailed drawing does not hold the page still', async ({ page }) => {
  let n = 0; const bits = Array.from({ length: 5500 }, () => { const x = (n * 37) % 1580, y = (n++ * 91) % 880; return `<path d="M${x} ${y}h${20 + (n % 60)}v${10 + (n % 30)}"/>`; }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900"><g fill="none" stroke="#000">${bits}</g><circle cx="400" cy="400" r="20" fill="#fff" stroke="#000"/><text x="390" y="440">P-1</text></svg>`;
  await page.goto('/#/drawings'); await page.evaluate(() => { let last = performance.now(); window.longest = 0; setInterval(() => { const now = performance.now(); window.longest = Math.max(window.longest, now - last); last = now; }, 20); });
  const start = Date.now(); await choose(page, { name: 'big.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) }); await expect(page.locator('.upl').getByRole('alert')).toContainText('too many details');
  const gap = await page.evaluate(() => window.longest); console.log(`message after ${Date.now() - start} ms, longest standstill ${Math.round(gap)} ms`); expect(gap).toBeLessThan(1500);
});

test('a PDF with several pages asks which one shows the plant', async ({ page }, info) => {
  await page.goto('/#/drawings'); await choose(page, 'tests/plans/manual.pdf'); const ask = page.getByRole('group', { name: 'Choose a page' }); await expect(ask).toContainText('3 pages');
  await expect(ask.getByRole('button')).toHaveCount(3); await expect.poll(() => ask.locator('img').evaluateAll((all) => all.every((i) => i.naturalWidth > 100))).toBe(true); await ask.scrollIntoViewIfNeeded(); await shot(page, info, '1-pages');
  await press(page, 'Page 1'); await expect(page.locator('.upl').getByRole('alert')).toContainText('No lines'); await shot(page, info, '2-wrong-page');
  await press(page, 'Choose another page'); await press(page, 'Page 2'); await expect(page.locator('.read')).toContainText('Read from your PDF file'); await press(page, 'Skip'); await checking(page);
  await expect(page.locator('.ed-problems')).toContainText('Only page 2 was read'); await expect(page.locator('.editor')).toContainText('P-11A'); await shot(page, info, '3-check');
});

test('a scan is sent to the AI service only after somebody agreed', async ({ page }, info) => {
  const skid = JSON.parse(fs.readFileSync('fixtures/skid/graph.json')), sent = []; let answer = { status: 200, body: answerFor(skid) };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await page.route(`${SUPABASE}/**`, (route) => { const q = route.request(); if (q.method() === 'POST') sent.push(q.postDataBuffer().length); return route.fulfill({ status: 200, headers: cors, json: q.method() === 'GET' ? { ready: true } : answer }); });
  answer = { error: 'visitor' }; await page.goto(`${CONNECTED}#/drawings`); await choose(page, 'fixtures/skid/drawing-scan.jpg');
  const ask = page.getByRole('group', { name: 'Read this picture' }); await expect(ask).toContainText('sent to an AI service'); expect(sent).toEqual([]); await ask.scrollIntoViewIfNeeded(); await shot(page, info, '1-ask');
  await press(page, 'Send and read'); await expect(page.locator('.upl').getByRole('alert')).toContainText('limit of drawings for today'); expect(sent.length).toBe(1);
  const { derived, ...graph } = skid; answer = { graph: { ...graph, equipment: graph.equipment.filter((e) => !e.standby), lines: graph.lines.filter((l) => !l.standby) }, uncertain: [] };
  await choose(page, 'fixtures/skid/drawing-scan.jpg'); await press(page, 'Send and read'); await expect(page.locator('.read')).toContainText('Read from your picture by AI'); await checking(page); expect(sent.length).toBe(2);
});

test('with an account an uploaded drawing is stored only with the tick', async ({ page, context }, info) => {
  const fake = new FakeSupabase(); fake.add('anna@example.com'); await fake.serve(context);
  await page.goto(`${CONNECTED}#/sign-in`); await page.getByLabel('Email').fill('anna@example.com'); await page.getByLabel('Password').fill('long enough 1'); await press(page, 'Sign in'); await expect(page.getByLabel('Choose a drawing')).toBeAttached();
  await choose(page, 'tests/plans/osmosis.pdf'); await press(page, 'Skip'); await checking(page); await press(page, 'Build the plant'); await ready(page);
  const tick = page.getByRole('checkbox', { name: /Store my drawing/ }); await expect(tick).not.toBeChecked();
  await press(page, 'Save'); await expect(page.getByText('Saved in your account.')).toBeVisible(); expect(fake.drawings.size).toBe(0);
  await tick.check(); await press(page, 'Save'); await expect.poll(() => fake.drawings.size).toBe(1); await expect(page.getByText('Saved in your account.')).toBeVisible(); await shot(page, info, '1-saved');
  const [stored] = fake.drawings.values(); expect(stored.type).toBe('image/png'); expect(stored.body.subarray(1, 4).toString()).toBe('PNG');
});
