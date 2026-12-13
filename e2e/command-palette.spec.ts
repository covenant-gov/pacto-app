import { expect, test } from '@playwright/test';

const TEST_PIN = '123456';

test('opens the palette, jumps to Settings, and closes with Esc', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('.welcome-container');
  await page.click('button:has-text("Create Account")');
  await page.getByRole('heading', { name: 'Create your PIN' }).waitFor();
  for (const digit of TEST_PIN) {
    await page.keyboard.press(digit);
  }
  await page.getByRole('heading', { name: 'Retype your PIN' }).waitFor();
  for (const digit of TEST_PIN) {
    await page.keyboard.press(digit);
  }
  await page.getByRole('button', { name: 'Do this later' }).click({ timeout: 15000 });
  await page.waitForSelector('.navbar', { timeout: 10000 });

  await page.keyboard.press('Control+k');
  const combobox = page.getByRole('combobox', { name: 'Jump to…' });
  await expect(combobox).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(combobox).toBeHidden();

  await page.keyboard.press('Control+k');
  await combobox.fill('Settings');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
});
