# hotel-payments-mock (rung 8)

A tiny Vercel Function that simulates a payment gateway (Stripe/OTA stand-in) for the
hotel-booking integration drill. Salesforce Apex calls it via HTTP with an
`Idempotency-Key`; a retried charge with the same key returns the same result instead
of charging twice.

## Endpoint

`POST /api/charge`
- header `Idempotency-Key: <uuid>` (required)
- body `{ "amount": number, "currency"?: string, "reference"?: string }`

```bash
curl -X POST "$URL/api/charge" \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: abc-123' \
  -d '{"amount":630,"reference":"RES-00001"}'
# 201 -> {"chargeId":"ch_...","status":"succeeded","amount":630,...,"replayed":false}
# same key again -> 200 {"...","replayed":true}   (no second charge)
```

## Notes
- Idempotency store is **in-memory / per-instance** (ephemeral) — fine for a mock. The
  durable exactly-once guarantee lives in Salesforce: `Payment__c.Idempotency_Key__c` is
  a **unique External Id**, so Apex only calls out once per key.
- Deploy: `vercel deploy --prod --yes` from this directory.
