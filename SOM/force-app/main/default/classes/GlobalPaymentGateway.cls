global class GlobalPaymentGateway implements commercepayments.PaymentGatewayAdapter {

    private static final commercepayments.SalesforceResultCodeInfo RC_SUCCESS = toCodeInfo(commercepayments.SalesforceResultCode.Success);
    private static final commercepayments.SalesforceResultCodeInfo RC_DECLINE = toCodeInfo(commercepayments.SalesforceResultCode.Decline);
    
    @TestVisible private commercepayments.GatewayResponse testAuthResponse;
    @TestVisible private commercepayments.GatewayResponse testCaptureResponse;
    @TestVisible private commercepayments.GatewayResponse testRefundResponse;
    @TestVisible private commercepayments.RequestType testRequestType;

    global GlobalPaymentGateway() {}

    global commercepayments.GatewayResponse processRequest(commercepayments.paymentGatewayContext gatewayContext) {    
        commercepayments.RequestType requestType = 
        (Test.isRunningTest() && testRequestType != null) ? testRequestType : gatewayContext.getPaymentRequestType();

        if (Test.isRunningTest()) {
            if (requestType == commercepayments.RequestType.Authorize) {
                return testAuthResponse;
            } else if (requestType == commercepayments.RequestType.Capture) {
                return testCaptureResponse;
            } else if (requestType == commercepayments.RequestType.ReferencedRefund) {
                return testRefundResponse;
            }
        }
        
        commercepayments.PaymentGatewayRequest paymentRequest = gatewayContext.getPaymentRequest();
        commercepayments.GatewayResponse response;
       
        try {
            if (requestType == commercepayments.RequestType.Authorize) {
                response = createAuthResponse((commercepayments.AuthorizationRequest) paymentRequest);
            } else if (requestType == commercepayments.RequestType.Capture) {
                response = createCaptureResponse((commercepayments.CaptureRequest) paymentRequest);
            } else if (requestType == commercepayments.RequestType.ReferencedRefund) {
                response = createRefundResponse((commercepayments.ReferencedRefundRequest) paymentRequest);
            } 
            return response;
        } catch (Exception e) {
             return new commercepayments.GatewayErrorResponse('500', e.getMessage());
        }
    }

    public commercepayments.GatewayResponse createAuthResponse(commercepayments.AuthorizationRequest authRequest) {
        
        commercepayments.AuthorizationResponse authResponse = new commercepayments.AuthorizationResponse();
        authResponse.setGatewayDate(System.now());
        
        return authResponse;
    }
    
    public commercepayments.GatewayResponse createCaptureResponse(commercepayments.CaptureRequest captureRequest) {
        
        commercepayments.CaptureResponse captureResponse = new commercepayments.CaptureResponse();
        captureResponse.setGatewayDate(System.now());
        
        return captureResponse;
    }
    
public commercepayments.GatewayResponse createRefundResponse(commercepayments.ReferencedRefundRequest refundRequest) {
    commercepayments.ReferencedRefundResponse refundResponse = new commercepayments.ReferencedRefundResponse();
    refundResponse.setGatewayDate(System.now());
    refundResponse.setSalesforceResultCodeInfo(
        new commercepayments.SalesforceResultCodeInfo(commercepayments.SalesforceResultCode.Success)
    );
    refundResponse.setGatewayResultCode('00');
    
    return refundResponse;
}

private static commercepayments.SalesforceResultCodeInfo toCodeInfo(commercepayments.SalesforceResultCode code) {
    return new commercepayments.SalesforceResultCodeInfo(code);
}
}