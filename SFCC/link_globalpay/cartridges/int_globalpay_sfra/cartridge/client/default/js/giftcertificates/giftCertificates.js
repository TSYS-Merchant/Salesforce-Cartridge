'use strict';

/**
 * Updates the tab content area so only the currently active tab's content is shown.
 */
function showActiveTabContent() {
    $('.tab-pane').removeClass('active show').hide().removeAttr('style');

    var activeTab = $('.nav-link.active').attr('href');

    if (activeTab) {
        $(activeTab).addClass('active show').css('display', 'block');
    }
}

$('.nav-link').on('click', function (e) {
    e.preventDefault();

    $('.nav-link').removeClass('active');
    $(this).addClass('active');

    showActiveTabContent();
});

$('body').off('click', '.gift-certificates-redeemResult-close').on('click', '.gift-certificates-redeemResult-close', function (e) {
    e.preventDefault();
    e.stopPropagation(); // Prevent event bubbling

    var $closeButton = $(this);
    var $giftMessage = $closeButton.closest('.gift-certificates-redeemResult-message');
    var url = $giftMessage.data('remove-gift-certificate-url');
    var token = $giftMessage.data('payment-token');

    // Show spinner only on this specific gift certificate
    $giftMessage.find('.spinner').addClass('active');

    $.ajax({
        url: url,
        type: 'POST',
        data: { giftCertificateID: token },
        success: function (res) {
            $giftMessage.find('.spinner').removeClass('active');

            if (!res.success) {
                $(".gift-certificates-error-message").text(res.message || "Something went wrong, please try again later.");
            } else {
                $giftMessage.remove();

                // If there's still money to pay, allow credit card
                var stillNeedsPayment = res.remainingAmountToPay > 0;
                $('.submit-payment').attr('data-giftCertificate', !stillNeedsPayment);

                if ($('.gift-certificates-redeemResult-message').length === 0) {
                    $("#gift-certificates-redeemResult").addClass('d-none');
                    $('.submit-payment').addClass('genrate-payment-token');
                }

                if (stillNeedsPayment) {
                    $('.tab-pane.credit-card-content').show();
                    $('.credit-card-tab').show();
                    $('.google-pay-tab').show();
                    $('.applepay-tab').show();
                    showActiveTabContent();
                }
            }
        },
        error: function (xhr, status, error) {
            $giftMessage.find('.spinner').removeClass('active');
            $(".gift-certificates-error-message").text("Something went wrong, please try again later.");
        }
    });
});

$('.gift-certificates-btn').off('click').on('click', function (e) {
    e.preventDefault();
    $(".gift-certificates-error-message").empty();

    var url = $(this).data('gift-certificate-url');
    var giftCertificateCode = $('.gift-certificates-field').val();

    if (giftCertificateCode !== '' && giftCertificateCode !== 'undefined' && giftCertificateCode !== null) {
        $('.gift-certificates-block').spinner().start();
        $.ajax({
            url: url,
            type: 'post',
            dataType: 'json',
            data: {
                giftCertificateCode: giftCertificateCode
            },
            success: function (data) {
                $('.gift-certificates-block').spinner().stop();
                if (!data.success) {
                    $(".gift-certificates-field").addClass("border-danger");
                    $(".gift-certificates-error-message").text(data.message);
                } else {
                    $("#gift-certificates-redeemResult").removeClass('d-none');
                    $(".gift-certificates-field").removeClass("border-danger");
                    $(".gift-certificates-message").addClass('d-none');

                    if (data.orderRemainingAmount === 0) {
                        $('.submit-payment').removeClass('genrate-payment-token');
                        $('.submit-payment').attr('data-giftCertificate', true);
                        $('.tab-pane.credit-card-content').hide();
                        $('.google-pay-tab').hide();
                        $('.credit-card-tab').hide();
                        $('.applepay-tab').hide();
                    } else {
                        $('.tab-pane.credit-card-content').show();
                        $('.credit-card-tab').show();
                        $('.google-pay-tab').show();
                        $('.applepay-tab').show();
                        showActiveTabContent();
                    }
                    var messageDiv = $(
                        '<div class="gift-certificates-redeemResult-message" data-payment-token="' + data.token
                        + '" data-remove-gift-certificate-url="' + data.removeGiftCertificateUrl
                        + '" style="background:#fff; min-height:30px; max-height:40px; display:flex; align-items:center; justify-content:center; position:relative; padding-right:32px; border-radius:6px; box-shadow:0 2px 8px rgba(0,0,0,0.08); font-size:13px; font-weight:500">'
                        + '<span style="flex:1; text-align:center;">' + data.message + '</span>'
                        + '<span class="gift-certificates-redeemResult-close" style="position:absolute;right:8px;top:50%;transform:translateY(-50%);cursor:pointer;font-size:18px;line-height:1;">&times;</span>'
                        + '</div>'
                    );
                    $("#gift-certificates-redeemResult").append(messageDiv);
                }
            },
            error: function (data) {
                $(".gift-certificates-field").addClass("border-danger");
                $('.gift-certificates-block').spinner().stop();

                var errorMessage = 'Something went wrong. Please try again later.';

                var response = JSON.parse(data.responseText);
                if (response.message) {
                    errorMessage = response.message;
                }

                $(".gift-certificates-error-message").text(errorMessage).removeClass('d-none');
            }
        });
    } else {
        $(".gift-certificates-redeemResult-message").empty();
        $(".gift-certificates-field").addClass("border-danger");
        $(".gift-certificates-error-message").text('Please enter a valid Gift Card number.');
        $('.gift-certificates-block').spinner().stop();
    }
});

/**
 * Renders a gift certificate message into the designated DOM element.
 * @param {string} message - The message to display, typically related to gift certificate balance or status.
 * @returns {void}
 */
function renderGiftMessage(message) {
    $('#gift-certificates-balanceResult').html(`
        <div class="gift-certificates-message">
            <span class="gift-certificates-message-text">${message}</span>
        </div>
    `);
}

$('.gift-balance-inquiry').on('click', function (e) {
    e.preventDefault();
    $(".gift-certificates-error-message").empty();

    var $btn = $(this);
    var url = $btn.data('balance-inquiry');
    var giftCertificateCode = $('.gift-certificates-field').val();

    if (!giftCertificateCode) {
        renderGiftMessage('Please enter a gift card number.', true);
        return;
    }
    $('.gift-certificates-block').spinner().start();
    $.ajax({
        url: url,
        type: 'POST',
        dataType: 'json',
        data: { giftCertificateCode: giftCertificateCode },
        success: function (response) {
            $('.gift-certificates-block').spinner().stop();
            if (response.success) {
                $(".gift-certificates-balanceResult-message-text").empty();
                renderGiftMessage('You have <strong>$' + response.balance + '</strong> available on your gift card ' + response.cardNumber, false);
            } else {
                $(".gift-certificates-balanceResult-message-text").empty();
                renderGiftMessage(response.message || 'Gift Card not found. Please check the code and try again.', true);
            }
        },
        error: function () {
            renderGiftMessage('Something went wrong. Try again later.', true);
            $('.gift-certificates-block').spinner().stop();
        }
    });
});
