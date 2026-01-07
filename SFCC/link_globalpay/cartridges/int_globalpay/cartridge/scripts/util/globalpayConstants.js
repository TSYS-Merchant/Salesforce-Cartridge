'use strict';

exports.GLOBAL_PAY_CAYAN_CHECKOUT_SCRIPT = 'https://ecommerce.merchantware.net/v1/CayanCheckoutPlus.js';

exports.SERVICE_ID = {
    GLOBAL_PAY_AUTH: 'int.globalpay.soap.auth',
    GLOBAL_PAY_CAPTURE: 'int.globalpay.soap.capture',
    GLOBAL_PAY_VOID: 'int.globalpay.soap.void',
    GLOBAL_PAY_REFUND: 'int.globalpay.soap.refund',
    GLOBAL_PAY_GIFT_CARD_SALE: 'int.globalpay.soap.giftcard.sale',
    GLOBAL_PAY_ACTIVATE_CARD: 'int.globalpay.soap.activateCard',
    GLOBAL_PAY_BALANCE_INQURIY: 'int.globalpay.soap.balanceInquiry',
    GLOBAL_PAY_REFUND_GIFT_CERTIFICATE: 'int.globalpay.soap.voidgiftcertificates',
    GLOBAL_PAY_UNBOARD_CARD_SERVICE: 'int.globalpay.soap.unboard',
    GLOBAL_PAY_REPORTING: 'int.globalpay.soap.reporting'

};
exports.GIFT_CARD_SOAP_12 = 'GiftcardSoap12';
exports.CREDIT_CARD_SOAP_12 = 'CreditSoap12';

exports.GIFT_CERTIFICATE = 'GIFT_CERTIFICATE';

exports.CARD_ACCEPTOR_TERMINAL_ID = 32;
exports.GLOBALPAY_SOURCE_KEYED = 'KEYED';
exports.GLOBALPAY_CARD_PRESENCE = 'present';
exports.GLOBALPAY_REGISTER_NUMBER = 1;
exports.GLOBALPAY_SOURCE_VALUT = 'VAULT';
exports.GLOBALPAY_STORED_REASON = 'UNSCHEDULEDCIT';
exports.GLOBALPAY_STORED_CARD_IN_VAULT = true;
exports.GLOBALPAY_SOURCE_WALLET = 'WALLET';
exports.GLOBALPAY_SOURCE_PREVIOUS_TRANSACTION = 'PREVIOUSTRANSACTION';
exports.CREDIT_CARD_PAYMENT_METHOD = "CREDIT_CARD";
exports.TAX_INDICATOR = 'Provided';

// Google pay constants
exports.GOOGLE_PAY_PAYMENT_METHOD = "GOOGLE_PAY";
exports.GOOGLE_PAY_WALLET_ID = 'GooglePay';
exports.PAY_WITH_GOOGLE = "paywithgoogle";
exports.US_COUNTRY_CODE = 'US';
exports.GOOGLE_PAY_SHIPPING_ELLIPSIS = "...";

// Apple pay constants
exports.APPLE_PAY_PAYMENT_METHOD = "APPLE_PAY";
exports.APPLE_PAY_WALLET_ID = 'ApplePay';
exports.APPLE_PAY_PAYMENT_METHOD_ID = 'DW_APPLE_PAY';
exports.GIFT_CERTIFICATE_LABEL = 'Gift Certificate';
exports.DISCOUNT_PREFIX = '-';
