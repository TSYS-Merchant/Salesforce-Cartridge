'use strict';

/**
 * Define the version of the Google Pay API referenced when creating your
 * configuration
 *
 * @see {@link https://developers.google.com/pay/api/web/reference/request-objects#PaymentDataRequest|apiVersion in PaymentDataRequest}
 */
const baseRequest = {
    apiVersion: 2,
    apiVersionMinor: 0
};

var isGlobalMiniCart = false;

/**
 * Card networks supported by your site and your gateway
 *
 * @see {@link https://developers.google.com/pay/api/web/reference/request-objects#CardParameters|CardParameters}
 * @todo confirm card networks supported by your site and gateway
 */
const allowedCardNetworks = ["AMEX", "DISCOVER", "INTERAC", "JCB", "MASTERCARD", "VISA"];

/**
 * Card authentication methods supported by your site and your gateway
 *
 * @see {@link https://developers.google.com/pay/api/web/reference/request-objects#CardParameters|CardParameters}
 * @todo confirm your processor supports Android device tokens for your
 * supported card networks
 */
const allowedCardAuthMethods = ["PAN_ONLY", "CRYPTOGRAM_3DS"];

/**
 * Detects whether the current browser is Internet Explorer.
 *
 * @returns {boolean} True if the browser is IE (10 or 11), false otherwise.
 */
function isIE() {
    var ua = navigator.userAgent;
    var isIe = ua.indexOf("MSIE ") > -1 || ua.indexOf("Trident/") > -1;
    return isIe;
}

/**
 * Identify your gateway and your site's gateway merchant identifier
 *
 * The Google Pay API response will return an encrypted payment method capable
 * of being charged by a supported gateway after payer authorization
 *
 * @todo check with your gateway on the parameters to pass
 * @see {@link https://developers.google.com/pay/api/web/reference/request-objects#gateway|PaymentMethodTokenizationSpecification}
 */
const tokenizationSpecification = {
    type: 'PAYMENT_GATEWAY',
    parameters: {
        gateway: window.Resources.CAYAN,
        gatewayMerchantId: window.Resources.CAYAN_CHECKOUT_WEB_API_KEY
    }
};

/**
 * Provides Google Pay API with a payment amount, currency, and amount status.
 *
 * Constructs the `transactionInfo` object required by the Google Pay API,
 * optionally including shipping details and selected shipping method.
 *
 * @param {boolean} includeShippingDetails - Whether to include shipping cost in the transaction.
 * @param {Object} selectedShippingMethod - The selected shipping method object containing cost and label.
 * @param {Object} shippingAddress - The shipping address object, if available.
 * @see {@link https://developers.google.com/pay/api/web/reference/request-objects#TransactionInfo|TransactionInfo object reference}
 * @returns {Object} Transaction info object suitable for use as the `transactionInfo` property of `PaymentDataRequest`.
 */
function getGoogleTransactionInfo(includeShippingDetails, selectedShippingMethod, shippingAddress) {
    return new Promise(function (resolve, reject) { // eslint-disable-line
        var $selector = isGlobalMiniCart ? $('#google-pay-container-mini-cart') : $('.google-pay-container');
        var $pdpQuantityValue = null;
        var $bundleQuantity = $('.bundle-footer .quantity-select').val();

        if (window.Resources.IS_PDP_QUANTITY_SELECTOR && $('.quantity-selector').length && $('.quantity-selector').closest('quantity')) {
            $pdpQuantityValue = $('.quantity-selector > .quantity').val();

            if ($pdpQuantityValue === "") {
                $pdpQuantityValue = null;
            }
        } else if ($bundleQuantity) {
            $pdpQuantityValue = $bundleQuantity;
        }

        var googlePayData = {
            googlePayEntryPoint: $selector.data('entry-point'),
            pid: $selector.data('pid') ? $selector.data('pid') : false,
            selectedShippingMethod: selectedShippingMethod,
            includeShippingDetails: includeShippingDetails,
            shippingAddress: shippingAddress ? JSON.stringify(shippingAddress) : shippingAddress
        };

        $.ajax({
            url: $selector.data('url'),
            method: 'POST',
            data: googlePayData,
            success: function (data) {
                resolve(data);
            },
            error: function (err) {
                reject(err);
            }
        });
    });
}

/**
 * Describe your site's support for the CARD payment method and its required
 * fields
 *
 * @see {@link https://developers.google.com/pay/api/web/reference/request-objects#CardParameters|CardParameters}
 */
