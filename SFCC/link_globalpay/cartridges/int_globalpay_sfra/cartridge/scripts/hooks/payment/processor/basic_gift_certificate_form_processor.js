'use strict';

/**
 * Verifies the required information for billing form is provided.
 * @param {Object} req - The request object
 * @param {Object} paymentForm - the payment form
 * @param {Object} viewFormData - object contains billing form data
 * @param {string} giftCertificateToken - Gift Certificate Token
 * @returns {Object} an object that has error information or payment information
 */
function processForm(req, paymentForm, viewFormData, giftCertificateToken) {
    var viewData = viewFormData;
    viewData.paymentMethod = {
        value: paymentForm.paymentMethod.value,
        htmlName: paymentForm.paymentMethod.value
    };

    viewData.paymentInformation = {
        giftCertCode: {
            value: giftCertificateToken,
            htmlName: ''
        }
    };

    return {
        error: false,
        viewData: viewData
    };
}

exports.processForm = processForm;
