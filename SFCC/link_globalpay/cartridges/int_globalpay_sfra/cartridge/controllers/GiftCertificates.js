'use strict';

var server = require('server');
var HookMgr = require('dw/system/HookMgr');
var BasketMgr = require('dw/order/BasketMgr');
var PaymentMgr = require('dw/order/PaymentMgr');
var PaymentInstrument = require('dw/order/PaymentInstrument');
var URLUtils = require('dw/web/URLUtils');
var Resource = require('dw/web/Resource');

var globalPayLogger = require('dw/system/Logger').getLogger('GlobalPay', 'globalpay');

server.post('AddGift', server.middleware.https, function (req, res, next) {
    var constants = require('*/cartridge/scripts/util/globalpayConstants');
    var currentBasket = BasketMgr.getCurrentBasket();
    var giftCertificateCode = req.form.giftCertificateCode;

    var processor = PaymentMgr.getPaymentMethod(constants.GIFT_CERTIFICATE).getPaymentProcessor();

    var removeGiftCertificateUrl = URLUtils.url('GiftCertificates-RemoveGiftCertificate').toString();

    var existingGiftCerts = currentBasket.getPaymentInstruments(constants.GIFT_CERTIFICATE);
    for (var i = 0; i < existingGiftCerts.length; i++) { // eslint-disable-line
        var pi = existingGiftCerts[i];
        var existingToken = pi.getGiftCertificateCode() || (pi.custom && pi.custom.globalPayGiftToken);

        if (existingToken === giftCertificateCode) {
            res.json({
                success: false,
                error: true,
                message: Resource.msg('error.giftcertificate.alreadyapplied', 'globalPay', null),
                removeGiftCertificateUrl: removeGiftCertificateUrl
            });
            return next();
        }
    }

    if (!processor) {
        res.json({ success: false, message: 'Payment processor not found.', removeGiftCertificateUrl: removeGiftCertificateUrl });
        return next();
    }

    if (HookMgr.hasHook('app.payment.processor.' + processor.ID.toLowerCase())) {
        var result = HookMgr.callHook(
            'app.payment.processor.' + processor.ID.toLowerCase(),
            'Handle',
            currentBasket,
            { giftCertificateToken: giftCertificateCode },
            constants.GIFT_CERTIFICATE,
            req
        );

        if (result.error) {
            res.json({ success: false, message: result.errorMessage });
        } else {
            res.json({
                success: true,
                message: result.message,
                giftBalance: result.giftBalance.value,
                orderTotal: result.orderTotal,
                remainingAmount: result.remainingAmount,
                partialPayment: result.partialPayment,
                token: result.globalPayGiftToken,
                removeGiftCertificateUrl: removeGiftCertificateUrl,
                orderRemainingAmount: result.orderRemainingAmount
            });
        }
    } else {
        globalPayLogger.error('Gift Certificate processor hook not found for payment method: {0}', processor.ID);
        res.json({ success: false, message: Resource.msg('error.giftcertificate.redeem.failed', 'giftcertificate', null) });
    }

    next();
});

/**
 * Cart-RemoveProductLineItem : The Cart-RemoveProductLineItem endpoint removes a product line item from the basket
 * @name GiftCertificates-RemoveGiftCertificate
 * @function
 * @memberof GiftCertificates
 * @param {querystringparameter} - pid - the product id
 * @param {querystringparameter} - uuid - the universally unique identifier of the product object
 * @param {category} - sensitive
 * @param {returns} - json
 * @param {serverfunction} - get
 */
