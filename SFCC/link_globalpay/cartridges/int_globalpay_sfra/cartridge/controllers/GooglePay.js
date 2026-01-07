'use strict';

var server = require('server');

var BasketMgr = require('dw/order/BasketMgr');
var Resource = require('dw/web/Resource');
var Transaction = require('dw/system/Transaction');
var URLUtils = require('dw/web/URLUtils');
var HookMgr = require('dw/system/HookMgr');
var OrderMgr = require('dw/order/OrderMgr');
var PaymentManager = require('dw/order/PaymentMgr');

var globalPayLogger = require('dw/system/Logger').getLogger('GlobalPay', 'globalpay');
var hooksHelper = require('*/cartridge/scripts/helpers/hooks');

server.post(
    'GetTransactionInfo',
    server.middleware.https,
    function (req, res, next) {
        var googlepayHelper = require('*/cartridge/scripts/helpers/googlepayHelper');

        var currentBasket = BasketMgr.getCurrentOrNewBasket();
        if (!empty(currentBasket)) {
            var transactionInfo = googlepayHelper.getTransactionInfo(req);
            res.json({
                transactionInfo: transactionInfo,
                error: false
            });
        } else {
            res.json({
                error: true
            });
        }
        next();
    }
);

server.get(
    'RenderButton',
    server.middleware.https,
    function (req, res, next) {
        var globalpayHelper = require('*/cartridge/scripts/helpers/globalpayHelper');

        var googlePayMerchantID = globalpayHelper.getGooglePayMerchantID();
        var googlePayEnvironment = globalpayHelper.getGooglePayEnvironment();
        var googlePayButtonColor = globalpayHelper.getGooglePayButtonColor();
        var googlePayButtonType = globalpayHelper.getGooglePayButtonType();
        var isEnabledGooglePayCustomSize = globalpayHelper.isEnabledGooglePayCustomSize();
        var googlePayMerchantName = globalpayHelper.getGlobalPayMerchantName();
        var isGooglePayEnabled = globalpayHelper.isGooglePayEnabled();
        var googlePayEntryPoint = req.querystring.googlePayEntryPoint;
        var pid = req.querystring.pid;
        var miniCart = req.querystring.miniCart;

        var actionURL = URLUtils.url('GooglePay-GetTransactionInfo');
        var processingURL = URLUtils.url('GooglePay-ProcessPayments');
        var isExpressCheckout = true;
        if (empty(googlePayEntryPoint) || googlePayEntryPoint === 'null') {
            isExpressCheckout = false;
        }

        if (miniCart) {
            googlePayEntryPoint = 'Cart-Show';
        }

        var googlePayConfigs = {
            googlePayMerchantID: googlePayMerchantID,
            googlePayEnvironment: googlePayEnvironment,
            googlePayButtonColor: googlePayButtonColor,
            googlePayButtonType: googlePayButtonType,
            isEnabledGooglePayCustomSize: isEnabledGooglePayCustomSize,
            googlePayMerchantName: googlePayMerchantName,
            isGooglePayEnabled: isGooglePayEnabled,
            actionURL: actionURL,
            googlePayEntryPoint: googlePayEntryPoint,
            pid: pid,
            processingURL: processingURL,
            isExpressCheckout: isExpressCheckout,
            googlePayMiniCart: miniCart || false
        };
        res.render('/googlePay/googlePayButton', googlePayConfigs);

        next();
    }
);

