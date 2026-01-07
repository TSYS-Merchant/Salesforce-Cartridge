@IsTest
private class GlobalPaymentVoidServiceTest {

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
    }

    @IsTest
    static void testVoidPaymentSuccess() {
        // Mock HTTP response
        Test.setMock(HttpCalloutMock.class, new GlobalPaymentVoidMockSuccessResponse());
        
        // Create test request
        GlobalPaymentVoidService.VoidRequest req = new GlobalPaymentVoidService.VoidRequest();
        req.token = 'TESTTOKEN123';
        req.invoiceNumber = 'INV123';
        req.orderSummaryId = '0WO000000000001';
        
        Test.startTest();
        List<GlobalPaymentVoidService.VoidResponse> responses = 
            GlobalPaymentVoidService.voidPayment(new List<GlobalPaymentVoidService.VoidRequest>{req});
        Test.stopTest();
        
        // Verify response
        System.assertEquals(1, responses.size(), 'Should return one response');
        GlobalPaymentVoidService.VoidResponse res = responses[0];
        
        System.assertEquals(200, res.statusCode, 'Status code should be 200');
        System.assertEquals(true, res.isApproved, 'Void should be approved');
        System.assertNotEquals(null, res.responseBody, 'Response body should not be null');
    }

    @IsTest
    static void testVoidPaymentFailure() {
        // Mock HTTP failure response
        Test.setMock(HttpCalloutMock.class, new GlobalPaymentVoidMockFailureResponse());
        
        // Create test request
        GlobalPaymentVoidService.VoidRequest req = new GlobalPaymentVoidService.VoidRequest();
        req.token = 'TESTTOKEN123';
        req.invoiceNumber = 'INV123';
        req.orderSummaryId = '0WO000000000001';
        
        Test.startTest();
        List<GlobalPaymentVoidService.VoidResponse> responses = 
            GlobalPaymentVoidService.voidPayment(new List<GlobalPaymentVoidService.VoidRequest>{req});
        Test.stopTest();
        
        // Verify response
        System.assertEquals(1, responses.size(), 'Should return one response');
        GlobalPaymentVoidService.VoidResponse res = responses[0];
        
        System.assertEquals(200, res.statusCode, 'Status code should be 200');
        System.assertEquals(false, res.isApproved, 'Void should not be approved');
        System.assert(res.responseBody.contains('DECLINED'), 'Response should indicate decline');
    }

    @IsTest
    static void testVoidPaymentSync() {
        // Mock HTTP response
        Test.setMock(HttpCalloutMock.class, new GlobalPaymentVoidMockSuccessResponse());
        
        Test.startTest();
        GlobalPaymentVoidService.VoidResponse response = 
            GlobalPaymentVoidService.voidPaymentSync('TESTTOKEN123', 'INV123', '0WO000000000001');
        Test.stopTest();
        
        System.assertEquals(200, response.statusCode, 'Status code should be 200');
        System.assertEquals(true, response.isApproved, 'Void should be approved');
    }

    @IsTest
    static void testVoidPaymentExceptionHandling() {
        // Mock HTTP exception
        Test.setMock(HttpCalloutMock.class, new GlobalPaymentVoidMockExceptionResponse());
        
        // Create test request
        GlobalPaymentVoidService.VoidRequest req = new GlobalPaymentVoidService.VoidRequest();
        req.token = 'TESTTOKEN123';
        req.invoiceNumber = 'INV123';
        req.orderSummaryId = '0WO000000000001';
        
        Test.startTest();
        List<GlobalPaymentVoidService.VoidResponse> responses = 
            GlobalPaymentVoidService.voidPayment(new List<GlobalPaymentVoidService.VoidRequest>{req});
        Test.stopTest();
        
        // Verify error response
        System.assertEquals(1, responses.size(), 'Should return one response');
        GlobalPaymentVoidService.VoidResponse res = responses[0];
        
        System.assertEquals(500, res.statusCode, 'Status code should indicate error');
        System.assertEquals(false, res.isApproved, 'Void should not be approved');
        System.assert(res.responseBody.contains('Error'), 'Response should contain error message');
    }

    @IsTest
    static void testExtractApprovalStatus() {
        String testXml = '<?xml version="1.0"?><root><ApprovalStatus>APPROVED</ApprovalStatus></root>';
        
        Test.startTest();
        String status = GlobalPaymentVoidService.extractApprovalStatus(testXml);
        Test.stopTest();
        
        System.assertEquals('APPROVED', status, 'Should extract APPROVED status');
    }

    @IsTest
    static void testExtractApprovalStatusNotFound() {
        String testXml = '<?xml version="1.0"?><root><Status>FAILED</Status></root>';
        
        Test.startTest();
        String status = GlobalPaymentVoidService.extractApprovalStatus(testXml);
        Test.stopTest();
        
        System.assertEquals('UNKNOWN', status, 'Should return UNKNOWN when status not found');
    }

    // Mock success response
    private class GlobalPaymentVoidMockSuccessResponse implements HttpCalloutMock {
        public HttpResponse respond(HttpRequest request) {
            HttpResponse response = new HttpResponse();
            response.setHeader('Content-Type', 'text/xml');
            response.setBody('<?xml version="1.0"?>' +
                            '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">' +
                            '<soap:Body>' +
                            '<VoidResponse xmlns="http://schemas.merchantwarehouse.com/merchantware/v46/">' +
                            '<VoidResult>' +
                            '<ApprovalStatus>APPROVED</ApprovalStatus>' +
                            '</VoidResult>' +
                            '</VoidResponse>' +
                            '</soap:Body>' +
                            '</soap:Envelope>');
            response.setStatusCode(200);
            return response;
        }
    }

    // Mock failure response
    private class GlobalPaymentVoidMockFailureResponse implements HttpCalloutMock {
        public HttpResponse respond(HttpRequest request) {
            HttpResponse response = new HttpResponse();
            response.setHeader('Content-Type', 'text/xml');
            response.setBody('<?xml version="1.0"?>' +
                            '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">' +
                            '<soap:Body>' +
                            '<VoidResponse xmlns="http://schemas.merchantwarehouse.com/merchantware/v46/">' +
                            '<VoidResult>' +
                            '<ApprovalStatus>DECLINED</ApprovalStatus>' +
                            '<ErrorMessage>Transaction not found</ErrorMessage>' +
                            '</VoidResult>' +
                            '</VoidResponse>' +
                            '</soap:Body>' +
                            '</soap:Envelope>');
            response.setStatusCode(200);
            return response;
        }
    }

    // Mock exception response
    private class GlobalPaymentVoidMockExceptionResponse implements HttpCalloutMock {
        public HttpResponse respond(HttpRequest request) {
            CalloutException e = new CalloutException();
            e.setMessage('Mocked exception');
            throw e;
        }
    }
}