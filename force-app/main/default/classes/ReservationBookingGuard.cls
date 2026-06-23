/**
 * RUNG 4 — prevents double-booking a room for overlapping dates (the CP commit).
 *
 * WHY `without sharing`: this is a data-integrity check, not a user feature. A guest
 * must NOT be able to see other guests' reservations (record sharing), but the overlap
 * check MUST consider them — otherwise the guard is blind to exactly the conflicts it
 * exists to stop. So we deliberately run the conflict query in system context.
 *
 * The two concurrency subtleties (see preventDoubleBooking):
 *   1. Locking only EXISTING reservations FOR UPDATE is not enough — if a room has no
 *      bookings yet, two concurrent inserts each lock zero rows and both commit (the
 *      phantom-insert race). We lock the parent Room__c row instead, which serializes
 *      all bookers on that room.
 *   2. Half-open intervals [check_in, check_out): the checkout day is free for the next
 *      guest, so adjacency (out == next in) is allowed, not a conflict.
 */
public without sharing class ReservationBookingGuard {

    // Statuses that occupy the room. A Cancelled reservation frees its dates.
    private static final Set<String> BLOCKING_STATUSES = new Set<String>{ 'Pending', 'Confirmed' };

    public static void preventDoubleBooking(
        List<Reservation__c> newReservations,
        Map<Id, Reservation__c> oldMap
    ) {
        // 1. Rooms referenced by the incoming BLOCKING reservations.
        Set<Id> roomIds = new Set<Id>();
        for (Reservation__c r : newReservations) {
            if (isBlocking(r) && r.Room__c != null) {
                roomIds.add(r.Room__c);
            }
        }
        if (roomIds.isEmpty()) {
            return;
        }

        // 2. Serialize concurrent bookers on the SAME room by locking the parent Room
        //    rows. Two transactions that both reach this line for the same room take
        //    turns; the loser blocks here until the winner commits, then continues to
        //    step 4 and sees the winner's freshly-committed reservation. This is what
        //    closes the phantom-insert race that FOR UPDATE on reservations cannot.
        List<Room__c> lockedRooms = [SELECT Id FROM Room__c WHERE Id IN :roomIds FOR UPDATE];
        System.debug('Locked ' + lockedRooms.size() + ' room(s) for booking.');

        // 3. Existing blocking reservations for those rooms, excluding the records being
        //    saved (so an update never conflicts with itself).
        Set<Id> incomingIds = (oldMap != null) ? oldMap.keySet() : new Set<Id>();
        Map<Id, List<Reservation__c>> existingByRoom = new Map<Id, List<Reservation__c>>();
        for (Reservation__c e : [
            SELECT Id, Name, Room__c, Check_In__c, Check_Out__c
            FROM Reservation__c
            WHERE Room__c IN :roomIds
              AND Status__c IN :BLOCKING_STATUSES
              AND Id NOT IN :incomingIds
        ]) {
            if (!existingByRoom.containsKey(e.Room__c)) {
                existingByRoom.put(e.Room__c, new List<Reservation__c>());
            }
            existingByRoom.get(e.Room__c).add(e);
        }

        // 4. Validate each incoming reservation against (a) committed reservations and
        //    (b) earlier blocking rows in THIS same DML batch (two new overlapping
        //    bookings inserted together must also be caught).
        Map<Id, List<Reservation__c>> acceptedInBatch = new Map<Id, List<Reservation__c>>();
        for (Reservation__c r : newReservations) {
            if (!isBlocking(r) || r.Room__c == null) {
                continue;
            }

            Reservation__c conflict = firstOverlap(r, existingByRoom.get(r.Room__c));
            if (conflict == null) {
                conflict = firstOverlap(r, acceptedInBatch.get(r.Room__c));
            }

            if (conflict != null) {
                r.addError(
                    'Room is already booked for those dates' +
                    (conflict.Name != null ? ' (conflicts with ' + conflict.Name + ').' : '.')
                );
            } else {
                if (!acceptedInBatch.containsKey(r.Room__c)) {
                    acceptedInBatch.put(r.Room__c, new List<Reservation__c>());
                }
                acceptedInBatch.get(r.Room__c).add(r);
            }
        }
    }

    private static Reservation__c firstOverlap(Reservation__c candidate, List<Reservation__c> others) {
        if (others == null) {
            return null;
        }
        for (Reservation__c o : others) {
            if (overlaps(candidate, o)) {
                return o;
            }
        }
        return null;
    }

    // Half-open overlap: [in, out) collide iff a.in < b.out AND a.out > b.in.
    private static Boolean overlaps(Reservation__c a, Reservation__c b) {
        return a.Check_In__c < b.Check_Out__c && a.Check_Out__c > b.Check_In__c;
    }

    // Default picklist value ('Confirmed') is applied before before-insert, but treat a
    // null status as blocking anyway — failing safe (assume it occupies the room).
    private static Boolean isBlocking(Reservation__c r) {
        return r.Status__c == null || BLOCKING_STATUSES.contains(r.Status__c);
    }
}
