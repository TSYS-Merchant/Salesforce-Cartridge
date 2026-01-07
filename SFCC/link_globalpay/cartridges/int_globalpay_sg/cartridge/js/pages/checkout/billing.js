'use strict';

var ajax = require('../../ajax'),
    formPrepare = require('./formPrepare'),
    giftcard = require('../../giftcard'),
    util = require('../../util');

// Custom Start : Global Pay Genrate Payment Token & Validation
$(document).on('click', 'button[name="dwfrm_billing_save"]', function (e) {
  if (SitePreferences.GLOBAL_PAY_ENABLED) {
      e.preventDefault(); // Prevent form submission

      let form = $('#dwfrm_billing');
      let creditCardList = $('select[name$="creditCardList"]', form).val();
      let credNumber = $('input[id*="creditCard_number"]').val();
      let creditCardCvn = $('input[id*="creditCard_cvn"]').val();

      if (creditCardList !== '' && creditCardList !== undefined && creditCardList !== null) {
          if (credNumber !== '' && creditCardCvn !== '') {
              form.submit();
          } else {
              var carNumberDiv = $('input[id*="creditCard_number"]').parent().next('.form-caption');
              var creditCardCvnDiv = $('input[id*="creditCard_cvn"]').parent().next('.form-caption');
              var errorMessageCvv = window.Resources.CHECKOUT_CARD_SECUIRTY_CODE_REQUIRED;
              var errorMessageCardNumber = window.Resources.CHECKOUT_CARD_NUMBER_REQUIRED;


              if (carNumberDiv && carNumberDiv.length > 0) {
                  carNumberDiv.text(errorMessageCardNumber).addClass('error-message').show();
              } else {
                  carNumberDiv = $('<div class="form-caption"></div>');
                  $('input[id*="creditCard_number"]').parent().after(carNumberDiv);
                  carNumberDiv.text(errorMessageCardNumber).addClass('error-message').show();
              }

              if (creditCardCvnDiv && creditCardCvnDiv.length > 0) {
                  
                  creditCardCvnDiv.text(errorMessageCvv).addClass('error-message').show();
              } else {
                  creditCardCvnDiv = $('<div class="form-caption"></div>');
                  $('input[id*="creditCard_cvn"]').parent().after(creditCardCvnDiv);
                  creditCardCvnDiv.text(errorMessageCvv).addClass('error-message').show();
              }
          }

      } else {
          // Set the Web API key
          CayanCheckoutPlus.setWebApiKey(SitePreferences.CAYAN_CHECKOUT_WEB_API_KEY);

          // Generate the payment token
          CayanCheckoutPlus.createPaymentToken({
              success: function (tokenResponse) {
                  // Insert token into form input
                  $('input[name$="paymentToken"]', form).val(tokenResponse.token);

                  // Submit form after token is set
                  form.submit();
              },
              error: function (tokenResponse) {
                  handleCreditPaymentErrors(tokenResponse);
              }
          });
      }

      return false; // Just in case
  }
  // Else allow normal form submission
});

