import { expect, test } from '@playwright/test';
import { bookOnline, pickFreeSlot } from './support';

test.describe('Public booking', () => {
  test('client books (pay at venue), sees the confirmation and cancels with their phone', async ({ page }) => {
    const { ref, phone } = await bookOnline(page, { pay: 'venue' });

    await expect(page.getByRole('heading', { name: /confirmed/i })).toBeVisible();
    await expect(page.getByText(ref)).toBeVisible();

    // The manage link works on its own (as from the confirmation email).
    await page.goto(`/booking/${ref}`);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Mobile number').fill(phone);
    await dialog.getByRole('button', { name: /^Cancel (?!.*keep)/i }).click();
    await expect(page.getByText(/cancelled/i).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toHaveCount(0);
  });

  test('a wrong phone number cannot cancel someone else\'s booking', async ({ page }) => {
    const { ref } = await bookOnline(page, { pay: 'venue' });
    await page.goto(`/booking/${ref}`);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Mobile number').fill('9000000001');
    await dialog.getByRole('button', { name: /^Cancel (?!.*keep)/i }).click();
    await expect(dialog.getByText(/match|doesn't|does not/i)).toBeVisible();
    await dialog.getByRole('button', { name: 'Keep it' }).click();
    await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
  });

  test('client reschedules to another time', async ({ page }) => {
    const { ref, phone } = await bookOnline(page, { pay: 'venue' });
    await page.goto(`/booking/${ref}`);
    await page.getByRole('button', { name: 'Reschedule' }).click();
    await pickFreeSlot(page, 2, 'last');
    await page.getByLabel('Mobile number you booked with').fill(phone);
    await page.getByRole('button', { name: /^Move to/ }).click();
    await expect(page.getByText(/rescheduled|moved/i).first()).toBeVisible();
  });
});
