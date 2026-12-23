// Check and correct: the editor for machines, lines, types and names.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import { kept, keep } from './kept.js';

let problems;
test.beforeEach(({ page }) => { problems = []; page.on('console', (m) => m.type() === 'error' && problems.push(m.text())); page.on('pageerror', (e) => problems.push(e.message)); });
test.afterEach(() => expect(problems).toEqual([]));

const skid = () => JSON.parse(fs.readFileSync('fixtures/skid/graph.json'));
const open = async (page, id = 'skid') => { await page.goto(`/#/check/${id}`); await expect(page.locator('.ed-sheet')).toBeVisible(); };
const row = (page, tag) => page.locator('.ed-panel .ed-row').filter({ has: page.locator('b', { hasText: new RegExp(`^${tag}$`) }) });
const field = (page, k) => page.locator(`.ed-panel [data-k="${k}"]`);
const at = async (page, x, y) => { const b = await page.locator('.ed-paper').boundingBox(); return [b.x + (x / 1600) * b.width, b.y + (y / 900) * b.height]; };
const click = async (page, x, y) => page.mouse.click(...(await at(page, x, y)));
const out = (page) => page.locator('.meter b');
const built = async (page) => { await page.getByRole('button', { name: 'Build the plant' }).click(); await expect(page.locator('.read')).toHaveCount(0, { timeout: 90_000 }); await expect(page.locator('.fold input')).toHaveValue('100'); };
const saved = async (page) => (await kept(page, 'open/my-skid'))?.graph;

test('a deliberately wrong drawing is repaired, built and still tells the story', async ({ page }) => {
  const g = skid(), by = (id) => g.lines.find((l) => l.id === id); // wrong type, a tag twice, a line to nowhere, a lost branch
  for (const k of ['services', 'needs', 'product']) delete g[k];
  g.equipment.find((e) => e.tag === 'E-701').type = 'generic';
  g.equipment.find((e) => e.tag === 'F-701B').tag = 'F-701A'; by('W-703').to.tag = by('W-705').from.tag = 'F-701A';
  by('W-701').to = { tag: 'P-999', port: 'in' }; by('W-703').from = { line: 'W-999' };
  await page.goto('/'); await keep(page, 'open/my-skid', { base: 'skid', graph: g, uncertain: [{ where: 'T-702', text: 'Could be another tag.' }], corrected: true });
  await open(page);
  await expect(page.locator('.ed-left')).toContainText('must be corrected first');
  await page.getByRole('button', { name: 'Build the plant' }).click(); // leads to the first problem instead
  await expect(page.locator('.ed-back')).toBeVisible(); await page.locator('.ed-back').click();

  await page.locator('.ed-problem button', { hasText: 'This tag appears twice' }).click();
  await field(page, 'tag').fill('F-701B'); await field(page, 'tag').press('Enter'); await page.locator('.ed-back').click();
  await page.locator('.ed-problem button', { hasText: 'P-999' }).click();
  await field(page, 'to').selectOption('m:P-701'); await page.locator('.ed-back').click();
  await page.locator('.ed-problem button', { hasText: 'W-999' }).click();
  await field(page, 'from').selectOption('l:W-702'); await page.locator('.ed-back').click();
  await page.locator('.ed-problem button', { hasText: 'Unknown symbol' }).click();
  await field(page, 'type').selectOption('hx'); await page.locator('.ed-back').click();
  await expect(page.locator('.ed-problem', { hasText: 'E-701' })).toContainText('They were guessed'); // two circuits, so it asks
  for (const tag of ['E-701', 'T-702']) await page.locator('.ed-problem', { hasText: tag }).locator('.ed-ok').click();
  await expect(page.locator('.ed-problems h2')).toHaveText('Nothing left to look at');

  await built(page);
  await expect(page.locator('.lab-l')).toContainText('Example, corrected by you');
  await page.getByRole('button', { name: 'Stop the weakest point' }).click();
  await expect(out(page)).toHaveText('0%');
  await page.getByRole('button', { name: /^Add a standby/ }).click();
  await expect(out(page)).toHaveText('100%');
  await page.reload(); await expect(page.locator('.lab-l')).toContainText('Example, corrected by you', { timeout: 90_000 });
});

