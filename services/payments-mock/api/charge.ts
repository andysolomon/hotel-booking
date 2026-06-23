/**
 * Rung 8 — mock payments gateway (stands in for Stripe/an OTA payment SaaS).
 *
 * POST /api/charge
 *   header: Idempotency-Key: <uuid>   (required)
 *   body:   { amount: number, currency?: string, reference?: string }
 *
 * Honors the Idempotency-Key: the SAME key returns the SAME charge (replayed:true)
 * instead of charging again. NOTE: this store is in-memory and per-instance (ephemeral)
 * — fine for a mock. The DURABLE exactly-once guarantee lives in Salesforce, where the
 * key is a UNIQUE External Id on Payment__c, so Apex only ever calls out once per key.
 *
 * Web-standard Vercel Function (named export + Request/Response).
 */
interface Charge {
  chargeId: string;
  status: 'succeeded';
  amount: number;
  currency: string;
  reference: string | null;
}

const store = new Map<string, Charge>();

export async function POST(request: Request): Promise<Response> {
  const key = request.headers.get('idempotency-key') ?? '';
  if (!key) {
    return Response.json({ error: 'Idempotency-Key header required' }, { status: 400 });
  }

  const body = (await request.json().catch(() => ({}))) as Partial<Charge>;
  const amount = body.amount;
  if (typeof amount !== 'number' || amount <= 0) {
    return Response.json({ error: 'amount must be a number > 0' }, { status: 400 });
  }

  const existing = store.get(key);
  if (existing) {
    return Response.json({ ...existing, replayed: true }, { status: 200 });
  }

  const charge: Charge = {
    chargeId: 'ch_' + Math.random().toString(36).slice(2, 12),
    status: 'succeeded',
    amount,
    currency: body.currency ?? 'USD',
    reference: body.reference ?? null,
  };
  store.set(key, charge);
  return Response.json({ ...charge, replayed: false }, { status: 201 });
}
