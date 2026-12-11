import { expect, test } from '@playwright/test';
import { ADMIN, bookOnline, expectNoSideScroll, logIn, owner } from './support';

// Runs in the "mobile" project (Pixel 7 size and touch).

test('a client can book on a phone', async ({ page }) => {
  const { ref } = await bookOnline(page, { slug: 'pawfect', pay: 'venue' });
  await expect(page.getByText(ref)).toBeVisible();
  await expectNoSideScroll(page);
});

test('public pages fit a phone screen', async ({ page }) => {
  for (const path of ['/', '/pricing', '/demo/salon', '/b/glow-studio', '/b/roadready', '/b/glow-studio/book']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expectNoSideScroll(page);
  }
});

test('owner dashboard fits a phone screen', async ({ page }) => {
  await logIn(page, owner('revive-physio'));
  for (const path of ['', 'calendar', 'bookings', 'clients', 'payments', 'packages', 'reviews', 'analytics', 'reminders', 'settings/profile', 'settings/billing']) {
    await page.goto(`/app/${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoSideScroll(page);
  }
});

test('admin area fits a phone screen', async ({ page }) => {
  await logIn(page, ADMIN);
  for (const path of ['/admin', '/admin/businesses', '/admin/subscriptions']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoSideScroll(page);
  }
});
