'use strict';

var formHelpers = require('base/checkout/formErrors');

/**
 * Clear the form errors.
 * @param {string} parentSelector - the parent form selector.
 */
formHelpers.clearPreviousErrors = function (parentSelector) {
    $(parentSelector).find('.form-control.is-invalid').removeClass('is-invalid');
    $('.error-message').hide();
    $('.invalid-feedback').empty();
};

/**
 * Handles errors returned from the payment tokenization or authorization process.
 * Parses the token response and triggers appropriate UI feedback or logging.
 *
 * @param {Object} tokenResponse - The response object from the payment gateway, potentially containing error details.
 * @returns {void}
 */
function handleSubmitPaymentErrors(tokenResponse) {
    tokenResponse.forEach(function (error) {
        var reason = error.reason;
        var errorCode = error.error_code;

        // Map reason to corresponding DOM element ID
        var errorMapping = {
            cardnumber: 'cardNumberInvalidMessage',
            expirationmonth: 'expirationMonthInvalidMessage',
            expirationyear: 'expirationYearInvalidMessage',
            cvv: 'securityCodeInvalidMessage',
            expirationdate: 'expirationMonthInvalidMessage'
        };

        if (errorMapping[reason]) {
            // Determine the error message based on the error code
            var errorMessage = '';
            switch (errorCode) {
                case 'REQUIRED':
                    if (reason === 'cardnumber') {
                        errorMessage = window.Resources.CHECKOUT_CARD_NUMBER_REQUIRED;
                    } else if (reason === 'expirationmonth') {
                        errorMessage = window.Resources.CHECKOUT_CARD_EXPIRY_MONTH_REQUIRED;
                    } else if (reason === 'expirationyear') {
                        errorMessage = window.Resources.CHECKOUT_CARD_EXPIRY_YEAR_REQUIRED;
                    } else if (reason === 'cvv') {
                        errorMessage = window.Resources.CHECKOUT_CARD_SECUIRTY_CODE_REQUIRED;
                    }
                    break;
                case 'VALIDATION':
                    if (reason === 'cardnumber') {
                        errorMessage = window.Resources.CHECKOUT_CARD_NUMBER_VALIDATION;
                    } else if (reason === 'expirationdate') {
                        errorMessage = window.Resources.CHECKOUT_CARD_EXPIRY_MONTH_VALIDATION;
                    } else if (reason === 'expirationyear') {
                        errorMessage = window.Resources.CHECKOUT_CARD_EXPIRY_YEAR_VALIDATION;
                    } else if (reason === 'cvv') {
                        errorMessage = window.Resources.CHECKOUT_CARD_SECUIRTY_CODE_VALIDATION;
                    }
                    break;
                default:
                    errorMessage = 'An unexpected error occurred.';
            }

            // Add error message to the corresponding DOM element
            var errorElement = $('#' + errorMapping[reason]);
            errorElement.text(errorMessage).show();

            // Add 'is-invalid' class to the input above the error message
            errorElement.prev('input').addClass('is-invalid');
        }
    });
}

module.exports = {
    handleSubmitPaymentErrors: handleSubmitPaymentErrors,
    formHelpers: formHelpers
};
