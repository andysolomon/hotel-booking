import { test, expect } from '@playwright/test';
import { isProd } from './env';
import { uniqueStay } from './dates';

/**
 * RUNG 2 — e2e proof of the naive booking write.
 *
 * E2E tier: this spec WRITES data (creates a Reservation). Never run on prod
 * (skill: playwright-multi-env). Guarded below.
 */
test.skip(isProd, 'creates a reservation — not safe for production');

test('booking a room creates a reservation and shows it (read-your-writes)', async ({ page }) => {
  await page.goto('/book');
  await expect(page.getByRole('heading', { name: 'Book a Room', level: 1 })).toBeVisible();

  // Rooms must have loaded (more than just the placeholder option).
  const select = page.locator('select');
  await expect.poll(async () => select.locator('option').count()).toBeGreaterThan(1);
  await select.selectOption({ index: 1 });

  // Unique window per run — the rung-4 guard rejects overlaps, so a fixed date
  // would pass once then fail on every rerun.
  const { checkIn, checkOut } = uniqueStay(3);
  await page.locator('input[type="date"]').first().fill(checkIn);
  await page.locator('input[type="date"]').nth(1).fill(checkOut);

  const rowsBefore = await page.locator('tbody tr').count();

  await page.getByRole('button', { name: 'Book' }).click();

  // Confirmation with a real auto-number.
  await expect(page.getByText(/Booked RES-\d+/)).toBeVisible();

  // read-your-writes: the reservations table grew after the mutation + no-cache re-query.
  await expect.poll(async () => page.locator('tbody tr').count()).toBeGreaterThan(rowsBefore);

  await page.screenshot({ path: 'e2e/__artifacts__/rung2-booking.png', fullPage: true });
});
