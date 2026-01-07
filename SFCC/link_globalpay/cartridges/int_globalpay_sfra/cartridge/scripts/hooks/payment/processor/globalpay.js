'use strict';

var Money = require('dw/value/Money');
var Order = require('dw/order/Order');
var PaymentInstrument = require('dw/order/PaymentInstrument');
var PaymentMgr = require('dw/order/PaymentMgr');
var Resource = require('dw/web/Resource');
var Transaction = require('dw/system/Transaction');

var globalpayHelper = require('*/cartridge/scripts/helpers/globalpayHelper');
var globalPayService = require('*/cartridge/scripts/service/globalPayService');
var globalpayConstants = require('*/cartridge/scripts/util/globalpayConstants');
var globalpayLogger = require('dw/system/Logger').getLogger('globalpayLogger', 'globalpay');

/**
 * Creates a token. This should be replaced by utilizing a tokenization provider
 * @returns {string} a token
 */
function createToken() {
    return Math.random().toString(36).substr(2);
}

/**
 * Get Total Price Adjustment.
 * @param {Object} order - order
 * @return {number} - adjustmentTotal
 */
function calculateDiscount(order) {
    var adjustmentTotal = 0;
    var adjustment = null;

    var priceAdjustments = order.priceAdjustments.iterator();

    while (priceAdjustments.hasNext()) {
        adjustment = priceAdjustments.next();
        adjustmentTotal += (adjustment.basePrice.value * -1);
    }

    // get product level discount
    var productLineItems = order.allProductLineItems.iterator();

    while (productLineItems.hasNext()) {
        var lineItem = productLineItems.next();

        if (lineItem.priceAdjustments.length > 0) {
            priceAdjustments = lineItem.priceAdjustments.iterator();

            while (priceAdjustments.hasNext()) {
                adjustment = priceAdjustments.next();
                adjustmentTotal += (adjustment.basePrice.value * -1);
            }
        }
    }

    // Get Shipment Level Discount
    const shipment = order && order.defaultShipment ? order.defaultShipment : null;

    if (shipment && shipment.shippingPriceAdjustments.length > 0) {
        priceAdjustments = shipment.shippingPriceAdjustments.iterator();

        while (priceAdjustments.hasNext()) {
            adjustment = priceAdjustments.next();
            adjustmentTotal += (adjustment.basePrice.value * -1);
        }
    }
    return parseFloat((adjustmentTotal).toFixed(2));
}

/**
 * Builds the parameter object required for GlobalPay SOAP API authorization.
 *
 * @param {string} paymentType - The type of payment (e.g., 'CreditCard', 'ApplePay').
 * @param {dw.order.Order} order - The order object containing customer and payment details.
 * @param {Object} paymentInformation - Structured data including billing address, card details, etc.
 * @param {string} token - The payment token used for authorization (e.g., Apple Pay or tokenized card).
 * @param {dw.order.Basket} currentBasket - The current basket associated with the order.
 * @param {number} orderAmount - The total amount to be authorized.
 * @returns {Object} params - The constructed parameter object for GlobalPay API.
 */
