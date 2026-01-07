'use strict';

var LocalServiceRegistry = require('dw/svc/LocalServiceRegistry');
var globalPayLogger = require('dw/system/Logger').getLogger('GlobalPay', 'globalpay');

var globalpayConstants = require('*/cartridge/scripts/util/globalpayConstants');

/**
 * Initializes and configures a service instance using the provided request parameters.
 * @param {Object} params - An object containing request parameter details.
 * @returns {dw.svc.Service} The configured service definition ready for execution.
 */
function saleGlobalPayGiftCertificates(params) {
    try {
        var addValueSvc = LocalServiceRegistry.createService(globalpayConstants.SERVICE_ID.GLOBAL_PAY_GIFT_CARD_SALE, {
            initServiceClient: function () {
                var webRef = webreferences2.giftcard;
                var newService = webRef.getService('Giftcard', globalpayConstants.GIFT_CARD_SOAP_12);

                return newService;
            },
            createRequest: function (svc, requestParams) {
                var csReference = webreferences2.giftcard;
                var service = csReference.getService('Giftcard', globalpayConstants.GIFT_CARD_SOAP_12);
                svc.webReference = csReference;
                svc.serviceClient = service;

                var addValueRequest = new csReference.Sale();
                var credentials = new csReference.MerchantCredentials();
                var paymentData = new csReference.GiftPaymentData();
                var requestDetails = new csReference.GiftSaleRequest();

                // Credentials
                credentials.merchantName = params.merchantName;
                credentials.merchantSiteId = params.merchantSiteId;
                credentials.merchantKey = params.merchantKey;

                paymentData.source = globalpayConstants.GLOBALPAY_SOURCE_KEYED;
                paymentData.cardNumber = params.token;

                // Request Details
                requestDetails.amount = params.amount;
                requestDetails.invoiceNumber = params.invoiceNumber;
                requestDetails.merchantTransactionId = params.merchantTransactionId;
                requestDetails.customerEmailAddress = params.customerEmailAddress;

                addValueRequest.credentials = credentials;
                addValueRequest.paymentData = paymentData;
                addValueRequest.request = requestDetails;

                return addValueRequest;
            },
            execute: function (svc, addValueRequest) {
                var credentails = addValueRequest.getCredentials();
                var paymentData = addValueRequest.getPaymentData();
                var authRequestNew = addValueRequest.getRequest();
                return svc.serviceClient.sale(credentails, paymentData, authRequestNew);
            },
            parseResponse: function (svc, response) {
                return response;
            },
            filterLogMessage: function (msg) {
                return msg;
            }
        });
        return addValueSvc.call(params);
    } catch (ex) {
        globalPayLogger.error('Error in Gift Card Sale API: {0} in file: {1} at line number {2}', ex.message, ex.fileName, ex.lineNumber);
    }
    return null;
}

/**
 * Initializes and configures a service instance using the provided request parameters.
 * @param {Object} params - An object containing request parameter details.
 * @returns {dw.svc.Service} The configured service definition ready for execution.
 */
function createGlobalPayActivateCardService(params) {
    try {
        var activateCardSvc = LocalServiceRegistry.createService(globalpayConstants.SERVICE_ID.GLOBAL_PAY_ACTIVATE_CARD, {
            initServiceClient: function () {
                var webRef = webreferences2.giftcard;
                var newService = webRef.getService('Giftcard', globalpayConstants.GIFT_CARD_SOAP_12);

                return newService;
            },
            createRequest: function (svc, requestParams) {
                var csReference = webreferences2.giftcard;
                var service = csReference.getService('Giftcard', globalpayConstants.GIFT_CARD_SOAP_12);
                svc.webReference = csReference;
                svc.serviceClient = service;

                var activateCardRequest = new csReference.ActivateCard();
                var credentials = new csReference.MerchantCredentials();

                credentials.merchantName = params.merchantName;
                credentials.merchantSiteId = params.merchantSiteId;
                credentials.merchantKey = params.merchantKey;

                var paymentData = new csReference.GiftPaymentData();
                paymentData.source = globalpayConstants.GLOBALPAY_SOURCE_KEYED;
                paymentData.cardNumber = params.cardNumber;

                var requestDetails = new csReference.ActivateCardRequest();
                requestDetails.amount = params.amount;
                requestDetails.invoiceNumber = params.invoiceNumber;
                requestDetails.merchantTransactionId = params.invoiceNumber;
                requestDetails.customerEmailAddress = params.CustomerEmailAddress;

                activateCardRequest.credentials = credentials;
                activateCardRequest.paymentData = paymentData;
                activateCardRequest.request = requestDetails;

                return activateCardRequest;
            },
            execute: function (svc, activateCardRequest) {
                var credentails = activateCardRequest.getCredentials();
                var paymentData = activateCardRequest.getPaymentData();
                var authRequestNew = activateCardRequest.getRequest();
                return svc.serviceClient.activateCard(credentails, paymentData, authRequestNew); // Correct method name
            },
            parseResponse: function (svc, response) {
                return response;
            },
            filterLogMessage: function (msg) {
                return msg;
            }
        });

        return activateCardSvc.call(params);
    } catch (ex) {
        globalPayLogger.error('Error in Activate Card API: {0} in file: {1} at line number {2}', ex.message, ex.fileName, ex.lineNumber);
    }
    return null;
}

