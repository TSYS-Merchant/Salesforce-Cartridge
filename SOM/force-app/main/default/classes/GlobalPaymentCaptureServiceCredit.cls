public with sharing class GlobalPaymentCaptureServiceCredit {
    
    public class CaptureRequest {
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

        @InvocableVariable(label='Payment Authorization Id' required=true)
        public String paymentId;
    }

    public class CaptureResponse {
        @InvocableVariable(label='Status Code')
        public Integer statusCode;
        
        @InvocableVariable(label='Response Body')
        public String responseBody;
    }

    @InvocableMethod(label='Capture API Call to GlobalPayment' description='Makes a Capture call to Global Payments')
    public static void capturePayment(List<CaptureRequest> requests) {
        for (CaptureRequest req : requests) {
            capturePaymentAsync(req.token, req.amount, req.invoiceNumber, req.orderPaymentSummaryId, req.paymentId, req.orderSummaryId);
        }
    }

    @future(callout=true)
    public static void capturePaymentAsync(String token, Decimal amount, String invoiceNumber, String orderPaymentSummaryId, String paymentId, String orderSummaryId) {
        try {
            Http http = new Http();
            HttpRequest httpRequest = new HttpRequest();

            String baseNamedCredential = 'callout:GlobalPayment_NC';
            String creditCardPath = '/Merchantware/ws/RetailTransaction/v46/Credit.asmx';
            httpRequest.setEndpoint(baseNamedCredential + creditCardPath);
            
           // httpRequest.setEndpoint('callout:GlobalPayment_NC');
            httpRequest.setMethod('POST');
            httpRequest.setHeader('Content-Type', 'text/xml; charset=utf-8');
            httpRequest.setHeader('SOAPAction', 'http://schemas.merchantwarehouse.com/merchantware/v46/Capture');

            globalPayment__c creds = globalPayment__c.getOrgDefaults();
            String merchantName = creds.Merchant_Name__c;
            String siteId = creds.Merchant_Site_Id__c;
            String merchantKey = creds.Merchant_Key__c;

            String requestBody = '<?xml version="1.0" encoding="utf-8"?>' +
                '<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
                'xmlns:xsd="http://www.w3.org/2001/XMLSchema" ' +
                'xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">' +
                '<soap:Body>' +
                    '<Capture xmlns="http://schemas.merchantwarehouse.com/merchantware/v46/">' +
                        '<Credentials>' +
                            '<MerchantName>' + merchantName + '</MerchantName>' +
                            '<MerchantSiteId>' + siteId + '</MerchantSiteId>' +
                            '<MerchantKey>' + merchantKey + '</MerchantKey>' +
                        '</Credentials>' +
                        '<Request>' +
                            '<Token>' + token + '</Token>' +
                            '<Amount>' + amount + '</Amount>' +
                            '<InvoiceNumber>' + invoiceNumber + '</InvoiceNumber>' +
                        '</Request>' +
                    '</Capture>' +
                '</soap:Body>' +
                '</soap:Envelope>';

            System.debug('GlobalPay Request Body: ' + requestBody);
            httpRequest.setBody(requestBody);
            
            HttpResponse response = http.send(httpRequest);
            String responseBody = response.getBody();
            
            String approvalStatus = extractValueFromXml(responseBody, 'ApprovalStatus');
            String captureToken = extractValueFromXml(responseBody, 'Token');

            System.debug('Approval Status: ' + approvalStatus);

            if (approvalStatus == 'APPROVED') {
                createPaymentRecord(orderPaymentSummaryId, paymentId, amount, captureToken, orderSummaryId);
            }
            
            System.debug('GlobalPay Response Status Code: ' + response.getStatusCode());
            System.debug('GlobalPay Response Body: ' + response.getBody());

        } catch (Exception e) {
            System.debug('ERROR in API Call: ' + e.getMessage());
        }
    }

    public static String extractValueFromXml(String xmlResponse, String tagName) {
        Pattern p = Pattern.compile('<' + tagName + '>(.*?)</' + tagName + '>');
        Matcher m = p.matcher(xmlResponse);
        return m.find() ? m.group(1) : null;
    }

    public static void createPaymentRecord(String orderPaymentSummaryId, String paymentId, Decimal amount, String captureToken, String orderSummaryId) {
        try {
            Payment payment = new Payment (
                OrderPaymentSummaryId = orderPaymentSummaryId,
                PaymentAuthorizationId = paymentId,
                Amount = amount,
                ProcessingMode = 'External',
                Status = 'Processed',
                Type = 'Capture',
                globalPayCaptureToken__c = captureToken
            );
    
            insert payment;
            System.debug('Payment record created successfully: ' + payment.Id);

            if (paymentId != null && captureToken != null) {
                PaymentAuthorization paymentAuthorizationRecord = new PaymentAuthorization(
                    Id = paymentId,
                    globalPayCaptureToken__c = captureToken,
                    isGlobalPayCapture__c = true
                );
                update paymentAuthorizationRecord;
            }

            if (orderSummaryId != null && captureToken != null) {
                OrderSummary orderSummaryRecord = new OrderSummary(
                    Id = orderSummaryId,
                    globalPayPaymentEvent__c = 'Captured'
                );
                update orderSummaryRecord;
            }
        } catch (Exception e) {
            System.debug('ERROR while updating PaymentAuthorization record: ' + e.getMessage());
        }
    }

}
