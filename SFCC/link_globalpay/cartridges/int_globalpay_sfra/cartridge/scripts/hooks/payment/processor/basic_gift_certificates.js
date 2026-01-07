'use strict';

var Transaction = require('dw/system/Transaction');
var globalpayHelper = require('*/cartridge/scripts/helpers/globalpayHelper');
var globalPayGiftCertificatesService = require('*/cartridge/scripts/service/globalPayGiftCertificatesService');
var Resource = require('dw/web/Resource');
var PaymentInstrument = require('dw/order/PaymentInstrument');
var Money = require('dw/value/Money');

/**
 * Handles the application of a gift certificate and sets the payment method on the basket.
 *
 * @param {dw.order.Basket} basket - The current basket containing items and payment instruments.
 * @param {string} giftCertificateToken - The token representing the applied gift certificate.
 * @param {string} paymentMethodID - The ID of the selected payment method (e.g., 'GIFT_CERTIFICATE', 'CREDIT_CARD').
 * @param {dw.system.Request} req - The current HTTP request object, used for context or session data.
 * @returns {Object} result - An object indicating success or failure of the operation.
 */
function Handle(basket, giftCertificateToken, paymentMethodID, req) {
    var currentBasket = basket;
    var orderTotal = basket.totalGrossPrice.value;

    var merchantKey = globalpayHelper.getGlobalPayMerchantKey();
    var merchantName = globalpayHelper.getGlobalPayMerchantName();
    var merchantSiteID = globalpayHelper.getGlobalPayMerchantSiteID();
    var invoiceNumber = 'Redeem-' + Date.now();

    var giftBalanceValue;
    var redeemAmount;
    var giftBalance;

    // Step 1: Balance Inquiry
    var balanceInquiryParams = {
        token: giftCertificateToken.giftCertificateToken,
        merchantName: merchantName,
        merchantSiteId: merchantSiteID,
        merchantKey: merchantKey,
        invoiceNumber: invoiceNumber
    };

    var balanceResult = globalPayGiftCertificatesService.getGlobalPayBalanceInquiryService(balanceInquiryParams);
    if (!balanceResult || !balanceResult.object || balanceResult.object.approvalStatus !== 'APPROVED') {
        return {
            error: true,
            errorMessage: balanceResult.object.errorMessage || Resource.msg('message.gift.card.not.found', 'globalPay', null)
        };
    }

    giftBalanceValue = parseFloat(balanceResult.object.gift.giftBalance);
    if (giftBalanceValue <= 0) {
        return {
            error: true,
            errorMessage: Resource.msg('message.gift.insufficient.balance', 'globalPay', null)
        };
    }

    giftBalance = new Money(giftBalanceValue, currentBasket.getCurrencyCode());

    var totalGiftCertAmount = 0;
    var allGiftPIs = currentBasket.getPaymentInstruments(PaymentInstrument.METHOD_GIFT_CERTIFICATE);
    var gitftCertIterator = allGiftPIs.iterator();

    while (gitftCertIterator.hasNext()) {
        var pi = gitftCertIterator.next();
        totalGiftCertAmount += pi.paymentTransaction.amount.value;
    }

    var remainingAmount = parseFloat((orderTotal - totalGiftCertAmount).toFixed(2));
    if (remainingAmount <= 0) {
        return {
            error: true,
            errorMessage: Resource.msg('message.gift.no.remaining.amount', 'globalPay', null)
        };
    }

    redeemAmount = Math.min(remainingAmount, giftBalanceValue);

    Transaction.wrap(function () {
        var giftAmount = new Money(redeemAmount, currentBasket.getCurrencyCode());
        var newPI = currentBasket.createPaymentInstrument(PaymentInstrument.METHOD_GIFT_CERTIFICATE, giftAmount);
        newPI.setGiftCertificateCode(giftCertificateToken.giftCertificateToken);
    });

    var orderRemainingAmount = parseFloat((orderTotal - (totalGiftCertAmount + redeemAmount)).toFixed(2));
    if (orderRemainingAmount < 0) orderRemainingAmount = 0;

    return {
        error: false,
        giftBalance: giftBalance,
        orderTotal: orderTotal,
        partialPayment: orderRemainingAmount > 0,
        remainingAmount: orderRemainingAmount > 0 ? orderRemainingAmount : 0,
        message: Resource.msgf('message.gift.partial.remaining', 'globalPay', null, redeemAmount.toFixed(2), balanceResult.object.cardNumber),
        redeemAmount: redeemAmount,
        globalPayGiftToken: giftCertificateToken.giftCertificateToken,
        orderRemainingAmount: orderRemainingAmount
    };
}

