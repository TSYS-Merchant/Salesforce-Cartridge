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

function isIE() {
    var ua = navigator.userAgent;
    /* MSIE used to detect old browsers and Trident used to newer ones*/
    var is_ie = ua.indexOf("MSIE ") > -1 || ua.indexOf("Trident/") > -1;
    return is_ie;
}

function isApple() {
    var ua = navigator.userAgent;
    /* MSIE used to detect old browsers and Trident used to newer ones*/
    var is_apple = ua.indexOf("Safari/") > -1 && !ua.indexOf("chrome") > -1;
    return is_apple;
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
        gateway: Resources.CAYAN, // eslint-disable-line
        gatewayMerchantId: SitePreferences.CAYAN_CHECKOUT_WEB_API_KEY // eslint-disable-line
    }
};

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
 * @returns {object} Google Pay API version, payment methods supported by the site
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
 * Configure support for the Google Pay API
 *
 * @see {@link https://developers.google.com/pay/api/web/reference/request-objects#PaymentDataRequest|PaymentDataRequest}
 * @returns {object} PaymentDataRequest fields
 */
function getGooglePaymentDataRequest() {
    return new Promise(function (resolve, reject) {
        const paymentDataRequest = Object.assign({}, baseRequest);
        paymentDataRequest.allowedPaymentMethods = [cardPaymentMethod];
        getGoogleTransactionInfo(false, null, null)
            .then(function (transactionData) {
                paymentDataRequest.transactionInfo = transactionData.transactionInfo;
                paymentDataRequest.merchantInfo = {
                    merchantName: SitePreferences.GOOGLE_PAY_MERCHANT_NAME // eslint-disable-line
                };
                paymentDataRequest.callbackIntents = ["PAYMENT_AUTHORIZATION"];
                if (window.isGooglePayExpress) {
                    paymentDataRequest.callbackIntents = ["SHIPPING_ADDRESS", "SHIPPING_OPTION", "PAYMENT_AUTHORIZATION"];
                    paymentDataRequest.shippingAddressRequired = true;
                    paymentDataRequest.shippingAddressParameters = getGoogleShippingAddressParameters();
                    paymentDataRequest.shippingOptionRequired = true;
                }

                paymentDataRequest.emailRequired = true;


                if (window.googlePayEnvironment == 'PRODUCTION') {
                    paymentDataRequest.merchantInfo.merchantId = SitePreferences.GOOGLE_PAY_MERCHANT_ACCOUNT; // eslint-disable-line
                }
                resolve(paymentDataRequest);

            })
            .catch(function (err) {
                // show error in developer console for debugging
                reject(err);
            });
    });

}

/**
 * Provide Google Pay API with shipping address parameters when using dynamic buy flow.
 *
 * @see {@link https://developers.google.com/pay/api/web/reference/request-objects#ShippingAddressParameters|ShippingAddressParameters}
 * @returns {object} shipping address details, suitable for use as shippingAddressParameters property of PaymentDataRequest
 */
function getGoogleShippingAddressParameters() {
    return {
        allowedCountryCodes: window.Resources.GOOGLE_PAY_ALLOWED_COUNTRY_CODES,
        phoneNumberRequired: true
    };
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
        paymentsClient = new google.payments.api.PaymentsClient({
            environment: window.googlePayEnvironment,
            paymentDataCallbacks: paymentDataCallbacks
        });
    }
    return paymentsClient;
}

function onPaymentAuthorized(paymentData) {
    processPayment({
        paymentData: JSON.stringify(paymentData),
        isGooglePayExpress: window.isGooglePayExpress ? 'true' : 'false'
    });

    return Promise.resolve({
        transactionState: 'SUCCESS'
    });
}


/**
 * Handles dynamic buy flow shipping address and shipping options callback intents.
 *
 * @param {object} itermediatePaymentData response from Google Pay API a shipping address or shipping option is selected in the payment sheet.
 * @see {@link https://developers.google.com/pay/api/web/reference/response-objects#IntermediatePaymentData|IntermediatePaymentData object reference}
 *
 * @see {@link https://developers.google.com/pay/api/web/reference/response-objects#PaymentDataRequestUpdate|PaymentDataRequestUpdate}
 * @returns Promise<{object}> Promise of PaymentDataRequestUpdate object to update the payment sheet.
 */