test('names, undo, a reload and starting over', async ({ page }) => {
  await open(page); await row(page, 'P-701').click();
  await field(page, 'tag').fill('T-701'); await field(page, 'tag').press('Enter');
  await expect(page.locator('.ed-err').first()).toHaveText('T-701 is already taken.');
  await field(page, 'tag').fill('P-9'); await page.locator('.ed-back').click(); // the click right after typing still counts
  await expect(row(page, 'P-9')).toBeVisible();
  expect((await saved(page)).lines.find((l) => l.id === 'W-701').to.tag).toBe('P-9');
  await page.reload(); await expect(row(page, 'P-9')).toBeVisible();
  await row(page, 'P-9').click(); await field(page, 'name').fill('<b>Main</b> pump'); await field(page, 'name').press('Tab');
  await expect(field(page, 'type')).toBeFocused(); await page.locator('.ed-back').click();
  await expect(row(page, 'P-9')).toContainText('<b>Main</b> pump'); // text, never HTML
  await page.locator('.ed-bar').getByRole('button').nth(2).click(); await expect(field(page, 'name')).toHaveValue('Feed pump'); // undo shows what it changed
  await page.locator('.ed-bar').getByRole('button').nth(3).click(); await expect(row(page, 'P-9')).toContainText('Main');
  await page.getByRole('button', { name: 'Start over' }).click(); await expect(row(page, 'P-701')).toBeVisible();
  await built(page); await expect(page).toHaveURL(/plant\/skid$/); // nothing is corrected any more
  await expect(page.locator('.lab-l')).toContainText('Example, prepared result');
});

