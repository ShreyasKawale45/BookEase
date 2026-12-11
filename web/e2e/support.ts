import { APIRequestContext, expect, Page } from '@playwright/test';

/** Demo data seeded into the E2E database (see DemoSeeder). Test logins only. */
export const DEMO_PASSWORD = 'Demo@12345';
export const owner = (slug: string) => `owner@${slug}.demo`;
export const ADMIN = 'admin@bookease.demo';

/** A phone number nobody else uses, so each run starts with a fresh client. */
export function uniquePhone(): string {
  return `9${String(Date.now()).slice(-9)}`;
}

export interface BookOptions {
  slug?: string;
  service?: RegExp;
  pay?: 'venue' | 'upi';
  name?: string;
  phone?: string;
}

/** Books through the public wizard and returns the booking reference from the confirmation URL. */
export async function bookOnline(page: Page, o: BookOptions = {}): Promise<{ ref: string; phone: string; name: string }> {
  const slug = o.slug ?? 'glow-studio';
  const name = o.name ?? `E2E Client ${Date.now() % 100000}`;
  const phone = o.phone ?? uniquePhone();
  await page.goto(`/b/${slug}/book`);

  // 1. Service
  const service = o.service ? page.getByRole('radio', { name: o.service }) : page.getByRole('radio').first();
  await service.first().click();

  // 2. Staff (skipped by the wizard when only one person does the service)
  const h1 = page.getByRole('heading', { level: 1 });
  await expect(h1).not.toContainText(/would you like/i);
  if (!/date|time/i.test((await h1.textContent()) ?? '')) {
    await page.getByRole('radio').first().click(); // "Any available …" is always first
  }

  // 3. Date and time: tomorrow or later, first open day with a free slot.
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/date|time/i);
  await pickFreeSlot(page);
  await page.getByRole('button', { name: /^Continue with/ }).click();

  // 4. Details
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Mobile number').fill(phone);
  await fillTradeFields(page);
  await page.getByRole('button', { name: /^Continue/ }).click();

  // 5. Payment (only when the business takes payments up front)
  await expect(h1).not.toContainText(/your details/i);
  if (/pay/i.test((await h1.textContent()) ?? '')) {
    await page.getByRole('radio', { name: o.pay === 'upi' ? /^UPI/ : /Pay at venue/ }).first().click();
    await page.getByRole('button', { name: /^Continue/ }).click();
  }

  // 6. Review & confirm
  await expect(h1).toContainText(/review/i);
  await page.getByRole('button', { name: /^(Confirm|Book|Pay)/ }).last().click();
  await page.waitForURL(/\/booking\/BE-[A-Z0-9]+/);
  const ref = /\/booking\/(BE-[A-Z0-9]+)/.exec(page.url())![1];
  return { ref, phone, name };
}

/** Logs in through the login page. */
export async function logIn(page: Page, email: string, password = DEMO_PASSWORD): Promise<void> {
  await page.goto('/auth/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/auth'));
}

/** Bearer token for API calls made by the test itself (setting up data, finding ids). */
export async function apiToken(request: APIRequestContext, email: string): Promise<string> {
  const res = await request.post('/api/auth/login', { data: { email, password: DEMO_PASSWORD } });
  expect(res.ok()).toBe(true);
  return (await res.json()).accessToken as string;
}

/** Fails if the page scrolls sideways, naming the elements that stick out. */
export async function expectNoSideScroll(page: Page): Promise<void> {
  // Enter animations slide content in from the side; measure the settled page.
  await page
    .waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity), null, { timeout: 5000 })
    .catch(() => undefined);
  const r = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out = [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((e) => {
        const b = e.getBoundingClientRect();
        return b.width > 0 && b.right > vw + 1 && getComputedStyle(e).position !== 'fixed';
      })
      .filter((e) => {
        // Content inside its own scroll/clip container doesn't widen the page.
        for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
          const ox = getComputedStyle(p).overflowX;
          if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') return false;
        }
        return true;
      })
      .slice(0, 6)
      .map((e) => `${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className).split(' ').slice(0, 4).join('.')} right=${Math.round(e.getBoundingClientRect().right)}`);
    return { sw: document.documentElement.scrollWidth, vw, out };
  });
  expect.soft(r.sw, `${page.url()} scrolls sideways:\n${r.out.join('\n')}`).toBeLessThanOrEqual(r.vw + 1);
}

/**
 * In a date strip + time grid (booking wizard or reschedule panel): opens the day at `fromDay`
 * (0 = today), uses the page's own "Next available" when that day is full, and clicks a time.
 */
export async function pickFreeSlot(page: Page, fromDay = 1, which: 'first' | 'last' = 'first'): Promise<void> {
  await expect(page.getByRole('listbox', { name: 'Choose a date' })).toBeVisible();
  await page.getByRole('option').filter({ hasNotText: /closed/i }).nth(fromDay).click();

  const times = page.getByRole('radiogroup', { name: /times/i }).getByRole('radio');
  const full = page.getByText(/^No free times on/);
  const loading = page.getByLabel('Loading times');
  // Availability loads after the click; poll until the grid has settled on the new answer.
  let jumped = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    await page.waitForTimeout(250);
    if (await loading.count()) continue;
    if (await full.isVisible()) {
      if (jumped) continue;
      await page.getByRole('button', { name: /Next available/ }).click();
      jumped = true;
      continue;
    }
    const slot = which === 'first' ? times.first() : times.last();
    if (await slot.isVisible()) {
      await page.waitForTimeout(250);
      if ((await loading.count()) || (await full.isVisible())) continue;
      await slot.click({ timeout: 5000 });
      return;
    }
  }
  throw new Error('No free time found');
}

/** Fills the trade's own required booking questions (pet name, vehicle, …) with plausible values. */
async function fillTradeFields(page: Page): Promise<void> {
  const invalid = page.locator('main input.ng-invalid, main textarea.ng-invalid');
  for (let i = await invalid.count(); i > 0; i--) {
    const field = invalid.first();
    const type = (await field.getAttribute('type')) ?? 'text';
    const value = type === 'number' ? '3' : type === 'date' ? '2020-01-15' : type === 'tel' ? uniquePhone() : 'Test';
    await field.fill(value);
  }
  // Choice questions (chips): answer any that has nothing picked yet.
  const groups = page.locator('main [role="radiogroup"]');
  for (let i = 0; i < (await groups.count()); i++) {
    const g = groups.nth(i);
    if ((await g.locator('[aria-checked="true"]').count()) === 0) await g.getByRole('radio').first().click();
  }
}
