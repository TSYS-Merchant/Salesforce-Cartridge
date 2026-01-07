'use strict';

var base = require('base/product/detail');

base.updateAttribute = function () {
    $('body').on('product:afterAttributeSelect', function (e, response) {
        if ($('.product-detail>.bundle-items').length) {
            response.container.data('pid', response.data.product.id);
            response.container.find('.product-id').text(response.data.product.id);
        } else if ($('.product-set-detail').eq(0)) {
            response.container.data('pid', response.data.product.id);
            response.container.find('.product-id').text(response.data.product.id);
        } else {
            $('.product-id').text(response.data.product.id);
            $('.product-detail:not(".bundle-item")').data('pid', response.data.product.id);
        }
        // Custom Start Global Pay: Google Pay and Apple Pay Implementation
        if (window.Resources.GLOBAL_PAY_ENABLED && window.Resources.GOOGLE_PAY_ENABLED) {
            $('.google-pay-container').data('pid', response.data.product.id);
        }
        var applePayButton = $('.apple-pay-pdp');
        if (window.Resources.GLOBAL_PAY_ENABLED && window.Resources.APPLE_PAY_ENABLED && applePayButton.length > 0) {
            applePayButton.attr('sku', response.data.product.id);
        }
        // Custom End Global Pay: Google Pay and Apple Pay Implementation
    });
};

module.exports = base;