server.post(
    'ProcessPayments',
    server.middleware.https,
    function (req, res, next) {
        var COHelpers = require('*/cartridge/scripts/checkout/checkoutHelpers');
        var validationHelpers = require('*/cartridge/scripts/helpers/basketValidationHelpers');
        var googlepayHelper = require('*/cartridge/scripts/helpers/googlepayHelper');
        var globalpayServiceHelper = require('*/cartridge/scripts/helpers/globalpayServiceHelper');
        var constants = require('*/cartridge/scripts/util/globalpayConstants');

        var currentBasket = BasketMgr.getCurrentOrNewBasket();
        var referralUrl = req.referer;
        var googlePayEntryPoint = !(referralUrl && (referralUrl.indexOf('Cart-Show') > -1 || referralUrl.indexOf('shopping-bag') > -1));
        var productID = (!empty(currentBasket)) ? currentBasket.productLineItems[0].productID : '';

        if (!currentBasket) {
            res.json({
                error: true,
                cartError: true,
                fieldErrors: [],
                serverErrors: [],
                redirectUrl: URLUtils.url('Cart-Show').toString()
            });
            return;
        }

        var validatedProducts = validationHelpers.validateProducts(currentBasket);

        if (validatedProducts.error) {
            res.json({
                error: true,
                cartError: true,
                fieldErrors: [],
                serverErrors: [],
                redirectUrl: URLUtils.url('Cart-Show').toString()
            });
            return;
        }

        var paymentMethodId = constants.GOOGLE_PAY_PAYMENT_METHOD;
        if (!PaymentManager.getPaymentMethod(paymentMethodId).paymentProcessor) {
            throw new Error(Resource.msg(
                'error.payment.processor.missing',
                'checkout',
                null
            ));
        }

        // Get values from Google Pay response and set shipping, billing address
        var googlePayResponse = JSON.parse(req.form.paymentData);
        if (req.form.isGooglePayExpress === 'true') {
            var selectedShippingMethod = googlePayResponse.shippingOptionData.id;
            var shippingAddressData = googlePayResponse.shippingAddress;
            shippingAddressData.email = googlePayResponse.email;
            var response = googlepayHelper.setShippingAndBillingAddress(currentBasket, selectedShippingMethod, shippingAddressData, currentBasket.defaultShipment);

            if (response) {
                if (googlePayEntryPoint) {
                    res.json({
                        error: false,
                        lastNameError: true,
                        redirectUrl: (URLUtils.url('Product-Show', 'pid', productID, 'lastNameError', true)).toString()
                    });
                    return next();
                }
                res.json({
                    error: false,
                    lastNameError: true,
                    redirectUrl: (URLUtils.url('Cart-Show', 'lastNameError', true)).toString()
                });
                return next();
            }
        }

        // Check to make sure there is a shipping address
        if (currentBasket.defaultShipment.shippingAddress === null) {
            globalPayLogger.error('(GooglePay) -> ProcessPayments: Default shipping address is missing. Cannot proceed with payment processing.');

            res.json({
                error: true,
                serverErrors: [Resource.msg('error.no.shipping.address', 'checkout', null)]
            });
            return next();
        }

        // Check to make sure billing address exists
        if (!currentBasket.billingAddress) {
            globalPayLogger.error('(GooglePay) -> ProcessPayments: No basket found for current customer');
            res.json({
                error: true,
                serverErrors: [Resource.msg('error.no.billing.address', 'checkout', null)]
            });
            return next();
        }

        // Calculate the basket
        Transaction.wrap(function () {
            HookMgr.callHook('dw.order.calculateTax', 'calculateTax', currentBasket);
            HookMgr.callHook('dw.order.calculate', 'calculate', currentBasket);
        });

        var PaymentInstrument = require('dw/order/PaymentInstrument');
        var processor = PaymentManager.getPaymentMethod(constants.GOOGLE_PAY_PAYMENT_METHOD).getPaymentProcessor();
        var googlePayProcessorHandle;

        Transaction.wrap(function () { // eslint-disable-line
            if (HookMgr.hasHook('app.payment.processor.' + processor.ID.toLowerCase())) {
                googlePayProcessorHandle = HookMgr.callHook(
                    'app.payment.processor.' + processor.ID.toLowerCase(),
                    'Handle',
                    currentBasket,
                    googlePayResponse.paymentMethodData,
                    constants.GOOGLE_PAY_PAYMENT_METHOD
                );
            }
            if (googlePayProcessorHandle.error) {
                globalPayLogger.error('(GooglePay) -> ProcessPayments: Google Pay handle failed');
                res.json({
                    error: true,
                    errorMessage: googlePayProcessorHandle.errorMessage || 'Google Pay processing error'
                });
                return next();
            }
        });

        // Re-calculate the payments.
        var calculatedPaymentTransaction = COHelpers.calculatePaymentTransaction(currentBasket);

        if (calculatedPaymentTransaction.error) {
            globalPayLogger.error('(GooglePay) -> ProcessPayments: basket calculation is failed and going to the error page');
            res.json({
                fieldErrors: [],
                serverErrors: [Resource.msg('error.technical', 'checkout', null)],
                error: true
            });
            return next();
        }

        // Creates a new order.
        var order = COHelpers.createOrder(currentBasket);
        if (!order) {
            globalPayLogger.error('(GooglePay) -> ProcessPayments: Order creation is failed and going to send error and order number is: ' + order.orderNo);
            res.json({
                error: true,
                errorMessage: Resource.msg('error.technical', 'checkout', null)
            });
            return next();
        }

        var googlePayInstrument = order.paymentInstruments.toArray().find(pi => pi.paymentMethod === paymentMethodId);
        var googlePayAuthResult;

        if (HookMgr.hasHook('app.payment.processor.' + processor.ID.toLowerCase())) {
            googlePayAuthResult = HookMgr.callHook(
                'app.payment.processor.' + processor.ID.toLowerCase(),
                'Authorize',
                order.orderNo,
                googlePayInstrument,
                processor,
                constants.GOOGLE_PAY_PAYMENT_METHOD,
                null,
                currentBasket,
                googlePayResponse.paymentMethodData.tokenizationData.token
            );
        }
        if (googlePayAuthResult.error) {
            globalPayLogger.error('(GooglePay) -> ProcessPayments: Google Pay authorization failed');

            Transaction.wrap(function () {
                OrderMgr.failOrder(order, true);
            });
            if (googlePayAuthResult.merchantTransactionId && googlePayAuthResult.isTimeout) {
                var lookupResult = globalpayServiceHelper.globalPayReportingService(googlePayAuthResult);
                if (lookupResult && lookupResult.object && lookupResult.object.token) {
                    globalpayServiceHelper.globalPayRefundOrVoidPayment(null, null, lookupResult.object);
                }
            } else if (googlePayAuthResult.captureToken || googlePayAuthResult.authToken) {
                globalpayServiceHelper.globalPayRefundOrVoidPayment(order, googlePayAuthResult, googlePayAuthResult.merchantTransactionId);
            }

            var errorMsg = (googlePayAuthResult.serverErrors && googlePayAuthResult.serverErrors.length)
                ? googlePayAuthResult.serverErrors[0]
                : Resource.msg('error.technical', 'checkout', null);

            res.json({
                error: true,
                errorMessage: errorMsg
            });

            return next();
        }

        var paymentInstruments = order.getPaymentInstruments();

        var giftCertProcessor = PaymentManager.getPaymentMethod(PaymentInstrument.METHOD_GIFT_CERTIFICATE).getPaymentProcessor();

        var it = paymentInstruments.iterator();
        while (it.hasNext()) {
            var pi = it.next();
            if (pi.paymentMethod === PaymentInstrument.METHOD_GIFT_CERTIFICATE) {
                var giftCertAuthResult = HookMgr.callHook(
                    'app.payment.processor.basic_gift_certificate',
                    'Authorize',
                    order.orderNo,
                    pi,
                    giftCertProcessor,
                    constants.GOOGLE_PAY_PAYMENT_METHOD,
                    null,
                    currentBasket
                );

                if (giftCertAuthResult.error) {
                    globalPayLogger.error('(GooglePay) -> ProcessPayments: Gift certificate authorization failed');

                    Transaction.wrap(function () {
                        OrderMgr.failOrder(order, true);
                    });

                    var refundParams = {
                        capturedAmount: googlePayAuthResult.capturedAmount,
                        orderNo: order.orderNo
                    };

                    globalpayServiceHelper.globalPayRefundOrVoidPayment(refundParams, googlePayAuthResult);
                    globalpayServiceHelper.globalPayGiftRefundPayment(order, googlePayAuthResult, giftCertAuthResult.redeemAmount, giftCertAuthResult.giftCertificateToken, order.totalGrossPrice.value);

                    res.json({
                        error: true,
                        errorMessage: giftCertAuthResult.errorMessage || 'Gift certificate authorization error'
                    });
                    return next();
                }
            }
        }

        //  Calling fraud detection hook
        var fraudDetectionStatus = hooksHelper('app.fraud.detection', 'fraudDetection', currentBasket, require('*/cartridge/scripts/hooks/fraudDetection').fraudDetection);
        if (fraudDetectionStatus.status === 'fail') {
            globalPayLogger.error('(GooglePay) -> ProcessPayments: Fraud detected and order is failed and going to the error page and order number is: ' + order.orderNo);
            Transaction.wrap(function () { OrderMgr.failOrder(order, true); });

            req.session.privacyCache.set('fraudDetectionStatus', true);

            res.json({
                error: true,
                cartError: true,
                redirectUrl: URLUtils.url('Error-ErrorCode', 'err', fraudDetectionStatus.errorCode).toString(),
                errorMessage: Resource.msg('error.technical', 'checkout', null)
            });
            req.session.privacyCache.set('fraudDetectionStatus', true);
            return next();
        }

        var orderPlacementStatus = COHelpers.placeOrder(order, fraudDetectionStatus);

        if (orderPlacementStatus.error) {
            res.json({
                error: true,
                errorMessage: Resource.msg('error.technical', 'checkout', null)
            });

            return next(new Error('Could not place order'));
        }

        // Send order confirmation based upon
        COHelpers.sendConfirmationEmail(order, req.locale.id);

        var Order = OrderMgr.getOrder(order.orderNo);
        Transaction.wrap(function () {
            Order.setConfirmationStatus(Order.CONFIRMATION_STATUS_NOTCONFIRMED);
        });

        res.json({
            error: false,
            orderID: order.orderNo,
            orderToken: order.orderToken,
            continueUrl: URLUtils.url('Order-Confirm').toString()
        });

        return next();
    }
);

module.exports = server.exports();
