'use strict';

var COHelpers = require('*/cartridge/scripts/checkout/checkoutHelpers');
var globalpayServiceHelper = require('*/cartridge/scripts/helpers/globalpayServiceHelper');

/**
 * Verifies the required information for billing form is provided.
 * @param {Object} req - The request object
 * @param {Object} paymentForm - the payment form
 * @param {Object} viewFormData - object contains billing form data
 * @returns {Object} an object that has error information or payment information
 */
function processForm(req, paymentForm, viewFormData) {
    var array = require('*/cartridge/scripts/util/array');

    var viewData = viewFormData;
    var creditCardErrors = {};

    if (Object.keys(creditCardErrors).length) {
        return {
            fieldErrors: creditCardErrors,
            error: true
        };
    }

    viewData.paymentMethod = {
        value: paymentForm.paymentMethod.value,
        htmlName: paymentForm.paymentMethod.value
    };

    viewData.paymentInformation = {
        cardType: {
            value: paymentForm.creditCardFields.cardType.value,
            htmlName: paymentForm.creditCardFields.cardType.htmlName
        },
        expirationMonth: {
            value: parseInt(
                paymentForm.creditCardFields.expirationMonth.selectedOption,
                10
            ),
            htmlName: paymentForm.creditCardFields.expirationMonth.htmlName
        },
        expirationYear: {
            value: parseInt(paymentForm.creditCardFields.expirationYear.value, 10),
            htmlName: paymentForm.creditCardFields.expirationYear.htmlName
        },
        globalPayPaymentToken: {
            value: paymentForm.creditCardFields.paymentToken.value,
            htmlName: paymentForm.creditCardFields.paymentToken.htmlName
        }
    };

    if (req.form.storedPaymentUUID) {
        viewData.storedPaymentUUID = req.form.storedPaymentUUID;
    }

    viewData.saveCard = paymentForm.creditCardFields.saveCard.checked;

    session.privacy.selectedPaymentInstrumentsUUID = req.form.storedPaymentUUID ? req.form.storedPaymentUUID : null;

    // process payment information
    if (viewData.storedPaymentUUID
        && req.currentCustomer.raw.authenticated
        && req.currentCustomer.raw.registered
    ) {
        var paymentInstruments = req.currentCustomer.wallet.paymentInstruments;
        var paymentInstrument = array.find(paymentInstruments, function (item) {
            return viewData.storedPaymentUUID === item.UUID;
        });

        viewData.paymentInformation.cardType.value = paymentInstrument.creditCardType;
        viewData.paymentInformation.expirationMonth.value = paymentInstrument.creditCardExpirationMonth;
        viewData.paymentInformation.expirationYear.value = paymentInstrument.creditCardExpirationYear;
        viewData.paymentInformation.creditCardToken = paymentInstrument.raw.creditCardToken;
    }

    return {
        error: false,
        viewData: viewData
    };
}

/**
 * Save the credit card information to login account if save card option is selected
 * @param {Object} req - The request object
 * @param {dw.order.Basket} basket - The current basket
 * @param {Object} billingData - payment information
 */
function savePaymentInformation(req, basket, billingData) {
    var CustomerMgr = require('dw/customer/CustomerMgr');

    if (!billingData.storedPaymentUUID
        && req.currentCustomer.raw.authenticated
        && req.currentCustomer.raw.registered
        && billingData.saveCard
        && (billingData.paymentMethod.value === 'CREDIT_CARD')
    ) {
        var customer = CustomerMgr.getCustomerByCustomerNumber(
            req.currentCustomer.profile.customerNo
        );
        // Custom Start : Global Pay Authorize service for save cards
        var paymentToken = billingData.paymentInformation.globalPayPaymentToken.value;
        var authResult = globalpayServiceHelper.globalPayAuthorize(paymentToken);
        if (authResult.ok && authResult.object.approvalStatus === 'APPROVED' && authResult.object.errorMessage === "") {
            var valutToken = authResult.object.vaultBoardingResponse.vaultToken;
            var creditCardNumber = authResult.object.cardNumber;

            var saveCardResult = COHelpers.savePaymentInstrumentToWallet(
                billingData,
                basket,
                customer,
                valutToken,
                creditCardNumber
            );

            session.privacy.storedPaymentUUID = saveCardResult.UUID ? saveCardResult.UUID : null;

            req.currentCustomer.wallet.paymentInstruments.push({
                creditCardType: saveCardResult.creditCardType,
                creditCardExpirationMonth: saveCardResult.creditCardExpirationMonth,
                creditCardExpirationYear: saveCardResult.creditCardExpirationYear,
                UUID: saveCardResult.UUID,
                raw: saveCardResult
            });
        }
    }
}

exports.processForm = processForm;
exports.savePaymentInformation = savePaymentInformation;
