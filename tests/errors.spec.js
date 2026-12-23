// What goes wrong on real devices: no 3D, a graphics card that gives up, a finger instead of a mouse.
import { test, expect } from '@playwright/test';

let problems;
test.beforeEach(({ page }) => { problems = []; page.on('console', (m) => m.type() === 'error' && problems.push(m.text())); page.on('pageerror', (e) => problems.push(e.message)); });
test.afterEach(() => expect(problems.filter((p) => !/Error creating WebGL context/.test(p))).toEqual([])); // three.js reports this itself

const ready = async (page) => { await expect(page.locator('.read')).toHaveCount(0, { timeout: 90_000 }); await expect(page.locator('.fold input')).toHaveValue('100'); };

test('without WebGL the drawing can still be corrected', async ({ page }) => {
  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...more) { return /webgl/.test(kind) ? null : get.call(this, kind, ...more); }; });
  await page.goto('/#/plant/skid');
  await expect(page.getByRole('heading', { name: 'This browser cannot show 3D' })).toBeVisible();
  await page.getByRole('alert').getByRole('link', { name: 'Check the drawing' }).click();
  await expect(page.getByRole('heading', { name: 'Check the drawing' })).toBeVisible();
});

test('when the graphics card gives up there is a message and a way back', async ({ page }) => {
  await page.goto('/#/plant/skid'); await ready(page);
  await page.evaluate(() => document.querySelector('canvas.view').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await expect(page.getByRole('heading', { name: 'The 3D view stopped' })).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await ready(page);
});

test('a finger moves the selected machine, and scrolls everywhere else', async ({ page, hasTouch }) => {
  test.skip(!hasTouch);
  await page.goto('/#/check/distillation');
  const sheet = page.locator('.ed-sheet'), undo = page.locator('.ed-bar').getByRole('button', { name: 'Undo' }); await expect(sheet).toBeVisible();
  const cdp = await page.context().newCDPSession(page), send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const at = async (x, y) => { const b = await sheet.boundingBox(); return { x: b.x + (x / 1600) * b.width, y: b.y + (y / 900) * b.height }; };
  const swipe = async (from, dx, dy) => { await send('touchStart', from); for (let i = 1; i <= 8; i++) await send('touchMove', { x: from.x + (dx * i) / 8, y: from.y + (dy * i) / 8 }); await send('touchEnd'); };
  const middle = () => page.locator('.ed-grip').evaluate((n) => [parseFloat(n.style.left) * 16, parseFloat(n.style.top) * 9]);
  await swipe(await at(130, 200), 0, -60);
  await expect(undo).toBeDisabled();
  await page.evaluate(() => scrollTo(0, 0));
  const tank = await at(130, 200); await page.touchscreen.tap(tank.x, tank.y);
  await expect(page.getByRole('heading', { name: 'T-401' })).toBeVisible();
  await swipe(await at(130, 200), 32, 32);
  await expect(undo).toBeEnabled();
  const [x, y] = await middle(); expect(Math.abs(x - 261)).toBeLessThan(12); expect(Math.abs(y - 331)).toBeLessThan(12);
  await page.getByRole('button', { name: 'Show the corrected' }).click();
  await expect(page.getByRole('button', { name: 'Show the original' })).toBeVisible();
  await undo.click();
  await expect.poll(async () => Math.round((await middle())[0])).toBe(130);
});
