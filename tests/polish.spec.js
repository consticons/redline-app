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
  await expect(page.locator('.tag.bad', { hasText: 'Waits for' }).first()).toBeAttached(); // the reasons have arrived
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
  await expect(page.locator('.stops polygon')).toHaveCount(0); // only on the drawing
  await flat(page);
  await expect(page.locator('.stops .failed')).toHaveAttribute('data-t', 'P-701');
  await expect(page.locator('.stops [data-t="E-701"]')).toBeVisible();
  // the frame stays around its machine when the drawing is turned
  const frame = page.locator('.stops .failed'), before = await frame.getAttribute('points'), at = await page.locator('canvas.view').boundingBox();
  await page.mouse.move(at.x + at.width * 0.3, at.y + at.height * 0.42); await page.mouse.down(); await page.mouse.move(at.x + at.width * 0.45, at.y + at.height * 0.42, { steps: 4 }); await page.mouse.up();
  await expect.poll(() => frame.getAttribute('points')).not.toBe(before);
  await page.waitForTimeout(2000);
  const p = (await frame.getAttribute('points')).split(' ').map((q) => q.split(',').map(Number)), side = (i) => Math.hypot(p[i][0] - p[(i + 1) % 4][0], p[i][1] - p[(i + 1) % 4][1]);
  expect(Math.abs(side(0) - side(1)) / side(0)).toBeLessThan(0.1); // a pump is a square, turned or not
  expect(Math.abs(p[0][1] - p[1][1])).toBeGreaterThan(side(0) * 0.06); // and it did turn
  await page.getByRole('button', { name: /^Start .*again/ }).click();
  await expect(page.locator('.stops polygon')).toHaveCount(0);
});

test('on the flat drawing no label touches another machine', async ({ page }) => {
  for (const id of ['distillation', 'cooling']) {
    await page.goto('/#/plant/' + id); await ready(page); await flat(page);
    for (const i of [0, 2]) {
      await page.locator('#rank button').nth(i).evaluate((b) => b.click()); await page.locator('.p-do button').last().click(); await expect(page.locator('.stops .failed')).toHaveCount(1); await page.waitForTimeout(2500);
      const { shown, touching } = await page.evaluate(() => {
        const labels = [...document.querySelectorAll('.tag')].filter((t) => +t.style.opacity > 0.5).map((t) => [t.firstChild.textContent, t.getBoundingClientRect()]), marks = [...document.querySelectorAll('.stops polygon')].map((m) => [m.dataset.t, m.getBoundingClientRect()]);
        const failed = [...document.querySelectorAll('.stops .failed')].map((m) => m.dataset.t); // its label always gets the best place there is, free or not
        return { shown: labels.length, touching: labels.filter(([a]) => !failed.includes(a)).flatMap(([a, p]) => marks.filter(([b, q]) => a !== b && p.x < q.right - 3 && p.right > q.x + 3 && p.y < q.bottom - 3 && p.bottom > q.y + 3).map(([b]) => `${a} on ${b}`)) };
      });
      expect(shown).toBeGreaterThan(0); expect(touching, id + i).toEqual([]);
    }
  }
});

test('one row opens the reasons of all stopped machines', async ({ page }) => {
  await page.goto('/#/plant/hydrogen'); await ready(page); const why = page.locator('.why');
  await expect(why).toBeHidden();
  await page.locator('#rank button').first().click(); await page.locator('.p-do button').first().click(); await expect(page.locator('#rank .down')).toHaveCount(1);
  await expect(why).toContainText('machines stand still'); const n = +(await why.textContent()).match(/^\d+/)[0];
  await why.click(); const list = page.getByRole('dialog', { name: 'Why the machines stand still' }); await expect(list).toBeVisible();
  await expect(list.locator('li')).toHaveCount(n + 1); await expect(list.locator('li').first()).toContainText('Failed');
  for (const text of await list.locator('em').allTextContents()) expect(text.length).toBeGreaterThan(5);
  expect(await list.evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0);
  await list.getByRole('button', { name: 'Close' }).click(); await expect(list).toBeHidden();
  await page.locator('#rank .down').click(); await page.locator('.p-do button').first().click(); await expect(why).toBeHidden();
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
    await page.locator('#nav').getByRole('link', { name: /^Correct/ }).click();
    await expect(page.getByRole('heading', { name: 'Correct the drawing' })).toBeVisible();
    expect(missing).toEqual([]); expect(asked.length).toBeGreaterThan(10);
  } finally { server.closeAllConnections(); server.close(); }
});

test('text never runs through the logo when a page is scrolled', async ({ page }) => {
  await page.goto('/#/drawings'); await expect(page.locator('.upl')).toBeVisible();
  const colour = () => page.locator('#bar').evaluate((n) => getComputedStyle(n).backgroundColor);
  await page.evaluate(() => scrollTo(0, 300)); await expect.poll(colour).toBe('rgb(255, 255, 255)');
  await page.evaluate(() => scrollTo(0, 0)); await expect.poll(colour).toBe('rgba(0, 0, 0, 0)');
});

test('the buttons of a failure keep their words whole in every window', async ({ page }) => {
  await page.goto('/#/plant/skid'); await ready(page);
  await page.getByRole('button', { name: 'Stop the weakest point' }).click();
  await page.getByRole('button', { name: 'Add a standby feed pump' }).click(); await expect(page.locator('.tag.ok')).toBeAttached();
  for (const [width, height] of [[1440, 900], [1240, 800], [1024, 768], [844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.locator('.actions .btn').evaluateAll((all) => Math.max(...all.map((b) => b.offsetHeight))), { message: `${width} x ${height}` }).toBeLessThanOrEqual(56);
  }
});

test('in an own drawing a stopped machine names the part it waits for, also when pointed at', async ({ page, hasTouch }) => {
  await page.goto('/#/drawings'); await page.locator('input[type=file]').setInputFiles('tests/plans/osmosis.pdf');
  await expect(page).toHaveURL(/#\/plant\/p-/, { timeout: 60_000 }); await ready(page);
  await page.getByRole('button', { name: 'Stop the weakest point' }).click();
  await expect(page.locator('.tag.bad', { hasText: 'Waits for feed pump' }).first()).toBeAttached(); // not "No flow from" itself
  for (const text of await page.locator('.tag.bad').allTextContents()) expect(text).toMatch(/Failed$|Waits for feed pump$|(Fills up|Runs empty) over time$/); // a tank lasts a while
  if (hasTouch) return;
  await page.locator('#rank button', { hasText: 'P-104' }).hover();
  await expect(page.locator('.tag.bad', { hasText: 'P-104' })).toContainText('Waits for feed pump');
});

test('the tools of the editor stay beside the list in a low window', async ({ page, hasTouch }) => {
  test.skip(hasTouch);
  await page.goto('/#/check/cooling');
  for (const [width, height] of [[1440, 500], [1280, 560], [1000, 620], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => { const a = await page.locator('.ed-look').boundingBox(), b = await page.locator('.ed-r').boundingBox(), s = await page.locator('.ed-look').evaluate((n) => n.scrollWidth - n.clientWidth); return a.x + a.width <= b.x && s <= 1; }, { message: `${width} x ${height}` }).toBe(true);
  }
});

test('a phone held sideways can build the plant from the editor', async ({ page, hasTouch }) => {
  test.skip(!hasTouch);
  await page.setViewportSize({ width: 844, height: 390 }); await page.goto('/#/check/skid');
  await page.locator('.ed-foot .btn').tap(); // fails if something covers it
  await ready(page);
});