function buildGlobalPayParams(paymentType, order, paymentInformation, token, currentBasket, orderAmount) {
    var Bytes = require('dw/util/Bytes');
    var StringUtils = require('dw/util/StringUtils');
    var UUIDUtils = require('dw/util/UUIDUtils');
    var getDiscount = calculateDiscount(order);
    var uuid = UUIDUtils.createUUID();

    var params = {
        merchantName: globalpayHelper.getGlobalPayMerchantName(),
        merchantSiteId: globalpayHelper.getGlobalPayMerchantSiteID(),
        merchantKey: globalpayHelper.getGlobalPayMerchantKey(),
        amount: orderAmount,
        currency: order.currencyCode,
        invoiceNumber: order.orderNo,
        address: order.billingAddress.address1,
        postalCode: order.billingAddress.postalCode,
        purchaseOrderNumber: order.orderNo,
        customerEmailAddress: order.customerEmail,
        totalTax: order.totalTax.value,
        taxIndicator: order.totalTax.value > 0 ? globalpayConstants.TAX_INDICATOR : '',
        shippingAmount: order.shippingTotalPrice ? order.shippingTotalPrice.value : 0,
        destinationPostalCode: order.defaultShipment.shippingAddress ? order.defaultShipment.shippingAddress.postalCode : '',
        discountAmount: getDiscount,
        destinationCountryCode: globalpayHelper.getDestinationCountryCode(order.billingAddress.countryCode.value),
        shipFromPostalCode: globalpayHelper.getShipFromPostalCode(),
        merchantTransactionId: uuid
    };

    var lineItems = [];
    var lineItemDescription = '';

    var pliIter = order.getAllProductLineItems().iterator();
    while (pliIter.hasNext()) {
        var pli = pliIter.next();

        var baseTotal = pli.basePrice.value * pli.quantity.value;
        var adjustedTotal = pli.adjustedPrice.value;
        var discount = baseTotal - adjustedTotal;
        var totalAmount = (adjustedTotal - pli.tax.value).toFixed(2);
        var description = pli && pli.product && pli.product.shortDescription ? pli.product.shortDescription.source : '';

        if (!lineItemDescription && description) {
            lineItemDescription = description;
        }

        lineItems.push({
            CommodityCode: pli.productID || '',
            Description: description,
            Upc: pli && pli.product ? pli.product.UPC : '',
            Quantity: pli.quantity.value,
            UnitOfMeasure: pli.product ? pli.product.unit : '',
            UnitCost: pli.basePrice.value.toFixed(2),
            DiscountAmount: discount.toFixed(2) || 0,
            TotalAmount: totalAmount,
            TaxAmount: pli.tax.value.toFixed(2),
            ExtendedAmount: pli.adjustedNetPrice.value.toFixed(2),
            NetOrGrossIndicator: globalpayHelper.getNetOrGrossIndicator(),
            DebitOrCreditIndicator: globalpayHelper.getDebitOrCreditIndicator()
        });
    }

    params.lineItems = lineItems;
    params.description = lineItemDescription;

    switch (paymentType) {
        case globalpayConstants.GOOGLE_PAY_PAYMENT_METHOD:
            var googlePayToken = new Bytes(token, 'UTF-8');
            params.paymentData = StringUtils.encodeBase64(googlePayToken);
            params.walletId = globalpayConstants.GOOGLE_PAY_WALLET_ID;
            break;

        case globalpayConstants.APPLE_PAY_PAYMENT_METHOD:
            var applePayToken = new Bytes(token, 'UTF-8');
            params.paymentData = StringUtils.encodeBase64(applePayToken);
            params.walletId = globalpayConstants.APPLE_PAY_WALLET_ID;
            break;

        case globalpayConstants.CREDIT_CARD_PAYMENT_METHOD:
            if (paymentInformation && paymentInformation.creditCardFields && paymentInformation.creditCardFields.paymentToken) {
                params.cardToken = paymentInformation.creditCardFields.paymentToken.htmlValue;
                params.storeCardReason = globalpayConstants.GLOBALPAY_STORED_REASON;
            }

            var selectedPaymentInstrumentsUUID = session.privacy.selectedPaymentInstrumentsUUID ? session.privacy.selectedPaymentInstrumentsUUID : session.privacy.storedPaymentUUID;
            var paymentInstruments = currentBasket && currentBasket.customer && currentBasket.customer.profile && currentBasket.customer.profile.wallet && currentBasket.customer.profile.wallet.paymentInstruments;

            if (selectedPaymentInstrumentsUUID) {
                if (paymentInstruments) {
                    for (var i = 0; i < paymentInstruments.length; i++) { // eslint-disable-line
                        if (paymentInstruments[i].UUID === selectedPaymentInstrumentsUUID) {
                            var globalPayVaultToken = paymentInstruments[i].custom.globalPayVaultToken;
                            if (globalPayVaultToken) {
                                params.globalPayVaultToken = globalPayVaultToken;
                                params.storeCardReason = globalpayConstants.GLOBALPAY_STORED_REASON;
                            }
                            break;
                        }
                    }
                }
            }

            delete session.privacy.selectedPaymentInstrumentsUUID;
            delete session.privacy.storedPaymentUUID;
            break;

        default:
            throw new Error('Unsupported payment type: ' + paymentType);
    }

    return params;
}

