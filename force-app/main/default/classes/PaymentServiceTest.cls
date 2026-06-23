/**
 * RUNG 8 — idempotent payments + AP review write.
 */
@isTest
private class PaymentServiceTest {

    /** Counts callouts so we can prove the gateway is hit at most once. */
    private class MockGateway implements HttpCalloutMock {
        Integer calls = 0;
        public HttpResponse respond(HttpRequest req) {
            calls++;
            System.assertEquals('idem-key-1', req.getHeader('Idempotency-Key'), 'key forwarded');
            HttpResponse r = new HttpResponse();
            r.setStatusCode(201);
            r.setBody('{"chargeId":"ch_test123","status":"succeeded","replayed":false}');
            return r;
        }
    }

    private static Reservation__c seedReservation() {
        Property__c p = new Property__c(Name = 'Pay Inn', City__c = 'Payville');
        insert p;
        Room__c room = new Room__c(Name = 'P1', Property__c = p.Id, Price_Per_Night__c = 100);
        insert room;
        Reservation__c res = new Reservation__c(
            Room__c = room.Id, Check_In__c = Date.newInstance(2026, 7, 1),
            Check_Out__c = Date.newInstance(2026, 7, 3), Status__c = 'Confirmed'
        );
        insert res;
        return res;
    }

    @isTest
    static void chargesOnceThenIdempotent() {
        Reservation__c res = seedReservation();
        MockGateway mock = new MockGateway();
        Test.setMock(HttpCalloutMock.class, mock);

        String key = 'idem-key-1';
        Test.startTest();
        Payment__c first = PaymentService.charge(res.Id, 200, key);
        Payment__c second = PaymentService.charge(res.Id, 200, key); // retry, same key
        Test.stopTest();

        System.assertEquals('Succeeded', first.Status__c);
        System.assertEquals('ch_test123', first.Provider_Charge_Id__c);
        System.assertEquals(first.Id, second.Id, 'Retry returns the SAME payment');
        System.assertEquals(1,
            [SELECT COUNT() FROM Payment__c WHERE Idempotency_Key__c = :key],
            'Exactly one payment exists for the key');
        System.assertEquals(1, mock.calls, 'Gateway called exactly once despite the retry');
    }

    @isTest
    static void reviewIsASimpleApWrite() {
        Property__c p = new Property__c(Name = 'Rev Inn', City__c = 'Revville');
        insert p;
        Test.startTest();
        insert new Review__c(Property__c = p.Id, Rating__c = 5, Comment__c = 'Lovely stay');
        Test.stopTest();
        System.assertEquals(1, [SELECT COUNT() FROM Review__c WHERE Property__c = :p.Id],
            'Review is a plain AP insert — no concurrency machinery');
    }
}
