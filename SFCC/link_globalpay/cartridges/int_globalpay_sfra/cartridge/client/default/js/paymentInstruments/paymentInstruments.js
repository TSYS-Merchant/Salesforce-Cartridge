'use strict';

var paymentInstruments = require('base/paymentInstruments/paymentInstruments');
var formValidation = require('base/components/formValidation');
var cleave = require('../components/cleave');
var formHelpers = require('../checkout/formErrors');

var location = window.location;

/**
 * Handles the setup and submission of payment instruments based on form data.
 *
 * @param {Object} formData - The serialized form data containing payment details.
 * @param {jQuery} $form - The jQuery-wrapped form element used for DOM manipulation and validation.
 * @param {string} url - The endpoint URL to which the payment data should be submitted.
 * @returns {void}
 */
function handlePaymentInstruments(formData, $form, url) {
    $.ajax({
        url: url,
        type: 'post',
        dataType: 'json',
        data: formData,
        success: function (data) {
            $form.spinner().stop();
            if (!data.success) {
                formValidation($form, data);
                $('.error-message').removeClass('d-none');
            } else {
                location.href = data.redirectUrl;
            }
        },
        error: function (err) {
            if (err.responseJSON.redirectUrl) {
                window.location.href = err.responseJSON.redirectUrl;
            }
            $form.spinner().stop();
        }
    });
}

paymentInstruments.removePayment = function () {
    $('.remove-payment').on('click', function (e) {
        e.preventDefault();
        var url = $(this).data('url') + '?UUID=' + $(this).data('id');
        $('.payment-to-remove').empty().append($(this).data('card'));

        $('.delete-confirmation-btn').click(function (f) {
            f.preventDefault();
            $('.remove-payment').trigger('payment:remove', f);
            $.ajax({
                url: url,
                type: 'get',
                dataType: 'json',
                success: function (data) {
                    $('#uuid-' + data.UUID).remove();
                    if (data.message) {
                        var toInsert = '<div class="row justify-content-center h3 no-saved-payments"><p>'
                        + data.message
                        + '</p></div>';
                        $('.paymentInstruments').empty().append(toInsert);
                    }
                },
                error: function (err) {
                    if (err.responseJSON.redirectUrl) {
                        window.location.href = err.responseJSON.redirectUrl;
                    }
                    $.spinner().stop();
                }
            });
        });
    });
};

paymentInstruments.submitPayment = function () {
    $('form.payment-form').submit(function (e) {
        e.preventDefault();
        var $form = $(this);
        var formData;
        var url = $form.attr('action');
        $form.spinner().start();

        if (window.Resources.GLOBAL_PAY_ENABLED) {
            $form.find('.form-control.is-invalid').removeClass('is-invalid');
            $('.invalid-feedback').empty();

            CayanCheckoutPlus.setWebApiKey(window.Resources.CAYAN_CHECKOUT_WEB_API_KEY); // eslint-disable-line
            CayanCheckoutPlus.createPaymentToken({ // eslint-disable-line
                success: function (tokenResponse) {
                    var form = $('form[name=dwfrm_creditCard]');
                    $('input[name$=paymentToken]', form).val(tokenResponse.token);
                    $('input[name$=paymentToken]', $form).val(tokenResponse.token);

                    $('form.payment-form').trigger('payment:submit', e);

                    formData = cleave.serializeData($form);

                    handlePaymentInstruments(formData, $form, url);
                },
                error: function (tokenResponse) {
                    formHelpers.handleSubmitPaymentErrors(tokenResponse);
                    $form.spinner().stop();
                }
            });
        } else {
            formData = cleave.serializeData($form);
            handlePaymentInstruments(formData, $form, url);
        }
    });
};

paymentInstruments.handleCreditCardNumber = function () {
    if ($('#cardNumber').length && $('#cardType').length) {
        cleave.handleCreditCardNumber('#cardNumber', '#cardType');
    }
};

module.exports = paymentInstruments;
