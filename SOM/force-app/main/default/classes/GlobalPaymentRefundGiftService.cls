public with sharing class GlobalPaymentRefundGiftService {

    public class RefundRequest {
        @InvocableVariable(label='Token' required=true)
        public String token;

        @InvocableVariable(label='Amount' required=true)
        public Decimal amount;
        
        @InvocableVariable(label='InvoiceNumber' required=true)
        public String invoiceNumber;

        @InvocableVariable(label='Order Payment Summary Id' required=true)
        public String orderPaymentSummaryId;

        @InvocableVariable(label='Order Summary Id' required=true)
        public String orderSummaryId;
    }

    public class RefundResponse {
        @InvocableVariable(label='Status Code' required=true)
        public Integer statusCode;
        
        @InvocableVariable(label='Response Body' required=true)
        public String responseBody;
        
        @InvocableVariable(label='Approved' required=true)
        public Boolean isApproved;

        @InvocableVariable(label='Response InvoiceNumber' required=true)
        public String resInvoiceNumber;

        @InvocableVariable(label='Response Token' required=true)
        public String resToken;
        
        @InvocableVariable(label='Order Payment Summary Id' required=true)
        public String opsID;
    }

    @InvocableMethod(label='Refund Gift Certificate API For Gift Module' description='Makes a Refund Gift Certificate call to Global Payments For Gift Module')
    public static List<RefundResponse> refundPayment(List<RefundRequest> requests) {
        List<RefundResponse> responses = new List<RefundResponse>();
    
        for (RefundRequest req : requests) {
            responses.add(refundPaymentSync(req.token, req.amount, req.invoiceNumber, req.orderPaymentSummaryId, req.orderSummaryId));
        }
    
        return responses;
    }

    public static RefundResponse refundPaymentSync(String token, Decimal amount, String invoiceNumber, String orderPaymentSummaryId, String orderSummaryId) {
        RefundResponse refundResponse = new RefundResponse();
    
        try {
            Http http = new Http();
            HttpRequest httpRequest = new HttpRequest();

            string baseNamedCredential = 'callout:GlobalPayment_NC';
            string endpointPath = '/Merchantware/ws/ExtensionServices/v46/Giftcard.asmx';
            
            httpRequest.setEndpoint(baseNamedCredential + endpointPath);
            httpRequest.setMethod('POST');
            httpRequest.setHeader('Content-Type', 'text/xml; charset=utf-8');
            httpRequest.setHeader('SOAPAction', 'http://schemas.merchantwarehouse.com/merchantware/46/Giftcard/Refund');
    
            globalPayment__c creds = globalPayment__c.getOrgDefaults();
            String merchantName = creds.Merchant_Name__c;
            String siteId = creds.Merchant_Site_Id__c;
            String merchantKey = creds.Merchant_Key__c;
    
            String requestBody = '<?xml version="1.0" encoding="utf-8"?>' +
                '<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
                'xmlns:xsd="http://www.w3.org/2001/XMLSchema" ' +
                'xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">' +
                '<soap:Body>' +
                    '<Refund xmlns="http://schemas.merchantwarehouse.com/merchantware/46/Giftcard">' +
                        '<Credentials>' +
                            '<MerchantName>' + merchantName + '</MerchantName>' +
                            '<MerchantSiteId>' + siteId + '</MerchantSiteId>' +
                            '<MerchantKey>' + merchantKey + '</MerchantKey>' +
                        '</Credentials>' +
                        '<PaymentData>' +
                            '<Source>PREVIOUSTRANSACTION</Source>' +
                            '<Token>' + token + '</Token>'+
                        '</PaymentData>' +
                        '<Request>' +
                            '<Amount>' + amount + '</Amount>'+
                            '<InvoiceNumber>' + invoiceNumber + '</InvoiceNumber>'+
                        '</Request>' +
                    '</Refund>' +
                '</soap:Body>' +
                '</soap:Envelope>';
    
            System.debug('GlobalPay Refund Gift Certificate Request Body: ' + requestBody);
            httpRequest.setBody(requestBody);
            
            HttpResponse response = http.send(httpRequest);
            String responseBody = response.getBody();
            
            String approvalStatus = extractApprovalStatus(responseBody);
    
            refundResponse.statusCode = response.getStatusCode();
            refundResponse.responseBody = responseBody;
            refundResponse.isApproved = approvalStatus == 'APPROVED';
            refundResponse.resToken = extractToken(responseBody);
            refundResponse.resInvoiceNumber = invoiceNumber;
            refundResponse.opsID = orderPaymentSummaryId;

            System.debug('GlobalPay Response Status Code: ' + response.getStatusCode());
            System.debug('GlobalPay Refund Gift Certificate Response Body: ' + response.getBody());


        } catch (Exception e) {
            System.debug('ERROR in API Call: ' + e.getMessage());
            refundResponse.statusCode = 500;
            refundResponse.responseBody = 'Error: ' + e.getMessage();
            refundResponse.isApproved = false;
        }
    
        return refundResponse;
    }
    
    public static String extractApprovalStatus(String responseBody) {
        Pattern p = Pattern.compile('<ApprovalStatus>([^<]*)');
        Matcher m = p.matcher(responseBody);
        return m.find() ? m.group(1) : 'UNKNOWN';
    }

    public static String extractToken(String responseBody) {
        Pattern p = Pattern.compile('<Token>([^<]*)');
        Matcher m = p.matcher(responseBody);
        return m.find() ? m.group(1) : null;
    }

}
