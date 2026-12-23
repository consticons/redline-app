// Labels, speed and the folder the app is published in.
import { test, expect } from '@playwright/test';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';

let problems;
test.beforeEach(({ page }) => { problems = []; page.on('console', (m) => m.type() === 'error' && problems.push(m.text())); page.on('pageerror', (e) => problems.push(e.message)); });
test.afterEach(() => expect(problems).toEqual([]));

const ready = async (page) => { await expect(page.locator('.read')).toHaveCount(0, { timeout: 90_000 }); await expect(page.locator('.fold input')).toHaveValue('100'); };
const flat = async (page) => { await page.getByRole('button', { name: 'Drawing', exact: true }).click(); await expect(page.locator('.fold input')).toHaveValue('0'); };

test('in a crowded plant the labels stay near their machines, and none covers another', async ({ page }) => {
  await page.goto('/#/plant/hydrogen'); await ready(page);
  await page.getByRole('button', { name: 'Stop the weakest point' }).click();
  await expect(page.locator('.tag.bad', { hasText: 'E-501' })).toBeAttached(); // the last reason has arrived
  await page.waitForTimeout(1500);
  const seen = await page.locator('.tag').evaluateAll((all) => all.filter((t) => +t.style.opacity > 0.5).map((t) => { const b = t.getBoundingClientRect(); return { tag: t.firstChild.textContent, up: parseFloat(t.style.getPropertyValue('--s')), x: b.x, y: b.y, r: b.right, b: b.bottom }; }));
  expect(seen.length).toBeGreaterThan(1); expect(seen.length).toBeLessThanOrEqual(8);
  expect(seen.map((t) => t.tag)).toContain('K-501'); // the failed one is never left out
  for (const t of seen) expect(t.up, t.tag).toBeLessThanOrEqual(88);
  for (const a of seen) for (const b of seen) if (a !== b) expect(a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b, `${a.tag} on ${b.tag}`).toBe(false);
});

test('the flat drawing frames the failed machine and shades the ones that stopped', async ({ page }) => {
  await page.goto('/#/plant/skid'); await ready(page);
  await page.getByRole('button', { name: 'Stop the weakest point' }).click();
  await expect(page.locator('.stops i')).toHaveCount(0); // only on the drawing
  await flat(page);
  await expect(page.locator('.stops .failed')).toHaveAttribute('data-t', 'P-701');
  await expect(page.locator('.stops [data-t="E-701"]')).toBeVisible();
  await page.getByRole('button', { name: /^Start .*again/ }).click();
  await expect(page.locator('.stops i')).toHaveCount(0);
});

test('a drawing at rest is not drawn again and again, and still reacts', async ({ page }) => {
  await page.addInitScript(() => { window.frames3d = 0; const clear = WebGL2RenderingContext.prototype.clear; let at = 0; WebGL2RenderingContext.prototype.clear = function (...a) { const t = document.timeline.currentTime; if (t !== at) { at = t; window.frames3d++; } return clear.apply(this, a); }; });
  await page.goto('/#/plant/skid'); await ready(page); await flat(page);
  await page.waitForTimeout(2500); // the camera comes to rest
  const calls = () => page.evaluate(() => window.frames3d);
  const a = await calls(); await page.waitForTimeout(4000); const rest = await calls() - a;
  expect(rest).toBeLessThanOrEqual(5); // one picture a second. Without the pause even the slow software 3D here draws more
  await page.getByRole('button', { name: 'Stop the weakest point' }).click();
  await expect(page.locator('.stops .failed')).toHaveCount(1);
  await expect.poll(async () => await calls() - a - rest).toBeGreaterThan(rest);
});

test('the published folder: everything loads below /redline-app/, and the first screen stays light', async ({ page }) => {
  const kinds = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }, missing = [], asked = [];
  const server = http.createServer((q, r) => {
    const u = q.url.split('?')[0], file = u.startsWith('/redline-app/') && path.join('dist', u.slice(13) || 'index.html'); asked.push(u);
    if (!file || !fs.existsSync(file)) { missing.push(u); return r.writeHead(404).end(); }
    r.writeHead(200, { 'content-type': kinds[path.extname(file)] ?? 'application/octet-stream' }); fs.createReadStream(file).pipe(r);
  });
  await new Promise((go) => server.listen(0, go));
  try {
    const html = fs.readFileSync('dist/index.html', 'utf8'), first = html.match(/src="\.\/(assets\/[^"]+\.js)"/)[1];
    expect(fs.statSync(path.join('dist', first)).size).toBeLessThan(60_000); // the 3D engine is not part of it
    await page.goto(`http://localhost:${server.address().port}/redline-app/`);
    await page.getByRole('link', { name: 'Try it without an account' }).click();
    await page.getByRole('link', { name: 'Heating skid' }).click(); await ready(page);
    await page.reload(); await ready(page);
    await page.getByRole('link', { name: /^Check/ }).click();
    await expect(page.getByRole('heading', { name: 'Check the drawing' })).toBeVisible();
    expect(missing).toEqual([]); expect(asked.length).toBeGreaterThan(10);
  } finally { server.closeAllConnections(); server.close(); }
});