/**
 * Authorizes a payment using a credit card. Customizations may use other processors and custom
 *      logic to authorize credit card payment.
 * @param {number} orderNumber - The current order's number
 * @param {dw.order.PaymentInstrument} paymentInstrument - The payment instrument to authorize
 * @param {dw.order.PaymentProcessor} paymentProcessor - The payment processor of the current payment method
 * @param {string} paymentType - The type of payment being authorized
 * @param {Object} paymentInformation - Additional payment information
 * @param {dw.order.Basket} currentBasket - The current basket object

 * @return {Object} returns an error object
 */
function Authorize(orderNumber, paymentInstrument, paymentProcessor, paymentType, paymentInformation, currentBasket) {
    var serverErrors = [];
    var fieldErrors = {};
    var error = false;
    var token;

    var giftCertToken = paymentInstrument.getGiftCertificateCode();
    var redeemAmount = paymentInstrument.paymentTransaction.amount.value;

    var getGlobalPayMerchantKey = globalpayHelper.getGlobalPayMerchantKey();
    var getGlobalPayMerchantName = globalpayHelper.getGlobalPayMerchantName();
    var getGlobalPayMerchantSiteID = globalpayHelper.getGlobalPayMerchantSiteID();

    var invoiceNumber = orderNumber;
    var merchantTransactionId = orderNumber;

    var params = {
        token: giftCertToken,
        amount: redeemAmount,
        merchantName: getGlobalPayMerchantName,
        merchantSiteId: getGlobalPayMerchantSiteID,
        merchantKey: getGlobalPayMerchantKey,
        invoiceNumber: orderNumber,
        merchantTransactionId: merchantTransactionId,
        customerEmailAddress: currentBasket.customerEmail
    };

    try {
        var saleResult = globalPayGiftCertificatesService.saleGlobalPayGiftCertificates(params);
        if (saleResult && saleResult.object && saleResult.object.approvalStatus.toLowerCase() === 'approved') {
            token = saleResult.object.token ? saleResult.object.token : '';
            Transaction.wrap(function () {
                paymentInstrument.paymentTransaction.setTransactionID(orderNumber);
                paymentInstrument.paymentTransaction.setPaymentProcessor(paymentProcessor);
                paymentInstrument.paymentTransaction.custom.globalPayGiftToken = token;
                paymentInstrument.paymentTransaction.custom.globalPayGiftInvoiceNumber = invoiceNumber;
                paymentInstrument.paymentTransaction.custom.isGlobalPayGift = !empty(giftCertToken);
            });
        } else {
            error = true;
            serverErrors.push(
                saleResult && saleResult.object && saleResult.object.errorMessage
                    ? saleResult.object.errorMessage
                    : Resource.msg('error.technical', 'checkout', null)
            );
            return { fieldErrors: fieldErrors, serverErrors: serverErrors, error: error };
        }
    } catch (e) {
        error = true;
    }

    return {
        fieldErrors: fieldErrors, serverErrors: serverErrors, error: error, giftCertificateToken: token, redeemAmount: redeemAmount
    };
}

module.exports = {
    Handle: Handle,
    Authorize: Authorize
};
