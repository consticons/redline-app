// Steps of the interface that several test files need.
import { expect } from '@playwright/test';

// A click on a part only picks it, its card then has the buttons. The first one stops it
// (as well as what is already down) or starts it again, the last one stops only this one.
const row = (page, tag) => page.locator('#rank button', { hasText: tag }).first().evaluate((b) => b.click()); // a phone shows only the first rows
export const stop = async (page, tag) => { await row(page, tag); await page.locator('.p-do button').first().click(); };
export const stopOnly = async (page, tag) => { await row(page, tag); await page.locator('.p-do button').last().click(); };
export const choose = (page) => page.locator('.p-do button').last().click(); // after a part was picked in the plant

// An upload leads to its plant. From there into the editor.
export const correct = async (page) => {
  await expect(page).toHaveURL(/#\/plant\/p-/, { timeout: 60_000 }); await expect(page.locator('.read')).toHaveCount(0, { timeout: 90_000 });
  await page.locator('#nav').getByRole('link', { name: /^Correct/ }).click(); await expect(page.locator('.ed-sheet')).toBeVisible();
};
