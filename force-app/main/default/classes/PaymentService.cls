/**
 * RUNG 8 — idempotent payment charge (the CP/idempotent corner).
 *
 * Exactly-once under retries via THREE layers, in this ORDER (Salesforce forbids a
 * callout after uncommitted DML, so we must call out BEFORE writing):
 *   1. Read-first: if a Payment with this key exists, return it — no callout.
 *   2. Callout FIRST, passing the key. The GATEWAY dedupes on the same Idempotency-Key,
 *      so a retried or concurrent callout returns the same charge — never a second one.
 *   3. Record the payment. Idempotency_Key__c is UNIQUE, so if a concurrent request
 *      already inserted with this key, the DB rejects ours (DUPLICATE_VALUE) and we
 *      return the winner's row.
 *
 * So gateway-side idempotency (2) protects the MONEY; the DB unique key (3) protects
 * the RECORD. Both, because the callout can't be transactional with the insert.
 */
public with sharing class PaymentService {

    private static final String ENDPOINT = 'https://payments-mock.vercel.app/api/charge';

    public static Payment__c charge(Id reservationId, Decimal amount, String idempotencyKey) {
        // 1. Already charged with this key? Return it — no callout.
        List<Payment__c> existing = findByKey(idempotencyKey);
        if (!existing.isEmpty()) {
            return existing[0];
        }

        // 2. Callout FIRST (no DML yet). The gateway's key-dedup makes this safe under
        //    retries: same key -> same charge (replayed), never a double charge.
        HttpRequest req = new HttpRequest();
        req.setEndpoint(ENDPOINT);
        req.setMethod('POST');
        req.setHeader('Content-Type', 'application/json');
        req.setHeader('Idempotency-Key', idempotencyKey);
        req.setBody(JSON.serialize(new Map<String, Object>{
            'amount' => amount,
            'reference' => String.valueOf(reservationId)
        }));
        HttpResponse resp = new Http().send(req);
        Map<String, Object> result = (Map<String, Object>) JSON.deserializeUntyped(resp.getBody());

        // 3. Record it. The unique key guards concurrent duplicates.
        Payment__c payment = new Payment__c(
            Reservation__c = reservationId,
            Amount__c = amount,
            Idempotency_Key__c = idempotencyKey,
            Provider_Charge_Id__c = (String) result.get('chargeId'),
            Status__c = (resp.getStatusCode() >= 200 && resp.getStatusCode() < 300) ? 'Succeeded' : 'Failed'
        );
        try {
            insert payment;
        } catch (DmlException e) {
            if (isDuplicate(e)) {
                return findByKey(idempotencyKey)[0]; // a concurrent request won the race
            }
            throw e;
        }
        return payment;
    }

    private static List<Payment__c> findByKey(String key) {
        return [
            SELECT Id, Status__c, Amount__c, Provider_Charge_Id__c, Idempotency_Key__c
            FROM Payment__c WHERE Idempotency_Key__c = :key LIMIT 1
        ];
    }

    private static Boolean isDuplicate(DmlException e) {
        for (Integer i = 0; i < e.getNumDml(); i++) {
            if (e.getDmlType(i) == StatusCode.DUPLICATE_VALUE) {
                return true;
            }
        }
        return false;
    }
}
