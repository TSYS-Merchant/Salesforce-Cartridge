'use strict';

var Status = require('dw/system/Status');
var Transaction = require('dw/system/Transaction');
var ApplePayHookResult = require('dw/extensions/applepay/ApplePayHookResult');
var PaymentMgr = require('dw/order/PaymentMgr');
var HookMgr = require('dw/system/HookMgr');
var OrderMgr = require('dw/order/OrderMgr');
var PaymentInstrument = require('dw/order/PaymentInstrument');
var Money = require('dw/value/Money');

var globalPayLogger = require('dw/system/Logger').getLogger('GlobalPay', 'globalpay');

/**
 * shippingMethodSelected - Updates the response total and line items when a shipping method is selected.
 * @param {Object} basket - The current basket object containing items and payment details.
 * @param {Object} shippingMethod - The selected shipping method to apply to the basket.
 * @param {Object} event - The event object containing context or metadata for the selection.
 * @param {Object} response - The response object to be updated with new totals and line items.
 * @returns {string} status - A status string indicating the result of the update operation.
 */
exports.shippingMethodSelected = function (basket, shippingMethod, event, response) {
    var constants = require('*/cartridge/scripts/util/globalpayConstants');

    var giftCertificateTotal = basket.custom.gpGiftCertificatesAmount || 0;
    var adjusted = basket.totalGrossPrice.subtract(new Money(giftCertificateTotal, basket.currencyCode));

    response.total = {
        label: response.total.label,
        amount: adjusted.value.toFixed(2)
    };

    response.lineItems = [];

    if (giftCertificateTotal > 0) {
        response.lineItems.push({
            label: constants.GIFT_CERTIFICATE_LABEL,
            amount: constants.DISCOUNT_PREFIX + Number(giftCertificateTotal).toFixed(2)
        });
    }

    response.requiredBillingContactFields = ['postalAddress', 'email', 'phone'];
    response.requiredShippingContactFields = ['postalAddress', 'email', 'phone'];

    var status = new Status(Status.OK);
    var result = new ApplePayHookResult(status, null);
    return result;
};

/**
 * prepareBasket - Stores applied gift certificates in custom basket attributes for later processing.
 * @param {Object} basket - The basket object containing items and payment instruments.
 * @param {Object} parameters - Additional parameters used to configure basket preparation.
 * @returns {string} status - A status string indicating success or failure of the operation.
 */
exports.prepareBasket = function (basket, parameters) {
    var giftCertificateInstruments = basket.getPaymentInstruments(PaymentInstrument.METHOD_GIFT_CERTIFICATE);
    var giftCertificates = [];
    var giftCertificateTotal = 0;

    var gcIterator = giftCertificateInstruments.iterator();
    while (gcIterator.hasNext()) {
        var giftCertInstrument = gcIterator.next();
        var amount = giftCertInstrument.getPaymentTransaction().getAmount().getValue();

        giftCertificates.push({
            code: giftCertInstrument.getGiftCertificateCode(),
            amount: amount
        });

        giftCertificateTotal += amount;
    }
    var grossTotal = basket.totalGrossPrice.value;
    var adjustedTotal = grossTotal - giftCertificateTotal;
    if (adjustedTotal < 0) {
        adjustedTotal = 0;
    }

    Transaction.wrap(function () {
        basket.custom.gpGiftCertificateCode = JSON.stringify(giftCertificates);
        basket.custom.gpGiftCertificatesAmount = giftCertificateTotal;
    });

    var status = new Status(Status.OK);
    var result = new ApplePayHookResult(status, null);
    return result;
};

/**
 * createOrder - Creates an order from the basket, transferring any applied gift certificates
 * and adjusting the Apple Pay payment instrument accordingly.
 * @param {Object} basket - The basket object containing items, payment instruments, and gift certificates.
 * @param {Object} event - The event object that may contain metadata or context for order creation.
 * @returns {Object} order - The newly created order object.
 */
exports.createOrder = function (basket, event) {
    var order = null;

    Transaction.wrap(function () {
        var applePayInstrument = basket.getPaymentInstrument();

        if (basket.custom.gpGiftCertificateCode) {
            var giftCertificates = JSON.parse(basket.custom.gpGiftCertificateCode);

            giftCertificates.forEach(function (gc) {
                var giftCertInstrument = basket.createPaymentInstrument(
                    PaymentInstrument.METHOD_GIFT_CERTIFICATE,
                    new Money(gc.amount, basket.currencyCode)
                );
                giftCertInstrument.setGiftCertificateCode(gc.code);
            });

            // Adjust ApplePay PI for the combined amount
            var remainingAmount = basket.totalGrossPrice.subtract(
                new Money(basket.custom.gpGiftCertificatesAmount, basket.currencyCode)
            );
            applePayInstrument.paymentTransaction.setAmount(remainingAmount);
        }

        HookMgr.callHook('dw.order.calculate', 'calculate', basket);
        order = OrderMgr.createOrder(basket);
    });

    return order;
};

