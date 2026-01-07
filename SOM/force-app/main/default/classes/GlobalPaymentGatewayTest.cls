@isTest
private class GlobalPaymentGatewayTest {

    @isTest
    static void testAuthorizePath() {
        GlobalPaymentGateway gateway = new GlobalPaymentGateway();

        commercepayments.AuthorizationResponse fakeAuth = new commercepayments.AuthorizationResponse();
        fakeAuth.setGatewayDate(System.now());

        gateway.testAuthResponse = fakeAuth;
        gateway.testRequestType = commercepayments.RequestType.Authorize;

        commercepayments.GatewayResponse result = gateway.processRequest(null);
        System.assertNotEquals(null, result);
    }

    @isTest
    static void testCapturePath() {
        GlobalPaymentGateway gateway = new GlobalPaymentGateway();

        commercepayments.CaptureResponse fakeCapture = new commercepayments.CaptureResponse();
        fakeCapture.setGatewayDate(System.now());

        gateway.testCaptureResponse = fakeCapture;
        gateway.testRequestType = commercepayments.RequestType.Capture;

        commercepayments.GatewayResponse result = gateway.processRequest(null);
        System.assertNotEquals(null, result);
    }

    @isTest
    static void testRefundPath() {
        GlobalPaymentGateway gateway = new GlobalPaymentGateway();

        commercepayments.ReferencedRefundResponse fakeRefund = new commercepayments.ReferencedRefundResponse();
        fakeRefund.setGatewayDate(System.now());
        fakeRefund.setGatewayResultCode('00');
        fakeRefund.setSalesforceResultCodeInfo(
            new commercepayments.SalesforceResultCodeInfo(commercepayments.SalesforceResultCode.Success)
        );

        gateway.testRefundResponse = fakeRefund;
        gateway.testRequestType = commercepayments.RequestType.ReferencedRefund;

        commercepayments.GatewayResponse result = gateway.processRequest(null);
        System.assertNotEquals(null, result);
    }

    @isTest
    static void testCreateAuthResponseLogic() {
        GlobalPaymentGateway gateway = new GlobalPaymentGateway();
        commercepayments.GatewayResponse result = gateway.createAuthResponse(null);
        System.assertNotEquals(null, result);
    }

    @isTest
    static void testCreateCaptureResponseLogic() {
        GlobalPaymentGateway gateway = new GlobalPaymentGateway();
        commercepayments.GatewayResponse result = gateway.createCaptureResponse(null);
        System.assertNotEquals(null, result);
    }

    @isTest
    static void testCreateRefundResponseLogic() {
        GlobalPaymentGateway gateway = new GlobalPaymentGateway();
        commercepayments.GatewayResponse result = gateway.createRefundResponse(null);
        System.assertNotEquals(null, result);
    }

}