test('delete, add and connect on the drawing', async ({ page }, info) => {
  await open(page); await click(page, 760, 640);
  await expect(page.locator('.ed-panel h1')).toHaveText('F-701B');
  await page.getByRole('button', { name: 'Delete this machine' }).click();
  await expect(page.locator('.ed-said')).toHaveText('F-701B deleted. 2 lines now have an open end.');
  await expect(page.locator('.ed-problem')).toHaveCount(2);
  await page.getByRole('button', { name: 'Add a machine' }).click(); await page.getByLabel('Which machine').selectOption('filter');
  await click(page, 760, 700); await expect(page.locator('.ed-panel h1')).toHaveText('F-702');
  for (const [line, side] of [['W-703', 'to'], ['W-705', 'from']]) {
    await page.locator('.ed-back').click(); await page.locator('.ed-problem button', { hasText: line }).click(); await field(page, side).selectOption('m:F-702');
  }
  await page.locator('.ed-back').click(); await expect(page.locator('.ed-problem')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add a line', exact: true }).click(); await click(page, 220, 400); await click(page, 1400, 400);
  await expect(page.locator('.ed-panel h1')).toHaveText('L-701');
  const g = await saved(page), l = g.lines.at(-1); expect([l.from.tag, l.to.tag]).toEqual(['T-701', 'T-702']);
  await page.getByRole('button', { name: 'Delete this line' }).click(); await expect(page.locator('.ed-said')).toHaveText('L-701 deleted.');

  await click(page, 480, 620); await expect(page.locator('.ed-panel h1')).toHaveText('P-701');
  await page.locator('.ed-sheet').focus(); await page.keyboard.press('ArrowDown');
  await expect.poll(async () => (await saved(page)).equipment[1].y).toBe(630);
  if (info.project.name === 'phone') return; // a finger scrolls, dragging needs a mouse
  await page.mouse.move(...(await at(page, 480, 630))); await page.mouse.down(); await page.mouse.move(...(await at(page, 430, 730)), { steps: 5 }); await page.mouse.up();
  const e = (await saved(page)).equipment[1]; expect(Math.abs(e.x - 430) + Math.abs(e.y - 730)).toBeLessThan(12);
});

test('the answer to a question changes the result', async ({ page }) => {
  await open(page);
  const q = page.getByRole('group', { name: 'Can F-701A run the plant alone?' });
  await expect(q.getByRole('button', { name: 'No' })).toHaveAttribute('aria-pressed', 'true');
  await q.getByRole('button', { name: 'Yes' }).click(); await expect(q.getByRole('button', { name: 'Yes' })).toHaveAttribute('aria-pressed', 'true');
  await expect(q.getByRole('button', { name: 'Yes' })).toBeFocused();
  await row(page, 'P-701').click(); await expect(field(page, 'mtbf')).toHaveValue('4'); await field(page, 'mtbf').fill('0'); await field(page, 'mtbf').press('Enter');
  await expect(page.locator('.ed-err', { hasText: 'Between' })).toBeVisible();
  await field(page, 'mtbf').fill('100'); await field(page, 'mtbf').press('Enter');
  await built(page);
  await expect(page.locator('#rank')).not.toContainText('F-701'); // each filter is enough now
  await expect(page.locator('#rank b').first()).toHaveText('TV-701');
});

test('every example opens without a complaint, and the plant leads to it', async ({ page }) => {
  for (const id of ['cooling', 'pharma', 'distillation', 'hydrogen']) { await open(page, id); await expect(page.locator('.ed-problems h2')).toHaveText('Nothing left to look at'); }
  await page.goto('/#/plant/skid'); await page.getByRole('link', { name: 'Check the drawing' }).or(page.getByRole('link', { name: 'Check', exact: true })).click();
  await expect(page.locator('.ed-panel h1')).toHaveText('Check the drawing');
  await page.goto('/#/check/unknown'); await expect(page.getByRole('heading', { name: 'This plant is not here' })).toBeVisible();
});

test('without its twin a filter carries the plant, and the numbers agree', async ({ page }) => {
  await open(page); await row(page, 'F-701B').click(); await page.getByRole('button', { name: 'Delete this machine' }).click();
  await expect(page.locator('.ed-panel h1')).toBeFocused();
  for (const id of ['W-703', 'W-705']) { await page.locator('.ed-problem button', { hasText: id }).click(); await page.getByRole('button', { name: 'Delete this line' }).click(); }
  await built(page); await expect(out(page)).toHaveText('100%'); await expect(page.locator('#rank')).toContainText('−100%');
  await page.getByRole('button', { name: 'Stop the weakest point' }).click(); await expect(out(page)).toHaveText('0%');
  await page.getByRole('button', { name: /^Add a standby/ }).click(); await expect(page.locator('#answer')).toContainText('output is back at 100%');
});

test('a plant that is too weak shows its real output', async ({ page }) => {
  await open(page); await row(page, 'P-701').click(); await field(page, 'capacity').fill('60'); await field(page, 'capacity').press('Enter');
  await expect(page.locator('.ed-problem')).toContainText('can carry only 60%');
  await built(page); await expect(out(page)).toHaveText('60%'); await expect(page.locator('.meter')).not.toHaveClass(/bad/); // red is for failures
});

test('the last correction counts even if you build at once, and lists work with the keyboard', async ({ page }) => {
  await open(page); await row(page, 'E-701').click();
  await field(page, 'type').focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Tab');
  await expect(page.locator('.ed-problem')).toHaveCount(0); expect((await saved(page))?.equipment.find((e) => e.tag === 'E-701').type ?? 'hx').toBe('hx');
  await page.locator('.ed-back').click(); await row(page, 'F-701B').click(); await field(page, 'tag').fill('F-701A');
  await page.getByRole('button', { name: 'Build the plant' }).click(); await expect(field(page, 'tag')).toBeFocused(); // refused, and it says why
  await expect(page.locator('.ed-err').first()).toHaveText('F-701A is already taken.');
  await field(page, 'tag').fill('F-709'); await page.getByRole('button', { name: 'Build the plant' }).click(); await expect(page).toHaveURL(/plant\/my-skid$/);
});

test('what the drawing does not say is asked, and the answers count', async ({ page }, info) => {
  await page.goto('/#/drawings'); await page.getByLabel('Choose a drawing').setInputFiles('tests/plans/two-waters.json'); await expect(page).toHaveURL(/#\/check\/p-/);
  const ask = (name) => page.getByRole('group', { name }), shot = async (name) => { await page.locator('.ed-ask h2').evaluate((n) => n.scrollIntoView()); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); await page.screenshot({ path: info.outputPath(`${name}.png`) }); };
  const pumps = ask('How many of these 3 does the plant need?'), waters = ask('Does the plant need both flows, from P-1/P-2/P-3 and from P-4?'), tanks = ask('What is lost without T-4?'), chosen = (q) => q.locator('[aria-pressed=true]');
  await expect(chosen(pumps)).toHaveText('All 3'); await expect(chosen(waters)).toHaveText('Both'); await expect(chosen(tanks)).toHaveText('A part'); await expect(page.locator('.ed-q.assumed')).toHaveCount(3); await shot('questions');
  await chosen(tanks).click(); await expect(tanks).not.toHaveClass(/assumed/); await expect(chosen(tanks)).toHaveText('A part'); // the marked one can be confirmed
  await tanks.getByRole('button', { name: 'Everything' }).click(); await expect(chosen(tanks)).toHaveText('Everything');
  await pumps.getByRole('button', { name: '2', exact: true }).click(); await expect(chosen(pumps)).toHaveText('2'); await expect(chosen(pumps)).toBeFocused();
  await waters.getByRole('button', { name: 'One is enough' }).click(); await expect(chosen(waters)).toHaveText('One is enough');
  await expect(page.locator('.ed-ask')).toContainText('All answers are given'); await shot('answered');
  await built(page); await expect(page.locator('#rank')).toContainText('T-4'); for (const t of ['P-1', 'P-2', 'P-3', 'P-4', 'T-5']) await expect(page.locator('#rank')).not.toContainText(t);
  await page.goBack(); await expect(chosen(waters)).toHaveText('One is enough'); await page.reload(); await expect(chosen(pumps)).toHaveText('2');
});

const own = async (page, plan) => { await page.goto('/#/drawings'); await page.locator('input[type=file]').setInputFiles(`tests/plans/${plan}`); await expect(page.locator('.ed-sheet')).toBeVisible({ timeout: 60_000 }); };
const point = (page, where) => page.locator('.ed-problem').filter({ has: page.locator('b', { hasText: new RegExp(`^${where}$`) }) });

test('an own plan is checked point by point, each with its own answers', async ({ page }) => {
  await own(page, 'steam.svg');
  await expect(page.locator('.ed-problems h2')).toHaveText('5 things to look at'); await expect(point(page, 'W-4')).toContainText('Steam boiler');
  await expect(page.locator('.ed-goal')).toContainText('The drawing shows 2 places'); // two open ends, it does not say which
  await point(page, 'L-11').getByRole('button', { name: 'Turn it around' }).click();
  await expect(page.locator('.ed-said')).toHaveText('L-11 now runs from L-10 to W-7.'); await expect(point(page, 'L-11')).toHaveCount(0);
  await page.locator('.ed-toast').getByRole('button', { name: 'Undo' }).click(); await expect(point(page, 'L-11')).toHaveCount(1);
  await point(page, 'L-11').locator('button').first().click(); await expect(page.locator('.ed-label')).toHaveText('Line from W-7 to L-10');
  await page.getByRole('button', { name: 'It is right' }).click(); await page.getByRole('button', { name: /^Next to look at/ }).click(); await expect(page.locator('.ed-panel h1')).toHaveText('WT-1');
  await page.getByRole('button', { name: 'Choose another type' }).click(); await expect(field(page, 'type')).toBeFocused();
  await page.locator('.ed-back').click(); for (let left = 4; left; left--) await page.locator('.ed-ok').first().click();
  await expect(page.locator('.ed-problems h2')).toHaveText('Nothing left to look at');
  await field(page, 'goal').selectOption({ label: 'Hot water, end of L-17' }); await expect(page.locator('.ed-goal')).toContainText('counts as lost output');
});

test('two streams of a heat exchanger are paired the other way', async ({ page }) => {
  await own(page, 'dairy.pdf'); await point(page, 'E-23').getByRole('button', { name: 'Pair them the other way' }).click();
  await expect(page.locator('.ed-said')).toHaveText('E-23: P-22 to T-25, and E-24 and back.'); await expect(point(page, 'E-23')).toHaveCount(0);
});

test('a line is pulled to another place, by mouse or finger', async ({ page, hasTouch }) => {
  await open(page); await page.locator('[data-k="list-line"]').click(); await row(page, 'W-706').click();
  const path = async () => (await saved(page))?.lines.find((l) => l.id === 'W-706').path, was = skid().lines.find((l) => l.id === 'W-706').path;
  await page.waitForTimeout(400); const b = await page.locator('.ed-pull').nth(1).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2, by = 60 * (await page.locator('.ed-paper').boundingBox()).width / 1600;
  if (hasTouch) { const cdp = await page.context().newCDPSession(page), send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints }); await send('touchStart', { x, y }); for (let i = 1; i < 6; i++) await send('touchMove', { x: x - (by * i) / 5, y }); await send('touchEnd'); }
  else { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - by, y, { steps: 5 }); await page.mouse.up(); }
  await expect(page.locator('.ed-said')).toContainText('W-706 has a new way'); const now = await path();
  expect(now[1][0]).toBe(was[1][0] - 60); expect([now[0], now.at(-1)]).toEqual([was[0], was.at(-1)]); // still connected
  await page.locator('.ed-toast').getByRole('button', { name: 'Undo' }).click(); await expect(page.locator('.ed-toast')).toBeHidden();
});