function onPaymentDataChanged(intermediatePaymentData) {
    return new Promise(function (resolve, reject) {

        let shippingAddress = intermediatePaymentData.shippingAddress;
        let shippingOptionData = intermediatePaymentData.shippingOptionData;
        let paymentDataRequestUpdate = {};

        if (intermediatePaymentData.callbackTrigger == "INITIALIZE" || intermediatePaymentData.callbackTrigger == "SHIPPING_ADDRESS") {
            if (false) { // @Todo add check for un supported shipping areas
                paymentDataRequestUpdate.error = getGoogleUnserviceableAddressError();
            }
            else {
                getGoogleTransactionInfo(true, null, shippingAddress)
                    .then(function (transactionData) {
                        paymentDataRequestUpdate.newShippingOptionParameters = transactionData.transactionInfo.newShippingOptionParameters;
                        delete transactionData.transactionInfo.newShippingOptionParameters;
                        paymentDataRequestUpdate.newTransactionInfo = transactionData.transactionInfo;
                        resolve(paymentDataRequestUpdate);
                    })
                    .catch(function (err) {
                        // show error in developer console for debugging
                        console.error(err);
                        reject(err);
                    });

            }
        }
        else if (intermediatePaymentData.callbackTrigger == "SHIPPING_OPTION") {
            getGoogleTransactionInfo(true, shippingOptionData.id, shippingAddress)
                .then(function (transactionData) {
                    delete transactionData.transactionInfo.newShippingOptionParameters;
                    paymentDataRequestUpdate.newTransactionInfo = transactionData.transactionInfo;
                    resolve(paymentDataRequestUpdate);

                })
                .catch(function (err) {
                    console.error(err);
                    reject(err);
                })

        }

    });
}


/**
 * Provide Google Pay API with shipping options and a default selected shipping option.
 *
 * @see {@link https://developers.google.com/pay/api/web/reference/request-objects#ShippingOptionParameters|ShippingOptionParameters}
 * @returns {object} shipping option parameters, suitable for use as shippingOptionParameters property of PaymentDataRequest
 */
function getGoogleDefaultShippingOptions() {
    return new Promise(function (resolve, reject) {
        var $selector = isGlobalMiniCart ? $('#google-pay-container-mini-cart') : $('.google-pay-container');
        $.ajax({
            url: $selector.data('default-shipping-methods-url'),
            method: 'POST',
            success: function (data) {
                if (data.shippingMethods) {
                    resolve(data.shippingMethods) // Resolve promise and go to then()
                } else {
                    reject(data);
                }

            },
            error: function (err) {
                reject(err) // Reject the promise and go to catch()
            }
        });
    });
}


/**
 * Initialize Google PaymentsClient after Google-hosted JavaScript has loaded
 *
 * Display a Google Pay payment button after confirmation of the viewer's
 * ability to pay.
 */
function onGooglePayLoaded(isMiniCart) {
    if (isMiniCart) {
        isGlobalMiniCart = true;
    }

    if (window.dw &&
        window.dw.applepay &&
        window.ApplePaySession &&
        window.ApplePaySession.canMakePayments()) {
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
        const paymentsClient = getGooglePaymentsClient();
        paymentsClient.isReadyToPay(getGoogleIsReadyToPayRequest())
            .then(function (response) {
                if (response.result) {
                    addGooglePayButton(false);

                    if (document.getElementById('google-pay-container-mini-cart')) {
                        addGooglePayButton(true);
                    }
                }
            })
            .catch(console.error);
    } else {
        setTimeout(() => {
            onGooglePayLoaded();
        }, 1000);
    }
}
const targetNode = document.querySelector('.minicart');

if (targetNode) {
    const observer = new MutationObserver(() => {
        const container = document.getElementById('google-pay-container-mini-cart');
        if (container && container.children.length === 0) {
            addGooglePayButton(true);
        }
    });

    observer.observe(targetNode, { childList: true, subtree: true });
}


/**
 * Add a Google Pay purchase button alongside an existing checkout button
 *
 * @see {@link https://developers.google.com/pay/api/web/reference/request-objects#ButtonOptions|Button options}
 * @see {@link https://developers.google.com/pay/api/web/guides/brand-guidelines|Google Pay brand guidelines}
 */
function addGooglePayButton(isMiniCartContext = false) {
    const paymentsClient = getGooglePaymentsClient();
    if (!paymentsClient) return;

    const buttonConfigs = {
        buttonColor: window.googlePayButtonColor,
        buttonType: window.googlePayButtonType,
        onClick: onGooglePaymentButtonClicked
    };

    if (window.isEnabledGooglePayCustomSize) {
        buttonConfigs.buttonSizeMode = 'fill';
    }

    // Always handle main containers (PDP/PLP/Cart)
    document.querySelectorAll('.google-pay-container').forEach(container => {
        // Clear existing and add new button
        container.innerHTML = '';
        container.appendChild(paymentsClient.createButton(buttonConfigs));
    });

    // Special handling for mini-cart (only when explicitly requested)
    if (isMiniCartContext) {
        const miniCartContainer = document.getElementById('google-pay-container-mini-cart');
        if (miniCartContainer) {
            miniCartContainer.innerHTML = '';
            miniCartContainer.appendChild(paymentsClient.createButton(buttonConfigs));
        }
    }
}
window.addGooglePayButton = addGooglePayButton;

