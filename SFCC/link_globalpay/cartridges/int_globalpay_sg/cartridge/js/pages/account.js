'use strict';

var giftcert = require('../giftcert'),
    tooltip = require('../tooltip'),
    util = require('../util'),
    dialog = require('../dialog'),
    page = require('../page'),
    login = require('../login'),
    validator = require('../validator');


// Custom Start : Global Pay Genrate Payment Token & Validations
$(document).on('click', 'button[name="dwfrm_paymentinstruments_creditcards_create"]', function (e) {
    if (SitePreferences.GLOBAL_PAY_ENABLED) {
        e.preventDefault(); // Prevent default form submission

        var form = $('#CreditCardForm');
        $('.form-caption').removeClass('error-message').text('').hide();
        $('input.is-invalid').removeClass('is-invalid');

        // Set Cayan Web API key
        CayanCheckoutPlus.setWebApiKey(SitePreferences.CAYAN_CHECKOUT_WEB_API_KEY);

        // Generate token
        CayanCheckoutPlus.createPaymentToken({
            success: function (tokenResponse) {
                // Insert token into hidden field
                $('input[name$="paymentToken"]', form).val(tokenResponse.token);

                // Add a hidden input that simulates the clicked submit button
                $('<input />').attr('type', 'hidden')
                    .attr('name', 'dwfrm_paymentinstruments_creditcards_create')
                    .attr('value', 'Create') // Or whatever value your platform expects
                    .appendTo(form);

                // Submit the form programmatically
                form.submit();
            },
            error: function (tokenResponse) {
                handleCustomerSavePaymentErrors(tokenResponse);
            }
        });

        return false; // Prevent default, just in case
    }
});

function handleCustomerSavePaymentErrors(tokenResponse) {

    $('.form-caption').removeClass('error-message').text('').hide();
    $('input.is-invalid').removeClass('is-invalid');

    tokenResponse.forEach(function (error) {
        var reason = error.reason;
        var errorCode = error.error_code;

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
                } else if (reason === 'expirationmonth') {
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

        // Select the appropriate input field and display the error
        var inputField;

        if (reason === 'cardnumber') {
            inputField = $('input[id*="newcreditcard_number"]');
        } else if (reason === 'expirationmonth') {
            inputField = $('#dwfrm_paymentinstruments_creditcards_newcreditcard_expiration_month');
        } else if (reason === 'expirationyear') {
            inputField = $('#dwfrm_paymentinstruments_creditcards_newcreditcard_expiration_year');
        } else if (reason === 'cvv') {
            inputField = $('#dwfrm_paymentinstruments_creditcards_newcreditcard_cvn');
        }

        if (inputField && inputField.length > 0) {
            // Find the next .form-caption and show error message
            var captionDiv = inputField.parent().next('.form-caption');

            if (captionDiv && captionDiv.length > 0) {
                captionDiv.text(errorMessage).addClass('error-message').show();
            }
        }
    });
}
// Custom End : Global Pay Genrate Payment Token & Validation

/**
 * @function
 * @description Initializes the events on the address form (apply, cancel, delete)
 * @param {Element} form The form which will be initialized
 */
