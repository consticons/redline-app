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
  await page.getByRole('alert').getByRole('link', { name: 'Open the drawing' }).click();
  await expect(page.getByRole('heading', { name: 'Correct the drawing' })).toBeVisible();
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
  const at = async (x, y) => { const b = await page.locator('.ed-paper').boundingBox(); return { x: b.x + (x / 1600) * b.width, y: b.y + (y / 900) * b.height }; };
  const swipe = async (from, dx, dy) => { await send('touchStart', from); for (let i = 1; i <= 8; i++) await send('touchMove', { x: from.x + (dx * i) / 8, y: from.y + (dy * i) / 8 }); await send('touchEnd'); };
  const middle = () => page.locator('.ed-grip').evaluate((n) => [parseFloat(n.style.left) * 16, parseFloat(n.style.top) * 9]);
  await swipe(await at(130, 200), 0, -60);
  await expect(undo).toBeDisabled();
  await page.evaluate(() => scrollTo(0, 0));
  const tank = await at(130, 200); await page.touchscreen.tap(tank.x, tank.y);
  await expect(page.getByRole('heading', { name: 'T-401' })).toBeVisible();
  await page.waitForTimeout(400); const unit = 1600 / (await page.locator('.ed-paper').boundingBox()).width; expect(unit).toBeLessThan(2.5); // the drawing has come closer
  await swipe(await at(130, 200), 40, 40);
  await expect(undo).toBeEnabled();
  const [x, y] = await middle(); expect(Math.abs(x - 130 - 40 * unit)).toBeLessThan(12); expect(Math.abs(y - 200 - 40 * unit)).toBeLessThan(12);
  await page.getByRole('button', { name: 'Show the corrected' }).click();
  await expect(page.getByRole('button', { name: 'Show the original' })).toBeVisible();
  await undo.click();
  await expect.poll(async () => Math.round((await middle())[0])).toBe(130);
});

test('broken and huge files give a clear message, never an empty page', async ({ page }) => {
  const lines = (n) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">${'<path d="M1 1H40V30" fill="none" stroke="#000"/>'.repeat(n)}</svg>`;
  await page.goto('/#/drawings');
  for (const [name, text, says] of [
    ['empty.pdf', '', 'This file is empty.'], ['half.pdf', '%PDF-1.7\n1 0 obj', 'This PDF is damaged'], ['half.svg', '<svg xmlns="http://www.w3.org/2000/svg"><g>', 'This SVG file is damaged'],
    ['half.json', '{"equipment":[', 'This JSON file is damaged'], ['notes.txt', 'hello', 'This kind of file cannot be read'], ['deep.json', '['.repeat(200_000), 'This JSON file is damaged'],
    ['details.svg', lines(20_000), 'too many details'], ['huge.svg', lines(130_000), 'too large'], ['machines.json', `{"equipment":[${Array(200_000).fill('{"tag":"A","type":"pump","x":1,"y":1}')}],"lines":[]}`, 'at most 127'],
  ]) {
    await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
    await expect(page.locator('.up-error')).toContainText(says);
  }
  await expect(page.getByRole('button', { name: 'Choose a file' })).toBeEnabled();
});

test('the drawing and its labels stay above the panel of a phone', async ({ page, hasTouch }) => {
  test.skip(!hasTouch);
  await page.goto('/#/plant/cooling'); await ready(page);
  await page.getByRole('button', { name: 'Stop the weakest point' }).click();
  await page.locator('.actions').getByRole('button', { name: /^Add a standby/ }).click();
  await page.getByRole('button', { name: 'Drawing', exact: true }).click(); await expect(page.locator('.fold input')).toHaveValue('0');
  const label = page.locator('.tag.ok'), panel = page.locator('.lab-r');
  await expect(label).toContainText('P-201B');
  await expect.poll(async () => { const l = await label.boundingBox(), p = await panel.boundingBox(); return l.y + l.height < p.y; }).toBe(true);
});
