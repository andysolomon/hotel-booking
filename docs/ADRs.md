# Architecture Decision Records — hotel-booking

Each ADR: Context → Decision → Consequences. Chronological.

## ADR-001 — Marketplace, not single-chain
**Context.** Initial framing was a single hotel chain (first-party). The ER diagram pushed toward
hosts + guests.
**Decision.** Model a **marketplace/aggregator** (Airbnb shape): hosts own properties, guests book & review.
**Consequences.** Capacity jumped ~14→~1,040 peak read QPS (~70×), turning the search cache from an
optional seam into a **required** component (NFR-3). External identity (hosts/guests) becomes real (rung 5).

## ADR-002 — Individual room + date-range overlap, not a room-type counter
**Context.** Two double-booking models: a per-room-type availability counter vs. booking specific rooms.
**Decision.** Reservations lock a **specific room** for a **half-open date range** `[check_in, check_out)`.
**Consequences.** Correctness reduces to interval-overlap (`aIn < bOut AND aOut > bIn`); checkout day is
free for the next guest. This one predicate drives the rung-3 detector, rung-4 guard, and rung-6 search.

## ADR-003 — Unlocked 2GP, no namespace
**Context.** Packaging model for release management.
**Decision.** **Unlocked** 2GP package, **no namespace** (matches the todo-app exemplar).
**Consequences.** Components keep bare API names (portable); package is for org-deployment discipline, not
ISV distribution. See ADR-010 for the package boundary.

## ADR-004 — Double-booking guard: Apex trigger + parent-row lock (not an Apex REST service)
**Context.** Rung 3 proved concurrent overlapping bookings both succeed. Where to put the CP guard?
**Decision.** A **before-insert/update trigger** (`ReservationBookingGuard`) that **locks the parent
`Room__c` row `FOR UPDATE`**, then runs the overlap check and `addError()`s.
**Consequences.** Guards EVERY write path (GraphQL create, Bulk API, manual) with no client change.
The parent-row lock is essential: `FOR UPDATE` on child reservations can't stop a phantom-insert race
when a room has no bookings yet. Runs `without sharing` (integrity must see all reservations).

## ADR-005 — AuthZ via Private OWD + Apex managed sharing (not sharing sets)
**Context.** Guests must see only their own reservations; hosts must see bookings on their properties.
**Decision.** `Reservation__c` OWD **Private** + owner = guest (+ `with sharing` reads, `viewAllRecords`
off). Host access via **Apex managed sharing** (`ReservationHostSharing` grants the property owner a share).
**Consequences.** Guest authZ is pure ownership; host (cross-owner) access is a relationship a declarative
sharing rule can't express, so it's programmatic. Made **sharing sets unnecessary**. `viewAllRecords=true`
would silently bypass all of it — the #1 footgun.

## ADR-006 — AP search read-model as in-platform denormalized objects
**Context.** NFR-3: ~1,040 QPS search can't hit the transactional objects (contends with CP locks, blows
API limits).
**Decision.** Denormalized `Listing__c` (catalog) + `Booked_Range__c` (availability mirror), fed by
triggers off Property/Room/Reservation; `Search.tsx` queries ONLY the read-model.
**Consequences.** *AP search, CP commit — same data, two models.* Eventually-consistent search is fine
(the rung-4 guard rejects the real double-book at commit). Trigger-fed for the build; CDC/Platform Events
in production for true async decoupling. (External Redis/index is the scale lever beyond this.)

## ADR-007 — Bulk loader: separate Spring Boot service on AWS App Runner; JWT via External Client App
**Context.** The Data SDK excludes Bulk API 2.0; bulk ingest is async, at-scale, server-to-server.
**Decision.** A **Spring Boot** service running the Bulk 2.0 lifecycle, auth via **JWT bearer**, deployed
to **AWS App Runner** (ECR + CodeBuild). Vercel can't host Java. Classic Connected App creation is blocked
on the org farm → used an **External Client App** for the JWT identity.
**Consequences.** App Runner deploy proven live (`/actuator/health` 200). JWT proven-in-principle (org-farm
config blocked the live token). App Runner torn down post-proof (billable); reproducible via `deploy-aws.sh`.

## ADR-008 — Idempotent payments: callout-first ordering + unique key + gateway dedup
**Context.** A retried charge must not double-charge (NFR-7). Salesforce forbids a callout after
uncommitted DML.
**Decision.** **Read-first → callout-first (passing Idempotency-Key) → insert with unique key.** The
**gateway** dedups (protects the money); the **unique `Idempotency_Key__c`** dedups (protects the record).
Reviews, by contrast, are a plain AP insert.
**Consequences.** Both guards needed precisely because the callout can't be transactional with the insert.
Proven live: 2 charges, same key → 1 Payment (PAY-00000). Mock gateway on Vercel (`payments-mock.vercel.app`).

## ADR-009 — SLDS CSS for UI parity, not design-system-react
**Context.** Wanted Salesforce-looking UI. The bundle is locked to React 19 by `@salesforce/platform-sdk`.
**Decision.** Use **SLDS CSS** (`@salesforce-ux/design-system`) authored as `slds-*` classes, not the
`@salesforce/design-system-react` component library.
**Consequences.** design-system-react calls the React-19-removed `findDOMNode` in its interactive
components (combobox/date-picker/modal) — unusable. SLDS CSS is the same stylesheet it emits, so identical
parity, zero version risk. Class-based SLDS on plain HTML kept the Playwright specs working through the reskin.

## ADR-010 — Package boundary: payload vs org-config/UI
**Context.** Not all metadata is packageable; some is org-specific.
**Decision.** `force-app/` = the **package payload** (objects, fields, Apex, triggers, permsets, remote
site). `unpackaged/` = **org-config + UI** deployed separately (org `settings`, the External Client App,
the `uiBundle`). `.forceignore` not used for this (it also blocks deploys); separate directories instead.
**Consequences.** The unlocked package installs cleanly into a fresh org (proven: `04t…` installed). Org
setup (Communities setting, ECA, uiBundle) is a separate deploy step (`setup-org.sh` deploys `unpackaged/`).