/**
 * Verifies that entered credit card information is a valid card. If the information is valid a
 * credit card payment instrument is created
 * @param {dw.order.Basket} basket Current users's basket
 * @param {Object} paymentInformation - the payment information
 * @param {string} paymentMethodID - paymentmethodID
 * @param {Object} req the request object
 * @param {number} remainingAmount - Remaining amount to be charged
 * @param {boolean} partialPayment - Whether this is a partial payment
 * @return {Object} returns an error object
 */
function Handle(basket, paymentInformation, paymentMethodID, req, remainingAmount, partialPayment) {
    var currentBasket = basket;
    var cardErrors = {};
    var serverErrors = [];

    try {
        Transaction.wrap(function () {
            // Remove all non-Gift Certificate payment instruments
            var allPIs = currentBasket.getPaymentInstruments().iterator();
            while (allPIs.hasNext()) {
                var pi = allPIs.next();
                if (pi.paymentMethod !== PaymentInstrument.METHOD_GIFT_CERTIFICATE) {
                    currentBasket.removePaymentInstrument(pi);
                }
            }

            // Calculate total gift certificate amount
            var giftCertPIs = currentBasket.getPaymentInstruments(PaymentInstrument.METHOD_GIFT_CERTIFICATE);
            var giftIter = giftCertPIs.iterator();
            var totalGiftCertAmount = 0;
            while (giftIter.hasNext()) {
                var gcPI = giftIter.next();
                totalGiftCertAmount += gcPI.paymentTransaction.amount.value;
            }

            var calculatedRemaining = currentBasket.totalGrossPrice.subtract(new Money(totalGiftCertAmount, currentBasket.getCurrencyCode()));
            var finalAmount = (partialPayment && remainingAmount > 0)
                ? new Money(remainingAmount, currentBasket.getCurrencyCode())
                : calculatedRemaining;

            // Handle based on payment method
            if (paymentMethodID === globalpayConstants.GOOGLE_PAY_PAYMENT_METHOD) {
                var googlePayPI = currentBasket.createPaymentInstrument(globalpayConstants.GOOGLE_PAY_PAYMENT_METHOD, finalAmount);
                googlePayPI.setCreditCardNumber(paymentInformation.info.cardDetails);
                googlePayPI.setCreditCardType(paymentInformation.info.cardNetwork);
            } else if (paymentMethodID === PaymentInstrument.METHOD_CREDIT_CARD) {
                var paymentCard = PaymentMgr.getPaymentCard(paymentInformation.cardType.value);
                var creditCardPaymentMethod = PaymentMgr.getPaymentMethod(PaymentInstrument.METHOD_CREDIT_CARD);
                var applicablePaymentCards = creditCardPaymentMethod.getApplicablePaymentCards(req.currentCustomer.raw, req.geolocation.countryCode, null);

                if (!applicablePaymentCards.contains(paymentCard)) {
                    var invalidPaymentMethod = Resource.msg('error.payment.not.valid', 'checkout', null);
                    serverErrors.push(invalidPaymentMethod);
                    throw new Error(invalidPaymentMethod);
                }

                var paymentInstrument = currentBasket.createPaymentInstrument(PaymentInstrument.METHOD_CREDIT_CARD, finalAmount);
                paymentInstrument.setCreditCardHolder(currentBasket.billingAddress.fullName);
                paymentInstrument.setCreditCardType(paymentInformation.cardType.value);
                paymentInstrument.setCreditCardExpirationMonth(paymentInformation.expirationMonth.value);
                paymentInstrument.setCreditCardExpirationYear(paymentInformation.expirationYear.value);
            }
        });

        return {
            fieldErrors: cardErrors,
            serverErrors: serverErrors,
            error: false
        };
    } catch (e) {
        globalpayLogger.error('Error in unified Handle(): {0} at {1}:{2}', e.message, e.fileName, e.lineNumber);
        return {
            fieldErrors: cardErrors,
            serverErrors: serverErrors.length ? serverErrors : [e.message],
            error: true
        };
    }
}

