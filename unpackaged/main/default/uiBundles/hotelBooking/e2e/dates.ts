/**
 * Date helpers for booking specs.
 *
 * Since rung 4, the Apex guard rejects overlapping bookings — so a spec that books
 * the SAME window every run would pass once and fail forever after. We generate a
 * unique far-future window per run (3+ years out, away from the seed data) so the
 * happy-path spec always lands on free dates.
 */
function fmt(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function shiftDays(isoDate: string, n: number): string {
  const d = new Date(isoDate + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return fmt(d);
}

export function uniqueStay(nights = 3): { checkIn: string; checkOut: string } {
  const base = new Date();
  base.setUTCFullYear(base.getUTCFullYear() + 3); // well past any seed/demo data
  base.setUTCDate(base.getUTCDate() + (Date.now() % 600)); // spread runs apart
  const checkIn = fmt(base);
  return { checkIn, checkOut: shiftDays(checkIn, nights) };
}
