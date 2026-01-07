'use strict';

/* API Includes */
var Transaction = require('dw/system/Transaction');
var Resource = require('dw/web/Resource');
var Order = require('dw/order/Order');
var OrderPaymentInstrument = require('dw/order/PaymentInstrument');
var Money = require('dw/value/Money');

/* Script Modules */
var app = require('*/cartridge/scripts/app');
var globalpayHelper = require('*/cartridge/scripts/helpers/globalpayHelper');
var globalPayService = require('*/cartridge/scripts/service/globalPayService');
var globalPayConstants = require('*/cartridge/scripts/util/globalpayConstants');
var globalPayLogger = require('dw/system/Logger').getLogger('globalpayLogger', 'globalpay');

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
 * Verifies a credit card against a valid card number and expiration date and possibly invalidates invalid form fields.
 * If the verification was successful a credit card payment instrument is created.
 */
function Handle(basket, paymentMethodID, paymentInformation) {
    var cart = basket;
    var creditCardForm = app.getForm('billing.paymentMethods.creditCard');

    try {
        Transaction.wrap(function () {
            // Remove all non-Gift Certificate payment instruments
            var allPIs = cart.getPaymentInstruments().iterator();
            while (allPIs.hasNext()) {
                var pi = allPIs.next();
                if (pi.paymentMethod !== dw.order.PaymentInstrument.METHOD_GIFT_CERTIFICATE) {
                    cart.removePaymentInstrument(pi);
                }
            }

            // Calculate total gift certificate amount
            var giftCertPIs = cart.getPaymentInstruments(dw.order.PaymentInstrument.METHOD_GIFT_CERTIFICATE);
            var giftIter = giftCertPIs.iterator();
            var totalGiftCertAmount = 0;
            while (giftIter.hasNext()) {
                var gcPI = giftIter.next();
                totalGiftCertAmount += gcPI.paymentTransaction.amount.value;
            }

            var totalBasketAmount = cart.totalGrossPrice.value;
            var remainingAmount = parseFloat((totalBasketAmount - totalGiftCertAmount).toFixed(2));
            var finalAmount = new Money(remainingAmount, cart.totalGrossPrice.currencyCode);

            // Handle Google Pay
            if (paymentMethodID === globalPayConstants.GOOGLE_PAY_PAYMENT_METHOD && paymentInformation) {
                var googlePayPI = cart.createPaymentInstrument(globalPayConstants.GOOGLE_PAY_PAYMENT_METHOD, finalAmount);
                googlePayPI.setCreditCardNumber(paymentInformation.info.cardDetails);
                googlePayPI.setCreditCardType(paymentInformation.info.cardNetwork);
            }

            // Handle Credit Card via form
            if (paymentMethodID === dw.order.PaymentInstrument.METHOD_CREDIT_CARD) {
                var cardType = creditCardForm.get('type').value();
                var expirationMonth = creditCardForm.get('expiration.month').value();
                var expirationYear = creditCardForm.get('expiration.year').value();
                var cardHolder = creditCardForm.get('owner').value();

                var ccPI = cart.createPaymentInstrument(dw.order.PaymentInstrument.METHOD_CREDIT_CARD, finalAmount);
                ccPI.creditCardHolder = cardHolder;
                ccPI.creditCardType = cardType;
                ccPI.creditCardExpirationMonth = expirationMonth;
                ccPI.creditCardExpirationYear = expirationYear;
            }
        });

        return { success: true };
    } catch (e) {
        globalPayLogger.error('Error in unified Handle(): {0} at {1}:{2}', e.message, e.fileName, e.lineNumber);
        return { success: false, error: true };
    }
}


/**
 * Authorizes a payment using a credit card. The payment is authorized by using the BASIC_CREDIT processor
 * only and setting the order no as the transaction ID. Customizations may use other processors and custom
 * logic to authorize credit card payment.
 */
