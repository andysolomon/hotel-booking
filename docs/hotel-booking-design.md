# Hotel-Booking — System Design

> Design-before-code artifact for the guided build. Companion to `progress.md`.
> Exemplar: `projects/todo-app`. Mode: guide (Andy writes concept-bearing code).
> Data model authority: `docs/diagrams/er-diagram.jpeg` (Andy's ER diagram).

## 1. Scope (decided 2026-06-18; revised after ER diagram)

| Decision | Choice | Why it matters |
|---|---|---|
| Property scope | **Marketplace / aggregator** (Airbnb / Booking.com shape) | Hosts own properties; guests book + review. Search-heavy, AP read path, big read:write skew. |
| Inventory model | **Individual physical rooms + date-range overlap** | Double-booking = reject overlapping `[check_in, check_out)` on a specific `room_id`, under a row lock. |
| Primary actor | **Guest self-service** (host role also modeled) | Frontend-first; authZ (`WHERE user_id = me`) early. Hosts manage their own listings. |

Hard problems, named up front: **(1) never double-book a specific room under concurrency**,
**(2) availability search across all listings at ~1,000 peak read QPS**, **(3) exactly-once payment**.

## 2. Requirements

### Functional (CRUD spine first)
- **FR-1** Browse/search properties & rooms by city + date range (read, the hot path).
- **FR-2** View a listing's rooms, nightly price, availability (read).
- **FR-3** Create a reservation for a specific room + date range (write, the correctness path).
- **FR-4** View my trips / reservations (read-your-writes, authZ-scoped to the user).
- **FR-5** Cancel my reservation → frees the room's dates.
- **FR-6** Host: create/manage properties & rooms (host-scoped authZ).
- **FR-7** Leave a review on a property after a stay (AP write).
- **FR-8** Pay for a reservation (idempotent, via mock payment SaaS).
- **FR-9** Bulk import listings/rooms/availability (batch, via Bulk API 2.0).

### Non-functional
- **NFR-1 No double-book.** Concurrent overlapping bookings on one room → exactly one wins. (CP commit.)
- **NFR-2 Read-your-writes** for the booking guest.
- **NFR-3 Search at scale** — ~1,040 peak read QPS cannot hit SF directly → denormalized search read-model / cache (mandatory, not optional).
- **NFR-4 AuthZ on every request** — guests see/cancel only their own reservations; hosts manage only their own properties.
- **NFR-5 Security reflexes** — FLS/CRUD enforced (`WITH USER_MODE`), parameterized SOQL, JWT-bearer for Spring Boot (no stored passwords; SF identity, not the diagram's `password_hash`).
- **NFR-6 Bulk load non-transactional & idempotent** — re-runnable nightly imports.
- **NFR-7 Exactly-once payment** — idempotency key; no double charge under retry.

### Out of scope (chosen, not forgotten)
- Dynamic pricing / revenue optimization (rates are loaded / per-night override, not computed).
- Real payment capture (mock SaaS on Vercel stands in).
- Channel-manager / external OTA sync beyond the Bulk import drill.
- Messaging between host and guest.
- Multi-currency settlement (currency stored, not converted).

## 3. Capacity math (revised for marketplace)

Assumptions: 50,000 properties × ~4 rooms = **200,000 rooms**; 60% occupancy; 3-night avg
stay; look-to-book **~200:1**.

- Bookings/day ≈ 200,000 × 0.60 ÷ 3 ≈ **40,000**
- Searches/day ≈ 40,000 × 200 ≈ **8,000,000**; with ~3 detail views each + my-trips ≈ **~30,000,000 reads/day**
- Writes/day (book+cancel+review+payment) ≈ **110,000** → 1.3 avg QPS, **~4 peak**
- Reads/day ≈ **30,000,000** → 347 avg QPS, **~1,040 peak**
- **Read:write ≈ 270:1**

**Insight:** flipping single-chain → marketplace moved peak reads ~14 → ~1,040 QPS (~70×) by
changing one scope word. Capacity is a function of **scope**, not a fixed app property. At this
read rate, serving search from Salesforce is impossible (API/governor limits) → a denormalized
search read-model / cache is now a **required component** (NFR-3), not a deferred seam.

## 4. CAP stance — four-way split

| Operation | Stance | Mechanism |
|---|---|---|
| Listing search | **AP** (stale ok) | Denormalized read-model / cache fronting SF. |
| Booking commit | **CP** (refuse under partition) | Apex `SELECT … FOR UPDATE` + half-open overlap exclusion on `room_id`. |
| Reviews | **AP** (eventual) | Plain insert; no cross-entity invariant. |
| Payment | **CP + idempotent** | Idempotency key; exactly-once charge via mock SaaS. |

Booking commit predicate (half-open intervals): reject if an active reservation exists where
`check_in < existing.check_out AND check_out > existing.check_in` for that `room_id`.
AVAILABILITY (per-room, per-date, `is_available`, `price_override`) is the **optimistic display**;
the overlap check is the **authoritative commit**.

## 5. Data model (Andy's ER diagram — `docs/diagrams/er-diagram.jpeg`)

Relational → Salesforce translation (tables → `__c`; FK → lookup/master-detail; UNIQUE/index →
unique External ID + indexed field; SQL example query → SOQL/GraphQL; transactional guard →
Apex `FOR UPDATE`):

| Diagram table | SF object | Notes |
|---|---|---|
| USERS | **Contact** (or `AppUser__c`) w/ host|guest role | SF identity handles auth; no `password_hash` stored. |
| PROPERTIES | **Property__c** | `host` → Contact lookup; city/lat/long indexed for search. |
| ROOMS | **Room__c** | child of Property; `price_per_night`, capacity, bed. |
| AVAILABILITY | **RoomAvailability__c** | (Room, `Date__c`, `is_available`, `price_override`) — denormalized read-model. |
| RESERVATIONS | **Reservation__c** | (guest→Contact, Room, check_in, check_out, total_price, status). Overlap source-of-truth. |
| PAYMENTS | **Payment__c** | (Reservation, amount, currency, method, status) — idempotent. |
| REVIEWS | **Review__c** | (guest→Contact, Property, rating, comment) — for properties, not rooms. |

Recommended indexes (from the diagram, as SF indexed/External-ID fields): `Property(city)`,
`RoomAvailability(room, date)`, `Reservation(check_in, check_out)`.

### 5.1 Identity & access (decided 2026-06-20)

Guests and hosts are **external Experience Cloud users**, NOT internal Salesforce platform
users. Each is a `User` backed by a `Contact` (matches §5). Three identity contexts:

| Who | Login | License | Access model |
|---|---|---|---|
| **Guest** (browse, book, my-trips) | Experience Cloud site | **External Identity** (identity-only, high-volume) or **Customer Community** | **Sharing sets** — no role hierarchy; built for thousands→millions |
| **Host** (manage own listings) | Experience Cloud site | **Customer Community Plus** (or Partner Community) | Role hierarchy + sharing rules |
| **Bulk loader** (Spring Boot) | *no* site login | Internal **integration user**, **JWT bearer** (Connected/External Client App) | Server-to-server; never touches Experience Cloud |

Anonymous (logged-out) browsing is **not** served by Salesforce — Salesforce locks down the
guest-user profile by design, and the ~1,040 peak read QPS (mostly anonymous, look-to-book 200:1)
is served by the **search read-model / cache** (NFR-3). Authenticated actions (book, my-trips,
manage listings) require an Experience Cloud login + the Data SDK app.

Delivery: the Multi-Framework **"External User App" template** provisions an Experience Cloud
site + external auth for the Data SDK `uiBundle`. It is **open beta (scratch/sandbox only, no
prod)** — fine here, since this build never leaves scratch orgs/sandboxes. Identity is introduced
at **rung 5**; **rung 1 stays internal** (fastest path to prove SF→GraphQL→React).

> Org state (2026-06-20): Digital Experiences is **not yet enabled** in the dev orgs (`Network`
> object absent), but all external-user licenses are present. Enabling it is a rung-5 task.

## 6. Architecture (component view — Andy to draw)

```
Guest/Host ─▶ React + TS (@salesforce/sdk-data, hosted IN Salesforce as uiBundle)
   │  search (AP)                         │ booking commit (CP)
   ▼                                      ▼
┌──────────────────────┐         ┌─────────────────────────────────┐
│ Search read-model /  │◀────────│        Salesforce (org)          │
│ cache (NFR-3)        │  sync   │ Property/Room/Availability       │
│ ~1,040 peak read QPS │         │ Reservation (overlap source)     │
└──────────────────────┘         │ Apex: FOR UPDATE + overlap check │
                                 │ Payment / Review                 │
                                 └─────────────────────────────────┘
                                   ▲                      ▲
         Bulk API 2.0 (JWT bearer) │                      │ callout (idempotent)
                                   │                      │
   ┌───────────────────────────┐      ┌──────────────────────────────┐
   │ Java Spring Boot loader   │      │ Vercel mock SaaS             │
   │ Railway/Render            │      │ payment + (opt) OTA supplier │
   │ submit job → poll → done  │      │ idempotency drills           │
   └───────────────────────────┘      └──────────────────────────────┘
```

Every box's "why": React/SDK = interactive CRUD; search cache = NFR-3 (SF can't serve 1,000 QPS);
Apex FOR UPDATE = CP commit the SDK can't guarantee; Spring Boot/Railway = Bulk API 2.0 (out of
SDK scope, long-poll job Vercel can't host); Vercel mock = payment idempotency + integration drills.

## 7. Rung ladder (one concept per rung; SDLC artifacts wrap each)

| Rung | Concept | Proves |
|---|---|---|
| **0** | Design + ER diagram (done) + component diagram | Requirements, capacity, CAP, data model. |
| **1** | Walking skeleton: read-only listing search (Property/Room) GraphQL → React uiBundle | SF→GraphQL→React path end-to-end. |
| **2** | Create a reservation (naive write, no concurrency control) for a specific room | The write path works… and is unsafe. |
| **3** | **Demonstrate the double-booking race** (two overlapping bookings on one room both succeed) | The bug, reproduced. |
| **4** | **Fix it**: Apex `FOR UPDATE` + half-open overlap exclusion | CP commit; concurrency test green. |
| **5** | AuthN/AuthZ: enable Digital Experiences, External User App site, external identity (guest=Customer Community/External Identity, host=CC Plus), `WHERE user_id = me`, cancel frees dates | Read-your-writes + ownership + external login. |
| **6** | Availability **search across listings** + denormalized read-model / cache (NFR-3) | AP read path that survives 1,000 QPS. |
| **7** | **Java Spring Boot + Bulk API 2.0** import of listings/rooms/availability (JWT bearer) on Railway/Render | Non-transactional batch path. |
| **8** | **Payments** (idempotent, via Vercel mock SaaS) + **Reviews** (AP write) | Exactly-once + eventual-consistency writes. |
| **9** | Release mgmt & ops: 2GP packaging, RTM freeze, rollback/hotfix runbooks, DORA | Production-grade delivery (todo-app Phase 8–9). |

## 8. Open trade-offs to revisit
- Search read-model technology (Postgres+search, an external index, or the Spring Boot service
  doubling as a read API) — decided at rung 6.
- Overlap exclusion vs. per-date `is_available` flips as the authoritative store — overlap chosen
  (single source of truth = Reservation rows; AVAILABILITY is derived/denormalized).
- ~~Contact-as-user vs. Experience Cloud users~~ **RESOLVED (§5.1):** external Experience Cloud
  users, Contact-backed; guests = External Identity/Customer Community (sharing sets), hosts =
  Customer Community Plus. Delivered via Multi-Framework External User App template (beta) at rung 5.
