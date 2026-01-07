'use strict';

var globalpayHelper = require('*/cartridge/scripts/helpers/globalpayHelper');
var globalPayService = require('*/cartridge/scripts/service/globalPayService');
var globalpayConstants = require('*/cartridge/scripts/util/globalpayConstants');

var globalPayGiftCertificatesService = require('*/cartridge/scripts/service/globalPayGiftCertificatesService');

var Resource = require('dw/web/Resource');
var Site = require('dw/system/Site');

/**
 * handles the void or refund payment
 * @param {dw.order.Order} order - the order object
 * @param {Object} handlePaymentResult - The payment result object
 * @param {Object} lookupResult - The payment result object
 */
function globalPayRefundOrVoidPayment(order, handlePaymentResult, lookupResult) {
    var captureToken = handlePaymentResult && handlePaymentResult.captureToken ? handlePaymentResult.captureToken : null;
    var authToken = handlePaymentResult && handlePaymentResult.authToken ? handlePaymentResult.authToken : null;
    var lookupToken = lookupResult ? lookupResult.token : null;
    var lookupCapturedToken = lookupResult ? lookupResult.supportedActions.captureToken : '';

    var params = {
        merchantName: globalpayHelper.getGlobalPayMerchantName(),
        merchantSiteId: globalpayHelper.getGlobalPayMerchantSiteID(),
        merchantKey: globalpayHelper.getGlobalPayMerchantKey()
    };

    if (!empty(captureToken)) {
        params.captureToken = captureToken;
        params.amount = handlePaymentResult.capturedAmount ? handlePaymentResult.capturedAmount : order.totalGrossPrice.value;
        params.invoiceNumber = order.orderNo;
        globalPayService.globalPayRefundService(params);
    } else if (!empty(authToken)) {
        params.authToken = authToken;
        globalPayService.globalPayVoidService(params);
    } else if (!empty(lookupToken)) {
        if (!empty(lookupCapturedToken)) {
            params.authToken = lookupToken;
            globalPayService.globalPayVoidService(params);
        } else {
            params.captureToken = lookupToken;
            params.amount = lookupResult.totalAmount;
            params.invoiceNumber = lookupResult.purchaseOrderNumber;
            globalPayService.globalPayRefundService(params);
        }
    }
}

/**
 * Makes a reporting call to GlobalPay
 * @param {Object} handlePaymentResult - The merchant transaction id
 * @return {Object} reporting result
 */
function globalPayReportingService(handlePaymentResult) {
    var merchantTransactionId = handlePaymentResult && handlePaymentResult.merchantTransactionId ? handlePaymentResult.merchantTransactionId : null;

    var params = {
        merchantName: globalpayHelper.getGlobalPayMerchantName(),
        merchantSiteId: globalpayHelper.getGlobalPayMerchantSiteID(),
        merchantKey: globalpayHelper.getGlobalPayMerchantKey(),
        merchantTransactionId: merchantTransactionId
    };

    if (!empty(merchantTransactionId)) {
        var globalpayReporting = globalPayService.globalPayReportingService(params);
        return globalpayReporting;
    }
}

/**
 * handles the payment authorization for save payments
 * @param {string} paymentToken - The payment token
 * @return {Object} The authorization result
 */
function globalPayAuthorize(paymentToken) {
    var getGlobalPayMerchantKey = globalpayHelper.getGlobalPayMerchantKey();
    var getGlobalPayMerchantName = globalpayHelper.getGlobalPayMerchantName();
    var getGlobalPayMerchantSiteID = globalpayHelper.getGlobalPayMerchantSiteID();

    var invoiceNumber = 'gp' + Math.floor(100000 + Math.random() * 900000).toString();

    var params = {
        merchantName: getGlobalPayMerchantName,
        merchantSiteId: getGlobalPayMerchantSiteID,
        merchantKey: getGlobalPayMerchantKey,
        amount: 0,
        currency: session.getCurrency(),
        invoiceNumber: invoiceNumber,
        cardToken: paymentToken,
        storeCardReason: globalpayConstants.GLOBALPAY_STORED_REASON,
        storeCardInVault: globalpayConstants.GLOBALPAY_STORED_CARD_IN_VAULT
    };

    var authResult = globalPayService.globalPayAuthorize(params);
    return authResult;
}

