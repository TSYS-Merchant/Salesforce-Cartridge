'use strict';

var billingHelpers = require('base/checkout/billing');
var cleave = require('../components/cleave');

billingHelpers.addNewPaymentInstrument = function () {
    $('.btn.add-payment').on('click', function (e) {
        e.preventDefault();
        $('.payment-information').data('is-new-payment', true);
        billingHelpers.methods.clearCreditCardForm();
        $('.credit-card-form').removeClass('checkout-hidden');
        $('.user-payment-instruments').addClass('checkout-hidden');
        // Custom Start: Global Pay add class to submit button to avoid cayan checkout js for saved cards
        if (window.Resources.GLOBAL_PAY_ENABLED) {
            $('.submit-payment').first().addClass('genrate-payment-token');
        }
        // Custom End: Global Pay add class to submit button to avoid cayan checkout js for saved cards
    });
};

billingHelpers.cancelNewPayment = function () {
    $('.cancel-new-payment').on('click', function (e) {
        e.preventDefault();
        $('.payment-information').data('is-new-payment', false);
        billingHelpers.methods.clearCreditCardForm();
        $('.user-payment-instruments').removeClass('checkout-hidden');
        $('.credit-card-form').addClass('checkout-hidden');
        // Custom Start: Global Pay remove class to submit button to add cayan checkout js for new payment
        if (window.Resources.GLOBAL_PAY_ENABLED) {
            $('.submit-payment').first().removeClass('genrate-payment-token');
        }
        // Custom End: Global Pay remove class to submit button to add cayan checkout js for new payment
    });
};

/**
 * Updates the payment information in checkout, based on the supplied order model
 * @param {Object} order - checkout model to use as basis of new truth
 */
billingHelpers.methods.updatePaymentInformation = function (order) {
    // update payment details
    var $paymentSummary = $('.payment-details');
    var htmlToAppend = '';

    if (order.billing.payment && order.billing.payment.selectedPaymentInstruments
        && order.billing.payment.selectedPaymentInstruments.length > 0) {
        order.billing.payment.selectedPaymentInstruments.forEach(function (instrument) {
            if (instrument.paymentMethod === 'CREDIT_CARD') {
                htmlToAppend += '<span>' + order.resources.cardType + ' '
                    + instrument.type
                    + '</span><div>'
                    + '<div><span>'
                    + order.resources.cardEnding + ' '
                    + instrument.expirationMonth
                    + '/' + instrument.expirationYear
                    + '</span></div>';
            } else if (instrument.paymentMethod === 'GIFT_CERTIFICATE') {
                let paymentType = instrument.paymentMethod === 'GIFT_CERTIFICATE' ? 'Gift Certificate' : instrument.paymentMethod;
                htmlToAppend += `<div><span>Payment Method: ${paymentType}</span></div>`;
                if (instrument.maskedGiftCertificateCode) {
                    htmlToAppend += `<div><span>Gift Certificate Code: ${instrument.maskedGiftCertificateCode}</span></div>`;
                }
            }
        });
    }

    $paymentSummary.empty().append(htmlToAppend);
};

billingHelpers.handleCreditCardNumber = function () {
    cleave.handleCreditCardNumber('.cardNumber', '#cardType');
};

$(document).ready(function () {
    var remainingRaw = $('.gift-certificates-redeemResult-message').data('order-remaining');
    var remaining = parseFloat(remainingRaw);

    if (!isNaN(remaining) && remaining === 0.0) { // eslint-disable-line
        $('.tab-pane.credit-card-content').hide();
        $('.google-pay-tab').hide();
        $('.credit-card-tab').hide();
        $('.applepay-tab').hide();
    }
});

module.exports = billingHelpers;
