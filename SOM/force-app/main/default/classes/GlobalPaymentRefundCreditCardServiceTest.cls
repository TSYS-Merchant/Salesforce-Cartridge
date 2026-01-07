@IsTest
public class GlobalPaymentRefundCreditCardServiceTest {
    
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
    static void testRefundPaymentSuccess() {
        // Mock HTTP response
        Test.setMock(HttpCalloutMock.class, new GlobalPaymentRefundMockSuccessResponse());
        
        // Create test request
        GlobalPaymentRefundCreditCardService.RefundRequest req = new GlobalPaymentRefundCreditCardService.RefundRequest();
        req.token = 'TESTTOKEN123';
        req.amount = 100.00;
        req.invoiceNumber = 'INV123';
        req.orderPaymentSummaryId = '0WO000000000001'; // Mock ID
        req.orderSummaryId = '0WO000000000002'; // Mock ID
        
        Test.startTest();
        List<GlobalPaymentRefundCreditCardService.RefundResponse> responses = 
            GlobalPaymentRefundCreditCardService.refundPayment(new List<GlobalPaymentRefundCreditCardService.RefundRequest>{req});
        Test.stopTest();
        
        // Verify response
        System.assertEquals(1, responses.size(), 'Should return one response');
        GlobalPaymentRefundCreditCardService.RefundResponse res = responses[0];
        
        System.assertEquals(200, res.statusCode, 'Status code should be 200');
        System.assertEquals(true, res.isApproved, 'Refund should be approved');
        System.assertEquals('INV123', res.resInvoiceNumber, 'Invoice number should match');
        System.assertEquals('TESTREFUNDTOKEN456', res.resToken, 'Token should be extracted from response');
        System.assertEquals('0WO000000000001', res.opsID, 'Order Payment Summary ID should match');
    }
    
    @IsTest
    static void testRefundPaymentFailure() {
        // Mock HTTP failure response
        Test.setMock(HttpCalloutMock.class, new GlobalPaymentRefundMockFailureResponse());
        
        // Create test request
        GlobalPaymentRefundCreditCardService.RefundRequest req = new GlobalPaymentRefundCreditCardService.RefundRequest();
        req.token = 'TESTTOKEN123';
        req.amount = 100.00;
        req.invoiceNumber = 'INV123';
        req.orderPaymentSummaryId = '0WO000000000001';
        req.orderSummaryId = '0WO000000000002';
        
        Test.startTest();
        List<GlobalPaymentRefundCreditCardService.RefundResponse> responses = 
            GlobalPaymentRefundCreditCardService.refundPayment(new List<GlobalPaymentRefundCreditCardService.RefundRequest>{req});
        Test.stopTest();
        
        // Verify response
        System.assertEquals(1, responses.size(), 'Should return one response');
        GlobalPaymentRefundCreditCardService.RefundResponse res = responses[0];
        
        System.assertEquals(200, res.statusCode, 'Status code should be 200');
        System.assertEquals(false, res.isApproved, 'Refund should not be approved');
        System.assert(res.responseBody.contains('DECLINED'), 'Response should indicate decline');
    }
    
    @IsTest
    static void testRefundPaymentSync() {
        // Mock HTTP response
        Test.setMock(HttpCalloutMock.class, new GlobalPaymentRefundMockSuccessResponse());
        
        Test.startTest();
        GlobalPaymentRefundCreditCardService.RefundResponse response = 
            GlobalPaymentRefundCreditCardService.refundPaymentSync(
                'TESTTOKEN123', 
                100.00, 
                'INV123', 
                '0WO000000000001', 
                '0WO000000000002'
            );
        Test.stopTest();
        
        System.assertEquals(200, response.statusCode, 'Status code should be 200');
        System.assertEquals(true, response.isApproved, 'Refund should be approved');
    }
    
