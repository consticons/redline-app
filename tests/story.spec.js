// The whole story for all five examples: pick, read, 3D, failure, fix.
import { test, expect } from '@playwright/test';

const PLANTS = [['Heating skid', 'P-701', 'P-701B'], ['Data center cooling', 'P-201', 'P-201B'], ['Pharma bioreactor', 'K-301', 'K-301B'], ['Distillation column', 'P-402', 'P-402B'], ['Hydrogen electrolysis', 'K-501', 'K-501B']];
let problems;
test.beforeEach(({ page }) => { problems = []; page.on('console', (m) => m.type() === 'error' && problems.push(m.text())); page.on('pageerror', (e) => problems.push(e.message)); });
test.afterEach(() => expect(problems).toEqual([]));

const out = (page) => page.locator('.meter b');
const ready = async (page) => { await expect(page.locator('.read')).toHaveCount(0, { timeout: 90_000 }); await expect(page.locator('.fold input')).toHaveValue('100'); };
// the line under a label points at its machine
const pointedAt = (tag) => tag.evaluate((t) => { const b = t.getBoundingClientRect(), v = (k) => parseFloat(t.style.getPropertyValue(k)); return { x: b.x + v('--l'), y: b.bottom + v('--s') + 12 }; });

for (const [name, weak, spare] of PLANTS) test(`${name}: from the drawing to the fix`, async ({ page }) => {
  await page.goto('/#/drawings');
  await page.getByRole('link', { name }).click();
  await expect(page.locator('.read')).toContainText('Example, prepared result');
  await ready(page);
  await expect(out(page)).toHaveText('100%');
  await page.getByRole('button', { name: 'Stop the weakest point' }).click();
  await expect(page.locator('.tag.bad', { hasText: weak })).toContainText('Failed');
  await expect(out(page)).toHaveText('0%');
  await page.getByRole('button', { name: /^Add a standby/ }).click();
  await expect(out(page)).toHaveText('100%');
  await expect(page.locator('.tag.ok', { hasText: spare })).toContainText('Standby takes over');
  await expect(page.locator('#answer')).toContainText('output is back at 100%');
  await page.getByRole('button', { name: /^Start .*again/ }).click();
  await expect(page.locator('.tag.bad')).toHaveCount(0);
});

test('a second machine gets a standby too, and the first one stays', async ({ page }) => {
  await page.goto('/#/plant/skid'); await ready(page);
  const list = page.locator('#rank');
  await list.getByRole('button', { name: /P-701/ }).click();
  await page.getByRole('button', { name: 'Add a standby feed pump' }).click();
  await expect(out(page)).toHaveText('100%');
  await list.getByRole('button', { name: /E-701/ }).click();
  await expect(out(page)).toHaveText('0%');
  await page.getByRole('button', { name: 'Add a standby heater' }).click();
  await expect(page.locator('.tag.ok', { hasText: 'E-701B' })).toBeVisible({ timeout: 90_000 });
  await expect(out(page)).toHaveText('100%');
  await expect(list).not.toContainText('P-701'); // still has its backup
  await list.getByRole('button', { name: /TV-701/ }).click();
  await expect(page.locator('#answer')).toContainText('no automatic fix for valves yet');
});

test('a failed tank stops the plant, and the other machines say why', async ({ page }) => {
  await page.goto('/#/plant/skid'); await ready(page);
  await page.getByRole('button', { name: 'Stop the weakest point' }).click();
  await expect(page.locator('.tag.bad', { hasText: 'E-701' })).toContainText('No process water');
  await page.getByRole('button', { name: 'Drawing', exact: true }).click();
  await expect(page.locator('.fold input')).toHaveValue('0');
  await page.waitForTimeout(1500); // the camera comes to rest
  const at = await pointedAt(page.locator('.tag.bad', { hasText: 'T-701' }));
  await page.mouse.click(at.x, at.y);
  await expect(page.locator('#answer')).toContainText('Water tank stopped.');
  await expect(out(page)).toHaveText('0%');
});

test('stopping the standby itself is explained correctly', async ({ page }) => {
  await page.goto('/#/plant/skid'); await ready(page);
  await page.getByRole('button', { name: 'Stop the weakest point' }).click();
  await page.getByRole('button', { name: 'Add a standby feed pump' }).click();
  await expect(out(page)).toHaveText('100%');
  await page.getByRole('button', { name: 'Drawing', exact: true }).click();
  await expect(page.locator('.fold input')).toHaveValue('0');
  await page.waitForTimeout(1500); // the camera comes to rest
  // both pumps stay visible: no label hides the failed one, and the label of the standby sits below that of the failed one
  const [ok, bad, pump] = [await page.locator('.tag.ok').boundingBox(), await page.locator('.tag.bad').boundingBox(), await page.locator('.stops .failed').boundingBox()];
  const apart = (a, b) => a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height;
  expect(apart(ok, bad) && apart(ok, pump) && apart(bad, pump)).toBe(true); expect(ok.y).toBeGreaterThan(bad.y);
  // both pumps stand above each other. A label below its pump leaves it free as well.
  const x = pump.x + pump.width / 2, under = x > ok.x && x < ok.x + ok.width, at = { x, y: under ? ok.y - 16 : ok.y + ok.height / 2 };
  await page.mouse.click(at.x, at.y);
  await expect(page.locator('#answer')).toContainText('Standby feed pump stopped. Nothing else changes');
});

test('the slider goes from the plant to its drawing and back', async ({ page }) => {
  await page.goto('/#/plant/skid'); await ready(page);
  const slider = page.getByRole('slider', { name: 'From the drawing to the plant' });
  await slider.focus(); await page.keyboard.press('Home');
  await expect(slider).toHaveValue('0');
  await expect(page.locator('.labui')).toHaveClass(/paper/);
  await page.getByRole('button', { name: 'Plant', exact: true }).click();
  await expect(slider).toHaveValue('100');
  await expect(page.locator('.labui')).not.toHaveClass(/paper/);
});

test('leaving while the drawing is read causes no trouble', async ({ page }) => {
  await page.goto('/#/plant/cooling');
  await expect(page.locator('.read')).toBeVisible();
  await page.goto('/#/plant/skid');
  await expect(page.locator('.read h1')).toHaveText('Heating skid');
  await ready(page);
});
