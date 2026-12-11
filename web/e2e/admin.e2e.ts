import { expect, test } from '@playwright/test';
import { ADMIN, logIn, owner } from './support';

test('super admin lands on the platform area and opens a business', async ({ page }) => {
  await logIn(page, ADMIN);
  await expect(page).toHaveURL(/\/admin/);
  await expect(page.getByRole('heading', { name: 'Overview', level: 1 })).toBeVisible();

  await page.getByRole('link', { name: 'Businesses' }).first().click();
  await page.getByPlaceholder(/Search/).fill('glow');
  await page.getByRole('link', { name: 'Glow Studio' }).first().click();
  await expect(page.getByRole('heading', { name: 'Glow Studio', level: 1 })).toBeVisible();
  await expect(page.getByText('Plan & access')).toBeVisible();

  await page.getByRole('link', { name: 'Subscriptions' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Subscriptions/);
});

test('business owners cannot open the admin area', async ({ page }) => {
  await logIn(page, owner('pawfect'));
  await page.goto('/admin');
  await expect(page).not.toHaveURL(/\/admin/);
});
