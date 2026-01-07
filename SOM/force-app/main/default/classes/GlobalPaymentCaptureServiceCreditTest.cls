@IsTest
public class GlobalPaymentCaptureServiceCreditTest {
    
    @TestSetup
    static void setupTestData() {
        // Create custom setting data
        globalPayment__c gpSettings = new globalPayment__c(
            Name = 'Default',
            Merchant_Name__c = 'TestMerchant',
            Merchant_Site_Id__c = 'TestSite123',
            Merchant_Key__c = 'TestKey123'
        );
        insert gpSettings;
        
        // Create test PaymentAuthorization
        PaymentAuthorization testPaymentAuth = new PaymentAuthorization(
            Amount = 100.00,
            Status = 'Processed',
            ProcessingMode = 'External',
            globalPayCaptureToken__c = null,
            isGlobalPayCapture__c = false
        );
        insert testPaymentAuth;
    }
    
    @IsTest
    static void testCapturePaymentSuccess() {
        // Mock HTTP response
        Test.setMock(HttpCalloutMock.class, new GlobalPaymentMockSuccessResponse());
        
        // Get test payment auth
        PaymentAuthorization testPaymentAuth = [SELECT Id FROM PaymentAuthorization LIMIT 1];
        
        // Create test request with mock IDs
        GlobalPaymentCaptureServiceCredit.CaptureRequest req = new GlobalPaymentCaptureServiceCredit.CaptureRequest();
        req.token = 'TESTTOKEN123';
        req.amount = 100.00;
        req.invoiceNumber = 'INV123';
        req.orderPaymentSummaryId = null;
        req.paymentId = testPaymentAuth.Id;
        req.orderSummaryId = null;
        
        Test.startTest();
        GlobalPaymentCaptureServiceCredit.capturePayment(new List<GlobalPaymentCaptureServiceCredit.CaptureRequest>{req});
        Test.stopTest();
        
        // Verify payment was created
        Payment createdPayment = [SELECT Id, Amount, Status, globalPayCaptureToken__c 
                                 FROM Payment 
                                 WHERE PaymentAuthorizationId = :testPaymentAuth.Id LIMIT 1];
        System.assertEquals('Processed', createdPayment.Status, 'Payment should be marked as Processed');
        System.assertEquals('TESTCAPTURETOKEN456', createdPayment.globalPayCaptureToken__c, 'Capture token should be set');
        
        // Verify authorization was updated
        PaymentAuthorization updatedAuth = [SELECT Id, isGlobalPayCapture__c, globalPayCaptureToken__c 
                                          FROM PaymentAuthorization 
                                          WHERE Id = :testPaymentAuth.Id LIMIT 1];
        System.assertEquals(true, updatedAuth.isGlobalPayCapture__c, 'isGlobalPayCapture__c should be true');
    }
    
    @IsTest
    static void testCapturePaymentWithoutOrderSummary() {
        // Mock HTTP response
        Test.setMock(HttpCalloutMock.class, new GlobalPaymentMockSuccessResponse());
        
        // Create test PaymentAuthorization
        PaymentAuthorization testPaymentAuth = new PaymentAuthorization(
            Amount = 100.00,
            Status = 'Processed',
            ProcessingMode = 'External',
            globalPayCaptureToken__c = null,
            isGlobalPayCapture__c = false
        );
        insert testPaymentAuth;
        
        // Create test request without order summary reference
        GlobalPaymentCaptureServiceCredit.CaptureRequest req = new GlobalPaymentCaptureServiceCredit.CaptureRequest();
        req.token = 'TESTTOKEN123';
        req.amount = 100.00;
        req.invoiceNumber = 'INV123';
        req.orderPaymentSummaryId = null;
        req.paymentId = testPaymentAuth.Id;
        req.orderSummaryId = null;
        
        Test.startTest();
        GlobalPaymentCaptureServiceCredit.capturePayment(new List<GlobalPaymentCaptureServiceCredit.CaptureRequest>{req});
        Test.stopTest();
        
        // Verify payment was still created even without order summary
        Payment createdPayment = [SELECT Id FROM Payment WHERE PaymentAuthorizationId = :testPaymentAuth.Id LIMIT 1];
        System.assertNotEquals(null, createdPayment, 'Payment should be created even without OrderSummary');
    }
    
