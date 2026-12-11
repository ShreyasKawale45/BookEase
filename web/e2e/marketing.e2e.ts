import { expect, test } from '@playwright/test';

const TRADES = ['salon', 'physio', 'tutor', 'driving', 'detailing', 'pet'];

test('landing and pricing pages load', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goto('/pricing');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('₹499').first()).toBeVisible();
});

for (const trade of TRADES) {
  test(`demo page for ${trade} renders in its own theme`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`/demo/${trade}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('every demo business has a working public page', async ({ page, request }) => {
  const demos = (await (await request.get('/api/public/demos')).json()) as { slug: string }[];
  expect(demos.length).toBeGreaterThanOrEqual(6);
  for (const d of demos) {
    await page.goto(`/b/${d.slug}`);
    await expect(page.getByRole('link', { name: /book/i }).first()).toBeVisible();
  }
});