function handleCreditPaymentErrors(tokenResponse) {

    // Clear previous errors
    $('.form-caption').removeClass('error-message').text('').hide().css('width', '');
    $('input.is-invalid').removeClass('is-invalid');

    tokenResponse.forEach(function (error) {
        var reason = error.reason;
        var errorCode = error.error_code;
        var errorMessage = '';

        // Set error message based on reason and error code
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
                } else if (reason === 'expirationmonth' || reason === 'expirationyear' || reason === 'expirationdate') {
                    errorMessage = window.Resources.CHECKOUT_CARD_EXPIRED;
                } else if (reason === 'cvv') {
                    errorMessage = window.Resources.CHECKOUT_CARD_SECUIRTY_CODE_VALIDATION;
                }
                break;

            default:
                errorMessage = 'An unexpected error occurred.';
        }

        // Select input field
        var inputField;

        if (reason === 'cardnumber') {
            inputField = $('input[id*="creditCard_number"]');
        } else if (reason === 'expirationmonth' || reason === 'expirationyear' || reason === 'expirationdate') {
            inputField = $('#dwfrm_billing_paymentMethods_creditCard_expiration_month');
        } else if (reason === 'cvv') {
            inputField = $('input[id*="creditCard_cvn"]');
        }

        if (inputField && inputField.length > 0) {
            var captionDiv = inputField.parent().next('.form-caption');

            // Add form-caption if missing (for CVV and CARDNUMBER)
            if ((!captionDiv || captionDiv.length === 0) && (reason === 'cvv' || reason === 'cardnumber')) {
                captionDiv = $('<div class="form-caption"></div>');
                inputField.parent().after(captionDiv);
            }

            if (captionDiv && captionDiv.length > 0) {
                // If the error is about expirationdate, increase the width
                if (reason === 'expirationdate') {
                    captionDiv.css('width', '250px'); // Adjust as needed
                }

                captionDiv.text(errorMessage)
                          .addClass('error-message')
                          .show();
            }

            inputField.addClass('is-invalid');
        }
    });
}
// Custom End : Global Pay Genrate Payment Token & Validation

/**
 * @function
 * @description Fills the Credit Card form with the passed data-parameter and clears the former cvn input
 * @param {Object} data The Credit Card data (holder, type, masked number, expiration month/year)
 */
function setCCFields(data) {
    var $creditCard = $('[data-method="CREDIT_CARD"]');
    $creditCard.find('input[name$="creditCard_owner"]').val(data.holder).trigger('change');
    $creditCard.find('select[name$="_type"]').val(data.type).trigger('change');
    $creditCard.find('input[name*="_creditCard_number"]').val(data.maskedNumber).trigger('change');
    $creditCard.find('[name$="_month"]').val(data.expirationMonth).trigger('change');
    $creditCard.find('[name$="_year"]').val(data.expirationYear).trigger('change');
    $creditCard.find('input[name$="_cvn"]').val('').trigger('change');
}

/**
 * @function
 * @description Updates the credit card form with the attributes of a given card
 * @param {String} cardID the credit card ID of a given card
 */
function populateCreditCardForm(cardID) {
    // load card details
    var url = util.appendParamToURL(Urls.billingSelectCC, 'creditCardUUID', cardID);
    ajax.getJson({
        url: url,
        callback: function (data) {
            if (!data) {
                window.alert(Resources.CC_LOAD_ERROR);
                return false;
            }
            setCCFields(data);
        }
    });
}

/**
 * @function
 * @description Changes the payment method form depending on the passed paymentMethodID
 * @param {String} paymentMethodID the ID of the payment method, to which the payment method form should be changed to
 */
function updatePaymentMethod(paymentMethodID) {
    var $paymentMethods = $('.payment-method');
    $paymentMethods.removeClass('payment-method-expanded');

    var $selectedPaymentMethod = $paymentMethods.filter('[data-method="' + paymentMethodID + '"]');
    if ($selectedPaymentMethod.length === 0) {
        $selectedPaymentMethod = $('[data-method="Custom"]');
    }
    $selectedPaymentMethod.addClass('payment-method-expanded');

    // ensure checkbox of payment method is checked
    $('input[name$="_selectedPaymentMethodID"]').removeAttr('checked');
    $('input[value=' + paymentMethodID + ']').prop('checked', 'checked');

    formPrepare.validateForm();
}

/**
 * @function
 * @description loads billing address, Gift Certificates, Coupon and Payment methods
 */
