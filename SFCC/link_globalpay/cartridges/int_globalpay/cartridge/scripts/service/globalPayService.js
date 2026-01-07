'use strict';

var LocalServiceRegistry = require('dw/svc/LocalServiceRegistry');
var globalPayLogger = require('dw/system/Logger').getLogger('GlobalPay', 'globalpay');

var globalpayConstants = require('*/cartridge/scripts/util/globalpayConstants');

/**
 * Initializes and configures a service instance using the provided request parameters.
 * @param {Object} params - An object containing request parameter details.
 * @returns {dw.svc.Service} The configured service definition ready for execution.
 */
function globalPayUnboardCardService(params) {
    try {
        var retrieveSvc = LocalServiceRegistry.createService(globalpayConstants.SERVICE_ID.GLOBAL_PAY_UNBOARD_CARD_SERVICE, {
            initServiceClient: function (svc) {
                var webRef = webreferences2.globalpay;
                var newService = webRef.getService('Credit', globalpayConstants.CREDIT_CARD_SOAP_12);
                return newService;
            },
            createRequest: function (svc, requestParams) {
                var csReference = webreferences2.globalpay;
                var service = csReference.getService('Credit', globalpayConstants.CREDIT_CARD_SOAP_12);
                svc.webReference = csReference;
                svc.serviceClient = service;

                var unboardCardRequest = new csReference.UnboardCard();
                var credentials = new csReference.MerchantCredentials();
                var requestDetails = new csReference.VaultTokenRequest();

                // credentials
                credentials.setMerchantName(params.merchantName);
                credentials.setMerchantSiteId(params.merchantSiteId);
                credentials.setMerchantKey(params.merchantKey);

                // request
                requestDetails.setVaultToken(params.vaultToken);

                unboardCardRequest.setCredentials(credentials);
                unboardCardRequest.setRequest(requestDetails);

                return unboardCardRequest;
            },
            execute: function (svc, unboardCardRequest) {
                var credentails = unboardCardRequest.getCredentials();
                var requestDetails = unboardCardRequest.getRequest();
                return svc.serviceClient.unboardCard(credentails, requestDetails);
            },
            parseResponse: function (svc, response) {
                return response;
            },
            filterLogMessage: function (msg) {
                return msg;
            }
        });

        return retrieveSvc.call(params);
    } catch (ex) {
        globalPayLogger.error('Error in Unboard Card API: {0} in file: {1} at line number {2}', ex.message, ex.fileName, ex.lineNumber);
    }
    return null;
}

/**
 * Initializes and configures a service instance using the provided request parameters.
 * @param {Object} params - An object containing request parameter details.
 * @returns {dw.svc.Service} The configured service definition ready for execution.
 */