/**
 * Initializes and configures a service instance using the provided request parameters.
 * @param {Object} params - An object containing request parameter details.
 * @returns {dw.svc.Service} The configured service definition ready for execution.
 */
function getGlobalPayBalanceInquiryService(params) {
    try {
        var balanceInquirySvc = LocalServiceRegistry.createService(globalpayConstants.SERVICE_ID.GLOBAL_PAY_BALANCE_INQURIY, {
            initServiceClient: function () {
                var webRef = webreferences2.giftcard;
                var newService = webRef.getService('Giftcard', globalpayConstants.GIFT_CARD_SOAP_12);

                return newService;
            },
            createRequest: function (svc, requestParams) {
                var csReference = webreferences2.giftcard;
                var service = csReference.getService('Giftcard', globalpayConstants.GIFT_CARD_SOAP_12);
                svc.webReference = csReference;
                svc.serviceClient = service;

                var balanceInquiryRequest = new csReference.BalanceInquiry();
                var credentials = new csReference.MerchantCredentials();

                credentials.merchantName = params.merchantName;
                credentials.merchantSiteId = params.merchantSiteId;
                credentials.merchantKey = params.merchantKey;

                var paymentData = new csReference.GiftPaymentData();

                paymentData.source = 'KEYED';
                paymentData.cardNumber = params.token;

                var requestDetails = new csReference.BalanceInquiryRequest();
                requestDetails.invoiceNumber = params.invoiceNumber;

                balanceInquiryRequest.credentials = credentials;
                balanceInquiryRequest.paymentData = paymentData;
                balanceInquiryRequest.request = requestDetails;

                return balanceInquiryRequest;
            },
            execute: function (svc, balanceInquiryRequest) {
                var credentails = balanceInquiryRequest.getCredentials();
                var paymentData = balanceInquiryRequest.getPaymentData();
                var authRequestNew = balanceInquiryRequest.getRequest();

                return svc.serviceClient.balanceInquiry(credentails, paymentData, authRequestNew);
            },
            parseResponse: function (svc, response) {
                return response;
            },
            filterLogMessage: function (msg) {
                return msg;
            }
        });
        return balanceInquirySvc.call(params);
    } catch (ex) {
        globalPayLogger.error('Error in Balance Inquiry API: {0} in file: {1} at line number {2}', ex.message, ex.fileName, ex.lineNumber);
    }
    return null;
}

/**
 * Initializes and configures a service instance using the provided request parameters.
 * @param {Object} params - An object containing request parameter details.
 * @returns {dw.svc.Service} The configured service definition ready for execution.
 */
function globalPayRefundGiftCertificateService(params) {
    try {
        var balanceInquirySvc = LocalServiceRegistry.createService(globalpayConstants.SERVICE_ID.GLOBAL_PAY_REFUND_GIFT_CERTIFICATE, {
            initServiceClient: function () {
                var webRef = webreferences2.giftcard;
                var newService = webRef.getService('Giftcard', globalpayConstants.GIFT_CARD_SOAP_12);

                return newService;
            },
            createRequest: function (svc, requestParams) {
                var csReference = webreferences2.giftcard;
                var service = csReference.getService('Giftcard', globalpayConstants.GIFT_CARD_SOAP_12);
                svc.webReference = csReference;
                svc.serviceClient = service;

                var refundRequest = new csReference.Refund();
                var credentials = new csReference.MerchantCredentials();
                var paymentData = new csReference.GiftPaymentData();
                var requestDetails = new csReference.GiftRefundRequest();

                // credentials
                credentials.setMerchantName(params.merchantName);
                credentials.setMerchantSiteId(params.merchantSiteId);
                credentials.setMerchantKey(params.merchantKey);

                // payment data
                paymentData.setSource(globalpayConstants.GLOBALPAY_SOURCE_PREVIOUS_TRANSACTION);
                paymentData.setToken(params.giftCertificateToken);

                // request details
                requestDetails.setAmount(params.giftAmount);
                requestDetails.setInvoiceNumber(params.invoiceNumber);

                refundRequest.setCredentials(credentials);
                refundRequest.setPaymentData(paymentData);
                refundRequest.setRequest(requestDetails);

                return refundRequest;
            },
            execute: function (svc, refundRequest) {
                var credentials = refundRequest.getCredentials();
                var paymentData = refundRequest.getPaymentData();
                var requestDetails = refundRequest.getRequest();

                return svc.serviceClient.refund(credentials, paymentData, requestDetails);
            },
            parseResponse: function (svc, response) {
                return response;
            },
            filterLogMessage: function (msg) {
                return msg;
            }
        });
        return balanceInquirySvc.call(params);
    } catch (ex) {
        globalPayLogger.error('Error in Refund Gift Certificate API: {0} in file: {1} at line number {2}', ex.message, ex.fileName, ex.lineNumber);
    }
    return null;
}

exports.saleGlobalPayGiftCertificates = saleGlobalPayGiftCertificates;
exports.createGlobalPayActivateCardService = createGlobalPayActivateCardService;
exports.getGlobalPayBalanceInquiryService = getGlobalPayBalanceInquiryService;
exports.globalPayRefundGiftCertificateService = globalPayRefundGiftCertificateService;
