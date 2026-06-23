# hotel-bulk-loader (rung 7)

A Spring Boot service that JWT-authenticates to Salesforce and ingests records via
**Bulk API 2.0** (submit job → upload CSV → poll). It's a *separate* backend because
the Multi-Framework Data SDK is GraphQL/UI-API-scoped and excludes Bulk API 2.0, and
because bulk ingest is an async, at-scale, server-to-server job. **Cannot run on Vercel**
(no Java runtime) → deploys to Railway or Render via the `Dockerfile`.

The auth flow and the Bulk lifecycle were de-risked first via CLI — see
`scripts/demo/bulk-ingest.sh` (the exact REST sequence this service implements).

## Endpoints

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/ingest/{sobject}?operation=insert` | raw CSV (`text/csv`) | Runs a Bulk 2.0 job, returns the outcome |
| GET | `/actuator/health` | — | Liveness probe for Railway/Render |

```bash
curl -X POST "$SVC/ingest/Property__c?operation=insert" \
  -H "Content-Type: text/csv" \
  --data-binary $'Name,City__c\nBulk Inn,Austin\nBulk Lodge,Denver'
# -> {"jobId":"750...","state":"JobComplete","recordsProcessed":2,"recordsFailed":0}
```

## Configuration (env vars — never commit secrets)

| Var | Meaning |
|---|---|
| `SF_CLIENT_ID` | External Client App / Connected App consumer key |
| `SF_USERNAME` | Integration user the JWT impersonates (`sub`) |
| `SF_LOGIN_URL` | `https://login.salesforce.com` (or the org My Domain for scratch/sandbox) |
| `SF_PRIVATE_KEY` | **PKCS#8** PEM (newlines may be `\n`-escaped on one line) |
| `SF_API_VERSION` | e.g. `v66.0` |
| `PORT` | injected by the host |

**Private key must be PKCS#8** (Java `KeyFactory` requires it). `openssl genrsa` emits
PKCS#1, so convert once:

```bash
openssl pkcs8 -topk8 -inform PEM -outform PEM -nocrypt \
  -in .jwt/server.key -out .jwt/server.pk8
# then: export SF_PRIVATE_KEY="$(cat .jwt/server.pk8)"
```

The `.crt` (public cert) is uploaded to the Salesforce External Client App; the `.pk8`
private key stays in the service env.

## Run locally

```bash
export SF_CLIENT_ID=... SF_USERNAME=... SF_LOGIN_URL=... SF_API_VERSION=v66.0
export SF_PRIVATE_KEY="$(cat ../../.jwt/server.pk8)"
mvn spring-boot:run
```

## Deploy (Railway / Render)

Both detect the `Dockerfile`. Set the env vars above in the service dashboard; the
health check path is `/actuator/health`. (Org-config note: classic Connected App
creation is disabled on the current scratch org farm — this service auths via an
**External Client App**; see `docs/progress.md` rung-7 notes.)
