'use strict';

/**
 * Render the Global Pay Cayan Checkout Script
 * @returns {string} The rendered template that shows the Cayan Checkout Script
 */
module.exports.htmlHead = function () {
    var HashMap = require('dw/util/HashMap');
    var Template = require('dw/util/Template');
    var globalpayHelper = require('*/cartridge/scripts/helpers/globalpayHelper');
    var globalpayConstants = require('*/cartridge/scripts/util/globalpayConstants');

    var isGlobalPayEnable = globalpayHelper.isGlobalPayEnable();
    var globalPayCayanChekoutScript;

    if (isGlobalPayEnable) {
        globalPayCayanChekoutScript = globalpayConstants.GLOBAL_PAY_CAYAN_CHECKOUT_SCRIPT;
    } else {
        return '';
    }

    var model = new HashMap();
    model.put('cayanCheckoutScript', globalPayCayanChekoutScript);
    return new Template('/globalPayCayanCheckout').render(model).text;
};
