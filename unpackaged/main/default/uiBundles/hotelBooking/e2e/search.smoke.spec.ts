import { test, expect } from '@playwright/test';

/**
 * RUNG 6 — smoke proof of availability search over the read-model.
 *
 * Read-only (queries Listing__c / Booked_Range__c only) → safe anywhere.
 * Loft A (Downtown Lofts, Chicago) is booked Sep 1–5 in the seed, so it must drop
 * out of results for an overlapping date range and reappear for a free one.
 */
test('availability search filters the read-model by city and dates', async ({ page }) => {
  await page.goto('/search');
  await expect(page.getByRole('heading', { name: 'Search', level: 1 })).toBeVisible();

  // Catalog loaded from the read-model (all three seeded rooms).
  await expect.poll(async () => page.locator('tbody tr').count()).toBeGreaterThanOrEqual(3);
  await expect(page.getByText('Ocean King 101')).toBeVisible();
  await expect(page.getByText('Loft A')).toBeVisible();

  // Filter to Chicago — only the Downtown Lofts listing remains.
  await page.locator('#city').fill('Chicago');
  await expect(page.getByText('Loft A')).toBeVisible();
  await expect(page.getByText('Ocean King 101')).toHaveCount(0);

  // Request Sep 1–5 — Loft A is booked then, so it must be EXCLUDED.
  await page.locator('#ci').fill('2026-09-01');
  await page.locator('#co').fill('2026-09-05');
  await expect(page.getByText('Loft A')).toHaveCount(0);
  await expect(page.getByText(/No listings match/i)).toBeVisible();

  // Move to free dates — Loft A reappears (availability is date-aware).
  await page.locator('#ci').fill('2026-09-10');
  await page.locator('#co').fill('2026-09-12');
  await expect(page.getByText('Loft A')).toBeVisible();

  await page.screenshot({ path: 'e2e/__artifacts__/rung6-search.png', fullPage: true });
});
