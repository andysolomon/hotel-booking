import { test, expect } from '@playwright/test';
import { isProd } from './env';
import { uniqueStay, shiftDays } from './dates';

/**
 * RUNG 4 — e2e proof the Apex double-booking guard surfaces in the UI.
 *
 * Books a unique window (succeeds), then an OVERLAPPING window on the SAME room
 * (rejected by ReservationTrigger -> ReservationBookingGuard). The UI-API GraphQL
 * create returns the addError() message, which Book.tsx renders as an error.
 *
 * E2E tier: writes data. Never on prod.
 */
test.skip(isProd, 'creates reservations — not safe for production');

test('overlapping booking on the same room is rejected by the guard', async ({ page }) => {
  const { checkIn, checkOut } = uniqueStay(3);

  await page.goto('/book');
  await expect(page.getByRole('heading', { name: 'Book a Room', level: 1 })).toBeVisible();

  const select = page.locator('select');
  await expect.poll(async () => select.locator('option').count()).toBeGreaterThan(1);
  await select.selectOption({ index: 1 });

  // 1) First booking on a free window — succeeds.
  await page.locator('#checkIn').fill(checkIn);
  await page.locator('#checkOut').fill(checkOut);
  await page.getByRole('button', { name: 'Book' }).click();
  await expect(page.getByText(/Booked RES-\d+/)).toBeVisible();

  // 2) Same room, OVERLAPPING window (shifted one night) — must be rejected.
  await page.locator('#checkIn').fill(shiftDays(checkIn, 1));
  await page.locator('#checkOut').fill(shiftDays(checkOut, 1));
  await page.getByRole('button', { name: 'Book' }).click();

  // The Apex addError() message bubbles all the way to the UI, and the success
  // confirmation is gone — nothing was committed for the overlapping window.
  await expect(page.getByText(/already booked/i)).toBeVisible();
  await expect(page.getByText(/Booked RES-\d+/)).toHaveCount(0);

  await page.screenshot({ path: 'e2e/__artifacts__/rung4-rejected.png', fullPage: true });
});
