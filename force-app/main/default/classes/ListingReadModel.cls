/**
 * RUNG 6 — fills the denormalized SEARCH read-model from the OLTP objects.
 *
 * Catalog: Property/Room  -> Listing__c (one row per room, city/price denormalized).
 * Availability: Reservation -> Booked_Range__c (mirror of CONFIRMED/PENDING bookings;
 * removed when a reservation is Cancelled).
 *
 * Wired to after-insert/update triggers. This is trigger-fed for the build; in
 * production the same projection would run off Change Data Capture / Platform Events
 * so the read path is fully decoupled (AP) from the transactional commit (CP).
 * `without sharing`: it maintains a system-owned index, like the other read-side jobs.
 */
public without sharing class ListingReadModel {

    private static final Set<String> BLOCKING = new Set<String>{ 'Pending', 'Confirmed' };

    /** Catalog: upsert one Listing per room, keyed by the room id. */
    public static void syncFromRooms(Set<Id> roomIds) {
        if (roomIds == null || roomIds.isEmpty()) {
            return;
        }
        List<Listing__c> listings = new List<Listing__c>();
        for (Room__c r : [
            SELECT Id, Name, Price_Per_Night__c, Property__r.Name, Property__r.City__c
            FROM Room__c WHERE Id IN :roomIds
        ]) {
            listings.add(new Listing__c(
                Name = (r.Property__r?.Name != null ? r.Property__r.Name + ' — ' : '') + r.Name,
                Room_External_Id__c = r.Id,
                Property_Name__c = r.Property__r?.Name,
                City__c = r.Property__r?.City__c,
                Price_Per_Night__c = r.Price_Per_Night__c
            ));
        }
        upsert listings Room_External_Id__c;
    }

    /** Property changed (e.g. city) — re-sync all its rooms' listings. */
    public static void syncFromProperties(Set<Id> propertyIds) {
        if (propertyIds == null || propertyIds.isEmpty()) {
            return;
        }
        Set<Id> roomIds = new Set<Id>();
        for (Room__c r : [SELECT Id FROM Room__c WHERE Property__c IN :propertyIds]) {
            roomIds.add(r.Id);
        }
        syncFromRooms(roomIds);
    }

    /** Availability: mirror blocking reservations into Booked_Range__c, drop cancelled. */
    public static void mirrorReservations(List<Reservation__c> reservations) {
        Set<String> roomIds = new Set<String>();
        for (Reservation__c r : reservations) {
            if (r.Room__c != null) {
                roomIds.add(String.valueOf(r.Room__c));
            }
        }
        if (roomIds.isEmpty()) {
            return;
        }

        Map<String, Id> listingByRoom = new Map<String, Id>();
        for (Listing__c l : [SELECT Id, Room_External_Id__c FROM Listing__c WHERE Room_External_Id__c IN :roomIds]) {
            listingByRoom.put(l.Room_External_Id__c, l.Id);
        }

        List<Booked_Range__c> toUpsert = new List<Booked_Range__c>();
        List<String> cancelledResIds = new List<String>();
        for (Reservation__c r : reservations) {
            Id listingId = listingByRoom.get(String.valueOf(r.Room__c));
            if (listingId == null) {
                continue; // catalog row not built yet; backfill will reconcile
            }
            if (BLOCKING.contains(r.Status__c)) {
                toUpsert.add(new Booked_Range__c(
                    Listing__c = listingId,
                    Check_In__c = r.Check_In__c,
                    Check_Out__c = r.Check_Out__c,
                    Reservation_External_Id__c = r.Id
                ));
            } else {
                cancelledResIds.add(r.Id); // Cancelled -> free the dates in the read-model
            }
        }

        if (!toUpsert.isEmpty()) {
            upsert toUpsert Reservation_External_Id__c;
        }
        if (!cancelledResIds.isEmpty()) {
            delete [SELECT Id FROM Booked_Range__c WHERE Reservation_External_Id__c IN :cancelledResIds];
        }
    }
}
