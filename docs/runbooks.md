# Runbooks & Ops — hotel-booking (rung 9)

Operational procedures for the build. All commands run from the repo root.

## Architecture at a glance
- **Package payload** (`force-app/`) — objects, fields, Apex (guard/sharing/read-model/payment),
  triggers, permission set, remote site. Shipped as the unlocked 2GP package `hotel-booking`.
- **Org config + UI** (`unpackaged/`) — Communities `settings`, the External Client App (rung 7),
  the React **uiBundle**. Deployed separately (not in the package).
- **External services** — Spring Boot Bulk loader (`services/bulk-loader/`, AWS App Runner) and the
  mock payments gateway (`services/payments-mock/`, Vercel).

## Runbook: stand up a working org from scratch
```bash
sf org create scratch -f config/experience-scratch-def.json -a hotel-booking-xc \
  --duration-days 7 -v arc-devhub-hotel
ORG=hotel-booking-xc ./scripts/setup-org.sh      # deploys settings+objects+permset+Apex+uiBundle, seeds
sf project deploy start -o hotel-booking-xc -d force-app/main/default/remoteSiteSettings
```
Verify: `sf apex run test -o hotel-booking-xc -l RunLocalTests` → expect 20/20.
Note: newly-deployed optional fields may lag in *ad-hoc* SOQL for a few minutes (compiled Apex/tests are
fine immediately) — don't redeploy to "fix" it.

## Runbook: release via unlocked 2GP package
```bash
sf package version create --package hotel-booking --installation-key-bypass \
  --skip-validation --wait 30 -v arc-devhub-hotel        # -> 04t… version id
sf package install --package 04t… --target-org <org> --wait 20 --no-prompt
```
Proven: `hotel-booking 0.1.0.1` installed clean into a fresh org (all 7 objects + triggers).
For a *promotable* (released) version, drop `--skip-validation` (runs validation + code coverage).

## Runbook: deploy the external services
- **Bulk loader (AWS App Runner):** `./services/bulk-loader/deploy-aws.sh` (ECR + CodeBuild + App Runner).
  Teardown (stop billing): `./services/bulk-loader/teardown-aws.sh`.
- **Payments mock (Vercel):** `cd services/payments-mock && vercel deploy --prod --yes`. Endpoint must be
  public (Vercel Authentication off) for the Apex callout.

## Runbook: rollback
- **Apex/metadata bug:** redeploy the previous git revision of `force-app/` (`sf project deploy start`).
- **Bad package version:** install the prior `04t…` version over it (unlocked packages upgrade in place);
  or `sf package version delete` the bad one.
- **Booking guard regression:** the trigger is the single chokepoint — disable `ReservationTrigger`
  (deploy `status=Inactive`) only as an emergency; double-booking risk returns until re-enabled.

## Runbook: seed / backfill
```bash
sf apex run -o <org> -f scripts/apex/seed-rung1.apex          # 2 properties, 3 rooms
sf apex run -o <org> -f scripts/apex/backfill-readmodel.apex  # project existing data into Listing/Booked_Range
```
(Seeding rooms auto-creates Listings via `RoomTrigger`; backfill only needed for pre-existing data.)

## Runbook: demos / proofs
- Double-booking race + fix: `ROOM_ID=<id> ./scripts/demo/rung3-double-booking.sh` (override A_IN/A_OUT/
  B_IN/B_OUT for a fresh window).
- Bulk API 2.0 lifecycle: `ORG=<org> ./scripts/demo/bulk-ingest.sh`.
- Idempotent payment: two `PaymentService.charge(resId, amount, key)` calls → one Payment.

## DORA framing
- **Deployment frequency** — every rung shipped via `sf project deploy start`; releases via 2GP version
  create. CI would deploy on merge to main.
- **Lead time for change** — source → scratch org in one `setup-org.sh` (~minutes); package version in ~1 min.
- **Change failure rate** — guarded by 20 Apex tests (RunLocalTests) + Playwright smoke/e2e before deploy;
  transactional deploys roll back on failure.
- **MTTR** — rollback = redeploy prior git rev or prior package version; the guard/trigger is one chokepoint.

## Known operational gotchas (banked lessons → see progress.md)
- PermissionSet XML: all `<objectPermissions>` before `<fieldPermissions>`; `<description>` ≤255.
- `viewAllRecords=true` silently bypasses record sharing — keep it false on Private objects.
- Apex tests run in system mode → use `with sharing` to actually enforce authZ.
- Deploying WITH tests is transactional with the test — a failing test rolls back the metadata fix.
- Callout-after-DML is forbidden → call external services BEFORE writing.
- Required lookups need a `<deleteConstraint>`.
- Org-farm scratch orgs block classic Connected App creation → use External Client Apps.
