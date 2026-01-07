'use strict';

var Cleave = require('cleave.js').default;
var cleave = require('base/components/cleave');

cleave.handleCreditCardNumber = function (cardFieldSelector, cardTypeSelector) {
    var cleaveInstance = new Cleave(cardFieldSelector, {
        creditCard: true,
        delimiter: '', // removed delimiter because Cayan checkout doesn't recognize that
        onCreditCardTypeChanged: function (type) {
            var creditCardTypes = {
                visa: 'Visa',
                mastercard: 'Master Card',
                amex: 'Amex',
                discover: 'Discover',
                diners: 'Diners Club',
                jcb: 'jcb',
                uatp: 'uatp',
                unknown: 'Unknown'
            };

            var cardType = creditCardTypes[Object.keys(creditCardTypes).indexOf(type) > -1
                ? type
                : 'unknown'];
            $(cardTypeSelector).val(cardType);
            $('.card-number-wrapper').attr('data-type', type);
            if (type === 'visa' || type === 'mastercard' || type === 'discover' || type === 'diners' || type === 'jcb') {
                $('#securityCode').attr('maxlength', 3);
            } else {
                $('#securityCode').attr('maxlength', 4);
            }
        }
    });

    $(cardFieldSelector).data('cleave', cleaveInstance);
};

module.exports = cleave;
