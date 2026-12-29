import { expect, test } from '@playwright/test';

test('welcome, theme and library survive a reload', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Dark', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  // The test browser prefers light, so the chosen theme must win over it.
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(17, 22, 20)');
  await page.getByRole('button', { name: 'Open my library' }).click();
  await expect(page.getByRole('heading', { name: 'No books yet' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'No books yet' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('everything can be done from the keyboard', async ({ page, browserName }) => {
  // Safari only tabs to form fields unless Option is held.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  await page.goto('/');
  await page.getByRole('radio', { name: 'System' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Light' })).toBeChecked();
  await page.keyboard.press(tab);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'No books yet' })).toBeVisible();
});

test('fits the smallest window without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 });
  await page.goto('/');
  const start = page.getByRole('button', { name: 'Open my library' });
  await start.scrollIntoViewIfNeeded();
  await expect(start).toBeInViewport();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);
});
