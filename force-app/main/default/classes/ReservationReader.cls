/**
 * RUNG 5 — sharing-aware read of reservations.
 *
 * `with sharing` is the whole point: it makes record-level sharing (Private OWD +
 * ownership) actually apply, so a caller sees only the reservations shared to them.
 * Without this keyword, Apex runs in system mode and authZ silently vanishes — the
 * exact opposite of the booking guard, which is deliberately `without sharing`.
 *
 * The uiBundle's reads go through the UI API (which already enforces sharing); this
 * class is the Apex-side equivalent and lets us PROVE the isolation in a test.
 */
public with sharing class ReservationReader {

    public static Integer countVisible() {
        return [SELECT COUNT() FROM Reservation__c];
    }

    public static List<Reservation__c> listVisible() {
        return [SELECT Id, Name, Check_In__c, Check_Out__c FROM Reservation__c];
    }
}
