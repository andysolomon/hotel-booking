/**
 * RUNG 6 — the search read-model stays in sync with the OLTP objects.
 */
@isTest
private class ListingReadModelTest {

    @isTest
    static void catalogAndAvailabilityProjected() {
        Property__c p = new Property__c(Name = 'Read Inn', City__c = 'Readville');
        insert p;
        Room__c room = new Room__c(Name = 'R1', Property__c = p.Id, Price_Per_Night__c = 150);
        insert room;

        // Catalog projected from Room + parent Property.
        List<Listing__c> listings = [
            SELECT City__c, Price_Per_Night__c, Property_Name__c
            FROM Listing__c WHERE Room_External_Id__c = :room.Id
        ];
        System.assertEquals(1, listings.size(), 'A listing should be projected for the room');
        System.assertEquals('Readville', listings[0].City__c);
        System.assertEquals(150, listings[0].Price_Per_Night__c);
        System.assertEquals('Read Inn', listings[0].Property_Name__c);

        Test.startTest();
        // Booking mirrors into availability.
        Reservation__c res = new Reservation__c(
            Room__c = room.Id, Check_In__c = Date.newInstance(2026, 7, 1),
            Check_Out__c = Date.newInstance(2026, 7, 4), Status__c = 'Confirmed'
        );
        insert res;
        System.assertEquals(1,
            [SELECT COUNT() FROM Booked_Range__c WHERE Reservation_External_Id__c = :res.Id],
            'Confirmed booking should mirror a booked range');

        // Cancelling frees the dates in the read-model.
        res.Status__c = 'Cancelled';
        update res;
        System.assertEquals(0,
            [SELECT COUNT() FROM Booked_Range__c WHERE Reservation_External_Id__c = :res.Id],
            'Cancelling should remove the mirrored range');
        Test.stopTest();

        // Property city change propagates to the denormalized listing.
        p.City__c = 'Newtown';
        update p;
        System.assertEquals('Newtown',
            [SELECT City__c FROM Listing__c WHERE Room_External_Id__c = :room.Id LIMIT 1].City__c,
            'Property city change should re-sync the listing');
    }
}
