# Hotel-Booking — System Design Progress

**Source of truth** for this guided build. Resume from "Current task" at the bottom.

## System
Hotel-booking **marketplace** (Airbnb/Booking.com shape), built as a guided
system-design exercise using `projects/todo-app` as the exemplar (same 9-rung
discipline: docs-before-code, unlocked 2GP packaging, RTM/ADRs/runbooks).
Design doc: `docs/hotel-booking-design.md`. ER diagram: `docs/diagrams/er-diagram.jpeg`.

## Scope (revised 2026-06-18 after Andy's ER diagram)
- **Marketplace / aggregator** — hosts own properties, guests book + review (switched from single-chain).
- **Individual rooms + date-range overlap** for double-booking (switched from room-type counter).
- **Guest self-service** primary actor; host role also modeled.
- Payments (idempotent, via mock SaaS) + reviews IN scope.
- CAP: search=AP, booking commit=CP (FOR UPDATE + overlap), reviews=AP, payment=CP/idempotent.
- Capacity: ~1,040 peak read QPS → denormalized search read-model/cache is MANDATORY (NFR-3).

## Learning mode
**Guide** by default — Andy writes concept-bearing code; coach provides labeled boilerplate.
**Rung 1 exception (2026-06-20, Andy's call): watch-and-study** — coach writes the
concept-bearing parts WITH teaching narration; Andy reviews. Revert to guide on request.

## Stack (locked 2026-06-18)
- **Salesforce backend** — data model on custom objects, exposed via **GraphQL / UI API**.
- **Frontend** — React + TypeScript using the **Salesforce Multi-Framework Data SDK**
  (`@salesforce/sdk-data`, open beta), hosted **inside Salesforce as a uiBundle**
  (auth automatic via platform session). Interactive CRUD over GraphQL/UI API.
- **UI styling — SLDS for Salesforce parity (added 2026-06-22).** `@salesforce-ux/design-system`
  CSS (the Lightning Design System stylesheet), authored as `slds-*` classes on plain HTML,
  app root wrapped in `.slds-scope`. NOT `@salesforce/design-system-react` — that lib calls the
  React-19-removed `findDOMNode` in its interactive components (see lesson). Scaffold's Tailwind/
  shadcn kit stays installed but unused in our pages (SLDS wins the cascade: Tailwind is `@layer`d,
  SLDS is unlayered). Icons (sprite-driven markup) deferred — not needed for card/table parity.
- **Bulk ingest** — separate **Java Spring Boot** service hosting **Bulk API 2.0**
  ingest (submit job → poll until complete), deployed on **Railway/Render**
  (NOT Vercel — Vercel has no Java runtime / no persistent compute), auth to
  Salesforce via **JWT bearer** flow.
- **Optional Vercel mock SaaS** — external OTA / payments system for integration drills
  (matches the banking-app / platform-enablement "Vercel mock" pattern).
- **Packaging** — unlocked 2GP, no namespace (per todo-app ADR-003).

## Architectural decisions already grounded
- Vercel cannot host Spring Boot (confirmed: Vercel staff + runtime docs). Bulk loader
  goes to Railway/Render with background-worker polling. → see ADR (to be written).
- `@salesforce/sdk-data` excludes Bulk API 2.0 and is UI-API-object-scoped — this is the
  reason a separate bulk backend exists. The React app deploys to SF, not Vercel.

## Agreed rung ladder (locked 2026-06-18)
0. Design + ER diagram (done) + component diagram
1. Walking skeleton — read-only listing search (Property/Room) GraphQL → React uiBundle
2. Create a reservation (naive write, no concurrency control)
3. Demonstrate the double-booking race (overlapping bookings both succeed)
4. Fix it — Apex FOR UPDATE + half-open overlap exclusion (CP commit)
5. AuthN/AuthZ — host vs guest, WHERE user_id = me, cancel frees dates
6. Availability search across listings + denormalized read-model/cache (NFR-3)
7. Java Spring Boot + Bulk API 2.0 import (JWT bearer) on Railway/Render
8. Payments (idempotent, Vercel mock SaaS) + Reviews (AP write)
9. Release mgmt & ops — 2GP packaging, RTM, runbooks, DORA

## Lessons bank
- **Capacity is a function of scope, not the app.** Single-chain→marketplace moved peak reads ~14→~1,040 QPS (~70×) and turned the search cache from optional seam into a required box (NFR-3).
- **Read the scaffold, don't trust memory/research for a beta API.** The freshly generated `reactbasic` bundle uses **`@salesforce/platform-sdk` ^10.2.2** (`createDataSDK`, `gql` from root; data API `sdk.graphql.query({query,variables})`), NOT the `@salesforce/sdk-data` ^1.x the recipes repo/research showed. Package name drifted between versions.
- **uiBundle = build-then-deploy.** Deploy fails with "dist does not exist" until `npm run graphql:schema && npm run graphql:codegen && npm run build` produces `dist/`. `webAppOptIn` scratch setting was a red herring — it's the *external web-app* opt-in (rung 5), not needed for internal; the org rejected it but uiBundles deploy fine without it.
- **Metadata deploys are transactional.** One failed component (the permset) rolled back the whole deploy incl. the objects → "object not found" on the next step. Deploy interdependent metadata together.
- **Can't set FLS on a required field.** `Room__c.Property__c` is a required lookup → omit it from the permset (FLS is implicit) or deploy errors.
- **uiBundle local preview = vite's built-in proxy.** When vite (`npm run dev`) is already up, `sf ui-bundle dev` detects `@salesforce/vite-plugin-ui-bundle`'s built-in auth proxy and runs proxy-only — browse the **vite URL** (here :5175), not a separate proxy port. The proxy injects org auth server-side, so a clean Playwright browser gets live data with NO storageState/login.
- **Playwright `recordHar` is a CONTEXT option**, not a top-level `use` field — must be `use: { contextOptions: { recordHar } }` or it's silently ignored (HAR never written).
- **PermissionSet XML element ORDER matters**: all `<objectPermissions>` must precede all `<fieldPermissions>` or deploy fails "objectPermissions is duplicated." And `<description>` max length is **255 chars**.
- **UI API GraphQL DOES support mutations** (this SDK/version): `Mutation.uiapi → <Object>Create(input: {<Object>: <Representation>}) → { Record }`. Input fields are raw scalars (not `{value}`); `IdOrRef` for lookups; payload returns `{ Record }`.
- **Read-your-writes pattern**: `mutate()` never touches the SDK cache → after a write, re-query with `cacheControl: 'no-cache'` (or hold a `QueryResult` and call `refresh()`), else the UI shows stale data.
- **Half-open overlap test:** two date ranges `[in,out)` collide iff `existingCheckIn < newCheckOut AND existingCheckOut > newCheckIn`. Half-open = the check-out day is free (a guest leaving Sep 13 doesn't block a Sep 13 check-in). This single predicate is both the rung-3 detector (SOQL `WHERE`) and the rung-4 guard (Apex `SELECT ... FOR UPDATE` before insert).
- **`viewAllRecords` ("View All") silently bypasses ALL record sharing.** Our permset granted `viewAllRecords=true` on Reservation__c (carried from rung 1), so Private OWD did nothing — every guest saw every reservation. Set it `false`: a guest gets CRUD but only on records shared to them. This is the #1 authZ footgun — a single checkbox defeats the whole sharing model. Profiles can grant it too (verify: only System Administrator / Analytics Cloud Integration User had it; Standard User was clean).
- **Apex tests run in SYSTEM mode — `with sharing` is what turns authZ on.** A SOQL in a test (or any class without the keyword) ignores sharing even inside `System.runAs`. Proving guest isolation required reading through a `with sharing` class (`ReservationReader`). Mirror of the guard, which is `without sharing` for integrity. authZ = `with sharing` + Private OWD + ownership + no View All — all four, or it leaks.
- **Idempotent payment = read-first + gateway-key-dedup + DB-unique-key, in that ORDER.** Salesforce forbids a callout after uncommitted DML, so you must call out BEFORE writing: (1) if a Payment with the key exists, return it (no callout); (2) callout passing the Idempotency-Key — the GATEWAY dedups, protecting the money; (3) insert with the UNIQUE key — the DB dedups, protecting the record. Gateway idempotency and the DB unique constraint are BOTH needed precisely because the callout can't be in the same transaction as the insert. Reviews, by contrast, are a plain AP insert (no machinery) — same verb, different consistency.
- **Newly-deployed optional fields lag in AD-HOC SOQL but work in compiled Apex immediately.** After deploying a new object, `sf data query`/`Database.query`/anon-Apex `SELECT new_optional_field__c` can return "No such column" for minutes (a schema-cache propagation lag affecting the runtime query layer) — while the SAME field is fully usable by COMPILED Apex (classes/triggers resolve fields at deploy time). Proven: on a clean fresh org, 4/5 Payment__c fields were ad-hoc-unqueryable, yet `PaymentServiceTest` passed 20/20 and a LIVE `PaymentService.charge()` created PAY-00000 using those fields. Required external-id fields propagate first. Don't panic-redeploy to "fix" it (that doesn't help and wastes time) — trust compiled Apex / tests, and the ad-hoc layer catches up. (Earlier "field wedge from redeploys" diagnosis was WRONG — it was this lag all along.)
- **Bulk API 2.0 ingest lifecycle (proven via raw REST, `scripts/demo/bulk-ingest.sh`):** POST `/jobs/ingest` (object/operation/CSV) → PUT `…/batches` with `Content-Type: text/csv` → PATCH `{state:UploadComplete}` → GET poll until `JobComplete` → GET results. 3/3 records loaded. `sf api request -H "Content-Type: text/csv" --body -` handles the CSV upload. This is exactly what the Spring Boot service implements; auth there swaps the sf session for a JWT token.
- **This org-farm scratch org blocks JWT app creation hard.** Classic Connected App creation is disabled ("contact Salesforce Customer Support"). The modern External Client App (ECA) CAN be created (metadata: `.eca` + `.ecaOauth`/`.ecaGlblOauth` + `.ecaOauthPlcy`; consumer key lives in the GlblOauth file), but JWT bearer then hit a cascade: `isNamedUserJwtEnabled` defaults false (the JWT-flow toggle), plus runtime "external client app is not installed" / "user is not admin approved" / audience errors. These are org-identity-config friction, not the JWT flow itself (a solved pattern). De-risk conclusion: JWT works against a normally-configured org; don't burn cycles on org-farm ECA quirks.
- **AP search read-model vs CP commit — same data, two models.** Search hits a denormalized read-model (`Listing__c` catalog + `Booked_Range__c` availability mirror), fed by triggers off Property/Room/Reservation — it NEVER reads the transactional `Reservation__c`. So ~1,040 peak search QPS can't contend with the `FOR UPDATE` locks that protect booking correctness. The read path is eventually-consistent (a just-booked room can linger a beat in results); that's fine because the rung-4 guard still rejects the real double-book at commit. Same half-open overlap predicate, applied to the read-model for the availability filter. Trigger-fed for the build; production would project via CDC/Platform Events for true async decoupling. (Backfill needed for pre-existing data — triggers only fire on new DML; `scripts/apex/backfill-readmodel.apex`.)
- **A required lookup must declare a delete constraint** (`<deleteConstraint>Cascade|Restrict</deleteConstraint>`) or the field won't deploy ("must specify either cascade delete or restrict delete").
- **Host access (cross-owner) = Apex managed sharing, not a sharing rule.** A reservation is owned by the guest; the host owns the parent property. "Share to whoever owns the parent" isn't expressible declaratively, so the after-insert trigger inserts a `Reservation__Share` for the property owner. Used `RowCause='Manual'` (SharingReason metadata wouldn't deploy — "does not resolve to a valid sObject type"); trade-off: Manual shares drop on owner change. This made sharing SETS unnecessary — ownership + managed sharing covers guest and host.
- **External community users ARE creatable headlessly — after two gates.** (1) Communities setting `enableOotbProfExtUserOpsEnable=true` ("Allow standard external profiles for self-registration, user creation, login"), else "go to Setup > Digital Experiences > Settings…". (2) The portal Contact's Account owner must have a UserRole, else "portal account owner must have a role" — assign any role to the account owner (the admin). Then a `User` with `ContactId` + a Customer Community profile inserts fine. Proven: "Alice Guest" (Customer Community User) created via CLI.
- **Deploying WITH `-l RunSpecifiedTests` is transactional with the test.** When the sharing test failed, the deploy rolled back the very permset fix (`viewAllRecords=false`) that would make it pass — a chicken-and-egg. Fix: deploy the metadata change first (no tests), THEN run the test.
- **Lock the PARENT to stop a phantom-insert race.** `SELECT … FOR UPDATE` only locks rows that exist at query time. For the FIRST two overlapping bookings on a room there are no existing reservations to lock, so two txns both lock nothing and both insert. Fix: lock the shared parent (`Room__c FOR UPDATE`) — now the two txns serialize on the room row; the loser blocks, then re-reads and sees the winner. Proven live: concurrent run → exactly one of two committed.
- **Integrity checks run `without sharing` on purpose.** A guest must not SEE other guests' reservations (sharing), but the overlap guard must CONSIDER them or it's blind to the conflicts it exists to catch. So the guard class is `without sharing` while the app stays locked down. Visibility ≠ integrity scope.
- **Enforce invariants at the lowest shared layer.** The guard is a trigger, not client code — so the GraphQL create, the future Bulk API loader, and manual edits are ALL protected, and Book.tsx needed zero transport change (the `addError()` message rides back through the UI-API mutation's `errors[]`).
- **A new constraint breaks tests that depended on its absence.** Deploying the guard would have failed the rung-2 e2e (it re-booked a fixed occupied window every run). Specs that assert "a write succeeds" must use UNIQUE data (`e2e/dates.ts` → `uniqueStay()`), or they rot the moment the matching constraint ships.
- **"No guard" vs "the race" are different bugs.** Rung 3 double-books with NO check at all (sequential or concurrent both fail). The *race* is why a naive fix (`SELECT overlap; if none, insert`) is ALSO unsafe: two concurrent txns both read "none" before either writes. Fixing it needs a **pessimistic lock** (`FOR UPDATE` serializes the readers), not just the predicate — this is the CP corner of our CAP split (booking commit must reject the 2nd writer even at the cost of failing one guest).
- **A library's peer-dep range can lie — read the code, not the manifest.** `@salesforce/design-system-react@0.10.65` declares `react: '>=16.8'` (implying React 19 OK), but 12 of its component files (combobox, date-picker, popover, modal, menu-*) call **`ReactDOM.findDOMNode`, which React 19 REMOVED** — and its Modal rides `react-modal@3` (peer `^16 || ^17`). Static `<Card>`/`<DataTable>` would render; every interactive widget we need would crash. Verified by `grep findDOMNode node_modules/...` before writing any page. Since this bundle is pinned to React 19 by `@salesforce/platform-sdk`, the React SLDS lib is unusable → use the **SLDS CSS** instead (same stylesheet the React lib emits, so identical visual parity, zero version risk).
- **CSS `@layer` loses to unlayered — exploit it.** Tailwind v4 (`@import 'tailwindcss'`) emits everything inside `@layer`. SLDS ships unlayered. **Unlayered always beats layered regardless of source order**, so importing SLDS makes it win the cascade in our `.slds-scope` pages with no specificity hacks. SLDS 2.x has no `_vf` scoped build; classes are bare (`.slds-card`), opted-in by a `.slds-scope` ancestor that sets base type/reset.
- **SLDS styles plain HTML, so the Playwright specs survived the reskin untouched.** `slds-select` on a native `<select>`, `slds-table` on a real `<table>`, `<h1>`/button text preserved → rung-1 smoke + rung-2 e2e both passed against live data after the refactor, no spec edits.
- **Identity ≠ internal users.** Marketplace guests/hosts are **external Experience Cloud users** (Contact-backed): guest=External Identity/Customer Community (sharing sets, no roles), host=Customer Community Plus. The Spring Boot loader is a separate JWT-bearer integration user. Anonymous browse is locked down by SF → served by the search cache, not Salesforce. Multi-Framework "External User App" template (beta, scratch/sandbox-only) delivers the site; introduced at rung 5, not rung 1.

## Completed rungs
- **Rung 0 — Design (2026-06-20).** `hotel-booking-design.md` (scope, capacity, CAP, data model,
  identity §5.1, ladder). ER diagram + component diagram drawn by Andy, every box justified.
  Component diagram fixes: Apex Booking Commit nested in SF org; CDC/Events → Search Cache as the
  AP read-model fill. _(Andy to export final Excalidraw PNG → docs/diagrams/component-diagram.png.)_
- **Rung 1 — Walking skeleton (2026-06-21).** Read-only listing search proven end-to-end.
  Scratch org `hotel-booking`; objects Property__c/Room__c (+ Hotel_App_Access permset);
  `Properties.tsx` (gql Property→Rooms__r) wired as landing page; deployed to org. Visual proof:
  `docs/diagrams/rung1-properties.png` — Playwright smoke spec asserted live data ("Seaside Inn",
  "Ocean King 101", "$189/night") against the `sf ui-bundle dev` proxy; HAR confirmed GraphQL POST 200.
  **Playwright capability introduced** (BASE_URL-aware config, env-guard, smoke spec, HAR, screenshot,
  storageState hook) — see `force-app/.../uiBundles/hotelBooking/e2e/`.
- **Rung 2 — Naive reservation write (2026-06-21).** `Reservation__c` (Room__c req lookup, Guest__c→Contact,
  Check_In__c/Check_Out__c req Date, Status__c picklist, Total_Price__c, AutoNumber RES-{00000}).
  `executeGraphQLMutation` added; `Book.tsx` page (room picker + dates + create) wired into nav.
  Create via GraphQL mutation `uiapi { Reservation__cCreate(input:{Reservation__c:{…}}) { Record } }`,
  **no overlap check** (sets up rung 3). Read-your-writes done via `executeGraphQL(..., 'no-cache')` after
  the mutation. Verified: server-side mutation (RES-00000) + Playwright e2e booking (RES-00001, table grew),
  HAR confirmed `Reservation__cCreate 200`. Proof: `docs/diagrams/rung2-booking.png`.

- **Rung 3 — double-booking race reproduced (2026-06-22).** Fired two overlapping bookings on Loft A
  CONCURRENTLY through the exact UI-API `Reservation__cCreate` the Book page uses (Guest-A Sep 10–13,
  Guest-B Sep 12–15 — collide on the night of Sep 12). **Both returned 200 / `errors: []`** → RES-00003
  + RES-00004, both Confirmed on one room for the colliding window (verified by SOQL). Reproducible
  artifact: `scripts/demo/rung3-double-booking.sh`. This is the bug rung 4 fixes.
- **Rung 4 — race FIXED with Apex guard (2026-06-22, CP commit).** `ReservationTrigger` (before
  insert/update) → `ReservationBookingGuard` (`without sharing`): locks the parent `Room__c` row
  `FOR UPDATE` (serializes concurrent bookers — defeats the phantom-insert race that child-row locking
  can't), then runs the half-open overlap `SELECT` and `addError()`s on conflict. Guards EVERY write
  path (GraphQL now, Bulk API later) with no React transport change. Evidence: Apex test 5/5
  (`ReservationBookingGuardTest` — overlap rejected, half-open adjacency allowed, cancelled frees,
  different rooms independent, same-batch caught); live concurrent re-run on fresh Oct window → exactly
  ONE of two succeeded (RES-00005 won, the other got "Room is already booked… (conflicts with RES-00005)");
  non-overlapping bookings still succeed (RES-00006/00007); e2e `book-guard.e2e.spec.ts` proves the
  rejection surfaces in the UI. Proof: `docs/diagrams/rung4-rejected.png`.
- **Rung 5 — authN/authZ + external identity (2026-06-22).** Moved to Experience-enabled org
  `hotel-booking-xc` (new hub). **Guest authZ**: Reservation OWD=Private + owner=guest + `with sharing`
  (`ReservationReader`) + `viewAllRecords=false`; proven by `ReservationSharingTest` (A invisible to B).
  **Host authZ**: `ReservationHostSharing` after-insert Apex managed share (RowCause Manual) to the
  property owner; proven by `ReservationHostSharingTest` (host sees own-property bookings, unrelated host
  doesn't). **External identity**: Digital Experience site "Hotel Booking" (LWR, prefix `book`, **Live**),
  membership = Customer Community / Community Plus profiles + Hotel_App_Access permset; real Customer
  Community user "Alice Guest" created via CLI (gates: `enableOotbProfExtUserOpsEnable` setting +
  account-owner role). 18/18 Apex tests. Sharing sets proved unnecessary (managed sharing covers host).
  Site URL: https://velocity-force-124-dev-ed.scratch.my.site.com/book. NOT built: LWR reservation UI /
  external uiBundle hosting (webAppOptIn dead-end) — app stays internal; the site proves external authN.
  **Live authN confirmed 2026-06-22**: Andy logged into the published site as "Alice Guest" (Customer
  Community) and landed on the empty LWR home — external login works end-to-end (blank page = no UI built).
- **Rung 6 — availability search + denormalized read-model (2026-06-22).** In-platform read-model:
  `Listing__c` (per-room catalog: city/price/property) + `Booked_Range__c` (mirror of confirmed bookings).
  Fed by triggers: `RoomTrigger`/`PropertyTrigger` → `ListingReadModel.syncFromRooms/Properties` (upsert by
  Room id external-id); `ReservationTrigger` after → `ListingReadModel.mirrorReservations` (upsert blocking,
  delete on Cancel). `Search.tsx` queries ONLY the read-model (Listing + BookedRanges__r), filters
  city/price + half-open date overlap client-side — never touches Reservation__c (AP search path).
  Proven: `ListingReadModelTest` (catalog projects, booking mirrors, cancel frees, property-city
  propagates) + `search.smoke.spec.ts` (Loft A excluded for its booked Sep 1–5, reappears Sep 10–12).
  19/19 tests. Backfill: `scripts/apex/backfill-readmodel.apex`. Proof: `docs/diagrams/rung6-search.png`.
- **Rung 9 — release mgmt & ops (2026-06-23). PROJECT COMPLETE.** Unlocked 2GP package `hotel-booking`
  (`0Ho…`) created; version `04tgK000000DvjdQAC` (0.1.0.1) built and **installed clean into a fresh org**
  (all 7 objects + triggers present). Package boundary (ADR-010): `force-app/` = payload, `unpackaged/` =
  org-config (settings, ECA) + uiBundle deployed separately. Capstone docs: `docs/RTM.md` (every FR/NFR →
  rung → proof), `docs/ADRs.md` (10 decisions), `docs/runbooks.md` (stand-up / release / rollback / seed /
  DORA / gotchas). setup-org.sh updated for the new dir layout.
- **Rung 7 — Bulk API 2.0 ingest service, deployed (2026-06-22).** Bulk 2.0 de-risked via CLI
  (`scripts/demo/bulk-ingest.sh`, 3/3 records). JWT bearer proven-in-principle (org-farm scratch blocks
  Connected App creation; External Client App `Hotel_Bulk_Ingest` + cert in source, but live token gated by
  org config). Spring Boot service `services/bulk-loader/` (`SalesforceAuthService` hand-built RS256 JWT,
  `BulkIngestService` proven lifecycle, `IngestController`) **deployed to AWS App Runner** via
  `deploy-aws.sh` (ECR + CodeBuild cloud-build + App Runner). CodeBuild = first real compile, clean. Live:
  https://fhxutgrsbp.us-east-1.awsapprunner.com, `/actuator/health` → 200. `/ingest` gated on a usable JWT
  app. ⚠ billable — `teardown-aws.sh` to remove. (Torn down after the deploy proof.)
- **Rung 8 — idempotent payments + AP reviews (2026-06-22).** Vercel mock gateway `services/payments-mock/`
  (`/api/charge`, honors Idempotency-Key) deployed LIVE at https://payments-mock.vercel.app — idempotency
  verified via curl (same key → same charge, `replayed:true`; new key → new charge). `Payment__c`
  (unique `Idempotency_Key__c`, Amount, Status, Reservation, Provider_Charge_Id) + `Review__c` (Rating,
  Comment, Property, AP/Read). `PaymentService` (read-first → callout-first → unique-insert) +
  `PaymentServiceTest` (charge-once, retry-returns-same, gateway-called-once, AP review insert) — **20/20**.
  Remote Site Setting for the callout. **LIVE in-org charge PROVEN** (2026-06-23, clean-rebuilt org
  `test-1ugxfowgtjsc`): two `PaymentService.charge()` calls against the real Vercel gateway → exactly ONE
  Payment (PAY-00000), both returning the same record (idempotent end-to-end through real Apex→HTTP→Vercel).
  (The earlier "field glitch" was just ad-hoc-SOQL schema-cache lag — see lesson; compiled Apex/the app
  were always fine.)

---

## Environment
**Working org: `hotel-booking-xc` on DevHub `arc-devhub-hotel`** (NEW DevHub for scratch capacity +
Experience Cloud). Rebuild from source via `scripts/setup-org.sh`. Old `hotel-booking` org (old hub)
superseded. `webAppOptIn` isn't a valid scratch setting (both hubs) — external uiBundle hosting unresolved
(doesn't block anything built so far).
**AWS (rung 7):** App Runner service live in us-east-1 (account 048674617441). ⚠ **BILLABLE (~24/7)** —
run `services/bulk-loader/teardown-aws.sh` to stop charges.
**Org state not in source:** UserRole "Executive" (admin — required for portal accounts); external user
"Alice Guest" (Customer Community, pw `Guest1234!`) — site login
https://velocity-force-124-dev-ed.scratch.my.site.com/book/login.

## Current task
## 🏁 PROJECT COMPLETE — all 9 rungs done (2026-06-23)
Every rung built, proven, and recorded. Definition-of-done met:
- ✅ Design doc (scope, capacity math, CAP stance, architecture, trade-offs) — `hotel-booking-design.md`
- ✅ Architecture diagram (Andy's, every box justified) — `docs/diagrams/`
- ✅ Explicit trade-offs articulated — `docs/ADRs.md` (10 ADRs)
- ✅ Working code per rung, exercised end-to-end — 20/20 Apex tests + Playwright smoke/e2e + live proofs
- ✅ Requirements traceability — `docs/RTM.md` (FR-1..9, NFR-1..7 → rung → proof)
- ✅ Release engineering — unlocked 2GP package built + installed in a fresh org; runbooks + DORA

**Working org:** `hotel-booking-xc` = `test-1ugxfowgtjsc` on hub `arc-devhub-hotel`.
**Live external services:** payments mock `payments-mock.vercel.app` (Vercel). (App Runner bulk loader was
deployed+proven then torn down — redeploy via `services/bulk-loader/deploy-aws.sh`.)

If extending later: the two scoped-out items are the live JWT token (org-farm blocks Connected App
creation; ECA stood up, flow proven-in-principle) and external uiBundle hosting (webAppOptIn unavailable).
Mode: watch-and-study throughout. Dev servers stopped.

Seed: `scripts/apex/seed-rung1.apex`. Full org rebuild: `scripts/setup-org.sh`. Dev server: `npm run dev`.
