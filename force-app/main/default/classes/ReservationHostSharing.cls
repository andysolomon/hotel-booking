/**
 * RUNG 5 — host access via Apex managed sharing (the cross-owner authZ case).
 *
 * A reservation is OWNED by the booking guest (Private OWD → guest sees own). But the
 * HOST who owns the parent property must also see bookings on it, WITHOUT owning the
 * records. "Share to whoever owns the parent property" is a relationship a declarative
 * sharing rule can't express, so we grant it programmatically: on insert/update we
 * create a Reservation__Share row for the property owner (RowCause = Manual).
 *
 * Trade-off noted: a Manual share is dropped if the reservation's owner changes. A
 * durable alternative is a custom Apex sharing reason (SharingReason metadata), but
 * that metadata is finicky to deploy; Manual keeps the concept intact for this rung.
 *
 * `without sharing`: creating share rows and reading other users' property ownership is
 * an integrity/admin operation, like the booking guard.
 */
public without sharing class ReservationHostSharing {

    public static void grantHostAccess(List<Reservation__c> reservations) {
        // reservation -> its room -> parent property's owner (the host)
        Set<Id> roomIds = new Set<Id>();
        for (Reservation__c r : reservations) {
            if (r.Room__c != null) {
                roomIds.add(r.Room__c);
            }
        }
        if (roomIds.isEmpty()) {
            return;
        }

        Map<Id, Id> hostByRoom = new Map<Id, Id>();
        for (Room__c room : [SELECT Id, Property__r.OwnerId FROM Room__c WHERE Id IN :roomIds]) {
            if (room.Property__r != null) {
                hostByRoom.put(room.Id, room.Property__r.OwnerId);
            }
        }

        List<Reservation__Share> shares = new List<Reservation__Share>();
        for (Reservation__c r : reservations) {
            Id hostId = hostByRoom.get(r.Room__c);
            // Skip if there's no host, or the host already owns the reservation (a host
            // booking their own room would already see it).
            if (hostId == null || hostId == r.OwnerId) {
                continue;
            }
            shares.add(new Reservation__Share(
                ParentId = r.Id,
                UserOrGroupId = hostId,
                AccessLevel = 'Read',
                RowCause = 'Manual'
            ));
        }

        if (!shares.isEmpty()) {
            // allOrNone=false: tolerate the duplicate share on re-fire (e.g. update).
            Database.insert(shares, false);
        }
    }
}