const baseCardPaymentMethod = {
    type: 'CARD',
    parameters: {
        allowedAuthMethods: allowedCardAuthMethods,
        allowedCardNetworks: allowedCardNetworks
    }
};

/**
 * Describe your site's support for the CARD payment method including optional
 * fields
 *
 * @see {@link https://developers.google.com/pay/api/web/reference/request-objects#CardParameters|CardParameters}
 */
const cardPaymentMethod = Object.assign(
    {},
    baseCardPaymentMethod,
    {
        tokenizationSpecification: tokenizationSpecification
    }
);

/**
 * An initialized google.payments.api.PaymentsClient object or null if not yet set
 *
 * @see {@link getGooglePaymentsClient}
 */
let paymentsClient = null;

/**
 * Configure your site's support for payment methods supported by the Google Pay
 * API.
 *
 * Each member of allowedPaymentMethods should contain only the required fields,
 * allowing reuse of this base request when determining a viewer's ability
 * to pay and later requesting a supported payment method
 *
 * @returns {Object} Google Pay API version, payment methods supported by the site
 */
function getGoogleIsReadyToPayRequest() {
    return Object.assign(
        {},
        baseRequest,
        {
            allowedPaymentMethods: [baseCardPaymentMethod]
        }
    );
}

/**
 * Provide Google Pay API with shipping address parameters when using dynamic buy flow.
 *
 * @see {@link https://developers.google.com/pay/api/web/reference/request-objects#ShippingAddressParameters|ShippingAddressParameters}
 * @returns {Object} shipping address details, suitable for use as shippingAddressParameters property of PaymentDataRequest
 */
function getGoogleShippingAddressParameters() {
    return {
        allowedCountryCodes: window.Resources.GOOGLE_PAY_ALLOWED_COUNTRY_CODES,
        phoneNumberRequired: true
    };
}

/**
 * Configure support for the Google Pay API
 *
 * @see {@link https://developers.google.com/pay/api/web/reference/request-objects#PaymentDataRequest|PaymentDataRequest}
 * @returns {Object} PaymentDataRequest fields
 */
function getGooglePaymentDataRequest() {
    return new Promise(function (resolve, reject) {  // eslint-disable-line
        const paymentDataRequest = Object.assign({}, baseRequest);
        paymentDataRequest.allowedPaymentMethods = [cardPaymentMethod];
        getGoogleTransactionInfo(false, null, null)
            .then(function (transactionData) {
                paymentDataRequest.transactionInfo = transactionData.transactionInfo;
                paymentDataRequest.merchantInfo = {
                    merchantName: window.Resources.GOOGLE_PAY_MERCHANT_NAME
                };
                paymentDataRequest.callbackIntents = ["PAYMENT_AUTHORIZATION"];
                if (window.isGooglePayExpress) {
                    paymentDataRequest.callbackIntents = ["SHIPPING_ADDRESS", "SHIPPING_OPTION", "PAYMENT_AUTHORIZATION"];
                    paymentDataRequest.shippingAddressRequired = true;
                    paymentDataRequest.shippingAddressParameters = getGoogleShippingAddressParameters();
                    paymentDataRequest.shippingOptionRequired = true;
                }

                paymentDataRequest.emailRequired = true;

                if (window.googlePayEnvironment === 'PRODUCTION') {
                    paymentDataRequest.merchantInfo.merchantId = window.Resources.GOOGLE_PAY_MERCHANT_ACCOUNT;
                }
                resolve(paymentDataRequest);
            })
            .catch(function (err) {
                reject(err);
            });
    });
}

/**
 * Handles dynamic buy flow shipping address and shipping options callback intents.
 * This function is triggered when the user selects a shipping address or shipping option
 * in the Google Pay payment sheet. It returns an updated `PaymentDataRequestUpdate` object
 * to reflect changes in shipping costs or availability.
 * @param {Object} intermediatePaymentData - Response from Google Pay API when a shipping address or option is selected.
 * @see {@link https://developers.google.com/pay/api/web/reference/response-objects#IntermediatePaymentData|IntermediatePaymentData object reference}
 * @see {@link https://developers.google.com/pay/api/web/reference/response-objects#PaymentDataRequestUpdate|PaymentDataRequestUpdate object reference}
 * @returns {Promise<Object>} Promise resolving to a `PaymentDataRequestUpdate` object to update the payment sheet.
 */
