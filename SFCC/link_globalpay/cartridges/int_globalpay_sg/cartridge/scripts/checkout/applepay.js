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
 * shippingMethodSelected - Updates the response total and line items when a shipping method is selected
 * @param basket
 * @param shippingMethod
 * @param event
 * @param response
 * @returns status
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
 *	prepareBasket - Stores applied gift certificates in custom basket attributes for later processing
 * @param basket
 * @param parameters
 * @returns status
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
 *	createOrder - Creates an order from the basket, transferring any applied gift certificates
 *  and adjusting the Apple Pay payment instrument accordingly.
 * @param basket
 * @param event
 * @returns order
 */
exports.createOrder = function (basket, event) {
    var constants = require('*/cartridge/scripts/util/globalpayConstants');

    var order = null;

    Transaction.wrap(function () {
        var applePayInstrument = basket.getPaymentInstruments(constants.APPLE_PAY_PAYMENT_METHOD_ID).toArray()[0];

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

exports.authorizeOrderPayment = function (order, responseData) {
    var constants = require('*/cartridge/scripts/util/globalpayConstants');
    var globalpayServiceHelper = require('*/cartridge/scripts/helpers/globalpayServiceHelper');
    var status = Status.ERROR;

    var paymentData = responseData.payment.token.paymentData;

    if (order.billingAddress.phone == null) {
        order.billingAddress.phone = order.shipments[0].getShippingAddress().getPhone();
    }
    var applePayProcessor = PaymentMgr.getPaymentMethod(constants.APPLE_PAY_PAYMENT_METHOD_ID).paymentProcessor;

    var applePayInstrument = order.paymentInstruments.toArray().find(pi => pi.paymentMethod === constants.APPLE_PAY_PAYMENT_METHOD_ID);
    var applePayAuthorizationResult;

    if (HookMgr.hasHook('app.payment.processor.' + applePayProcessor.ID.toLowerCase())) {
        applePayAuthorizationResult = HookMgr.callHook(
            'app.payment.processor.' + applePayProcessor.ID.toLowerCase(),
            'Authorize',
            constants.APPLE_PAY_PAYMENT_METHOD,
            order.orderNo,
            applePayInstrument,
            applePayProcessor,
            JSON.stringify(paymentData)
        );
    }

    if (applePayAuthorizationResult.error) {
        globalPayLogger.error('(ApplePay) -> Authorization failed for order ' + order.orderNo);

        Transaction.wrap(function () {
            OrderMgr.failOrder(order, true);
        });

        if (applePayAuthorizationResult.merchantTransactionId && applePayAuthorizationResult.isTimeout) {
            var lookupResult = globalpayServiceHelper.globalPayReportingService(applePayAuthorizationResult);
            if (lookupResult && lookupResult.object && lookupResult.object.token) {
                globalpayServiceHelper.globalPayRefundOrVoidPayment(null, null, lookupResult.object);
            }
        } else if (applePayAuthorizationResult.captureToken || applePayAuthorizationResult.authToken) {
            globalpayServiceHelper.globalPayRefundOrVoidPayment(order, applePayAuthorizationResult);
        }
        return new Status(status);
    }

    var giftCertificateProcessor = PaymentMgr.getPaymentMethod(PaymentInstrument.METHOD_GIFT_CERTIFICATE).getPaymentProcessor();
    var paymentInstruments = order.getPaymentInstruments();

    var it = paymentInstruments.iterator();
    while (it.hasNext()) {
        var pi = it.next();
        if (pi.paymentMethod === PaymentInstrument.METHOD_GIFT_CERTIFICATE) {
            var giftCertificateAuthorizationResult = HookMgr.callHook(
                'app.payment.processor.' + giftCertificateProcessor.ID.toLowerCase(),
                'Authorize',
                constants.APPLE_PAY_PAYMENT_METHOD,
                order.getOrderNo(),
                pi,
                giftCertificateProcessor
            );

            if (giftCertificateAuthorizationResult.error) {
                globalPayLogger.error('(ApplePay) -> ProcessPayments: Gift certificate authorization failed');

                var refundParams = {
                    capturedAmount: applePayAuthorizationResult.capturedAmount,
                    orderNo: order.orderNo
                }

                globalpayServiceHelper.globalPayRefundOrVoidPayment(refundParams, applePayAuthorizationResult);
                globalpayServiceHelper.globalPayGiftRefundPayment(order, applePayAuthorizationResult, giftCertificateAuthorizationResult.redeemAmount, giftCertificateAuthorizationResult.giftCertificateToken, order.totalGrossPrice.value);

                return Transaction.wrap(function () {
                    OrderMgr.failOrder(order, true);
                });
            }
        }
    }
    return new Status(Status.OK);
};
