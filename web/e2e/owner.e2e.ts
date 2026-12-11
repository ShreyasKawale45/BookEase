import { expect, test } from '@playwright/test';
import { apiToken, bookOnline, logIn, owner } from './support';

const SLUG = 'glow-studio';

test('owner sees every dashboard page without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await logIn(page, owner(SLUG));
  await expect(page).toHaveURL(/\/app/);

  for (const path of ['', 'calendar', 'bookings', 'clients', 'services', 'staff', 'payments', 'packages', 'reviews', 'analytics', 'reminders', 'settings/profile', 'settings/billing']) {
    await page.goto(`/app/${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(/something went wrong/i)).toHaveCount(0);
  }
  expect(errors, 'uncaught errors in the page').toEqual([]);
});

test('owner sells a package and uses a session to pay for an online booking', async ({ page, request }) => {
  const token = await apiToken(request, owner(SLUG));
  const auth = { Authorization: `Bearer ${token}` };
  const packages = (await (await request.get('/api/packages', { headers: auth })).json()) as { name: string; serviceName: string | null; active: boolean }[];
  const pkg = packages.find((p) => p.active && p.serviceName);
  expect(pkg, 'a seeded package for a service').toBeTruthy();

  const { ref, name } = await bookOnline(page, { slug: SLUG, service: new RegExp(`^${pkg!.serviceName!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), pay: 'venue' });
  const list = await (await request.get(`/api/bookings?search=${ref}`, { headers: auth })).json();
  const clientId = list.items[0].clientId as string;

  await logIn(page, owner(SLUG));
  await page.goto(`/app/clients/${clientId}`);
  await page.getByRole('button', { name: /Sell package/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: new RegExp(pkg!.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).click();
  await dialog.getByRole('radio', { name: /Cash/ }).click();
  await dialog.getByRole('button', { name: /^Sell for/ }).click();
  await expect(dialog.getByRole('alert'), 'sale refused').toHaveCount(0);
  await expect(dialog).toBeHidden();
  await expect(page.getByText(pkg!.name).first()).toBeVisible();

  await page.goto('/app/bookings');
  await page.getByPlaceholder(/Search by name/).fill(ref);
  await page.getByRole('row').filter({ hasText: name }).first().click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('button', { name: 'Use 1 session' }).click();
  await expect(drawer.getByText('Paid with a package session')).toBeVisible();
});

test('a client reviews a completed visit and the owner sees it', async ({ page, request }) => {
  const token = await apiToken(request, owner(SLUG));
  const auth = { Authorization: `Bearer ${token}` };
  const done = (await (await request.get('/api/bookings?status=completed&pageSize=100', { headers: auth })).json()).items as { ref: string; clientPhone: string }[];
  let target: { ref: string; clientPhone: string } | undefined;
  for (const b of done) {
    const pub = await (await request.get(`/api/public/bookings/${b.ref}`)).json();
    if (pub.canReview) {
      target = b;
      break;
    }
  }
  expect(target, 'a completed booking without a review').toBeTruthy();

  const comment = `E2E review ${Date.now()}`;
  await page.goto(`/booking/${target!.ref}?review=1`);
  await page.getByRole('radio', { name: /^5 stars/ }).click();
  await page.getByLabel(/Comment/).fill(comment);
  await page.getByLabel('Mobile number you booked with').fill(target!.clientPhone);
  await page.getByRole('button', { name: 'Post review' }).click();
  await expect(page.getByRole('heading', { name: 'Thank you for your review!' })).toBeVisible();

  await logIn(page, owner(SLUG));
  await page.goto('/app/reviews');
  await expect(page.getByText(comment)).toBeVisible();
  await page.goto(`/b/${SLUG}`);
  await expect(page.getByText(comment)).toBeVisible();
});