function Authorize(paymentType, orderNo, paymentInstrument, paymentProcessor, paymentData) {
    var globalpayResponse;
    var error;
    var creditCardForm = app.getForm('billing.paymentMethods.creditCard');

    var getGlobalPayCaptureMode = globalpayHelper.getGlobalPayCaptureMode();

    var order = require('dw/order/OrderMgr').getOrder(orderNo);

    var surchargeAmount;
    var merchantTransactionId = null;
    var totalGiftCertAmount = 0;
    var isTimeout = false;

    var giftPaymentInstruments = order.getPaymentInstruments(OrderPaymentInstrument.METHOD_GIFT_CERTIFICATE);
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

    var params = buildGlobalPayParams(paymentType, order, paymentInstrument, paymentProcessor, paymentData, orderAmount, creditCardForm);

    // Call GlobalPay Authorization SOAP Service

    try {
        var authResult = globalPayService.globalPayAuthorize(params);
        merchantTransactionId = params.merchantTransactionId;

        if (authResult.status === 'SERVICE_UNAVAILABLE') {
            isTimeout = true;
            return { error: true, isTimeout: isTimeout, merchantTransactionId: merchantTransactionId };
        }
        if (!authResult.ok || (authResult.object && authResult.object.approvalStatus !== 'APPROVED')) {
            return { error: true, errorMessage: authResult.object.errorMessage ? authResult.object.errorMessage : Resource.msg('error.authorization.failed', 'checkout', null) };
        }

        globalpayResponse = authResult && authResult.object ? authResult.object : null;
        var authToken = globalpayResponse.token;
        surchargeAmount = globalpayResponse.surchargeAmount || 0;

        Transaction.wrap(function () {
            paymentInstrument.paymentTransaction.custom.globalPayAuthToken = globalpayResponse.token;
            paymentInstrument.paymentTransaction.custom.globalPayTransactionDate = globalpayResponse.transactionDate;
            paymentInstrument.paymentTransaction.custom.globalPayRfmiq = globalpayResponse.rfmiq;
            paymentInstrument.paymentTransaction.custom.globalPayReaderEntryMode = globalpayResponse.readerEntryMode;
            paymentInstrument.paymentTransaction.custom.globalPayCardBin = globalpayResponse.cardBin;
            paymentInstrument.paymentTransaction.custom.globalPayAuthorizationCode = globalpayResponse.authorizationCode;
            paymentInstrument.paymentTransaction.custom.globalPayApprovalStatus = globalpayResponse.approvalStatus;
            paymentInstrument.paymentTransaction.setTransactionID(globalpayResponse.token);
            paymentInstrument.paymentTransaction.setPaymentProcessor(paymentProcessor);
            paymentInstrument.paymentTransaction.custom.globalPaySurchargeAmount = surchargeAmount;
            order.custom.globalPayPaymentEvent = 'Authorized';
            if (empty(paymentInstrument.creditCardNumber)) {
                paymentInstrument.setCreditCardNumber(globalpayResponse.cardNumber);
            }
            paymentInstrument.setCreditCardToken(globalpayResponse.token);
        });
    } catch (e) {
        error = true;
        globalPayLogger.error('Error in Global Pay Authorize API: {0} in file: {1} at line number {2}', e.message, e.fileName, e.lineNumber);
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
            var captureToken = globalpayResponse.token;
            var capturedAmount = globalpayResponse.amount;

            Transaction.wrap(function () {
                order.setPaymentStatus(Order.PAYMENT_STATUS_PAID);
                paymentInstrument.paymentTransaction.custom.globalPayCaptureToken = globalpayResponse.token;;
                paymentInstrument.paymentTransaction.custom.globalPayTransactionDate = globalpayResponse.transactionDate;
                paymentInstrument.paymentTransaction.custom.globalPayRfmiq = globalpayResponse.rfmiq;
                paymentInstrument.paymentTransaction.custom.globalPayReaderEntryMode = globalpayResponse.readerEntryMode;
                paymentInstrument.paymentTransaction.custom.globalPayCardBin = globalpayResponse.cardBin;
                paymentInstrument.paymentTransaction.custom.globalPayAuthorizationCode = globalpayResponse.authorizationCode;
                paymentInstrument.paymentTransaction.custom.globalPayApprovalStatus = globalpayResponse.approvalStatus;
                paymentInstrument.paymentTransaction.custom.isGlobalPayCapture = !empty(captureToken);
                paymentInstrument.paymentTransaction.setTransactionID(globalpayResponse.token);
                paymentInstrument.paymentTransaction.setPaymentProcessor(paymentProcessor);
                order.custom.globalPayPaymentEvent = 'Captured';
            });
        } catch (e) {
            error = true;
            globalPayLogger.error('Error in GlobalPay Capture API: {0} in file: {1} at line number {2}', e.message, e.fileName, e.lineNumber);
        }
    }

    return { error: error, captureToken: captureToken, authToken: authToken, capturedAmount: capturedAmount, merchantTransactionId: merchantTransactionId };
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
function buildGlobalPayParams(paymentType, order, paymentInstrument, paymentProcessor, token, orderAmount, creditCardForm) {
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
        taxIndicator: order.totalTax.value > 0 ? globalPayConstants.TAX_INDICATOR : '',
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
            Upc: pli.product.UPC || '',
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
        case globalPayConstants.GOOGLE_PAY_PAYMENT_METHOD:
            var googlePayToken = new Bytes(token, 'UTF-8');
            params.paymentData = StringUtils.encodeBase64(googlePayToken);
            params.walletId = globalPayConstants.GOOGLE_PAY_WALLET_ID;
            break;

        case globalPayConstants.APPLE_PAY_PAYMENT_METHOD:
            var applePayToken = new Bytes(token, 'UTF-8');
            params.paymentData = StringUtils.encodeBase64(applePayToken);
            params.walletId = globalPayConstants.APPLE_PAY_WALLET_ID;
            break;

        case globalPayConstants.CREDIT_CARD_PAYMENT_METHOD:
            params.cardToken = creditCardForm.object.paymentToken.htmlValue,
                params.storeCardReason = globalPayConstants.GLOBALPAY_STORED_REASON;

            var selectedCreditCardUUID = session.privacy.selectedCreditCardUUID ? session.privacy.selectedCreditCardUUID : session.privacy.storedPaymentUUID;
            var customPaymentInstruments =
                order &&
                    order.customer &&
                    order.customer.profile &&
                    order.customer.profile.wallet &&
                    order.customer.profile.wallet.paymentInstruments
                    ? order.customer.profile.wallet.paymentInstruments
                    : '';
            if (selectedCreditCardUUID) {

                if (customPaymentInstruments) {
                    for (var i = 0; i < customPaymentInstruments.length; i++) {
                        if (customPaymentInstruments[i].UUID === selectedCreditCardUUID) {
                            var globalPayVaultToken = customPaymentInstruments[i].custom.globalPayVaultToken;
                            if (globalPayVaultToken) {
                                params.globalPayVaultToken = globalPayVaultToken;
                                params.storeCardReason = globalPayConstants.GLOBALPAY_STORED_REASON;
                            }
                            break;
                        }
                    }
                }
            }

            delete session.privacy.storedPaymentUUID;
            delete session.privacy.selectedCreditCardUUID;
            break;

        default:
            throw new Error('Unsupported payment type: ' + paymentType);
    }

    return params;
}

/*
 * Module exports
 */

/*
 * Local methods
 */
exports.Handle = Handle;
exports.Authorize = Authorize;