test('a phone comes closer to what is selected, and has room for the list when held sideways', async ({ page, hasTouch }) => {
  test.skip(!hasTouch); const wide = async () => (await page.locator('.ed-paper').boundingBox()).width;
  await open(page); const all = await wide(); await row(page, 'P-701').click(); await expect.poll(wide).toBeGreaterThan(all * 2);
  await page.getByRole('button', { name: 'Show the whole drawing' }).click(); await expect.poll(wide).toBeCloseTo(all, 0);
  await page.setViewportSize({ width: 844, height: 390 }); await open(page, 'cooling');
  const [sheet, panel, build] = await Promise.all(['.ed-sheet', '.ed-panel', '.ed-foot .btn'].map((s) => page.locator(s).boundingBox()));
  expect(sheet.x + sheet.width).toBeLessThanOrEqual(panel.x); expect(sheet.y + sheet.height).toBeLessThanOrEqual(390); expect(panel.height).toBeGreaterThan(240); expect(build.y + build.height).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: 'Add a machine' }).click(); await expect(page.getByRole('button', { name: 'Find a free spot' })).toBeInViewport({ ratio: 1 });
});

test('taking back while a line is held only lets go of it', async ({ page, hasTouch }) => {
  test.skip(hasTouch); await open(page); await page.locator('[data-k="list-line"]').click(); await row(page, 'W-703').click();
  const pull = async (by) => { const b = await page.locator('.ed-pull:not([hidden])').first().boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + by, b.y + b.height / 2 + by, { steps: 4 }); };
  const path = async () => String((await saved(page)).lines.find((l) => l.id === 'W-703').path);
  await pull(25); await page.mouse.up(); await expect(page.locator('.ed-said')).toContainText('new way'); const first = await path();
  await pull(25); await page.keyboard.press('Control+z'); await page.mouse.up(); expect(await path()).toBe(first);
  const b = await page.locator('.ed-pull:not([hidden])').first().boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.keyboard.press('Control+z'); // pressed, not moved yet
  await page.mouse.move(b.x + 80, b.y + 80, { steps: 3 }); await page.mouse.up(); expect(await path()).toBe(first);
  await page.keyboard.press('Control+z'); await expect(page.locator('.ed-bar').getByRole('button', { name: 'Redo' })).toBeEnabled(); await expect(page.locator('.ed-bar').getByRole('button', { name: 'Undo' })).toBeDisabled();
});

