import AxeBuilder from '@axe-core/playwright';
import { expect, Page, test } from '@playwright/test';
import { ADMIN, logIn, owner } from './support';

/**
 * Automated accessibility checks (axe-core, WCAG 2.1 A/AA). Fails on "serious" and "critical"
 * findings; "moderate"/"minor" ones are printed so they can be reviewed.
 */
async function scan(page: Page, label: string): Promise<void> {
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(600); // let enter animations finish so contrast is measured on final colours
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const bad = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const minor = result.violations.filter((v) => !bad.includes(v));
  if (minor.length) console.log(`[a11y] ${label}: ${minor.map((v) => `${v.id} (${v.nodes.length})`).join(', ')}`);
  const report = bad.map((v) => `${v.impact} ${v.id}: ${v.help}\n${v.nodes.slice(0, 5).map((n) => `   - ${n.target.join(' ')} :: ${n.failureSummary?.split('\n')[1]?.trim() ?? ''}`).join('\n')}`);
  expect.soft(report, `${label} accessibility`).toEqual([]);
}

const PUBLIC = ['/', '/pricing', '/demo/salon', '/demo/physio', '/demo/tutor', '/demo/driving', '/demo/detailing', '/demo/pet', '/auth/login', '/auth/register'];
const BUSINESSES = ['glow-studio', 'revive-physio', 'brightminds', 'roadready', 'aqua-armour', 'pawfect'];
const DASHBOARD = ['', 'calendar', 'bookings', 'clients', 'services', 'staff', 'payments', 'packages', 'reviews', 'analytics', 'reminders', 'settings/profile', 'settings/theme', 'settings/hours', 'settings/payments', 'settings/billing'];

for (const path of PUBLIC) {
  test(`a11y: ${path}`, async ({ page }) => {
    await page.goto(path);
    await scan(page, path);
  });
}

for (const slug of BUSINESSES) {
  test(`a11y: public page and booking wizard of ${slug}`, async ({ page }) => {
    await page.goto(`/b/${slug}`);
    await scan(page, `/b/${slug}`);
    await page.goto(`/b/${slug}/book`);
    await scan(page, `/b/${slug}/book`);
  });
}

test('a11y: booking page of a client', async ({ page, request }) => {
  const token = (await (await request.post('/api/auth/login', { data: { email: owner('glow-studio'), password: 'Demo@12345' } })).json()).accessToken;
  const items = (await (await request.get('/api/bookings?pageSize=5', { headers: { Authorization: `Bearer ${token}` } })).json()).items;
  await page.goto(`/booking/${items[0].ref}`);
  await scan(page, '/booking/:ref');
});

test('a11y: owner dashboard', async ({ page }) => {
  await logIn(page, owner('glow-studio'));
  for (const path of DASHBOARD) {
    await page.goto(`/app/${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await scan(page, `/app/${path}`);
  }
});

test('a11y: dashboard in a dark trade theme', async ({ page }) => {
  await logIn(page, owner('aqua-armour'));
  for (const path of ['', 'bookings', 'analytics', 'reviews']) {
    await page.goto(`/app/${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await scan(page, `aqua-armour /app/${path}`);
  }
});

test('a11y: admin area', async ({ page }) => {
  await logIn(page, ADMIN);
  for (const path of ['/admin', '/admin/businesses', '/admin/subscriptions']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await scan(page, path);
  }
});