    @IsTest
    static void testExtractApprovalStatus() {
        String testXml = '<?xml version="1.0"?><root><ApprovalStatus>APPROVED</ApprovalStatus></root>';
        
        Test.startTest();
        String status = GlobalPaymentRefundCreditCardService.extractApprovalStatus(testXml);
        Test.stopTest();
        
        System.assertEquals('APPROVED', status, 'Should extract APPROVED status');
    }
    
    @IsTest
    static void testExtractToken() {
        String testXml = '<?xml version="1.0"?><root><Token>TEST123</Token></root>';
        
        Test.startTest();
        String token = GlobalPaymentRefundCreditCardService.extractToken(testXml);
        Test.stopTest();
        
        System.assertEquals('TEST123', token, 'Should extract token correctly');
    }
    
    @IsTest
    static void testRefundPaymentExceptionHandling() {
        // Mock HTTP exception
        Test.setMock(HttpCalloutMock.class, new GlobalPaymentRefundMockExceptionResponse());
        
        // Create test request
        GlobalPaymentRefundCreditCardService.RefundRequest req = new GlobalPaymentRefundCreditCardService.RefundRequest();
        req.token = 'TESTTOKEN123';
        req.amount = 100.00;
        req.invoiceNumber = 'INV123';
        req.orderPaymentSummaryId = '0WO000000000001';
        req.orderSummaryId = '0WO000000000002';
        
        Test.startTest();
        List<GlobalPaymentRefundCreditCardService.RefundResponse> responses = 
            GlobalPaymentRefundCreditCardService.refundPayment(new List<GlobalPaymentRefundCreditCardService.RefundRequest>{req});
        Test.stopTest();
        
        // Verify error response
        System.assertEquals(1, responses.size(), 'Should return one response');
        GlobalPaymentRefundCreditCardService.RefundResponse res = responses[0];
        
        System.assertEquals(500, res.statusCode, 'Status code should indicate error');
        System.assertEquals(false, res.isApproved, 'Refund should not be approved');
        System.assert(res.responseBody.contains('Error'), 'Response should contain error message');
    }
    
    // Mock success response
    private class GlobalPaymentRefundMockSuccessResponse implements HttpCalloutMock {
        public HttpResponse respond(HttpRequest request) {
            HttpResponse response = new HttpResponse();
            response.setHeader('Content-Type', 'text/xml');
            response.setBody('<?xml version="1.0"?>' +
                            '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">' +
                            '<soap:Body>' +
                            '<RefundResponse xmlns="http://schemas.merchantwarehouse.com/merchantware/v46/">' +
                            '<RefundResult>' +
                            '<ApprovalStatus>APPROVED</ApprovalStatus>' +
                            '<Token>TESTREFUNDTOKEN456</Token>' +
                            '</RefundResult>' +
                            '</RefundResponse>' +
                            '</soap:Body>' +
                            '</soap:Envelope>');
            response.setStatusCode(200);
            return response;
        }
    }
    
    // Mock failure response
    private class GlobalPaymentRefundMockFailureResponse implements HttpCalloutMock {
        public HttpResponse respond(HttpRequest request) {
            HttpResponse response = new HttpResponse();
            response.setHeader('Content-Type', 'text/xml');
            response.setBody('<?xml version="1.0"?>' +
                            '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">' +
                            '<soap:Body>' +
                            '<RefundResponse xmlns="http://schemas.merchantwarehouse.com/merchantware/v46/">' +
                            '<RefundResult>' +
                            '<ApprovalStatus>DECLINED</ApprovalStatus>' +
                            '<Token></Token>' +
                            '<ErrorMessage>Insufficient funds</ErrorMessage>' +
                            '</RefundResult>' +
                            '</RefundResponse>' +
                            '</soap:Body>' +
                            '</soap:Envelope>');
            response.setStatusCode(200);
            return response;
        }
    }
    
    // Mock exception response
    private class GlobalPaymentRefundMockExceptionResponse implements HttpCalloutMock {
        public HttpResponse respond(HttpRequest request) {
            CalloutException e = new CalloutException();
            e.setMessage('Mocked exception');
            throw e;
        }
    }
}