/**
 * RUNG 4 — tests for the double-booking guard.
 *
 * We can't unit-test true parallelism (the FOR UPDATE lock is exercised by the live
 * concurrent demo, scripts/demo/rung3-double-booking.sh, after deploy). What we CAN
 * pin down deterministically is the decision logic: overlap rejected, half-open
 * adjacency allowed, cancelled frees dates, different rooms independent, and the
 * same-DML-batch conflict.
 */
@isTest
private class ReservationBookingGuardTest {

    private static Room__c makeRoom(String name) {
        Property__c p = new Property__c(Name = 'Test Inn ' + name, City__c = 'Testville');
        insert p;
        Room__c room = new Room__c(Name = name, Property__c = p.Id, Price_Per_Night__c = 100);
        insert room;
        return room;
    }

    private static Reservation__c res(Id roomId, Integer ci, Integer co, String status) {
        return new Reservation__c(
            Room__c = roomId,
            Check_In__c = Date.newInstance(2026, 7, ci),
            Check_Out__c = Date.newInstance(2026, 7, co),
            Status__c = status
        );
    }

    @isTest
    static void adjacentBookingsAllowed() {
        Room__c room = makeRoom('Adjacent');
        insert res(room.Id, 1, 3, 'Confirmed'); // [Jul 1, Jul 3)
        Test.startTest();
        // [Jul 3, Jul 5) — starts exactly when the other ends. Half-open => no overlap.
        Database.SaveResult sr = Database.insert(res(room.Id, 3, 5, 'Confirmed'), false);
        Test.stopTest();
        System.assert(sr.isSuccess(), 'Adjacent (half-open) booking should be allowed: ' + sr.getErrors());
    }

    @isTest
    static void overlappingBookingRejected() {
        Room__c room = makeRoom('Overlap');
        insert res(room.Id, 1, 5, 'Confirmed'); // [Jul 1, Jul 5)
        Test.startTest();
        Database.SaveResult sr = Database.insert(res(room.Id, 3, 7, 'Confirmed'), false); // overlaps Jul 3-4
        Test.stopTest();
        System.assert(!sr.isSuccess(), 'Overlapping booking must be rejected');
        System.assert(
            sr.getErrors()[0].getMessage().containsIgnoreCase('already booked'),
            'Expected double-booking error, got: ' + sr.getErrors()[0].getMessage()
        );
    }

    @isTest
    static void cancelledDoesNotBlock() {
        Room__c room = makeRoom('Cancelled');
        insert res(room.Id, 1, 5, 'Cancelled'); // cancelled => frees the dates
        Test.startTest();
        Database.SaveResult sr = Database.insert(res(room.Id, 3, 7, 'Confirmed'), false);
        Test.stopTest();
        System.assert(sr.isSuccess(), 'A cancelled reservation should not block: ' + sr.getErrors());
    }

    @isTest
    static void differentRoomsAllowed() {
        Room__c r1 = makeRoom('R1');
        Room__c r2 = makeRoom('R2');
        insert res(r1.Id, 1, 5, 'Confirmed');
        Test.startTest();
        Database.SaveResult sr = Database.insert(res(r2.Id, 1, 5, 'Confirmed'), false); // same dates, other room
        Test.stopTest();
        System.assert(sr.isSuccess(), 'Overlap on a DIFFERENT room is fine: ' + sr.getErrors());
    }

    @isTest
    static void overlapWithinSameBatchRejected() {
        Room__c room = makeRoom('Batch');
        Test.startTest();
        List<Database.SaveResult> srs = Database.insert(
            new List<Reservation__c>{
                res(room.Id, 1, 5, 'Confirmed'),
                res(room.Id, 3, 7, 'Confirmed') // overlaps the first row in the SAME insert
            },
            false
        );
        Test.stopTest();
        Integer ok = 0, failed = 0;
        for (Database.SaveResult sr : srs) {
            if (sr.isSuccess()) { ok++; } else { failed++; }
        }
        System.assertEquals(1, ok, 'Exactly one of two overlapping batch rows should succeed');
        System.assertEquals(1, failed, 'Exactly one of two overlapping batch rows should fail');
    }
}