/**
 * unboard the card from the vault
 * @param {string} globalpayVaultToken - The payment token
 * @return {Object} The unboardCardResult result
 */
function globalPayUnboardCard(globalpayVaultToken) {
    var getGlobalPayMerchantKey = globalpayHelper.getGlobalPayMerchantKey();
    var getGlobalPayMerchantName = globalpayHelper.getGlobalPayMerchantName();
    var getGlobalPayMerchantSiteID = globalpayHelper.getGlobalPayMerchantSiteID();

    var params = {
        merchantName: getGlobalPayMerchantName,
        merchantSiteId: getGlobalPayMerchantSiteID,
        merchantKey: getGlobalPayMerchantKey,
        vaultToken: globalpayVaultToken
    };
    var unboardCardResult = globalPayService.globalPayUnboardCardService(params);
    return unboardCardResult;
}

/**
 * Send Email to customer with Gift Certificat.
 * @param {string} customerEmail - The customer email
 * @param {Object} giftCardNumberObj - The gift certificate object
 */
function sendGiftCertificateEmail(customerEmail, giftCardNumberObj) {
    var emailHelpers = require('*/cartridge/scripts/helpers/emailHelpers');
    var Email = require('~/cartridge/scripts/models/EmailModel');

    var emailObj = {
        to: customerEmail,
        subject: Resource.msg('subject.order.confirmation.email', 'order', null),
        from: Site.current.getCustomPreferenceValue('customerServiceEmail') || 'no-reply@testorganization.com',
        type: emailHelpers.emailTypes.giftCertificateEmail
    };

    if (emailHelpers) {
        emailHelpers.sendEmail(emailObj, 'checkout/mail/giftCertificateEmail', giftCardNumberObj);
    } else {
        Email.sendMail({
            recipient: giftCardNumberObj,
            template: 'mail/giftCertificateEmail',
            subject: Resource.msg('subject.order.confirmation.email', 'order', null),
            context: {
                giftCardNumberObj: giftCardNumberObj
            }
        });
    }
}

/**
 * Processes a gift certificate refund via GlobalPay.
 * @param {dw.order.Order} order - The order associated with the refund.
 * @param {Function} handlePaymentResult - Callback to handle the result of the refund.
 * @param {number} giftAmount - The amount to refund from the gift certificate.
 * @param {string} giftCertificateToken - The token identifying the gift certificate.
 * @param {number} orderTotal - The total amount of the order.
 * @returns {void}
 */
function globalPayGiftRefundPayment(order, handlePaymentResult, giftAmount, giftCertificateToken, orderTotal) {
    var params = {
        merchantName: globalpayHelper.getGlobalPayMerchantName(),
        merchantSiteId: globalpayHelper.getGlobalPayMerchantSiteID(),
        merchantKey: globalpayHelper.getGlobalPayMerchantKey(),
        amount: orderTotal,
        invoiceNumber: order.orderNo,
        giftAmount: giftAmount,
        giftCertificateToken: giftCertificateToken
    };

    if (!empty(giftCertificateToken)) {
        globalPayGiftCertificatesService.globalPayRefundGiftCertificateService(params);
    }
}

module.exports = {
    globalPayRefundOrVoidPayment: globalPayRefundOrVoidPayment,
    globalPayAuthorize: globalPayAuthorize,
    globalPayUnboardCard: globalPayUnboardCard,
    sendGiftCertificateEmail: sendGiftCertificateEmail,
    globalPayGiftRefundPayment: globalPayGiftRefundPayment,
    globalPayReportingService: globalPayReportingService
};
