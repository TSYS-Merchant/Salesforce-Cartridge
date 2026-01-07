public with sharing class GlobalPaymentVoidService {

    public class VoidRequest {
        @InvocableVariable(label='Token' required=true)
        public String token;

        @InvocableVariable(label='Invoice Number' required=true)
        public String invoiceNumber;

        @InvocableVariable(label='Order Summary Id' required=true)
        public String orderSummaryId;
    }

    public class VoidResponse {
        @InvocableVariable(label='Status Code' required=true)
        public Integer statusCode;
        
        @InvocableVariable(label='Response Body' required=true)
        public String responseBody;
        
        @InvocableVariable(label='Approved' required=true)
        public Boolean isApproved;
    }

    @InvocableMethod(label='Void API Call for Visa Card To Global Payments' description='Makes a Void Visa Card API call to Global Payments')
    public static List<VoidResponse> voidPayment(List<VoidRequest> requests) {
        List<VoidResponse> responses = new List<VoidResponse>();
    
        for (VoidRequest req : requests) {
            responses.add(voidPaymentSync(req.token, req.invoiceNumber, req.orderSummaryId));
        }
    
        return responses;
    }

    public static VoidResponse voidPaymentSync(String token, String invoiceNumber, String orderSummaryId) {
        VoidResponse voidResponse = new VoidResponse();
    
        try {
            Http http = new Http();
            HttpRequest httpRequest = new HttpRequest();
            
            string baseNamedCredential = 'callout:GlobalPayment_NC';
            string endpointPath = '/Merchantware/ws/RetailTransaction/v46/Credit.asmx';
            
            httpRequest.setEndpoint(baseNamedCredential + endpointPath);
            httpRequest.setMethod('POST');
            httpRequest.setHeader('Content-Type', 'text/xml; charset=utf-8');
            httpRequest.setHeader('SOAPAction', 'http://schemas.merchantwarehouse.com/merchantware/v46/Void');
    
            globalPayment__c creds = globalPayment__c.getOrgDefaults();
            String merchantName = creds.Merchant_Name__c;
            String siteId = creds.Merchant_Site_Id__c;
            String merchantKey = creds.Merchant_Key__c;
    
            String requestBody = '<?xml version="1.0" encoding="utf-8"?>' +
                '<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
                'xmlns:xsd="http://www.w3.org/2001/XMLSchema" ' +
                'xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">' +
                '<soap:Body>' +
                    '<Void xmlns="http://schemas.merchantwarehouse.com/merchantware/v46/">' +
                        '<Credentials>' +
                            '<MerchantName>' + merchantName + '</MerchantName>' +
                            '<MerchantSiteId>' + siteId + '</MerchantSiteId>' +
                            '<MerchantKey>' + merchantKey + '</MerchantKey>' +
                        '</Credentials>' +
                        '<Request>' +
                            '<Token>' + token + '</Token>' +
                        '</Request>' +
                    '</Void>' +
                '</soap:Body>' +
                '</soap:Envelope>';
    
            System.debug('GlobalPay Void Request Body: ' + requestBody);
            httpRequest.setBody(requestBody);
            
            HttpResponse response = http.send(httpRequest);
            String responseBody = response.getBody();
            
            String approvalStatus = extractApprovalStatus(responseBody);
    
            voidResponse.statusCode = response.getStatusCode();
            voidResponse.responseBody = responseBody;
            voidResponse.isApproved = approvalStatus == 'APPROVED';
    
            System.debug('GlobalPay Void Response Status Code: ' + response.getStatusCode());
            System.debug('GlobalPay Void Response Body: ' + response.getBody());

        } catch (Exception e) {
            System.debug('ERROR in Void API Call: ' + e.getMessage());
            voidResponse.statusCode = 500;
            voidResponse.responseBody = 'Error: ' + e.getMessage();
            voidResponse.isApproved = false;

        }
    
        return voidResponse;
    }
    
    public static String extractApprovalStatus(String responseBody) {
        Pattern p = Pattern.compile('<ApprovalStatus>(.*?)</ApprovalStatus>');
        Matcher m = p.matcher(responseBody);
        return m.find() ? m.group(1) : 'UNKNOWN';
    }
    
}