exports.init = function () {
    var $checkoutForm = $('.checkout-billing');
    var $addGiftCert = $('#add-giftcert');
    var $giftCertCode = $('input[name$="_giftCertCode"]');
    var $addCoupon = $('#add-coupon');
    var $couponCode = $('input[name$="_couponCode"]');
    var $selectPaymentMethod = $('.payment-method-options');
    var selectedPaymentMethod = $selectPaymentMethod.find(':checked').val();

    formPrepare.init({
        formSelector: 'form[id$="billing"]',
        continueSelector: '[name$="billing_save"]'
    });

    // default payment method to 'CREDIT_CARD'
    updatePaymentMethod((selectedPaymentMethod) ? selectedPaymentMethod : 'CREDIT_CARD');
    $selectPaymentMethod.on('click', 'input[type="radio"]', function () {
        updatePaymentMethod($(this).val());
    });

    // select credit card from list
    $('#creditCardList').on('change', function () {
        var cardUUID = $(this).val();
        if (!cardUUID) {return;}
        populateCreditCardForm(cardUUID);

        // remove server side error
        $('.required.error').removeClass('error');
        $('.error-message').remove();
    });

    $('#check-giftcert').on('click', function (e) {
        e.preventDefault();
        var $balance = $('.balance');
        if ($giftCertCode.length === 0 || $giftCertCode.val().length === 0) {
            var error = $balance.find('span.error');
            if (error.length === 0) {
                error = $('<span>').addClass('error').appendTo($balance);
            }
            error.html(Resources.GIFT_CERT_MISSING);
            return;
        }

        giftcard.checkBalance($giftCertCode.val(), function (data) {
            if (!data || !data.giftCertificate) {
                $balance.html(Resources.GIFT_CERT_INVALID).removeClass('success').addClass('error');
                return;
            }
            $balance.html(Resources.GIFT_CERT_BALANCE + ' ' + data.giftCertificate.balance).removeClass('error').addClass('success');
        });
    });

    $addGiftCert.on('click', function (e) {
        e.preventDefault();
        var code = $giftCertCode.val(),
            $error = $checkoutForm.find('.giftcert-error');
        if (code.length === 0) {
            $error.html(Resources.GIFT_CERT_MISSING);
            return;
        }

        var url = util.appendParamsToUrl(Urls.redeemGiftCert, {giftCertCode: code, format: 'ajax'});
        $.getJSON(url, function (data) {
            var fail = false;
            var msg = '';
            if (!data) {
                msg = Resources.BAD_RESPONSE;
                fail = true;
            } else if (!data.success) {
                msg = data.message.split('<').join('&lt;').split('>').join('&gt;');
                fail = true;
            }
            if (fail) {
                $error.html(msg);
                return;
            } else {
                window.location.assign(Urls.billing);
            }
        });
    });

    $addCoupon.on('click', function (e) {
        e.preventDefault();
        var $error = $checkoutForm.find('.coupon-error'),
            code = $couponCode.val();
        if (code.length === 0) {
            $error.html(Resources.COUPON_CODE_MISSING);
            return;
        }

        var url = util.appendParamsToUrl(Urls.addCoupon, {couponCode: code, format: 'ajax'});
        $.getJSON(url, function (data) {
            var fail = false;
            var msg = '';
            if (!data) {
                msg = Resources.BAD_RESPONSE;
                fail = true;
            } else if (!data.success) {
                msg = data.message.split('<').join('&lt;').split('>').join('&gt;');
                fail = true;
            }
            if (fail) {
                $error.html(msg);
                return;
            }

            //basket check for displaying the payment section, if the adjusted total of the basket is 0 after applying the coupon
            //this will force a page refresh to display the coupon message based on a parameter message
            if (data.success && data.baskettotal === 0) {
                window.location.assign(Urls.billing);
            }
        });
    });

    // trigger events on enter
    $couponCode.on('keydown', function (e) {
        if (e.which === 13) {
            e.preventDefault();
            $addCoupon.click();
        }
    });
    $giftCertCode.on('keydown', function (e) {
        if (e.which === 13) {
            e.preventDefault();
            $addGiftCert.click();
        }
    });
};