function globalPayAuthorize(params) {
    try {
        var retrieveSvc = LocalServiceRegistry.createService(globalpayConstants.SERVICE_ID.GLOBAL_PAY_AUTH, {
            initServiceClient: function (svc) {
                var webRef = webreferences2.globalpay;
                var newService = webRef.getService('Credit', globalpayConstants.CREDIT_CARD_SOAP_12);
                return newService;
            },
            createRequest: function (svc, requestParams) {
                var csReference = webreferences2.globalpay;
                var service = csReference.getService('Credit', globalpayConstants.CREDIT_CARD_SOAP_12);
                svc.webReference = csReference;
                svc.serviceClient = service;
                var totalTax = params && params.totalTax ? params.totalTax : 0;

                var authRequest = new csReference.Authorize();
                var credentials = new csReference.MerchantCredentials();
                var paymentData = new csReference.PaymentData();
                var request = new csReference.AuthorizationRequest();

                // credentials
                credentials.setMerchantName(params.merchantName);
                credentials.setMerchantSiteId(params.merchantSiteId);
                credentials.setMerchantKey(params.merchantKey);

                if (params.globalPayVaultToken) {
                    paymentData.setSource(globalpayConstants.GLOBALPAY_SOURCE_VALUT);
                    paymentData.setVaultToken(params.globalPayVaultToken);
                    paymentData.setAvsStreetAddress(params.address);
                    paymentData.setAvsZipCode(params.postalCode);
                } else if (params.paymentData) {
                    paymentData.setSource(globalpayConstants.GLOBALPAY_SOURCE_WALLET);
                    paymentData.setWalletId(params.walletId);
                    paymentData.setEncryptedPaymentData(params.paymentData);
                } else {
                    // Payment Data
                    paymentData.setSource(globalpayConstants.GLOBALPAY_SOURCE_VALUT);
                    paymentData.setVaultToken(params.cardToken);
                    paymentData.setAvsStreetAddress(params.address || '');
                    paymentData.setAvsZipCode(params.postalCode || '');
                }

                var lineItemList = [];
                if (params.lineItems) {
                    params.lineItems.forEach(function (li) {
                        var lineItem = new csReference.LineItem();
                        lineItem.setCommodityCode(li.CommodityCode);
                        lineItem.setDescription(li.Description);
                        lineItem.setUpc(li.Upc);
                        lineItem.setQuantity(li.Quantity);
                        lineItem.setUnitOfMeasure(li.UnitOfMeasure);
                        lineItem.setUnitCost(li.UnitCost);
                        lineItem.setDiscountAmount(li.DiscountAmount || 0);
                        lineItem.setTotalAmount(li.TotalAmount);
                        lineItem.setTaxAmount(li.TaxAmount);
                        lineItem.setExtendedAmount(li.ExtendedAmount);
                        lineItem.setNetOrGrossIndicator(li.NetOrGrossIndicator);
                        lineItem.setDebitOrCreditIndicator(li.DebitOrCreditIndicator);
                        lineItemList.push(lineItem);
                    });

                    var arrayOfLineItems = new csReference.ArrayOfLineItem();
                    var liList = arrayOfLineItems.getLineItem();
                    lineItemList.forEach(function (li) {
                        liList.add(li);
                    });

                    var invoice = new csReference.Invoice();
                    invoice.setTaxIndicator(params.taxIndicator);
                    invoice.setDiscountAmount(params.discountAmount);
                    invoice.setShippingAmount(params.shippingAmount);
                    invoice.setDestinationPostalCode(params.destinationPostalCode);
                    invoice.setDestinationCountryCode(params.destinationCountryCode);
                    invoice.setShipFromPostalCode(params.shipFromPostalCode);
                    invoice.setProductDescription(params.description);
                    invoice.setLineItems(arrayOfLineItems);

                    request.setInvoice(invoice);
                }

                // request
                request.setAmount(params.amount);
                request.setInvoiceNumber(params.invoiceNumber);
                request.setMerchantTransactionId(params.merchantTransactionId);
                request.setTaxAmount(totalTax);
                request.setPurchaseOrderNumber(params.purchaseOrderNumber);
                request.setForceDuplicate(true);
                request.setCardAcceptorTerminalId(globalpayConstants.CARD_ACCEPTOR_TERMINAL_ID);
                request.setCustomerEmailAddress(params.customerEmailAddress || '');

                if (!empty(params.storeCardReason)) {
                    request.setStoredCardReason(params.storeCardReason);
                }

                if (!empty(params.storeCardInVault)) {
                    request.setStoreCardInVault(params.storeCardInVault);
                }

                authRequest.setCredentials(credentials);
                authRequest.setPaymentData(paymentData);
                authRequest.setRequest(request);

                return authRequest;
            },
            execute: function (svc, authRequest) {
                var credentails = authRequest.getCredentials();
                var paymentData = authRequest.getPaymentData();
                var authRequestNew = authRequest.getRequest();
                return svc.serviceClient.authorize(credentails, paymentData, authRequestNew);
            },
            parseResponse: function (svc, response) {
                return response;
            },
            filterLogMessage: function (msg) {
                return msg;
            }
        });

        return retrieveSvc.call(params);
    } catch (ex) {
        globalPayLogger.error('Error in Authorize API: {0} in file: {1} at line number {2}', ex.message, ex.fileName, ex.lineNumber);
    }
    return null;
}

/**
 * Initializes and configures a service instance using the provided request parameters.
 * @param {Object} params - An object containing request parameter details.
 * @returns {dw.svc.Service} The configured service definition ready for execution.
 */
