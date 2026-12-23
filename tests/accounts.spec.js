// Saving, with and without an account. With TEST_SUPABASE_URL the same clicks go
// to a Supabase that really runs, tests that need a fault are left out then.
import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import fs from 'fs';
import { CONNECTED, FakeSupabase, RealSupabase } from './fake-supabase.js';
import { kept, keep } from './kept.js';

const REAL = !!process.env.TEST_SUPABASE_URL, fakeOnly = () => test.skip(REAL, 'needs the made-up service');
const LONG = 'long enough 1', skid = () => JSON.parse(fs.readFileSync('fixtures/skid/graph.json'));
let problems, allowed, fake, service;
test.beforeEach(async ({ page, context }) => {
  problems = []; allowed = []; fake = new FakeSupabase(); service = REAL ? new RealSupabase() : fake;
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text())); page.on('pageerror', (e) => problems.push(e.message));
  await service.serve(context);
});
test.afterEach(() => expect(problems.filter((p) => !allowed.some((a) => a.test(p)))).toEqual([]));

const press = (page, name) => page.getByRole('button', { name, exact: true }).click(), follow = (page, name) => page.getByRole('link', { name, exact: true }).click();
const h1 = (page) => page.getByRole('heading', { level: 1 }), mine = (page) => page.getByRole('region', { name: 'Your plants' }), me = (page, email) => page.getByRole('link', { name: `Your account, ${email}` });
const fill = async (page, email, password) => { if (email !== undefined) await page.getByLabel('Email').fill(email); if (password !== undefined) await page.getByLabel(/assword$/).fill(password); };
const enter = async (page, email) => { await page.goto(`${CONNECTED}#/sign-in`); await fill(page, email, LONG); await press(page, 'Sign in'); await expect(me(page, email)).toBeVisible(); };
const ready = async (page) => { await expect(page.locator('.read')).toHaveCount(0, { timeout: 90_000 }); await expect(page.locator('.fold input')).toHaveValue('100'); };
const shot = async (page, info, name) => { expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0); await page.screenshot({ path: info.outputPath(`${name}.png`) }); };
const someone = () => `anna-${randomUUID().slice(0, 8)}@example.com`;
// a file that was read, as app/work.js add() leaves it behind
const OWN = 'p-11111111-1111-4111-8111-111111111111', SHEET = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900"><rect width="1600" height="900" fill="#fff"/><path d="M200 450H1400" stroke="#000"/></svg>';
const own = async (page, where = 'open', more = {}, id = OWN) => { const graph = { ...skid(), name: 'My own skid' }; await keep(page, `${where}/${id}`, { label: 'Read from your file', printed: graph, unsure: [], graph, uncertain: [], corrected: false, ...more }, SHEET); };

