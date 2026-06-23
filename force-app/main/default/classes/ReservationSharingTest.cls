/**
 * RUNG 5 — authZ proof: a guest sees only their OWN reservations.
 *
 * With Reservation__c OWD = Private and the booking guest as the record owner,
 * record-level sharing (NOT a client WHERE clause) isolates guests. We prove it
 * with System.runAs two users: guest-A's reservation is invisible to guest-B.
 *
 * Note the separation of concerns vs. rung 4: the booking guard queries
 * `without sharing` (it must see EVERY reservation to detect conflicts), while the
 * user-facing read here respects sharing (authZ). Integrity scope ≠ visibility.
 */
@isTest
private class ReservationSharingTest {

    @testSetup
    static void seed() {
        // Non-setup DML only (Property/Room are Public Read, so any user can book them).
        Property__c p = new Property__c(Name = 'Shared Inn', City__c = 'Testville');
        insert p;
        insert new Room__c(Name = 'Room 1', Property__c = p.Id, Price_Per_Night__c = 100);
    }

    private static User makeGuest(String tag) {
        Profile std = [SELECT Id FROM Profile WHERE Name = 'Standard User' LIMIT 1];
        String uniq = tag + System.now().getTime();
        return new User(
            FirstName = 'Guest',
            LastName = tag,
            Username = uniq + '@hotelbooking.test.example.com',
            Email = uniq + '@example.com',
            Alias = tag.left(8),
            ProfileId = std.Id,
            TimeZoneSidKey = 'America/Los_Angeles',
            LocaleSidKey = 'en_US',
            EmailEncodingKey = 'UTF-8',
            LanguageLocaleKey = 'en_US'
        );
    }

    @isTest
    static void guestSeesOnlyOwnReservations() {
        User guestA = makeGuest('gA');
        User guestB = makeGuest('gB');

        // Setup-object DML (User + PermissionSetAssignment) must be isolated from the
        // non-setup DML above via runAs, or it's a MIXED_DML_OPERATION error.
        System.runAs(new User(Id = UserInfo.getUserId())) {
            insert new List<User>{ guestA, guestB };
            PermissionSet ps = [SELECT Id FROM PermissionSet WHERE Name = 'Hotel_App_Access' LIMIT 1];
            insert new List<PermissionSetAssignment>{
                new PermissionSetAssignment(AssigneeId = guestA.Id, PermissionSetId = ps.Id),
                new PermissionSetAssignment(AssigneeId = guestB.Id, PermissionSetId = ps.Id)
            };
        }

        Room__c room = [SELECT Id FROM Room__c LIMIT 1];

        Test.startTest();
        // Guest A books — the new reservation is owned by Guest A.
        System.runAs(guestA) {
            insert new Reservation__c(
                Room__c = room.Id,
                Check_In__c = Date.newInstance(2026, 7, 1),
                Check_Out__c = Date.newInstance(2026, 7, 4),
                Status__c = 'Confirmed'
            );
        }

        // Read through a `with sharing` class — otherwise the test runs in system
        // mode and sharing (the authZ) is bypassed even inside runAs.
        // Guest B must NOT see it (Private OWD, B is not the owner).
        System.runAs(guestB) {
            System.assertEquals(0, ReservationReader.countVisible(),
                'Guest B must not see Guest A reservations');
        }

        // Guest A sees their own.
        System.runAs(guestA) {
            System.assertEquals(1, ReservationReader.countVisible(),
                'Guest A must see their own reservation');
        }
        Test.stopTest();
    }
}