server.post('RemoveGiftCertificate', server.middleware.https, function (req, res, next) {
    var Transaction = require('dw/system/Transaction');
    var Money = require('dw/value/Money');
    var currentBasket = BasketMgr.getCurrentBasket();

    try {
        var giftCertificateID = req.form.giftCertificateID;

        Transaction.wrap(function () {
            var paymentInstruments = currentBasket.getPaymentInstruments(
                PaymentInstrument.METHOD_GIFT_CERTIFICATE
            );

            var piIter = paymentInstruments.iterator();
            while (piIter.hasNext()) {
                var pi = piIter.next();
                var piCode = pi.getGiftCertificateCode() || (pi.custom && pi.custom.globalPayGiftToken);

                if (piCode === giftCertificateID) {
                    currentBasket.removePaymentInstrument(pi);
                    break;
                }
            }
        });

        // Get total basket price
        var totalGrossPrice = currentBasket.getTotalGrossPrice(); // dw.value.Money

        // Calculate total gift certificates amount still applied
        var remainingGiftCertAmount = new Money(0.0, totalGrossPrice.currencyCode);
        var remainingGiftCerts = currentBasket.getPaymentInstruments(PaymentInstrument.METHOD_GIFT_CERTIFICATE);
        var iter = remainingGiftCerts.iterator();
        while (iter.hasNext()) {
            var giftPI = iter.next();
            // Gift certificate amount applied on this payment instrument
            var giftAmount = giftPI.getPaymentTransaction().getAmount(); // Money
            if (giftAmount) {
                remainingGiftCertAmount = remainingGiftCertAmount.add(giftAmount);
            }
        }

        // Calculate remaining amount after subtracting gift certificates
        var remainingAmount = totalGrossPrice.subtract(remainingGiftCertAmount);

        res.json({
            success: true,
            token: giftCertificateID,
            orderTotal: totalGrossPrice.value,
            remainingGiftCertAmount: remainingGiftCertAmount.value,
            remainingAmountToPay: remainingAmount.value,
            currencyCode: totalGrossPrice.currencyCode
        });
    } catch (e) {
        res.json({
            success: false,
            message: 'An error occurred while removing the gift certificate.'
        });
        globalPayLogger.error('Error removing gift certificate: {0} in file: {1} at line number {2}', e.message, e.fileName, e.lineNumber);
    }

    next();
});

server.get('ShowGiftCertificate', server.middleware.https, function (req, res, next) {
    var currentBasket = BasketMgr.getCurrentBasket();
    var activeCertificates = [];
    var totalGiftCertAmount = 0;
    var orderTotal = currentBasket.totalGrossPrice.value;

    var paymentInstruments = currentBasket.getPaymentInstruments(
        PaymentInstrument.METHOD_GIFT_CERTIFICATE
    );

    paymentInstruments.toArray().forEach(function (paymentInstrument) {
        var giftCertToken = paymentInstrument.getGiftCertificateCode();

        if (giftCertToken) {
            var transactionAmount = paymentInstrument.getPaymentTransaction().getAmount();
            var formattedAmount = transactionAmount.toFormattedString();
            var rawAmount = transactionAmount.getValue().toFixed(2);

            totalGiftCertAmount += transactionAmount.getValue();

            activeCertificates.push({
                token: giftCertToken,
                amount: formattedAmount,
                message: Resource.msgf(
                    'message.gift.partial.remaining',
                    'globalPay',
                    null,
                    rawAmount,
                    paymentInstrument.maskedGiftCertificateCode
                ),
                removeGiftCertificateUrl: URLUtils.url('GiftCertificates-RemoveGiftCertificate').toString()
            });
        }
    });

    var orderRemainingAmount = parseFloat((orderTotal - totalGiftCertAmount).toFixed(2));
    if (orderRemainingAmount < 0) {
        orderRemainingAmount = 0;
    }

    res.render('globalpay/globalpaygift', {
        certificates: activeCertificates,
        orderRemainingAmount: orderRemainingAmount

    });
    return next();
});

server.post('BalanceInquiry', function (req, res, next) {
    var globalpayHelper = require('*/cartridge/scripts/helpers/globalpayHelper');
    var globalPayGiftCertificatesService = require('*/cartridge/scripts/service/globalPayGiftCertificatesService');
    var giftCertificateNumber = req.form.giftCertificateCode;

    var balanceInquiryParams = {
        token: giftCertificateNumber,
        merchantName: globalpayHelper.getGlobalPayMerchantName(),
        merchantSiteId: globalpayHelper.getGlobalPayMerchantSiteID(),
        merchantKey: globalpayHelper.getGlobalPayMerchantKey(),
        invoiceNumber: giftCertificateNumber
    };

    var result = globalPayGiftCertificatesService.getGlobalPayBalanceInquiryService(balanceInquiryParams);
    if (!empty(result.object.errorMessage) || result.object.approvalStatus.toLowerCase() !== 'approved') {
        res.json({ success: false, message: result.object.errorMessage });
    } else {
        var response = result.object;
        res.json({
            success: true,
            balance: response && response.gift ? response.gift.giftBalance : null,
            cardNumber: result.object.cardNumber
        });
    }

    return next();
});

module.exports = server.exports();