    @IsTest
    static void testExtractValueFromXml() {
        String testXml = '<?xml version="1.0"?><root><ApprovalStatus>APPROVED</ApprovalStatus><Token>TEST123</Token></root>';
        
        Test.startTest();
        String approvalStatus = GlobalPaymentCaptureServiceCredit.extractValueFromXml(testXml, 'ApprovalStatus');
        String token = GlobalPaymentCaptureServiceCredit.extractValueFromXml(testXml, 'Token');
        String nonExistent = GlobalPaymentCaptureServiceCredit.extractValueFromXml(testXml, 'NonExistent');
        Test.stopTest();
        
        System.assertEquals('APPROVED', approvalStatus, 'Should extract ApprovalStatus correctly');
        System.assertEquals('TEST123', token, 'Should extract Token correctly');
        System.assertEquals(null, nonExistent, 'Should return null for non-existent tag');
    }
    
    @IsTest
    static void testCreatePaymentRecordWithOrderSummaryException() {
        // Create test PaymentAuthorization
        PaymentAuthorization testPaymentAuth = new PaymentAuthorization(
            Amount = 100.00,
            Status = 'Processed',
            ProcessingMode = 'External',
            globalPayCaptureToken__c = null,
            isGlobalPayCapture__c = false
        );
        insert testPaymentAuth;
        
        // Create mock OrderSummary ID that will cause an exception
        String invalidOrderSummaryId = 'invalidId';
        
        Test.startTest();
        try {
            GlobalPaymentCaptureServiceCredit.createPaymentRecord(
                null,
                testPaymentAuth.Id,
                100.00,
                'TESTCAPTURETOKEN789',
                invalidOrderSummaryId
            );
        } catch (Exception e) {
            // Expected exception
            System.assert(e.getMessage().contains('Invalid id'), 'Should throw exception for invalid OrderSummary ID');
        }
        Test.stopTest();
        
        // Verify payment was still created despite OrderSummary exception
        List<Payment> payments = [SELECT Id FROM Payment WHERE PaymentAuthorizationId = :testPaymentAuth.Id];
        System.assertEquals(1, payments.size(), 'Payment should be created even with OrderSummary exception');
    }

    // Mock success response
    private class GlobalPaymentMockSuccessResponse implements HttpCalloutMock {
        public HttpResponse respond(HttpRequest request) {
            HttpResponse response = new HttpResponse();
            response.setHeader('Content-Type', 'text/xml');
            response.setBody('<?xml version="1.0"?>' +
                            '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">' +
                            '<soap:Body>' +
                            '<CaptureResponse xmlns="http://schemas.merchantwarehouse.com/merchantware/v46/">' +
                            '<CaptureResult>' +
                            '<ApprovalStatus>APPROVED</ApprovalStatus>' +
                            '<Token>TESTCAPTURETOKEN456</Token>' +
                            '</CaptureResult>' +
                            '</CaptureResponse>' +
                            '</soap:Body>' +
                            '</soap:Envelope>');
            response.setStatusCode(200);
            return response;
        }
    }
    
    // Mock failure response
    private class GlobalPaymentMockFailureResponse implements HttpCalloutMock {
        public HttpResponse respond(HttpRequest request) {
            HttpResponse response = new HttpResponse();
            response.setHeader('Content-Type', 'text/xml');
            response.setBody('<?xml version="1.0"?>' +
                            '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">' +
                            '<soap:Body>' +
                            '<CaptureResponse xmlns="http://schemas.merchantwarehouse.com/merchantware/v46/">' +
                            '<CaptureResult>' +
                            '<ApprovalStatus>DECLINED</ApprovalStatus>' +
                            '<Token></Token>' +
                            '<ErrorMessage>Insufficient funds</ErrorMessage>' +
                            '</CaptureResult>' +
                            '</CaptureResponse>' +
                            '</soap:Body>' +
                            '</soap:Envelope>');
            response.setStatusCode(200);
            return response;
        }
    }
}