function initializeAddressForm() {
    var $form = $('#edit-address-form');

    $form.find('input[name="format"]').remove();
    tooltip.init();
    //$("<input/>").attr({type:"hidden", name:"format", value:"ajax"}).appendTo(form);

    $form.on('click', '.apply-button', function (e) {
        e.preventDefault();
        if (!$form.valid()) {
            return false;
        }
        var url = util.appendParamToURL($form.attr('action'), 'format', 'ajax');
        var applyName = $form.find('.apply-button').attr('name');
        var options = {
            url: url,
            data: $form.serialize() + '&' + applyName + '=x',
            type: 'POST'
        };
        $.ajax(options).done(function (data) {
            if (typeof(data) !== 'string') {
                if (data.success) {
                    dialog.close();
                    page.refresh();
                } else if (data.error) {
                    page.redirect(Urls.csrffailed);
                } else {
                    window.alert(data.message);
                    return false;
                }
            } else {
                $('#dialog-container').html(data);
                account.init();
                tooltip.init();
            }
        });
    })
    .on('click', '.cancel-button, .close-button', function (e) {
        e.preventDefault();
        dialog.close();
    })
    .on('click', '.delete-button', function (e) {
        e.preventDefault();
        if (window.confirm(String.format(Resources.CONFIRM_DELETE, Resources.TITLE_ADDRESS))) {
            var url = util.appendParamsToUrl(Urls.deleteAddress, {
                AddressID: $form.find('#addressid').val(),
                format: 'ajax'
            });
            $.ajax({
                url: url,
                method: 'POST',
                dataType: 'json'
            }).done(function (data) {
                if (data.status.toLowerCase() === 'ok') {
                    dialog.close();
                    page.refresh();
                } else if (data.message.length > 0) {
                    window.alert(data.message);
                    return false;
                } else {
                    dialog.close();
                    page.refresh();
                }
            });
        }
    });

    validator.init();
}
/**
 * @private
 * @function
 * @description Toggles the list of Orders
 */
function toggleFullOrder () {
    $('.order-items')
        .find('li.hidden:first')
        .prev('li')
        .append('<a class="toggle">View All</a>')
        .children('.toggle')
        .click(function () {
            $(this).parent().siblings('li.hidden').show();
            $(this).remove();
        });
}
/**
 * @private
 * @function
 * @description Binds the events on the address form (edit, create, delete)
 */
function initAddressEvents() {
    var addresses = $('#addresses');
    if (addresses.length === 0) { return; }

    addresses.on('click', '.address-edit, .address-create', function (e) {
        e.preventDefault();
        dialog.open({
            url: this.href,
            options: {
                open: initializeAddressForm
            }
        });
    }).on('click', '.delete', function (e) {
        e.preventDefault();
        if (window.confirm(String.format(Resources.CONFIRM_DELETE, Resources.TITLE_ADDRESS))) {
            $.ajax({
                url: util.appendParamToURL($(this).attr('href'), 'format', 'ajax'),
                dataType: 'json'
            }).done(function (data) {
                if (data.status.toLowerCase() === 'ok') {
                    page.redirect(Urls.addressesList);
                } else if (data.message.length > 0) {
                    window.alert(data.message);
                } else {
                    page.refresh();
                }
            });
        }
    });
}
/**
 * @private
 * @function
 * @description Binds the events of the payment methods list (delete card)
 */
function initPaymentEvents() {
    $('.add-card').on('click', function (e) {
        e.preventDefault();
        dialog.open({
            url: $(e.target).attr('href'),
            options: {
                open: initializePaymentForm
            }
        });
    });

    var paymentList = $('.payment-list');
    if (paymentList.length === 0) { return; }

    util.setDeleteConfirmation(paymentList, String.format(Resources.CONFIRM_DELETE, Resources.TITLE_CREDITCARD));

    $('form[name="payment-remove"]').on('submit', function (e) {
        e.preventDefault();
        // override form submission in order to prevent refresh issues
        var button = $(this).find('.delete');
        $('<input/>').attr({
            type: 'hidden',
            name: button.attr('name'),
            value: button.attr('value') || 'delete card'
        }).appendTo($(this));
        var data = $(this).serialize();
        $.ajax({
            type: 'POST',
            url: $(this).attr('action'),
            data: data
        })
        .done(function () {
            page.redirect(Urls.paymentsList);
        });
    });
}

function initializePaymentForm() {
    $('#CreditCardForm').on('click', '.cancel-button', function (e) {
        e.preventDefault();
        dialog.close();
    });

}
/**
 * @private
 * @function
 * @description Binds the events of the order, address and payment pages
 */
function initializeEvents() {
    toggleFullOrder();
    initAddressEvents();
    initPaymentEvents();
    login.init();
}

var account = {
    init: function () {
        initializeEvents();
        giftcert.init();
    },
    initCartLogin: function () {
        login.init();
    }
};

module.exports = account;
