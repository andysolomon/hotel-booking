/**
 * RUNG 6 — when a property changes (e.g. its city), re-project all its rooms'
 * Listing rows so the denormalized city/name stay correct in the read-model.
 */
trigger PropertyTrigger on Property__c (after update) {
    ListingReadModel.syncFromProperties(Trigger.newMap.keySet());
}
