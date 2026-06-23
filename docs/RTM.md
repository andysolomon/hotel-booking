# Requirements Traceability Matrix — hotel-booking

Maps every requirement from `hotel-booking-design.md` to the rung that delivered it, the
implementation, and the artifact that PROVES it. (Rung ladder in the design doc §7.)

## Functional

| Req | Requirement | Rung | Implementation | Proof |
|---|---|---|---|---|
| FR-1 | Browse/search properties & rooms by city + date | 6 | `Listing__c` read-model + `Search.tsx` (city/price/date filter) | `e2e/search.smoke.spec.ts` (Loft A excluded for booked dates) |
| FR-2 | View listing's rooms, nightly price, availability | 1, 6 | `Properties.tsx` (Property→Rooms__r), `Search.tsx` | `e2e/properties.smoke.spec.ts` |
| FR-3 | Create a reservation for room + date range | 2 | `Book.tsx` → UI-API `Reservation__cCreate` | `e2e/book.e2e.spec.ts` (RES-… created) |
| FR-4 | View my trips (authZ-scoped) | 5 | `ReservationReader` (`with sharing`) | `ReservationSharingTest` (B can't see A's) |
| FR-5 | Cancel my reservation → frees dates | 4, 6 | guard treats Cancelled as non-blocking; read-model drops the Booked_Range | `ReservationBookingGuardTest.cancelledDoesNotBlock`, `ListingReadModelTest` |
| FR-6 | Host: manage own properties/rooms | 5 | OWD + ownership + `ReservationHostSharing` (managed share) | `ReservationHostSharingTest` (host sees own-property bookings only) |
| FR-7 | Leave a review (AP write) | 8 | `Review__c` (Public Read) | `PaymentServiceTest.reviewIsASimpleApWrite` |
| FR-8 | Pay for a reservation (idempotent) | 8 | `PaymentService` + Vercel mock gateway | `PaymentServiceTest` + live PAY-00000 |
| FR-9 | Bulk import listings/rooms | 7 | Spring Boot Bulk API 2.0 service (JWT bearer) | `scripts/demo/bulk-ingest.sh` (3/3), App Runner deploy |

## Non-functional

| Req | Requirement | Rung | Implementation | Proof |
|---|---|---|---|---|
| NFR-1 | No double-book (CP commit) | 3, 4 | `ReservationTrigger`→`ReservationBookingGuard`: parent-Room `FOR UPDATE` + half-open overlap | `ReservationBookingGuardTest` (5/5); live concurrent → 1 of 2 won (RES-00005) |
| NFR-2 | Read-your-writes (guest) | 2 | re-query `cacheControl: 'no-cache'` after mutate | `book.e2e.spec.ts` (table grows) |
| NFR-3 | Search at scale (~1,040 QPS, AP) | 6 | denormalized `Listing__c`/`Booked_Range__c`, event-fed, queried off the OLTP objects | `search.smoke.spec.ts`; capacity math in design §3 |
| NFR-4 | AuthZ on every request | 5 | Private OWD + owner + `with sharing` + `viewAllRecords=false` | `ReservationSharingTest`, `ReservationHostSharingTest` |
| NFR-5 | Security reflexes | 4,5,7 | `without sharing` only for integrity; View All off; parameterized SOQL; JWT-bearer (no stored passwords) | tests + JWT de-risk (`arc-sf-jwt-bearer`) |
| NFR-6 | Bulk load non-transactional & idempotent | 7 | Bulk API 2.0; re-runnable (External-Id upsert) | `bulk-ingest.sh` |
| NFR-7 | Exactly-once payment | 8 | unique `Idempotency_Key__c` + gateway key-dedup; callout-first ordering | `PaymentServiceTest` (gateway called once); live (2 charges → 1 PAY) |

## Out of scope (chosen, not forgotten)
- Real Experience Cloud LWR reservation UI (rung 5 proved external authN; UI not built).
- External uiBundle hosting (`webAppOptIn` not a valid scratch setting; app stays internal).
- Live JWT token in this org farm (Connected App creation blocked; ECA stood up, flow proven-in-principle).
