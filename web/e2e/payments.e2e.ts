import { expect, test } from '@playwright/test';
import { bookOnline, logIn, owner } from './support';

test('UPI: client sends the UTR, the owner confirms the money and the booking shows as paid', async ({ page, browser }) => {
  const { ref, name } = await bookOnline(page, { pay: 'upi' });
  await expect(page.getByRole('heading', { name: /by UPI/i })).toBeVisible();

  const utr = String(Date.now()).slice(-12).padStart(12, '4');
  await page.getByLabel('UPI transaction ID').fill(utr);
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText(/we'll confirm|waiting|being checked|confirm it/i).first()).toBeVisible();

  // The owner, in their own browser session.
  const ownerContext = await browser.newContext();
  const dash = await ownerContext.newPage();
  await logIn(dash, owner('glow-studio'));
  await dash.goto('/app/payments');
  const row = dash.getByRole('listitem').filter({ hasText: name });
  await expect(row).toBeVisible();
  await expect(row).toContainText(utr);
  await row.getByRole('button', { name: 'Confirm' }).click();
  await dash.getByRole('alertdialog').getByRole('button', { name: 'Money received' }).click();
  await expect(dash.getByRole('listitem').filter({ hasText: name })).toHaveCount(0);
  await ownerContext.close();

  // Back on the client's page.
  await page.goto(`/booking/${ref}`);
  await expect(page.getByText('Paid').first()).toBeVisible();
});

test('pay at venue: the owner records cash from the booking drawer', async ({ page, browser }) => {
  const { ref, name } = await bookOnline(page, { pay: 'venue' });

  const ownerContext = await browser.newContext();
  const dash = await ownerContext.newPage();
  await logIn(dash, owner('glow-studio'));
  await dash.goto('/app/bookings');
  await dash.getByPlaceholder(/Search by name/).fill(ref);
  await dash.getByRole('row').filter({ hasText: name }).first().click();
  const drawer = dash.getByRole('dialog');
  await expect(drawer).toContainText(ref);
  await drawer.getByRole('button', { name: /Mark paid|Record payment/i }).first().click();
  const pay = dash.getByRole('dialog').last();
  await pay.getByRole('button', { name: /^(Save|Mark paid|Record)/ }).last().click();
  await expect(drawer.getByText('Paid').first()).toBeVisible();
  await ownerContext.close();
});
