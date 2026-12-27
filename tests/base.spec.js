import { test, expect } from '@playwright/test';
import { stop } from './helpers.js';

let problems;
test.beforeEach(({ page }) => {
  problems = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
});
test.afterEach(() => expect(problems).toEqual([]));

// the drawing has been marked and has become the plant
const ready = async (page) => { await expect(page.locator('.read')).toHaveCount(0, { timeout: 90_000 }); await expect(page.locator('.fold input')).toHaveValue('100'); };

test('from the first screen to a stopped pump', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText(/sign in/i)).toHaveCount(0); // accounts are not connected
  await page.getByRole('link', { name: 'Try it without an account' }).click();
  await page.getByRole('link', { name: 'Heating skid' }).click();
  await ready(page);
  await expect(page.locator('.meter b')).toHaveText('100%');

  await page.locator('#rank').getByRole('button', { name: /P-701/ }).click(); // picks it, nothing stops yet
  await expect(page.locator('.meter b')).toHaveText('100%');
  await page.getByRole('button', { name: 'Stop P-701' }).click();
  await expect(page.locator('.meter b')).toHaveText('0%');
  await expect(page.locator('.tag', { hasText: 'P-701' })).toContainText('Failed');
  await expect(page.locator('.actions button').first()).toBeFocused();
  await page.getByRole('button', { name: /^Start .*again/ }).click();
  await expect(page.locator('.meter b')).toHaveText('100%');
});

test('a reload stays on the plant, and going back works', async ({ page }) => {
  await page.goto('/#/plant/skid');
  await ready(page);
  await page.reload();
  await ready(page);
  await expect(page.getByRole('heading', { name: 'Heating skid' })).toBeVisible();
  await page.getByRole('link', { name: 'All drawings' }).click();
  await page.getByRole('link', { name: 'Heating skid' }).click();
  await ready(page);
});

test('wrong addresses give a message, never an empty page', async ({ page }) => {
  for (const [hash, text] of [['#/nowhere', 'This page does not exist'], ['#/plant/unknown', 'This plant is not here'], ['#/plant/%', 'This page does not exist']]) {
    await page.goto('/' + hash);
    await expect(page.getByRole('heading', { name: text })).toBeVisible();
  }
});

test('without WebGL there is a message', async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto('/#/plant/skid');
  await expect(page.getByRole('heading', { name: 'This browser cannot show 3D' })).toBeVisible();
  problems = problems.filter((p) => !/WebGL/.test(p)); // three.js reports this itself
});