/**
 * authorizeOrderPayment - Authorizes Apple Pay and Gift Certificate payments for an order.
 * Handles both processors, fails the order on error, and triggers refunds/voids if needed.
 * @param {Object} order - The order object containing payment and customer details.
 * @param {Object} responseData - The response data from payment processors.
 * @returns {string} status - The result of the authorization process.
 */
exports.authorizeOrderPayment = function (order, responseData) {
    var COHelpers = require('*/cartridge/scripts/checkout/checkoutHelpers');
    var constants = require('*/cartridge/scripts/util/globalpayConstants');
    var globalpayServiceHelper = require('*/cartridge/scripts/helpers/globalpayServiceHelper');
    var status = Status.ERROR;

    var paymentData = responseData.payment.token.paymentData;

    if (empty(order.billingAddress.phone)) {
        order.billingAddress.phone = order.defaultShipment.shippingAddress.phone;
    }
    var applePayProcessor = PaymentMgr.getPaymentMethod(constants.APPLE_PAY_PAYMENT_METHOD_ID).getPaymentProcessor();

    var applePayInstrument = order.paymentInstruments.toArray().find(pi => pi.paymentMethod === constants.APPLE_PAY_PAYMENT_METHOD_ID);
    var applePayAuthorizationResult;

    if (HookMgr.hasHook('app.payment.processor.' + applePayProcessor.ID.toLowerCase())) {
        applePayAuthorizationResult = HookMgr.callHook(
            'app.payment.processor.' + applePayProcessor.ID.toLowerCase(),
            'Authorize',
            order.orderNo,
            applePayInstrument,
            applePayProcessor,
            constants.APPLE_PAY_PAYMENT_METHOD,
            null,
            order,
            JSON.stringify(paymentData)
        );
    }

    if (applePayAuthorizationResult.error) {
        globalPayLogger.error('(ApplePay) -> Authorization failed for order ' + order.orderNo);

        Transaction.wrap(function () {
            OrderMgr.failOrder(order, true);
        });
        if (applePayAuthorizationResult.merchantTransactionId) {
            var lookupResult = globalpayServiceHelper.globalPayReportingService(applePayAuthorizationResult);
            if (lookupResult && lookupResult.object && lookupResult.object.token) {
                globalpayServiceHelper.globalPayRefundOrVoidPayment(null, null, lookupResult.object);
            }
        } else if (applePayAuthorizationResult.captureToken || applePayAuthorizationResult.authToken) {
            globalpayServiceHelper.globalPayRefundOrVoidPayment(order, applePayAuthorizationResult);
        }

        return new Status(status);
    }

    // Process Gift Certificates
    var giftCertificateProcessor = PaymentMgr.getPaymentMethod(PaymentInstrument.METHOD_GIFT_CERTIFICATE).getPaymentProcessor();
    var paymentInstruments = order.getPaymentInstruments();

    var iterator = paymentInstruments.iterator();
    while (iterator.hasNext()) {
        var paymentInstrument = iterator.next();

        if (paymentInstrument.paymentMethod === PaymentInstrument.METHOD_GIFT_CERTIFICATE) {
            var giftCertificateAuthorizationResult = HookMgr.callHook(
                'app.payment.processor.' + giftCertificateProcessor.ID.toLowerCase(),
                'Authorize',
                order.orderNo,
                paymentInstrument,
                giftCertificateProcessor,
                constants.APPLE_PAY_PAYMENT_METHOD,
                null,
                order
            );

            if (giftCertificateAuthorizationResult.error) {
                globalPayLogger.error('(ApplePay) -> ProcessPayments: Gift certificate authorization failed');

                Transaction.wrap(function () {
                    OrderMgr.failOrder(order, true);
                });

                var refundParams = {
                    capturedAmount: giftCertificateAuthorizationResult.capturedAmount,
                    orderNo: order.orderNo
                };

                globalpayServiceHelper.globalPayRefundOrVoidPayment(refundParams, applePayAuthorizationResult);
                globalpayServiceHelper.globalPayGiftRefundPayment(order, applePayAuthorizationResult, giftCertificateAuthorizationResult.redeemAmount, giftCertificateAuthorizationResult.giftCertificateToken, order.totalGrossPrice.value);

                return new Status(status);
            }
        }
    }
    COHelpers.sendConfirmationEmail(order, order.customerLocaleID);

    status = Status.OK;
    return new Status(status);
};

exports.placeOrder = function (order) {
    var URLUtils = require('dw/web/URLUtils');
    var redirectUrl = URLUtils.https('ApplePay-Submit', 'order_id', order.orderNo, 'order_token', order.orderToken);
    var status = new Status(Status.OK);

    return new ApplePayHookResult(status, redirectUrl);
};
