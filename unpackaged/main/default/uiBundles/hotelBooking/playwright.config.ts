import { defineConfig, devices } from '@playwright/test';

// Static-serve port for offline/CI runs (built dist/, no Salesforce org).
const E2E_PORT = 5175;

// One config, many targets (skill: playwright-multi-env).
//  - PLAYWRIGHT_BASE_URL set  -> test a RUNNING server as-is (e.g. the
//    `sf ui-bundle dev` auth proxy for LIVE org data, or a future Experience
//    Cloud preview). webServer is skipped.
//  - unset                    -> boot `serve dist/` locally (offline/CI, mock/empty data).
const EXTERNAL_BASE_URL = process.env.PLAYWRIGHT_BASE_URL;
const BASE_URL = EXTERNAL_BASE_URL ?? `http://localhost:${E2E_PORT}`;
const useStaticServe = !EXTERNAL_BASE_URL;

// Optional HAR capture: PLAYWRIGHT_HAR=<path> records every request (incl. the
// GraphQL/UI API round-trip) with response bodies embedded.
const HAR_PATH = process.env.PLAYWRIGHT_HAR;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    // Reusable session: drop a storageState file here (e.g. for Experience Cloud
    // login at rung 5) via PLAYWRIGHT_STORAGE_STATE. Local dev proxy needs none —
    // it injects auth server-side.
    ...(process.env.PLAYWRIGHT_STORAGE_STATE
      ? { storageState: process.env.PLAYWRIGHT_STORAGE_STATE }
      : {}),
    // recordHar is a CONTEXT option, not a top-level `use` field — must be nested.
    ...(HAR_PATH
      ? { contextOptions: { recordHar: { path: HAR_PATH, content: 'embed' } } }
      : {}),
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: useStaticServe
    ? {
        // Serve built dist/ statically so e2e works without an SF org (vite preview
        // runs the bundle plugin and can fail offline).
        command: `npx serve dist -l ${E2E_PORT}`,
        url: `http://localhost:${E2E_PORT}`,
        reuseExistingServer: !process.env.CI,
        timeout: process.env.CI ? 120_000 : 60_000,
      }
    : undefined,
});