/**
 * Authorize payment via SOAP API.
 * Handles logic to authorize credit card payments using the provided payment instrument and processor.
 *
 * @param {number} orderNumber - The current order's number.
 * @param {dw.order.PaymentInstrument} paymentInstrument - The payment instrument to authorize.
 * @param {dw.order.PaymentProcessor} paymentProcessor - The payment processor used for authorization.
 * @param {string} paymentType - The type of payment (e.g., 'CreditCard', 'ApplePay').
 * @param {Object} paymentInformation - Additional information required for authorization (e.g., billing address, card details).
 * @param {dw.order.Basket} currentBasket - The current basket associated with the order.
 * @param {Object} paymentData - Raw data used to construct the SOAP request payload.
 * @returns {Object} An error object indicating success or failure of the authorization.
 */
function Authorize(orderNumber, paymentInstrument, paymentProcessor, paymentType, paymentInformation, currentBasket, paymentData) {
    var order = require('dw/order/OrderMgr').getOrder(orderNumber);

    var getGlobalPayCaptureMode = globalpayHelper.getGlobalPayCaptureMode();

    var serverErrors = [];
    var fieldErrors = {};
    var error = false;
    var authToken = null;
    var captureToken = null;
    var capturedAmount = 0;
    var globalpayResponse;
    var surchargeAmount;
    var merchantTransactionId = null;
    var isTimeout = false;

    var totalGiftCertAmount = 0;
    var giftPaymentInstruments = order.getPaymentInstruments(paymentInstrument.METHOD_GIFT_CERTIFICATE);
    var piIter = giftPaymentInstruments.iterator();
    while (piIter.hasNext()) {
        var pi = piIter.next();
        if (pi && pi.paymentTransaction.amount.value) {
            totalGiftCertAmount += parseFloat(pi.paymentTransaction.amount.value);
        }
    }
    var orderAmount = totalGiftCertAmount > 0
        ? parseFloat((order.totalGrossPrice.value - totalGiftCertAmount).toFixed(2))
        : order.totalGrossPrice.value;
    if (orderAmount < 0) {
        orderAmount = 0;
    }

    var params = buildGlobalPayParams(paymentType, order, paymentInformation, paymentData, currentBasket, orderAmount);

    // Call GlobalPay Authorization SOAP Service
    try {
        var authResult = globalPayService.globalPayAuthorize(params);
        merchantTransactionId = params.merchantTransactionId;

        if (authResult.status === 'SERVICE_UNAVAILABLE') {
            isTimeout = true;
            return { error: true, isTimeout: isTimeout, merchantTransactionId: merchantTransactionId };
        }

        if (!authResult.ok || (authResult.object && authResult.object.approvalStatus !== 'APPROVED')) {
            return { error: true, errorMessage: authResult.object.errorMessage ? authResult.object.errorMessage : Resource.msg('error.authorization.failed', 'checkout', null), isTimeout: false };
        }

        globalpayResponse = authResult && authResult.object ? authResult.object : null;
        authToken = globalpayResponse.token;
        surchargeAmount = globalpayResponse.surchargeAmount || 0;

        Transaction.wrap(function () {
            paymentInstrument.paymentTransaction.custom.globalPayAuthToken = globalpayResponse.token;
            paymentInstrument.paymentTransaction.custom.globalPayTransactionDate = globalpayResponse.transactionDate;
            paymentInstrument.paymentTransaction.custom.globalPayRfmiq = globalpayResponse.rfmiq;
            paymentInstrument.paymentTransaction.custom.globalPayReaderEntryMode = globalpayResponse.readerEntryMode;
            paymentInstrument.paymentTransaction.custom.globalPayCardBin = globalpayResponse.cardBin;
            paymentInstrument.paymentTransaction.custom.globalPayAuthorizationCode = globalpayResponse.authorizationCode;
            paymentInstrument.paymentTransaction.custom.globalPayApprovalStatus = globalpayResponse.approvalStatus;
            order.custom.globalPayPaymentEvent = 'Authorized';
            paymentInstrument.paymentTransaction.setTransactionID(globalpayResponse.token);
            paymentInstrument.paymentTransaction.setPaymentProcessor(paymentProcessor);
            paymentInstrument.paymentTransaction.custom.globalPaySurchargeAmount = surchargeAmount;
            if (empty(paymentInstrument.creditCardNumber)) {
                paymentInstrument.setCreditCardNumber(globalpayResponse.cardNumber);
            }
            paymentInstrument.setCreditCardToken(globalpayResponse.token);
        });
    } catch (ex) {
        globalpayLogger.error('Error in Authorize API: {0} in file: {1} at line number {2}', ex.message, ex.fileName, ex.lineNumber);
        error = true;
    }

    // Capture if auto-capture is enabled
    if (getGlobalPayCaptureMode) {
        try {
            params.token = globalpayResponse.token;
            var captureResult = globalPayService.getGlobalPayCaptureService(params);

            if (captureResult.status === 'SERVICE_UNAVAILABLE') {
                isTimeout = true;
                return { error: true, isTimeout: isTimeout, merchantTransactionId: merchantTransactionId };
            }

            if (!captureResult.ok || captureResult.object.approvalStatus !== 'APPROVED') {
                return { error: true, errorMessage: captureResult.object.errorMessage ? captureResult.object.errorMessage : Resource.msg('error.capture.failed', 'checkout', null), authToken: authToken };
            }

            globalpayResponse = captureResult && captureResult.object ? captureResult.object : null;
            captureToken = globalpayResponse.token;
            capturedAmount = globalpayResponse.amount;

            Transaction.wrap(function () {
                order.setPaymentStatus(Order.PAYMENT_STATUS_PAID);
                paymentInstrument.paymentTransaction.custom.globalPayCaptureToken = globalpayResponse.token;
                paymentInstrument.paymentTransaction.custom.globalPayTransactionDate = globalpayResponse.transactionDate;
                paymentInstrument.paymentTransaction.custom.globalPayRfmiq = globalpayResponse.rfmiq;
                paymentInstrument.paymentTransaction.custom.globalPayReaderEntryMode = globalpayResponse.readerEntryMode;
                paymentInstrument.paymentTransaction.custom.globalPayCardBin = globalpayResponse.cardBin;
                paymentInstrument.paymentTransaction.custom.globalPayAuthorizationCode = globalpayResponse.authorizationCode;
                paymentInstrument.paymentTransaction.custom.globalPayApprovalStatus = globalpayResponse.approvalStatus;
                paymentInstrument.paymentTransaction.custom.isGlobalPayCapture = !empty(captureToken);
                order.custom.globalPayPaymentEvent = 'Captured';
                paymentInstrument.paymentTransaction.setTransactionID(globalpayResponse.token);
                paymentInstrument.paymentTransaction.setPaymentProcessor(paymentProcessor);
            });
        } catch (ex) {
            globalpayLogger.error('Error in Capture API: {0} in file: {1} at line number {2}', ex.message, ex.fileName, ex.lineNumber);
            error = true;
        }
    }

    return {
        fieldErrors: fieldErrors, serverErrors: serverErrors, error: error, captureToken: captureToken, authToken: authToken, capturedAmount: capturedAmount, merchantTransactionId: merchantTransactionId, isTimeout: isTimeout
    };
}

exports.Handle = Handle;
exports.Authorize = Authorize;
exports.createToken = createToken;