function onPaymentDataChanged(intermediatePaymentData) {
    return new Promise(function (resolve, reject) { // eslint-disable-line
        let shippingAddress = intermediatePaymentData.shippingAddress;
        let shippingOptionData = intermediatePaymentData.shippingOptionData;
        let paymentDataRequestUpdate = {};

        if (intermediatePaymentData.callbackTrigger === "INITIALIZE" || intermediatePaymentData.callbackTrigger === "SHIPPING_ADDRESS") {
            getGoogleTransactionInfo(true, null, shippingAddress)
                .then(function (transactionData) {
                    paymentDataRequestUpdate.newShippingOptionParameters = transactionData.transactionInfo.newShippingOptionParameters;
                    delete transactionData.transactionInfo.newShippingOptionParameters;
                    paymentDataRequestUpdate.newTransactionInfo = transactionData.transactionInfo;
                    resolve(paymentDataRequestUpdate);
                })
                .catch(function (err) {
                    reject(err);
                });
        } else if (intermediatePaymentData.callbackTrigger === "SHIPPING_OPTION") {
            getGoogleTransactionInfo(true, shippingOptionData.id, shippingAddress)
                .then(function (transactionData) {
                    delete transactionData.transactionInfo.newShippingOptionParameters;
                    paymentDataRequestUpdate.newTransactionInfo = transactionData.transactionInfo;
                    resolve(paymentDataRequestUpdate);
                })
                .catch(function (err) {
                    reject(err);
                });
        }
    });
}

/**
 * Processes payment data returned by the Google Pay API.
 *
 * Sends the payment data to the server for processing and resolves or rejects
 * based on the server response.
 *
 * @param {Object} paymentData - Response from Google Pay API after user approves payment.
 * @see {@link https://developers.google.com/pay/api/web/reference/response-objects#PaymentData|PaymentData object reference}
 * @returns {Promise<Object>} A promise that resolves with the server response if successful,
 * or rejects with an error object if the payment fails.
 */
function processPayment(paymentData) {
    return new Promise(function (resolve, reject) { // eslint-disable-line
        var $selector = isGlobalMiniCart ? $('#google-pay-container-mini-cart') : $('.google-pay-container');
        setTimeout(function () {
            $.ajax({
                url: $selector.data('process-payments-url'),
                method: 'POST',
                data: {
                    paymentData: JSON.stringify(paymentData),
                    isGooglePayExpress: window.isGooglePayExpress
                },
                success: function (data) {
                    if (!data.error) {
                        resolve(data);
                    } else {
                        reject(data);
                    }
                },
                error: function (err) {
                    reject(err);
                }
            });
        }, 3000);
    });
}

/**
 * Callback triggered when a payment is successfully authorized.
 * Processes the payment data and updates the order or UI accordingly.
 *
 * @param {Object} paymentData - The data returned from the payment authorization process.
 * @returns {void}
 */
function onPaymentAuthorized(paymentData) {
    return new Promise(function (resolve) { // eslint-disable-line
        processPayment(paymentData)
            .then(function (data) {
                if (data.error || data.errorMessage) {
                    resolve({
                        transactionState: 'ERROR',
                        error: {
                            intent: 'PAYMENT_AUTHORIZATION',
                            message: data.error.errorText || data.errorMessage || 'Payment was declined.',
                            reason: 'PAYMENT_DATA_INVALID'
                        }
                    });
                } else {
                    resolve({ transactionState: 'SUCCESS' });

                    setTimeout(() => {
                        if (data.redirectUrl) {
                            window.location.href = data.redirectUrl;
                        } else if (data.continueUrl) {
                            var redirect = $('<form>')
                                .appendTo(document.body)
                                .attr({
                                    method: 'POST',
                                    action: data.continueUrl
                                });

                            $('<input>')
                                .appendTo(redirect)
                                .attr({ name: 'orderID', value: data.orderID });

                            $('<input>')
                                .appendTo(redirect)
                                .attr({ name: 'orderToken', value: data.orderToken });

                            redirect.submit();
                        }
                    }, 300);
                }
            })
            .catch(function (error) {
                resolve({
                    transactionState: 'ERROR',
                    error: {
                        intent: 'PAYMENT_AUTHORIZATION',
                        message: error.errorMessage || 'Technical error. Please try again.',
                        reason: 'PAYMENT_DATA_INVALID'
                    }
                });
            });
    });
}

/**
 * Return an active PaymentsClient or initialize
 *
 * @see {@link https://developers.google.com/pay/api/web/reference/client#PaymentsClient|PaymentsClient constructor}
 * @returns {google.payments.api.PaymentsClient} Google Pay API client
 */