function getGlobalPayCaptureService(params) {
    try {
        var retrieveSvc = LocalServiceRegistry.createService(globalpayConstants.SERVICE_ID.GLOBAL_PAY_CAPTURE, {
            initServiceClient: function () {
                var webRef = webreferences2.globalpay;
                var newService = webRef.getService('Credit', globalpayConstants.CREDIT_CARD_SOAP_12);

                return newService;
            },
            createRequest: function (svc, requestParams) {
                var csReference = webreferences2.globalpay;
                var service = csReference.getService('Credit', globalpayConstants.CREDIT_CARD_SOAP_12);
                svc.webReference = csReference;
                svc.serviceClient = service;

                var captureRequest = new csReference.Capture();
                var credentials = new csReference.MerchantCredentials();

                credentials.merchantName = params.merchantName;
                credentials.merchantSiteId = params.merchantSiteId;
                credentials.merchantKey = params.merchantKey;

                var requestDetails = new csReference.CaptureRequest();
                requestDetails.token = params.token;
                requestDetails.amount = params.amount;
                requestDetails.invoiceNumber = params.invoiceNumber;
                requestDetails.merchantTransactionId = params.merchantTransactionId;
                requestDetails.cardAcceptorTerminalId = globalpayConstants.CARD_ACCEPTOR_TERMINAL_ID;
                requestDetails.registerNumber = globalpayConstants.GLOBALPAY_REGISTER_NUMBER;

                captureRequest.credentials = credentials;
                captureRequest.request = requestDetails;

                return captureRequest;
            },
            execute: function (svc, captureRequest) {
                var credentails = captureRequest.getCredentials();
                var requestDetails = captureRequest.getRequest();
                return svc.serviceClient.capture(credentails, requestDetails);
            },
            parseResponse: function (svc, response) {
                return response;
            },
            filterLogMessage: function (msg) {
                return msg;
            }
        });

        return retrieveSvc.call(params);
    } catch (ex) {
        globalPayLogger.error('Error in Capture Service: {0} in file: {1} at line number {2}', ex.message, ex.fileName, ex.lineNumber);
    }
    return null;
}

/**
 * Initializes and configures a service instance using the provided request parameters.
 * @param {Object} params - An object containing request parameter details.
 * @returns {dw.svc.Service} The configured service definition ready for execution.
 */
function globalPayVoidService(params) {
    try {
        var retrieveSvc = LocalServiceRegistry.createService(globalpayConstants.SERVICE_ID.GLOBAL_PAY_VOID, {
            initServiceClient: function () {
                var webRef = webreferences2.globalpay;
                var newService = webRef.getService('Credit', globalpayConstants.CREDIT_CARD_SOAP_12);
                return newService;
            },
            createRequest: function (svc, requestParams) {
                var csReference = webreferences2.globalpay;
                var service = csReference.getService('Credit', globalpayConstants.CREDIT_CARD_SOAP_12);
                svc.webReference = csReference;
                svc.serviceClient = service;

                var voidRequest = new csReference.Void();
                var credentials = new csReference.MerchantCredentials();
                var requestDetails = new csReference.VoidRequest();

                // credentials
                credentials.setMerchantName(params.merchantName);
                credentials.setMerchantSiteId(params.merchantSiteId);
                credentials.setMerchantKey(params.merchantKey);

                // request
                if (!empty(params.authToken)) {
                    requestDetails.setToken(params.authToken);
                }
                if (!empty(params.merchantTransactionId)) {
                    requestDetails.setMerchantTransactionId(params.merchantTransactionId);
                }

                voidRequest.setCredentials(credentials);
                voidRequest.setRequest(requestDetails);

                return voidRequest;
            },
            execute: function (svc, voidRequest) {
                var credentials = voidRequest.getCredentials();
                var requestDetails = voidRequest.getRequest();
                return svc.serviceClient._void(credentials, requestDetails);  // eslint-disable-line
            },
            parseResponse: function (svc, response) {
                return response;
            },
            filterLogMessage: function (msg) {
                return msg;
            }
        });

        return retrieveSvc.call(params);
    } catch (ex) {
        globalPayLogger.error('Error in Void Service: {0} in file: {1} at line number {2}', ex.message, ex.fileName, ex.lineNumber);
    }
    return null;
}

/**
 * Initializes and configures a service instance using the provided request parameters.
 * @param {Object} params - An object containing request parameter details.
 * @returns {dw.svc.Service} The configured service definition ready for execution.
 */
