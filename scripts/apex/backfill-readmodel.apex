// Rung 6 — backfill the search read-model from existing OLTP data.
// Triggers only fire on new DML, so existing rooms/reservations need a one-time projection.
Set<Id> roomIds = new Map<Id, Room__c>([SELECT Id FROM Room__c]).keySet();
ListingReadModel.syncFromRooms(roomIds);

List<Reservation__c> blocking = [
    SELECT Id, Room__c, Check_In__c, Check_Out__c, Status__c
    FROM Reservation__c WHERE Status__c IN ('Pending', 'Confirmed')
];
ListingReadModel.mirrorReservations(blocking);

System.debug('Backfilled ' + [SELECT COUNT() FROM Listing__c] + ' listings, '
    + [SELECT COUNT() FROM Booked_Range__c] + ' booked ranges');
