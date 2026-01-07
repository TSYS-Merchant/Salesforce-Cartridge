'use strict';

var server = require('server');
var base = module.superModule;

var HookMgr = require('dw/system/HookMgr');
var OrderMgr = require('dw/order/OrderMgr');
var PaymentInstrument = require('dw/order/PaymentInstrument');
var PaymentMgr = require('dw/order/PaymentMgr');
var Transaction = require('dw/system/Transaction');
var Money = require('dw/value/Money');

/**
 * Handles the payment authorization for each payment instrument.
 * @param {dw.order.Order} order - The order object containing payment instruments and customer details.
 * @param {string} orderNumber - The unique identifier for the order.
 * @param {dw.order.Basket} currentBasket - The current basket associated with the order.
 * @param {string} paymentType - The type of payment being processed (e.g., 'ApplePay', 'GiftCertificate').
 * @param {Object} paymentData - Additional data required for payment authorization.
 * @returns {Object} An error object indicating success or failure of the authorization.
 */
function handlePayments(order, orderNumber, currentBasket, paymentType, paymentData) {
    var result = {};

    // Custom Start: Add payment form for credit card details
    var paymentForm = server.forms.getForm('billing');
    // Custom End: Add payment form for credit card details

    if (order.totalNetPrice !== 0.00) {
        var paymentInstruments = order.paymentInstruments;

        if (paymentInstruments.length === 0) {
            Transaction.wrap(function () { OrderMgr.failOrder(order, true); });
            result.error = true;
        }

        if (!result.error) {
            for (var i = 0; i < paymentInstruments.length; i++) { // eslint-disable-line
                var paymentInstrument = paymentInstruments[i];
                var paymentProcessor = PaymentMgr
                    .getPaymentMethod(paymentInstrument.paymentMethod)
                    .paymentProcessor;
                var authorizationResult;
                if (paymentProcessor === null) {
                    Transaction.begin();
                    paymentInstrument.paymentTransaction.setTransactionID(orderNumber);
                    Transaction.commit();
                } else {
                    // Custom Start GlobalPay: Add payment form as a parameter to Authorize hook
                    if (HookMgr.hasHook('app.payment.processor.'
                        + paymentProcessor.ID.toLowerCase())) {
                        authorizationResult = HookMgr.callHook(
                            'app.payment.processor.' + paymentProcessor.ID.toLowerCase(),
                            'Authorize',
                            orderNumber,
                            paymentInstrument,
                            paymentProcessor,
                            paymentType,
                            paymentForm,
                            currentBasket,
                            paymentData
                        );
                    } else {
                        authorizationResult = HookMgr.callHook(
                            'app.payment.processor.default',
                            'Authorize'
                        );
                    }
                    if (authorizationResult.captureToken) {
                        result.captureToken = authorizationResult.captureToken;
                        result.capturedAmount = authorizationResult.capturedAmount;
                    }
                    if (authorizationResult.authToken) {
                        result.authToken = authorizationResult.authToken;
                    }
                    if (authorizationResult.merchantTransactionId && authorizationResult.isTimeout) {
                        result.merchantTransactionId = authorizationResult.merchantTransactionId;
                        result.isTimeout = authorizationResult.isTimeout;
                    }
                    // Persist gift certificate details separately
                    if (authorizationResult.giftCertificateToken) {
                        result.giftCertificates = result.giftCertificates || [];
                        result.giftCertificates.push({
                            token: authorizationResult.giftCertificateToken,
                            redeemAmount: authorizationResult.redeemAmount
                        });
                    }

                    if (authorizationResult.error) {
                        Transaction.wrap(function () { OrderMgr.failOrder(order, true); });
                        result.error = true;
                        break;
                    }
                }
            }
        }
    }

    return result;
}

/**
 * Sets the payment transaction amount
 * @param {dw.order.Basket} currentBasket - The current basket
 * @param {number} remainingAmount - Remaining amount to be charged
 * @param {boolean} partialPayment - Whether this is a partial payment
 * @returns {Object} an error object
 */
