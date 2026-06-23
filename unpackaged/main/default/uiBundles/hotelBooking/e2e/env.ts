/**
 * Environment classification for safety-tiered Playwright runs (skill: playwright-multi-env).
 *
 * Tiers for hotel-booking:
 *   - local dev proxy / scratch org  -> safe for e2e + writes
 *   - sandbox / Experience Cloud preview (rung 5) -> safe for e2e
 *   - production Experience Cloud (future) -> SMOKE/read-only ONLY
 *
 * Guard destructive specs with: test.skip(isProd, "mutates data")
 */
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? '';

// A real production Salesforce host is *.my.salesforce.com WITHOUT scratch/sandbox markers.
const isSalesforceHost = /\.my\.salesforce\.com/.test(BASE_URL);
const isEphemeral = /scratch|sandbox|localhost|127\.0\.0\.1/.test(BASE_URL);

export const isProd = isSalesforceHost && !isEphemeral;
export const baseUrl = BASE_URL;
