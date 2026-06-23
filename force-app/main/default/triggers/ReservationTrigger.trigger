/**
 * RUNG 4 — concurrency guard for the double-booking race.
 *
 * Thin trigger: all logic lives in ReservationBookingGuard so it's testable and
 * bulk-safe. Fires on insert/update because both can introduce an overlap (a new
 * booking, or moving an existing one's dates/room). Runs inside the same save
 * transaction as the UI-API GraphQL create, so the existing React write path is
 * guarded with no client change.
 */
trigger ReservationTrigger on Reservation__c (before insert, before update, after insert, after update) {
    if (Trigger.isBefore) {
        // Rung 4 — reject overlapping bookings (needs the values pre-commit).
        ReservationBookingGuard.preventDoubleBooking(Trigger.new, Trigger.oldMap);
    } else {
        // Rung 5 — grant the property's host Read access (needs the record Id).
        ReservationHostSharing.grantHostAccess(Trigger.new);
        // Rung 6 — project into the search read-model's availability mirror.
        ListingReadModel.mirrorReservations(Trigger.new);
    }
}