function globalPayRefundService(params) {
    try {
        var retrieveSvc = LocalServiceRegistry.createService(globalpayConstants.SERVICE_ID.GLOBAL_PAY_REFUND, {
            initServiceClient: function () {
                var webRef = webreferences2.globalpay;
                var newService = webRef.getService('Credit', globalpayConstants.CREDIT_CARD_SOAP_12);
                return newService;
            },
            createRequest: function (svc, requestParams) {
                var csReference = webreferences2.globalpay;
                var service = csReference.getService('Credit', globalpayConstants.CREDIT_CARD_SOAP_12);
                svc.webReference = csReference;
                svc.serviceClient = service;

                var refundRequest = new csReference.Refund();
                var credentials = new csReference.MerchantCredentials();
                var paymentData = new csReference.PaymentData();
                var requestDetails = new csReference.RefundRequest();

                // credentials
                credentials.setMerchantName(params.merchantName);
                credentials.setMerchantSiteId(params.merchantSiteId);
                credentials.setMerchantKey(params.merchantKey);

                // payment data
                paymentData.setSource(globalpayConstants.GLOBALPAY_SOURCE_PREVIOUS_TRANSACTION);
                paymentData.setToken(params.captureToken);

                // request
                requestDetails.setAmount(params.amount);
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

        return retrieveSvc.call(params);
    } catch (ex) {
        globalPayLogger.error('Error in Refund Service: {0} in file: {1} at line number {2}', ex.message, ex.fileName, ex.lineNumber);
    }
    return null;
}

/**
 * Initializes and configures a service instance using the provided request parameters.
 * @param {Object} params - An object containing request parameter details.
 * @returns {dw.svc.Service} The configured service definition ready for execution.
 */
function globalPayReportingService(params) {
    try {
        var retrieveSvc = LocalServiceRegistry.createService(globalpayConstants.SERVICE_ID.GLOBAL_PAY_REPORTING, {
            initServiceClient: function () {
                // webreferences2.reporting is the WSDL reference generated via SiteGenesis/WS Connector
                var webRef = webreferences2.reporting;
                var serviceClient = webRef.getService('Reporting', 'ReportingSoap12');
                return serviceClient;
            },

            createRequest: function (svc, requestParams) {
                var csReference = webreferences2.reporting;
                var service = csReference.getService('Reporting', 'ReportingSoap12');
                svc.webReference = csReference;
                svc.serviceClient = service;

                var lookupRequest = new csReference.DetailedTransactionLookup();
                var credentials = new csReference.MerchantCredentials();
                var requestDetails = new csReference.TransactionLookupRequest();

                credentials.setMerchantName(requestParams.merchantName);
                credentials.setMerchantSiteId(requestParams.merchantSiteId);
                credentials.setMerchantKey(requestParams.merchantKey);

                if (requestParams.token) {
                    requestDetails.setToken(requestParams.token);
                }
                if (requestParams.merchantTransactionId) {
                    requestDetails.setMerchantTransactionId(requestParams.merchantTransactionId);
                }

                lookupRequest.setCredentials(credentials);
                lookupRequest.setRequest(requestDetails);

                return lookupRequest;
            },

            execute: function (svc, lookupRequest) {
                var credentials = lookupRequest.getCredentials();
                var requestDetails = lookupRequest.getRequest();

                return svc.serviceClient.detailedTransactionLookup(credentials, requestDetails);
            },

            parseResponse: function (svc, response) {
                return response;
            },

            filterLogMessage: function (msg) {
                return msg;
            }
        });

        return retrieveSvc.call(params);
    } catch (ex) {
        globalPayLogger.error('Error in Reporting Service: {0} in file: {1} at line: {2}', ex.message, ex.fileName, ex.lineNumber);
        return null;
    }
}

exports.globalPayVoidService = globalPayVoidService;
exports.globalPayRefundService = globalPayRefundService;
exports.globalPayAuthorize = globalPayAuthorize;
exports.getGlobalPayCaptureService = getGlobalPayCaptureService;
exports.globalPayUnboardCardService = globalPayUnboardCardService;
exports.globalPayReportingService = globalPayReportingService;
