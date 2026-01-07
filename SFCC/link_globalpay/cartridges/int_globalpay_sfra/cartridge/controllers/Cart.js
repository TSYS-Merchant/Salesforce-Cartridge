'use strict';

/**
 * @namespace Cart
 */

var server = require('server');

var base = module.superModule;
server.extend(base);

/**
 * Cart-RemoveProductLineItem : The Cart-RemoveProductLineItem endpoint removes a product line item from the basket
 * @name Base/Cart-RemoveProductLineItem
 * @function
 * @memberof Cart
 * @param {querystringparameter} - pid - the product id
 * @param {querystringparameter} - uuid - the universally unique identifier of the product object
 * @param {category} - sensitive
 * @param {returns} - json
 * @param {serverfunction} - get
 */
server.append('RemoveProductLineItem', function (req, res, next) {
    var Transaction = require('dw/system/Transaction');
    var BasketMgr = require('dw/order/BasketMgr');
    var PaymentInstrument = require('dw/order/PaymentInstrument');
    var globalPayLogger = require('dw/system/Logger').getLogger('GlobalPay', 'globalpay');
    var currentBasket = BasketMgr.getCurrentBasket();
    var collections = require('*/cartridge/scripts/util/collections');

    try {
        Transaction.wrap(function () {
            var paymentInstruments = currentBasket.getPaymentInstruments(
                PaymentInstrument.METHOD_GIFT_CERTIFICATE
            );

            collections.forEach(paymentInstruments, function (item) {
                currentBasket.removePaymentInstrument(item);
            });

            req.session.privacyCache.set('redeemedGiftCertificate', null);
            delete session.privacy.redeemedGiftCertificate;
            delete session.privacy.giftCertificateToken;
            delete session.privacy.selectedPaymentInstrumentsUUID;
        });
    } catch (e) {
        res.json({
            success: false,
            message: 'An error occurred while removing the gift certificate instrument.'
        });
        globalPayLogger.error('Error removing gift certificate payment instrument: {0}', e.message);
    }

    return next();
});

module.exports = server.exports();