test('without an account: corrections outlast the tab, and a plant with its fix is saved in the browser', async ({ page, context }, info) => {
  await page.goto('/#/check/skid'); await page.locator('.ed-panel [data-k="plant-name"]').fill('Skid of Anna'); await page.locator('.ed-panel [data-k="plant-name"]').press('Tab');
  await expect.poll(async () => (await kept(page, 'open/my-skid'))?.graph.name).toBe('Skid of Anna');
  const next = await context.newPage(); await page.close(); page = next; page.on('console', (m) => m.type() === 'error' && problems.push(m.text())); page.on('pageerror', (e) => problems.push(e.message));
  await page.goto('/#/drawings'); await expect(mine(page).getByRole('link', { name: /^Skid of Anna Not saved yet/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /sign in/i })).toHaveCount(0); await shot(page, info, '1-open');
  await mine(page).getByRole('link').click(); await expect(page.locator('.ed-label')).toHaveText('Skid of Anna. Example, corrected by you.');
  await press(page, 'Build the plant'); await ready(page);
  await press(page, 'Stop the weakest point'); await press(page, 'Add a standby feed pump'); await expect(page.locator('.meter b')).toHaveText('100%');
  await press(page, 'Save'); await expect(page.getByText('Saved in this browser.', { exact: true })).toBeVisible(); await expect(page).toHaveURL(/#\/plant\/p-/); await shot(page, info, '2-saved');
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  await press(page, 'Take the standby out'); await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible(); // something new to save

  await page.reload(); await ready(page); // as it was saved: the second pump belongs to the plant now
  await expect(page.locator('.lab-l')).toContainText('Example, corrected by you'); await expect(page.locator('#rank')).not.toContainText('P-701'); await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  await page.goto('/#/drawings'); await expect(mine(page).getByRole('listitem')).toHaveCount(1); await expect(mine(page)).toContainText(/Saved \d/);
  await press(page, 'Delete Skid of Anna'); await expect(mine(page)).toContainText('Delete “Skid of Anna” for good?'); await press(page, 'Cancel'); await press(page, 'Delete Skid of Anna'); await press(page, 'Delete');
  await expect(mine(page)).toBeHidden(); await page.reload(); await expect(h1(page)).toHaveText('Upload your drawing'); await expect(mine(page)).toBeHidden();
});

test('corrections of a saved plant', async ({ page }) => {
  await page.goto('/#/drawings'); await own(page); await page.goto(`/#/plant/${OWN}`); await ready(page);
  await expect(page.locator('.lab-l')).toContainText('Read from your file'); await press(page, 'Save'); await expect(page.getByText('Saved in this browser.')).toBeVisible(); await expect(page).toHaveURL(new RegExp(OWN));
  await page.goto(`/#/check/${OWN}`); await expect(page.locator('.ed-label')).toHaveText('My own skid. Read from your file.');
  expect(await page.locator('.ed-sheet img').evaluate((i) => [i.src.startsWith('blob:'), i.naturalWidth])).toEqual([true, 1600]); // the drawing itself
  await page.locator('.ed-panel [data-k="plant-name"]').fill('Second name'); await page.locator('.ed-panel [data-k="plant-name"]').press('Tab'); await expect(page.locator('.ed-label')).toHaveText('Second name. Corrected by you.');
  await page.goto('/#/drawings'); await expect(mine(page).getByRole('listitem')).toHaveCount(1); await expect(mine(page)).toContainText('Changed, not saved again yet');
  await page.goto(`/#/plant/${OWN}`); await ready(page); await expect(h1(page)).toHaveText('Second name'); await press(page, 'Save'); await expect(page.getByText('Saved in this browser.')).toBeVisible();
  await page.goto('/#/drawings'); await expect(mine(page).getByRole('link')).toHaveText(/^Second nameSaved/);
});

test('from an empty account to a plant that is saved in it', async ({ page, browser }, info) => {
  allowed.push(/status of 400/); const email = someone();
  await page.goto(CONNECTED); await expect(page.getByRole('link', { name: 'Try it without an account' })).toBeVisible(); await shot(page, info, '0-start');
  await own(page); await page.goto(`${CONNECTED}#/plant/${OWN}`); await ready(page); // build something first, it must still be there after signing up
  await expect(page.getByRole('checkbox')).toBeHidden(); await press(page, 'Save'); await expect(page.locator('.keep')).toContainText('Saved in this browser. Sign in to have it on every device.');
  await page.locator('.keep').getByRole('link', { name: 'Sign in' }).click(); await expect(h1(page)).toHaveText('Welcome back'); await shot(page, info, '1-sign-in');

  await follow(page, 'Create account'); await expect(h1(page)).toHaveText('Keep your plants'); const alert = page.getByRole('alert');
  await press(page, 'Create account'); await expect(alert).toHaveText('Type your email address.');
  await fill(page, 'anna', LONG); await press(page, 'Create account'); await expect(alert).toHaveText('Check the email address.');
  await fill(page, email, 'short'); await press(page, 'Create account'); await expect(alert).toHaveText('The password needs at least 8 characters.'); await shot(page, info, '2-sign-up');
  await fill(page, email, LONG); await press(page, 'Create account'); await expect(h1(page)).toHaveText('Check your email'); await shot(page, info, '3-check-mail');
  if (REAL) await page.waitForTimeout(1100); // the limit between two emails
  await press(page, 'Send it again'); await expect(page.getByText('Sent again.')).toBeVisible();
  await follow(page, 'Back to sign in'); await expect(h1(page)).toHaveText('Welcome back'); await expect(page.getByLabel('Email')).toHaveValue(email);
  await fill(page, undefined, 'wrong password'); await press(page, 'Sign in'); await expect(alert).toHaveText('Email and password do not fit together.');
  await fill(page, undefined, LONG); await press(page, 'Sign in'); await expect(h1(page)).toHaveText('Check your email'); // not confirmed yet

  await page.goto(await service.link(email)); await expect(h1(page)).toHaveText('Upload your drawing'); await expect(page).toHaveURL(`${CONNECTED}#/drawings`); await expect(me(page, email)).toBeVisible();
  await expect(mine(page)).toContainText('Nothing saved yet.'); await press(page, 'Move 1 plant from this browser to your account');
  await expect(mine(page).getByRole('link', { name: /^My own skid/ })).toBeVisible(); await expect(mine(page).getByRole('button', { name: /^Move/ })).toHaveCount(0); await shot(page, info, '4-list');

  // The drawing only goes along if the box is ticked.
  await mine(page).getByRole('link').click(); await ready(page); const box = page.getByRole('checkbox', { name: /Store my drawing/ }); await expect(box).not.toBeChecked();
  expect(fake.drawings.size).toBe(0); await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible(); await shot(page, info, '5-ask');
  await box.check(); await press(page, 'Save'); await expect(page.getByText('Saved in your account.')).toBeVisible(); await shot(page, info, '6-saved');
  if (!REAL) expect([...fake.drawings.values()].map((d) => d.body.toString())).toEqual([SHEET]);

  const other = await browser.newContext(), there = await other.newPage(); await service.serve(other); // another computer
  await enter(there, email); await mine(there).getByRole('link', { name: /^My own skid/ }).click(); await ready(there); await expect(there.getByRole('checkbox')).toBeChecked();
  await there.goto(`${CONNECTED}#/check/${OWN}`); await expect(there.locator('.ed-sheet')).toBeVisible(); expect(await there.locator('.ed-sheet img').evaluate((i) => i.src.startsWith('blob:'))).toBe(true);
  await other.close();

  await box.uncheck(); await press(page, 'Save'); await expect(page.getByText('Saved in your account.')).toBeVisible(); expect(fake.drawings.size).toBe(0); // gone again
  await me(page, email).click(); await shot(page, info, '7-account'); await press(page, 'Sign out'); await expect(page.getByRole('link', { name: 'Create account' })).toBeVisible();
  await follow(page, 'Try it without an account'); await expect(h1(page)).toHaveText('Upload your drawing'); await expect(mine(page)).toBeHidden();
  await page.goto(`${CONNECTED}#/plant/${OWN}`); await expect(page.getByRole('alert')).toContainText('It may be saved in your account.');
  await page.getByRole('alert').getByRole('link', { name: 'Sign in' }).click(); await expect(h1(page)).toHaveText('Welcome back'); await fill(page, email, LONG); await press(page, 'Sign in'); await expect(page).toHaveURL(new RegExp(OWN)); await ready(page);
  await expect(page.getByRole('checkbox')).toBeHidden(); // its drawing was not kept, a clean one is drawn instead
});

test('a forgotten password', async ({ page }, info) => {
  allowed.push(/status of 4(00|22)/); const email = someone(), alert = page.getByRole('alert');
  await page.goto(`${CONNECTED}#/sign-up`); await fill(page, email, LONG); await press(page, 'Create account'); await expect(h1(page)).toHaveText('Check your email');
  await page.goto(await service.link(email)); await me(page, email).click(); await press(page, 'Sign out'); await follow(page, 'Sign in'); await follow(page, 'Forgot your password?'); await expect(h1(page)).toHaveText('A new password');
  await fill(page, email); if (REAL) await page.waitForTimeout(1100);
  await press(page, 'Send the link'); await expect(page.getByText('If there is an account with this address')).toBeVisible();
  await page.goto(await service.link(email)); await expect(h1(page)).toHaveText('Choose a new password'); await expect(page).toHaveURL(`${CONNECTED}#/new-password`);
  await page.reload(); await expect(h1(page)).toHaveText('Choose a new password');
  await fill(page, undefined, LONG); await press(page, 'Save password'); await expect(alert).toHaveText('This is your old password. Choose another one.'); await shot(page, info, 'new-password');
  await fill(page, undefined, 'long enough 2'); await press(page, 'Save password'); await expect(h1(page)).toHaveText('Upload your drawing');
  await me(page, email).click(); await press(page, 'Sign out'); await follow(page, 'Sign in'); await expect(h1(page)).toHaveText('Welcome back');
  await fill(page, email, LONG); await press(page, 'Sign in'); await expect(alert).toHaveText('Email and password do not fit together.');
  await fill(page, undefined, 'long enough 2'); await press(page, 'Sign in'); await expect(h1(page)).toHaveText('Upload your drawing');
});

test('a link that was used or is too old says so', async ({ page }) => {
  await page.goto(`${CONNECTED}#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired`);
  await expect(h1(page)).toHaveText('Welcome back'); await expect(page.getByRole('alert')).toHaveText('This link does not work any more.'); await expect(page).toHaveURL(`${CONNECTED}#/sign-in`);
});

test('without Supabase nobody is offered a sign-in', async ({ page }) => {
  for (const path of ['/', '/#/sign-in', '/#/account']) {
    await page.goto(path); await page.reload();
    await expect(page.getByRole('link', { name: 'Try it without an account' })).toBeVisible(); await expect(page.getByRole('link', { name: /sign in|create account/i })).toHaveCount(0);
  }
});

test('on a shared computer nobody finds the open plants of somebody else', async ({ page, context }) => {
  fakeOnly(); for (const name of ['anna', 'ben']) fake.add(`${name}@example.com`);
  await enter(page, 'anna@example.com'); await own(page); await page.reload(); await expect(mine(page)).toContainText('My own skid');
  await page.evaluate(() => localStorage.clear()); await page.reload(); // her sign-in ends without a click on "Sign out"
  await enter(page, 'ben@example.com'); await expect(mine(page)).toContainText('Nothing saved yet.'); expect(await kept(page, `open/${OWN}`)).toBe(null);

  await own(page); await page.goto(`${CONNECTED}#/check/${OWN}`); await expect(page.locator('.ed-sheet')).toBeVisible(); // signing out in one tab closes the plant in the other one
  const other = await context.newPage(); await other.goto(`${CONNECTED}#/account`); await other.getByRole('button', { name: 'Sign out' }).click(); await expect(other.getByRole('link', { name: 'Create account' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('This plant is not here'); expect(await kept(page, `open/${OWN}`)).toBe(null);
});

// Everything a tab kept in the browser, by the names of its shelves.
const shelves = (page) => page.evaluate(() => new Promise((done) => { const o = indexedDB.open('redline', 1); o.onsuccess = () => { const w = o.result.transaction(['texts', 'pictures']), t = w.objectStore('texts').getAllKeys(), p = w.objectStore('pictures').getAllKeys(); w.oncomplete = () => { o.result.close(); done([...t.result, ...p.result]); }; }; }));
const leave = async (page) => { await page.evaluate(() => { location.hash = '#/account'; }); await press(page, 'Sign out'); }, open = (page, hash) => page.evaluate((h) => { location.hash = h; }, hash);

test('signing out waits for what is still being saved or deleted', async ({ page }) => {
  fakeOnly(); fake.add('anna@example.com'); let late = 0; await page.context().route(/rest\/v1\/saved_plants/, async (route) => { await new Promise((done) => setTimeout(done, late)); await route.fallback(); });
  await enter(page, 'anna@example.com'); await own(page); await open(page, `#/plant/${OWN}`); await ready(page);
  late = 700; await press(page, 'Save'); await leave(page); await expect(page.getByRole('link', { name: 'Create account' })).toBeVisible();
  expect(fake.rows.map((r) => r.title)).toEqual(['My own skid']); expect(await shelves(page)).toEqual([]);
  late = 0; await enter(page, 'anna@example.com'); await press(page, 'Delete My own skid');
  late = 700; await press(page, 'Delete'); await leave(page); await expect(page.getByRole('link', { name: 'Create account' })).toBeVisible(); expect(fake.rows).toEqual([]);
});

test('what cannot be saved is said before signing out, and never reaches the next person', async ({ page }, info) => {
  fakeOnly(); allowed.push(/status of 40[13]/); fake.add('anna@example.com'); fake.add('ben@example.com'); let hold = false; const waiting = [];
  await page.context().route(/rest\/v1\/saved_plants/, async (route) => { if (hold && route.request().method() === 'GET') await new Promise((done) => waiting.push(done)); await route.fallback().catch(() => {}); });
  await enter(page, 'anna@example.com'); await own(page); hold = true; await open(page, `#/plant/${OWN}`); await ready(page); await press(page, 'Save'); await leave(page);
  await expect(page.getByRole('alert')).toHaveText('“My own skid” is not saved yet. If you sign out now, you may lose it.'); await expect(page.locator('.entry')).toContainText('anna@example.com'); await shot(page, info, 'not-saved-yet');
  hold = false; await press(page, 'Sign out anyway'); await expect(page.getByRole('link', { name: 'Create account' })).toBeVisible(); await open(page, '#/sign-in'); await fill(page, 'ben@example.com', LONG); await press(page, 'Sign in'); await expect(me(page, 'ben@example.com')).toBeVisible();
  for (const go of waiting) go(); await page.waitForTimeout(1500); expect(fake.rows).toEqual([]); expect(await shelves(page)).toEqual(['owner']);
});

test('signing out waits for another tab, and asks again after a failure that was already seen', async ({ page, context }) => {
  fakeOnly(); allowed.push(/ERR_FAILED/); fake.add('anna@example.com'); let late = 0, broken = false;
  await context.route(/rest\/v1\/saved_plants/, async (route) => { await new Promise((done) => setTimeout(done, late)); if (broken && route.request().method() === 'POST') await route.abort(); else await route.fallback(); });
  await enter(page, 'anna@example.com'); await own(page); await open(page, `#/plant/${OWN}`); await ready(page);
  broken = true; await press(page, 'Save'); await expect(page.locator('.keep')).toContainText('Not saved.'); await leave(page); await expect(page.getByRole('alert')).toContainText('“My own skid” is not saved yet.');
  broken = false; await open(page, `#/plant/${OWN}`); await ready(page); const other = await context.newPage(); await other.goto(`${CONNECTED}#/account`); await expect(other.getByRole('button', { name: 'Sign out' })).toBeVisible();
  late = 700; await press(page, 'Save'); await other.getByRole('button', { name: 'Sign out' }).click(); await expect(other.getByRole('link', { name: 'Create account' })).toBeVisible(); expect(fake.rows).toHaveLength(1);
});

test('a drawing that arrives after signing out is not kept', async ({ page }) => {
  fakeOnly(); const { id } = fake.add('anna@example.com'); await enter(page, 'anna@example.com'); const graph = { ...skid(), name: 'My own skid' };
  fake.rows.push({ user_id: id, id: `plants/${OWN}`, title: 'My own skid', body: JSON.stringify({ label: 'Read from your file', printed: graph, unsure: [], graph, uncertain: [], corrected: false, drawing: true }), saved_at: new Date().toISOString() }); fake.drawings.set(`${id}/plants/${OWN}`, { type: 'image/svg+xml', body: Buffer.from(SHEET) });
  let asked, go; const arrives = new Promise((done) => { asked = done; }); await page.context().route(/storage\/v1/, async (route) => { asked(); await new Promise((done) => { go = done; }); await route.fallback(); });
  await open(page, `#/check/${OWN}`); await arrives; await leave(page); await expect(page.getByRole('link', { name: 'Create account' })).toBeVisible(); go(); await page.waitForTimeout(1000); expect(await shelves(page)).toEqual([]);
});

test('without a network the app goes on and says what was not saved', async ({ page }, info) => {
  fakeOnly(); allowed.push(/ERR_FAILED/, /status of 500/); fake.add('anna@example.com');
  await page.goto(`${CONNECTED}#/sign-in`); fake.down = true; await fill(page, 'anna@example.com', LONG); await press(page, 'Sign in'); await expect(page.getByRole('alert')).toHaveText('No answer. Check your connection and try again.');
  fake.down = false; await press(page, 'Sign in'); await expect(mine(page)).toContainText('Nothing saved yet.');
  await own(page); await page.goto(`${CONNECTED}#/plant/${OWN}`); await ready(page);
  fake.down = true; await press(page, 'Save'); await expect(page.locator('.keep')).toContainText('Not saved. Check your connection and try again.'); await shot(page, info, 'not-saved');
  fake.down = false; fake.noDrawings = true; await page.getByRole('checkbox').check(); await press(page, 'Save'); await expect(page.locator('.keep')).toContainText('The plant is saved, but not your choice about the drawing.');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible(); fake.noDrawings = false; await press(page, 'Save'); await expect(page.getByText('Saved in your account.')).toBeVisible(); expect(fake.drawings.size).toBe(1);
  fake.down = true; await page.goto(`${CONNECTED}#/drawings`); await expect(mine(page).getByRole('alert')).toHaveText('Your saved plants could not be loaded.');
  await page.goto(`${CONNECTED}#/plant/${OWN}`); await expect(page.getByRole('alert')).toContainText('This could not be opened');
  fake.down = false; await page.goto(`${CONNECTED}#/drawings`); await expect(mine(page).getByRole('link', { name: /^My own skid/ })).toBeVisible();
});

test('signing in from a plant that was just saved leads back to it, and nothing says "Saved" too early', async ({ page, context }) => {
  fakeOnly(); allowed.push(/status of 401/); fake.add('anna@example.com');
  await page.goto(`${CONNECTED}#/plant/skid`); await ready(page); await press(page, 'Save'); await expect(page).toHaveURL(/plant\/p-/); const at = page.url();
  const other = await context.newPage(); await enter(other, 'anna@example.com'); // in another tab: this one notices that the account has nothing yet
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible(); expect(fake.rows).toEqual([]);
  await other.goto(`${CONNECTED}#/account`); await other.getByRole('button', { name: 'Sign out' }).click(); await expect(other.getByRole('link', { name: 'Create account' })).toBeVisible(); await other.close(); // a question of this tab may still be on its way then, and is refused
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible(); await ready(page);
  await page.getByRole('navigation').getByRole('link', { name: 'Sign in' }).click(); await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible(); await fill(page, 'anna@example.com', LONG); await press(page, 'Sign in');
  await expect(page).toHaveURL(at); await ready(page); await press(page, 'Save'); await expect(page.getByText('Saved in your account.')).toBeVisible(); expect(fake.rows).toHaveLength(1);
  await page.goto(`${CONNECTED}#/drawings`); await expect(mine(page).getByRole('listitem')).toHaveCount(1); await expect(mine(page).getByRole('button', { name: /^Move/ })).toHaveCount(0);
});

test('a slow answer disturbs nothing, and corrections made while saving stay', async ({ page }) => {
  fakeOnly(); fake.add('anna@example.com'); let late = 0; const slow = async (route) => { await new Promise((done) => setTimeout(done, late)); await route.fallback(); };
  await page.context().route(/rest\/v1\/saved_plants/, slow); await enter(page, 'anna@example.com');
  await own(page); await page.goto(`${CONNECTED}#/plant/${OWN}`); await ready(page);
  late = 1500; await press(page, 'Save'); await page.goto(`${CONNECTED}#/check/${OWN}`); await page.locator('.ed-panel [data-k="plant-name"]').fill('Newer name'); await page.locator('.ed-panel [data-k="plant-name"]').press('Tab');
  await expect.poll(() => fake.rows.length).toBe(1); await page.waitForTimeout(3500); expect((await kept(page, `open/${OWN}`))?.graph.name).toBe('Newer name');
  late = 0; await page.goto(`${CONNECTED}#/drawings`); await expect(mine(page)).toContainText('Changed, not saved again yet'); await press(page, 'Delete My own skid'); await press(page, 'Delete'); await expect(mine(page)).toContainText('Nothing saved yet.');

  late = 2000; await page.evaluate(() => { location.hash = '#/plant/p-elsewhere'; }); await page.waitForTimeout(150); await page.evaluate(() => { location.hash = '#/check/skid'; });
  await expect(page.locator('.ed-sheet')).toBeVisible(); await page.waitForTimeout(3000); await expect(page.locator('.ed-sheet')).toBeVisible(); await expect(page.getByText('One moment')).toHaveCount(0);
});

test('the box always tells the truth about the drawing', async ({ page }) => {
  fakeOnly(); allowed.push(/status of 500/); const { id } = fake.add('anna@example.com'); await enter(page, 'anna@example.com');
  // Another device has stored the drawing. What is open here is older and does not know that.
  await own(page); const body = JSON.stringify({ ...(await kept(page, `open/${OWN}`)), drawing: true });
  fake.rows.push({ user_id: id, id: `plants/${OWN}`, title: 'My own skid', body, saved_at: new Date().toISOString() }); fake.drawings.set(`${id}/plants/${OWN}`, { type: 'image/svg+xml', body: Buffer.from(SHEET) });
  await page.goto(`${CONNECTED}#/plant/${OWN}`); await ready(page); const box = page.getByRole('checkbox'); await expect(box).toBeChecked();
  await box.uncheck(); fake.noDrawings = true; await press(page, 'Save'); await expect(page.locator('.keep')).toContainText('not your choice about the drawing'); expect(JSON.parse(fake.rows[0].body).drawing).toBe(true);
  fake.noDrawings = false; await press(page, 'Save'); await expect(page.getByText('Saved in your account.')).toBeVisible(); expect(fake.drawings.size).toBe(0); expect(JSON.parse(fake.rows[0].body).drawing).toBe(false);
});

test('what was undone is not listed, a copy in the browser keeps its drawing, and a browser that keeps nothing says so', async ({ page, context }) => {
  const name = page.locator('.ed-panel [data-k="plant-name"]'), rename = async (to) => { await name.fill(to); await name.press('Tab'); };
  await page.goto('/#/check/skid'); await rename('Other'); await expect.poll(async () => (await kept(page, 'open/my-skid'))?.graph.name).toBe('Other');
  await page.getByRole('button', { name: 'Undo' }).first().click(); await expect.poll(() => kept(page, 'open/my-skid')).toBe(null);
  await page.goto('/#/check/my-skid'); await expect(page.locator('.ed-label')).toHaveText('Heating skid. Example, prepared result.'); // the way back still leads somewhere
  await own(page, 'plants'); await page.goto(`/#/check/${OWN}`); await expect(page.locator('.ed-label')).toHaveText('My own skid. Read from your file.'); await rename('Other'); await expect.poll(async () => (await kept(page, `open/${OWN}`))?.graph.name).toBe('Other');
  await page.getByRole('button', { name: 'Undo' }).first().click(); await expect.poll(() => kept(page, `open/${OWN}`)).toBe(null);
  if (!REAL) {
    fake.add('anna@example.com'); await enter(page, 'anna@example.com'); await own(page, 'plants'); await own(page); await page.reload();
    await press(page, 'Delete My own skid'); await press(page, 'Delete'); await expect(mine(page).getByRole('listitem')).toHaveCount(0); await press(page, 'Move 1 plant from this browser to your account');
    await mine(page).getByRole('link').waitFor(); await page.goto(`${CONNECTED}#/check/${OWN}`); await expect(page.locator('.ed-sheet')).toBeVisible(); expect(await page.locator('.ed-sheet img').evaluate((i) => i.src.startsWith('blob:'))).toBe(true);
    fake.rows[0].body = JSON.stringify({ ...JSON.parse(fake.rows[0].body), drawing: true }); await own(page, 'plants'); await page.goto(`${CONNECTED}#/drawings`); await press(page, 'Move 1 plant from this browser to your account'); // the same plant in both places: both stay
    await expect(mine(page).getByRole('listitem')).toHaveCount(2); expect(fake.rows.map((r) => !!JSON.parse(r.body).drawing).sort()).toEqual([false, true]);
  }
  const blocked = await context.newPage(); await blocked.addInitScript(() => { IDBFactory.prototype.open = () => { throw new Error('not allowed'); }; });
  await blocked.goto('/#/check/skid'); await blocked.locator('.ed-panel [data-k="plant-name"]').fill('Lost'); await blocked.locator('.ed-panel [data-k="plant-name"]').press('Tab'); await expect(blocked.locator('.ed-left')).toContainText('This browser keeps nothing.');
});