function createGooglePayForm(data) {
    var form = document.createElement('form');
    form.method = 'POST';
    form.id = 'googlePayForm'; // assign form ID
    form.style.display = 'none';
    // Add each field to the form as a hidden input
    for (var key in data) {
        if (data.hasOwnProperty(key)) {
            var input = document.createElement('input');
            input.type = 'hidden';
            input.name = key;
            input.value = data[key];
            form.appendChild(input);
        }
    }

    // Append form to body and submit
    document.body.appendChild(form);
}
/**
 * Provide Google Pay API with a payment amount, currency, and amount status
 *
 * @see {@link https://developers.google.com/pay/api/web/reference/request-objects#TransactionInfo|TransactionInfo}
 * @returns {object} transaction info, suitable for use as transactionInfo property of PaymentDataRequest
 */
function getGoogleTransactionInfo(includeShippingDetails, selectedShippingMethod, shippingAddress) {
    return new Promise(function (resolve, reject) {
        var $selector = isGlobalMiniCart ? $('#google-pay-container-mini-cart') : $('.google-pay-container');
        var $pdpQuantityValue = null;
        var $bundleQuantity = $('.bundle-footer .quantity-select').val();

        if (window.Resources.IS_PDP_QUANTITY_SELECTOR && $('.quantity-selector').length && $('.quantity-selector').closest('quantity')) {
            $pdpQuantityValue = $('.quantity-selector > .quantity').val();
            $pdpQuantityValue = $pdpQuantityValue;

            if ($pdpQuantityValue == "") {
                $pdpQuantityValue = null;
            }
        } else if ($bundleQuantity) {
            $pdpQuantityValue = $bundleQuantity;
        }

        var data = {
            googlePayEntryPoint: $selector.data('entry-point'),
            pid: $selector.data('pid') ? $selector.data('pid') : false,
            Quantity: 1,
            selectedShippingMethod: selectedShippingMethod,
            includeShippingDetails: includeShippingDetails,
            shippingAddress: shippingAddress ? JSON.stringify(shippingAddress) : shippingAddress
        };
        createGooglePayForm(data);
        let $form = $('#googlePayForm');
        $.ajax({
            url: $selector.data('url'),
            type: 'POST',
            dataType: 'JSON',
            data: $form.serialize(),
            success: function (res) {
                $form.remove();
                resolve(res);
            },
            error: function (err) {
                reject(err);
            }
        });

    });
}

/**
 * Prefetch payment data to improve performance // Not used might need in future
 *
 * @see {@link https://developers.google.com/pay/api/web/reference/client#prefetchPaymentData|prefetchPaymentData()}
 */
function prefetchGooglePaymentData() {
    const paymentDataRequest = getGooglePaymentDataRequest();
    // transactionInfo must be set but does not affect cache
    paymentDataRequest.transactionInfo = {
        totalPriceStatus: 'NOT_CURRENTLY_KNOWN',
        currencyCode: 'USD'
    };
    const paymentsClient = getGooglePaymentsClient();
    paymentsClient.prefetchPaymentData(paymentDataRequest);
}

/**
 * Show Google Pay payment sheet when Google Pay payment button is clicked
 */
function onGooglePaymentButtonClicked() {
    getGooglePaymentDataRequest()
        .then(function (paymentDataRequest) {
            const paymentsClient = getGooglePaymentsClient();
            paymentsClient.loadPaymentData(paymentDataRequest)
        }).catch(function (err) {
            console.error(err);
        })
}

/**
 * Process payment data returned by the Google Pay API
 *
 * @param {object} paymentData response from Google Pay API after user approves payment
 * @see {@link https://developers.google.com/pay/api/web/reference/response-objects#PaymentData|PaymentData object reference}
 */
function processPayment(data) {
    var $selector = isGlobalMiniCart ? $('#google-pay-container-mini-cart'): $('.google-pay-container');
    var form = document.createElement('form');
    form.method = 'POST';
    form.id = 'googlePaySubmitForm'; // assign form ID
    form.style.display = 'none';
    form.action = $selector.data('process-payments-url');
    // Add each field to the form as a hidden input
    for (var key in data) {
        if (data.hasOwnProperty(key)) {
            var input = document.createElement('input');
            input.type = 'hidden';
            input.name = key;
            input.value = data[key];
            form.appendChild(input);
        }
    }

    // Append form to body and submit
    document.body.appendChild(form);
    form.submit();
}

$(document).ready(function name(params) {
    if (SitePreferences.GLOBAL_PAY_ENABLED && SitePreferences.GOOGLE_PAY_ENABLED) { // eslint-disable-line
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
