'use strict';

var PaymentMgr = require('dw/order/PaymentMgr');
var Transaction = require('dw/system/Transaction');

var globalpayHelper = require('*/cartridge/scripts/helpers/globalpayHelper');
var globalPayGiftCertificatesService = require('*/cartridge/scripts/service/globalPayGiftCertificatesService');
var Resource = require('dw/web/Resource');
var PaymentInstrument = require('dw/order/PaymentInstrument');
var Money = require('dw/value/Money');

function Handle(basket, giftCertificateToken, paymentMethodID) {
    var currentBasket = basket;
    var orderTotal = basket.totalGrossPrice.value;

    var getGlobalPayMerchantKey = globalpayHelper.getGlobalPayMerchantKey();
    var getGlobalPayMerchantName = globalpayHelper.getGlobalPayMerchantName();
    var getGlobalPayMerchantSiteID = globalpayHelper.getGlobalPayMerchantSiteID();

    var invoiceNumber = 'Redeem-' + Date.now();
    var giftBalanceValue, redeemAmount, giftBalance, remainingAmount;

    var balanceInquiryParams = {
        token: giftCertificateToken,
        merchantName: getGlobalPayMerchantName,
        merchantSiteId: getGlobalPayMerchantSiteID,
        merchantKey: getGlobalPayMerchantKey,
        invoiceNumber: invoiceNumber
    };

    var balanceInquiryResult = globalPayGiftCertificatesService.getGlobalPayBalanceInquiryService(balanceInquiryParams);
    if (balanceInquiryResult && balanceInquiryResult.object && balanceInquiryResult.object.approvalStatus === 'APPROVED') {
        giftBalanceValue = parseFloat(balanceInquiryResult.object.gift.giftBalance);
        if (giftBalanceValue <= 0) {
            return {
                error: true,
                errorMessage: Resource.msg('message.gift.insufficient.balance', 'globalPay', null)
            };
        }
        giftBalance = new Money(giftBalanceValue, currentBasket.getCurrencyCode());
    } else {
        return {
            error: true,
            errorMessage: balanceInquiryResult.object.responseMessage || Resource.msg('message.gift.insufficient.balance', 'globalPay', null)
        };
    }

    // Calculate total gift certificate amount outside transaction
    var totalGiftCertAmount = 0;
    var allGiftPIs = currentBasket.getPaymentInstruments(PaymentInstrument.METHOD_GIFT_CERTIFICATE);
    var piIter = allGiftPIs.iterator();
    while (piIter.hasNext()) {
        var pi = piIter.next();
        totalGiftCertAmount += pi.paymentTransaction.amount.value;
    }

    remainingAmount = parseFloat((orderTotal - totalGiftCertAmount).toFixed(2));
    if (remainingAmount <= 0) {
        return {
            error: true,
            errorMessage: Resource.msgf('message.gift.no.remaining.amount', 'globalPay', null)
        };
    }

    // Calculate redeem amount
    redeemAmount = Math.min(remainingAmount, giftBalanceValue);

    // Create payment instrument inside transaction
    Transaction.wrap(function () {
        var giftAmount = new Money(redeemAmount, currentBasket.getCurrencyCode());
        var giftPaymentInstrument = currentBasket.createPaymentInstrument(PaymentInstrument.METHOD_GIFT_CERTIFICATE, giftAmount);
        giftPaymentInstrument.setGiftCertificateCode(giftCertificateToken);
    });

    return {
        error: false,
        giftBalance: giftBalance,
        orderTotal: orderTotal,
        partialPayment: remainingAmount > 0,
        remainingAmount: remainingAmount > 0 ? remainingAmount : 0,
        message: remainingAmount > 0
            ? Resource.msgf('message.gift.partial.remaining', 'globalPay', null, remainingAmount.toFixed(2))
            : 'Gift certificate applied successfully.',
        redeemAmount: redeemAmount,
        giftCertificateToken: giftCertificateToken
    };
}


/**
 * Authorizes a payment using a gift certificate. The payment is authorized by redeeming the gift certificate and
 * simply setting the order no as transaction ID.
 */
function Authorize(paymentType, orderNo, paymentInstrument, paymentProcessor) {

    var paymentProcessor = PaymentMgr.getPaymentMethod(paymentInstrument.getPaymentMethod()).getPaymentProcessor();
    var order = require('dw/order/OrderMgr').getOrder(orderNo);
    var error = false;
    var token;
    var giftCertToken = paymentInstrument.getGiftCertificateCode();
    var redeemAmount = paymentInstrument.paymentTransaction.amount.value;

    var getGlobalPayMerchantKey = globalpayHelper.getGlobalPayMerchantKey();
    var getGlobalPayMerchantName = globalpayHelper.getGlobalPayMerchantName();
    var getGlobalPayMerchantSiteID = globalpayHelper.getGlobalPayMerchantSiteID();

    var invoiceNumber = orderNo;
    var merchantTransactionId = orderNo;

    var params = {
        token: giftCertToken,
        amount: redeemAmount,
        merchantName: getGlobalPayMerchantName,
        merchantSiteId: getGlobalPayMerchantSiteID,
        merchantKey: getGlobalPayMerchantKey,
        invoiceNumber: invoiceNumber,
        merchantTransactionId: merchantTransactionId,
        customerEmailAddress: order.customerEmail
    };

    try {
        var saleResult = globalPayGiftCertificatesService.saleGlobalPayGiftCertificates(params);
        if (saleResult && saleResult.object && saleResult.object.approvalStatus === 'APPROVED') {
            token = saleResult.object.token ? saleResult.object.token : '';
            Transaction.wrap(function () {
                paymentInstrument.paymentTransaction.setTransactionID(orderNo);
                paymentInstrument.paymentTransaction.setPaymentProcessor(paymentProcessor);
                paymentInstrument.paymentTransaction.custom.globalPayGiftToken = token;
                paymentInstrument.paymentTransaction.custom.globalPayGiftInvoiceNumber = invoiceNumber ? invoiceNumber : '';
                paymentInstrument.paymentTransaction.custom.isGlobalPayGift = !empty(giftCertToken);
            });
        } else {
            return error = true;
        }
    } catch (e) {
        error = true;
    }
    return { error: error, giftCertificateToken: token, redeemAmount: redeemAmount };
}

exports.Handle = Handle;
exports.Authorize = Authorize;

