// Several parts down at the same time. One failure alone works as before.
import { test, expect } from '@playwright/test';

let problems;
test.beforeEach(({ page }) => { problems = []; page.on('console', (m) => m.type() === 'error' && problems.push(m.text())); page.on('pageerror', (e) => problems.push(e.message)); });
test.afterEach(() => expect(problems).toEqual([]));

const out = (page) => page.locator('.meter b'), says = (page) => page.locator('#answer');
const act = (page, name) => page.locator('.actions').getByRole('button', { name }).click();
const open = async (page, id) => { await page.goto(`/#/plant/${id}`); await expect(page.locator('.read')).toHaveCount(0, { timeout: 90_000 }); await expect(page.locator('.fold input')).toHaveValue('100'); };
const failed = (page, tag) => expect(page.locator('.tag.bad', { hasText: 'Failed' }).filter({ hasText: tag })).toHaveCount(1);
const inList = (page, tag) => page.locator('#rank button', { hasText: tag }).evaluate((b) => b.click()); // a phone shows only the first two

test('two machines in a row: one standby is not enough, two are', async ({ page }) => {
  await open(page, 'skid');
  await act(page, 'Stop the weakest point');
  await act(page, /^Stop another/);
  await expect(says(page)).toContainText('P-701 stays stopped');
  await inList(page, 'E-701');
  await failed(page, 'P-701'); await failed(page, 'E-701');
  await act(page, 'Add a standby feed pump');
  await expect(says(page)).toContainText('stays at 0%, because E-701 is still down');
  await expect(page.locator('.tag.bad', { hasText: 'P-701B' })).toHaveCount(1); // it has nothing to pump
  await act(page, 'Take the standby out'); // nothing gets better by that, not even for a moment
  await expect(says(page)).toContainText('The output stays at 0%.');
  for (let i = 0; i < 8; i++) { expect(await out(page).textContent()).toBe('0%'); await page.waitForTimeout(150); }
  await act(page, 'Add a standby feed pump'); await act(page, 'Add a standby heater');
  await expect(page.locator('.tag.ok', { hasText: 'E-701B' })).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('.tag.ok', { hasText: 'P-701B' })).toBeVisible(); // both stand in
  await expect(out(page)).toHaveText('100%');
  await act(page, 'Start all again');
  await expect(page.locator('.tag.bad')).toHaveCount(0);
  await expect(out(page)).toHaveText('100%');
});

test('two chillers: one standby replaces one of them, and each can start again', async ({ page }) => {
  await open(page, 'cooling');
  await inList(page, 'CH-101'); await expect(out(page)).toHaveText('60%');
  await act(page, /^Stop another/); await inList(page, 'CH-102');
  await expect(out(page)).toHaveText('0%');
  await inList(page, 'CH-101');
  await expect(says(page)).toContainText('CH-101 runs again. The output rises to 60%. CH-102 is still down.');
  await expect(out(page)).toHaveText('60%'); await expect(page.locator('.tag.bad')).toHaveCount(1);
  await act(page, /^Stop another/); await inList(page, 'CH-101');
  await act(page, 'Add a standby chiller');
  await expect(says(page)).toContainText('rises to 60%', { timeout: 90_000 });
  await expect(out(page)).toHaveText('60%');
  for (const t of ['CH-101', 'CH-102']) await expect(page.locator('#rank button', { hasText: t })).toBeVisible(); // also on a phone
});

test('without asking for several, the next click still replaces the failure', async ({ page }) => {
  await open(page, 'skid');
  await act(page, 'Stop the weakest point'); await failed(page, 'P-701');
  await act(page, /^Stop another/); await page.keyboard.press('Enter'); // changed my mind
  await expect(says(page)).toContainText('Feed pump stopped.');
  await inList(page, 'E-701');
  await failed(page, 'E-701'); await expect(says(page)).toContainText('Heater stopped.');
  await expect(page.locator('.tag.bad', { hasText: 'Failed' })).toHaveCount(1);
  await act(page, /^Stop another/); await inList(page, 'TV-701');
  await expect(says(page)).toContainText('no automatic fix for TV-701 yet');
  await expect(page.locator('.actions').getByRole('button', { name: /^Add/ })).toHaveCount(0);
});
