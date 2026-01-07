'use strict';

/**
 * Resource helper
 *
 */

var globalpayHelper = require('*/cartridge/scripts/helpers/globalpayHelper');

/**
 * Get the client-side resources of a given page
 * @param {string} pageContext : The page context which need to be render
 * @returns {Object} resources : An objects key key-value pairs holding the resources
 */
function getResources(pageContext) {
    var Resource = require('dw/web/Resource');
    var Site = require('dw/system/Site');

    var resources = {
        CHECKOUT_CARD_NUMBER_VALIDATION: Resource.msg('error.invalid.card.number', 'creditCard', null),
        CHECKOUT_CARD_NUMBER_REQUIRED: Resource.msg('error.required.card.number', 'creditCard', null),

        CHECKOUT_CARD_EXPIRY_MONTH_VALIDATION: Resource.msg('error.expired.credit.month', 'creditCard', null),
        CHECKOUT_CARD_EXPIRY_MONTH_REQUIRED: Resource.msg('error.required.credit.month', 'creditCard', null),

        CHECKOUT_CARD_EXPIRY_YEAR_VALIDATION: Resource.msg('error.expired.credit.year', 'creditCard', null),
        CHECKOUT_CARD_EXPIRY_YEAR_REQUIRED: Resource.msg('error.required.credit.year', 'creditCard', null),

        CHECKOUT_CARD_HOLDER_NAME_REQUIRED: Resource.msg('error.required.card.holderName', 'creditCard', null),
        CHECKOUT_CARD_SECUIRTY_CODE_VALIDATION: Resource.msg('error.invalid.security.code', 'creditCard', null),
        CHECKOUT_CARD_SECUIRTY_CODE_REQUIRED: Resource.msg('error.required.security.code', 'creditCard', null),
        CAYAN_CHECKOUT_WEB_API_KEY: globalpayHelper.getGlobalPayWebApiKey(),
        GLOBAL_PAY_ENABLED: globalpayHelper.isGlobalPayEnable(),

        GOOGLE_PAY_ENABLED: Site.current.preferences.custom.gpEnabledGooglePay,
        GOOGLE_PAY_MERCHANT_ACCOUNT: Site.current.preferences.custom.googlePayMerchantID,
        GOOGLE_PAY_MERCHANT_NAME: Site.current.preferences.custom.gloabalPayMerchantName || '',
        GOOGLE_PAY_MERCHANT_ID: Site.current.preferences.custom.globalPayMerchantKey || '',
        CAYAN: 'cayan',

        APPLE_PAY_ENABLED: Site.current.preferences.custom.gpEnabledApplePay
    };
    return resources;
}

module.exports = {
    getResources: getResources
};