test('a plan built by hand delivers where it ends', async ({ page }) => {
  await page.goto('/#/drawings'); await page.locator('input[type=file]').setInputFiles('fixtures/skid/drawing-scan.jpg'); await page.getByRole('button', { name: 'Build it in the editor' }).click();
  await expect(page.locator('.ed-problems h2')).toHaveText('Start with a machine'); await expect(page.locator('.ed-left')).toContainText('must be corrected first');
  for (const [type, x, y] of [['tank', 200, 400], ['pump', 600, 600], ['tank', 1200, 400]]) { await page.getByRole('button', { name: 'Add a machine' }).click(); await page.getByLabel('Which machine').selectOption(type); await page.waitForTimeout(350); await click(page, x, y); }
  for (const pair of [[[200, 400], [600, 600]], [[600, 600], [1200, 400]]]) { await page.getByRole('button', { name: 'Add a line', exact: true }).click(); await page.waitForTimeout(350); for (const p of pair) await click(page, ...p); }
  await page.locator('.ed-back').click(); await expect(field(page, 'goal')).toHaveValue('T-102'); await expect(page.locator('.ed-problems h2')).toHaveText('Nothing left to look at');
});

test('an answer settles only its own point', async ({ page }) => {
  await own(page, 'diesel.svg'); const mine = point(page, 'L-5'); await expect(mine).toHaveCount(2);
  await mine.getByRole('button', { name: 'Turn it around' }).click(); await expect(mine).toHaveCount(1); await expect(mine).toContainText('No pipe size');
});