function getGooglePaymentsClient() {
    if (paymentsClient === null) {
        var paymentDataCallbacks = {};
        paymentDataCallbacks.onPaymentAuthorized = onPaymentAuthorized;
        if (window.isGooglePayExpress) {
            paymentDataCallbacks.onPaymentDataChanged = onPaymentDataChanged;
        }
        paymentsClient = new google.payments.api.PaymentsClient({ // eslint-disable-line
            environment: window.googlePayEnvironment,
            paymentDataCallbacks: paymentDataCallbacks
        });
    }
    return paymentsClient;
}

/**
 * Show Google Pay payment sheet when Google Pay payment button is clicked
 */
function onGooglePaymentButtonClicked() {
    getGooglePaymentDataRequest()
        .then(function (paymentDataRequest) {
            paymentsClient = getGooglePaymentsClient();
            paymentsClient.loadPaymentData(paymentDataRequest);
        }).catch(function () {
        });
}

/**
 * Add a Google Pay purchase button alongside an existing checkout button
 * @param {boolean} [isMiniCartContext=false] - Indicates whether the button is being added in the mini cart conte
 * @see {@link https://developers.google.com/pay/api/web/reference/request-objects#ButtonOptions|Button options}
 * @see {@link https://developers.google.com/pay/api/web/guides/brand-guidelines|Google Pay brand guidelines}
 */
function addGooglePayButton(isMiniCartContext = false) {
    paymentsClient = getGooglePaymentsClient();
    if (!paymentsClient) return;

    const buttonConfigs = {
        buttonColor: window.googlePayButtonColor,
        buttonType: window.googlePayButtonType,
        onClick: onGooglePaymentButtonClicked
    };

    if (window.isEnabledGooglePayCustomSize) {
        buttonConfigs.buttonSizeMode = 'fill';
    }

    document.querySelectorAll('.google-pay-container').forEach(container => {
        container.innerHTML = '';
        container.appendChild(paymentsClient.createButton(buttonConfigs));
    });

    if (isMiniCartContext) {
        const miniCartContainer = document.getElementById('google-pay-container-mini-cart');
        if (miniCartContainer) {
            miniCartContainer.innerHTML = '';
            miniCartContainer.appendChild(paymentsClient.createButton(buttonConfigs));
        }
    }
}

/**
 * Initialize Google PaymentsClient after Google-hosted JavaScript has loaded
 * @param {boolean} [isMiniCart] - Indicates whether the button is being added in the mini cart conte
 * Display a Google Pay payment button after confirmation of the viewer's
 * ability to pay.
 */
function onGooglePayLoaded(isMiniCart) {
    if (isMiniCart) {
        isGlobalMiniCart = true;
    }

    if (window.dw && window.dw.applepay && window.ApplePaySession && window.ApplePaySession.canMakePayments()) {
        $('.googlepay-btn').remove();
        $('.google-pay-container').remove();
        $('#google-pay-container-mini-cart').remove();
        $('.google-pay-options').remove();
        $('.google-pay-column').remove();
        return;
    }

    if (isIE() || window.ApplePaySession) {
        $('.googlepay-btn').remove();
        $('.google-pay-container').remove();
        $('#google-pay-container-mini-cart').remove();
        $('.google-pay-options').remove();
        return;
    }

    if (window.googlePayButtonAvailable) {
        paymentsClient = getGooglePaymentsClient();
        paymentsClient.isReadyToPay(getGoogleIsReadyToPayRequest())
            .then(function (response) {
                if (response.result) {
                    addGooglePayButton(false);

                    if (document.getElementById('google-pay-container-mini-cart')) {
                        addGooglePayButton(true);
                    }
                }
            })
            .catch();
    } else {
        setTimeout(() => {
            onGooglePayLoaded();
        }, 1000);
    }
}
const targetNode = document.querySelector('.minicart');

// ApplePaySession is a global provided by Safari when Apple Pay is available.
// We check its existence to avoid adding Google Pay when Apple Pay is supported.
if (targetNode && !window.ApplePaySession) {
    const observer = new MutationObserver(() => {
        const container = document.getElementById('google-pay-container-mini-cart');
        if (container && container.children.length === 0) {
            addGooglePayButton(true);
        }
    });

    observer.observe(targetNode, { childList: true, subtree: true });
}

$(document).ready(function name(params) {
    if (window.Resources.GOOGLE_PAY_ENABLED && window.Resources.GOOGLE_PAY_ENABLED) {
        var script = document.createElement('script');
        script.async = true;
        script.onload = function () {
            onGooglePayLoaded();
        };
        script.src = 'https://pay.google.com/gp/p/js/pay.js';

        document.head.appendChild(script);
        window.loadGooglePayButtons = onGooglePayLoaded;
    }
});