function calculatePaymentTransaction(currentBasket, remainingAmount, partialPayment) {
    var result = { error: false };

    try {
        Transaction.wrap(function () {
            var paymentInstruments = currentBasket.paymentInstruments;
            var amountToSet;

            if (!paymentInstruments.length) {
                return;
            }

            // Custom Start: Global Pay Iterate through all payment instruments and set the amount dynamically
            for (var i = 0; i < paymentInstruments.length; i++) { // eslint-disable-line
                var paymentInstrument = paymentInstruments[i];
                if (partialPayment && remainingAmount > 0 && paymentInstrument.paymentMethod === PaymentInstrument.METHOD_CREDIT_CARD) {
                    amountToSet = new Money(remainingAmount, currentBasket.getCurrencyCode());
                } else {
                    amountToSet = paymentInstrument.paymentTransaction.amount;
                }

                paymentInstrument.paymentTransaction.setAmount(amountToSet);
            }
            // Custom End: Global Pay Iterate through all payment instruments and set the amount dynamically
        });
    } catch (e) {
        result.error = true;
    }

    return result;
}

/**
 * saves payment instruemnt to customers wallet
 * @param {Object} billingData - billing information entered by the user
 * @param {dw.order.Basket} currentBasket - The current basket
 * @param {dw.customer.Customer} customer - The current customer
 * @param {Object} vaultToken - global pay vault token
 * @param {string} creditCardNumber - credit card number
 * @returns {dw.customer.CustomerPaymentInstrument} newly stored payment Instrument
 */
function savePaymentInstrumentToWallet(billingData, currentBasket, customer, vaultToken, creditCardNumber) {
    var wallet = customer.getProfile().getWallet();

    return Transaction.wrap(function () {
        var storedPaymentInstrument = wallet.createPaymentInstrument(PaymentInstrument.METHOD_CREDIT_CARD);

        storedPaymentInstrument.setCreditCardHolder(
            currentBasket.billingAddress.fullName
        );
        storedPaymentInstrument.setCreditCardType(
            billingData.paymentInformation.cardType.value
        );
        storedPaymentInstrument.setCreditCardExpirationMonth(
            billingData.paymentInformation.expirationMonth.value
        );
        storedPaymentInstrument.setCreditCardExpirationYear(
            billingData.paymentInformation.expirationYear.value
        );
        storedPaymentInstrument.setCreditCardNumber(
            creditCardNumber
        );

        storedPaymentInstrument.setCreditCardToken(vaultToken);
        // Custom Start: Global Pay save vault token in customer payment instruments
        storedPaymentInstrument.custom.globalPayVaultToken = vaultToken;
        // Custom End: Global Pay save vault token in customer payment instruments
        return storedPaymentInstrument;
    });
}

/**
 * Sends a confirmation to the current user
 * @param {dw.order.Order} order - The current user's order
 * @param {string} locale - the current request's locale id
 * @returns {void}
 */
function sendConfirmationEmail(order, locale) {
    var OrderModel = require('*/cartridge/models/order');
    var emailHelpers = require('*/cartridge/scripts/helpers/emailHelpers');
    var Locale = require('dw/util/Locale');
    var Resource = require('dw/web/Resource');
    var Site = require('dw/system/Site');
    var constants = require('*/cartridge/scripts/util/globalpayConstants');
    var StringUtils = require('dw/util/StringUtils');

    var currentLocale = Locale.getLocale(locale);
    var surchargeAmount = 0;
    order.getPaymentInstruments().toArray().forEach(function (pi) {
        if (pi.paymentMethod !== constants.GIFT_CERTIFICATE && pi.paymentTransaction.custom.globalPaySurchargeAmount) {
            surchargeAmount = Number(pi.paymentTransaction.custom.globalPaySurchargeAmount);
        }
    });

    var orderModel = new OrderModel(order, { countryCode: currentLocale.country, containerView: 'order' });

    var orderObject = {
        order: orderModel,
        surchargeAmount: StringUtils.formatMoney(new Money(surchargeAmount, order.getCurrencyCode()))
    };

    var emailObj = {
        to: order.customerEmail,
        subject: Resource.msg('subject.order.confirmation.email', 'order', null),
        from: Site.current.getCustomPreferenceValue('customerServiceEmail') || 'no-reply@testorganization.com',
        type: emailHelpers.emailTypes.orderConfirmation
    };

    emailHelpers.sendEmail(emailObj, 'checkout/confirmation/confirmationEmail', orderObject);
}

base.handlePayments = handlePayments;
base.calculatePaymentTransaction = calculatePaymentTransaction;
base.savePaymentInstrumentToWallet = savePaymentInstrumentToWallet;
base.sendConfirmationEmail = sendConfirmationEmail;

module.exports = base;
