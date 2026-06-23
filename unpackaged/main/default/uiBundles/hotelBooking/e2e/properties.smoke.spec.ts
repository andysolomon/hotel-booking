import { test, expect } from '@playwright/test';

/**
 * RUNG 1 — visual proof of the walking skeleton.
 *
 * SMOKE: read-only, no writes/seed — safe on any reachable env.
 * Verifies the React uiBundle renders LIVE Property + Room data from Salesforce
 * (the SF -> GraphQL/UI API -> React path).
 *
 * Run against LIVE org data via the dev proxy:
 *   1) npm run dev                                  # vite dev server (5173)
 *   2) sf ui-bundle dev -o hotel-booking -n hotelBooking -u http://localhost:5173 -p 4545
 *   3) PLAYWRIGHT_BASE_URL=http://localhost:4545 \
 *      PLAYWRIGHT_HAR=e2e/__artifacts__/properties.har \
 *      npx playwright test properties.smoke
 *
 * Run offline against built dist/ (no org; data will be empty): just `npx playwright test`.
 */
test('Properties page renders seeded properties with their rooms', async ({ page }) => {
  await page.goto('/');

  // React app mounted.
  await expect(page.getByRole('heading', { name: 'Properties', level: 1 })).toBeVisible();

  // Seeded properties (proves the GraphQL/UI API round-trip returned data).
  await expect(page.getByText('Seaside Inn')).toBeVisible();
  await expect(page.getByText('Downtown Lofts')).toBeVisible();

  // Nested child related list rendered (proves Rooms__r resolved).
  await expect(page.getByText('Ocean King 101')).toBeVisible();
  await expect(page.getByText('$189/night')).toBeVisible();

  // Rung-1 deliverable: full-page screenshot.
  await page.screenshot({
    path: 'e2e/__artifacts__/rung1-properties.png',
    fullPage: true,
  });
});
