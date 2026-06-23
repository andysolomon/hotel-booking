/**
 * RUNG 6 — project Room (and its parent Property's city/price) into the Listing
 * search read-model. After insert/update so the row Id exists.
 */
trigger RoomTrigger on Room__c (after insert, after update) {
    ListingReadModel.syncFromRooms(Trigger.newMap.keySet());
}
