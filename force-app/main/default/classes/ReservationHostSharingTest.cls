/**
 * RUNG 5 — host access via Apex managed sharing.
 *
 * Proves the cross-owner case: a reservation owned by the GUEST is visible to the
 * HOST who owns the parent property (via the Host_Access share), but NOT to an
 * unrelated host. Read through ReservationReader (with sharing) so sharing applies.
 */
@isTest
private class ReservationHostSharingTest {

    private static User makeUser(String tag) {
        Profile std = [SELECT Id FROM Profile WHERE Name = 'Standard User' LIMIT 1];
        String uniq = tag + System.now().getTime();
        return new User(
            FirstName = 'User', LastName = tag,
            Username = uniq + '@hotelbooking.test.example.com',
            Email = uniq + '@example.com', Alias = tag.left(8),
            ProfileId = std.Id, TimeZoneSidKey = 'America/Los_Angeles',
            LocaleSidKey = 'en_US', EmailEncodingKey = 'UTF-8', LanguageLocaleKey = 'en_US'
        );
    }

    @isTest
    static void hostSeesBookingsOnTheirProperty() {
        User hostA = makeUser('hA');
        User hostB = makeUser('hB');
        User guest = makeUser('gst');

        // Setup-object DML isolated via runAs (avoids MIXED_DML with the data below).
        System.runAs(new User(Id = UserInfo.getUserId())) {
            insert new List<User>{ hostA, hostB, guest };
            PermissionSet ps = [SELECT Id FROM PermissionSet WHERE Name = 'Hotel_App_Access' LIMIT 1];
            insert new List<PermissionSetAssignment>{
                new PermissionSetAssignment(AssigneeId = hostA.Id, PermissionSetId = ps.Id),
                new PermissionSetAssignment(AssigneeId = hostB.Id, PermissionSetId = ps.Id),
                new PermissionSetAssignment(AssigneeId = guest.Id, PermissionSetId = ps.Id)
            };
        }

        // hostA owns the property + room.
        Id roomId;
        System.runAs(hostA) {
            Property__c p = new Property__c(Name = 'HostA Inn', City__c = 'Testville');
            insert p;
            Room__c room = new Room__c(Name = 'A1', Property__c = p.Id, Price_Per_Night__c = 100);
            insert room;
            roomId = room.Id;
        }

        Test.startTest();
        // Guest books hostA's room — after-insert grants hostA a Host_Access share.
        System.runAs(guest) {
            insert new Reservation__c(
                Room__c = roomId,
                Check_In__c = Date.newInstance(2026, 7, 1),
                Check_Out__c = Date.newInstance(2026, 7, 4),
                Status__c = 'Confirmed'
            );
        }
        Test.stopTest();

        System.runAs(guest) {
            System.assertEquals(1, ReservationReader.countVisible(), 'Guest sees their own booking');
        }
        System.runAs(hostA) {
            System.assertEquals(1, ReservationReader.countVisible(),
                'Host A must see the booking on their property (managed share)');
        }
        System.runAs(hostB) {
            System.assertEquals(0, ReservationReader.countVisible(),
                'Host B (unrelated) must NOT see it');
        }
    }
}
