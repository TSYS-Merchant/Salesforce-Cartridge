'use strict';

var BasketMgr = require('dw/order/BasketMgr');
var HookMgr = require('dw/system/HookMgr');
var OrderMgr = require('dw/order/OrderMgr');
var Resource = require('dw/web/Resource');
var Site = require('dw/system/Site');
var Transaction = require('dw/system/Transaction');
var URLUtils = require('dw/web/URLUtils');

var app = require('*/cartridge/scripts/app');
var Cart = require('*/cartridge/scripts/models/CartModel');
var guard = require('*/cartridge/scripts/guard');
var PaymentMgr = require('dw/order/PaymentMgr');
var Response = require('*/cartridge/scripts/util/Response');

function GetTransactionInfo() {
    var googlePayHelper = require('*/cartridge/scripts/helpers/googlePayHelper');
    var currentBasket = BasketMgr.getCurrentOrNewBasket();
    var out = response.getWriter();

    if (currentBasket) {
        var transactionInfo = googlePayHelper.getTransactionInfo(request);
        Response.renderJSON({
            transactionInfo: transactionInfo,
            error: false
        });
    } else {
        out.print(JSON.stringify({
            error: true
        }));
    }
}
exports.GetTransactionInfo = guard.ensure(['post'], GetTransactionInfo);

function renderButton() {
    var googlePayMerchantID = Site.current.getCustomPreferenceValue('googlePayMerchantID');
    var googlePayEnvironment = Site.current.getCustomPreferenceValue('googlePayEnvironment');
    var googlePayButtonColor = Site.current.getCustomPreferenceValue('googlePayButtonColor');
    var googlePayButtonType = Site.current.getCustomPreferenceValue('googlePayButtonType');
    var isEnabledGooglePayCustomSize = Site.current.getCustomPreferenceValue('isEnabledGooglePayCustomSize');
    var googlePayMerchantName = Site.current.getCustomPreferenceValue('gloabalPayMerchantName');
    var isGooglePayEnabled = Site.current.getCustomPreferenceValue('gpEnabledGooglePay');

    var params = request.httpParameterMap;
    var googlePayEntryPoint = params.googlePayEntryPoint.stringValue;
    var pid = params.pid.stringValue;
    var miniCart = params.miniCart.stringValue;

    var actionURL = URLUtils.https('GooglePay-GetTransactionInfo');
    var processingURL = URLUtils.https('GooglePay-ProcessPayments');

    var isExpressCheckout = true;
    if (!googlePayEntryPoint || googlePayEntryPoint === 'null') {
        isExpressCheckout = false;
    }

    if (miniCart) {
        googlePayEntryPoint = 'Cart-Show';
    }

    var viewData = {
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
        googlePayMiniCart: !!miniCart
    };

    app.getView(viewData).render('googlePay/googlePayButton');
}

/*
 * Web exposed methods
 */
exports.RenderButton = guard.ensure(['get'], renderButton);


function ProcessPayments() {
    var googlePayHelper = require('*/cartridge/scripts/helpers/googlePayHelper');
    var constants = require('*/cartridge/scripts/util/globalpayConstants');
    var globalpayServiceHelper = require('*/cartridge/scripts/helpers/globalpayServiceHelper');

    var cart = app.getModel('Cart').goc();
    var currentBasket = BasketMgr.getCurrentOrNewBasket();
    var out = response.getWriter();

    var paymentMethodId = constants.GOOGLE_PAY_PAYMENT_METHOD;
    if (!PaymentMgr.getPaymentMethod(paymentMethodId).getPaymentProcessor()) {
        throw new Error(Resource.msg('error.payment.processor.missing', 'checkout', null));
    }

    var googlePayResponse = JSON.parse(request.httpParameterMap.paymentData.stringValue);
    var isGooglePayExpress = request.httpParameterMap.isGooglePayExpress.booleanValue;
    var referralUrl = request.httpHeaders.referer;
    var googlePayEntryPoint = referralUrl && (referralUrl.indexOf('Cart-Show') > -1 || referralUrl.indexOf('shopping-bag') > -1) ? false : true;
    var productID = currentBasket.productLineItems.length ? currentBasket.productLineItems[0].productID : '';

    if (isGooglePayExpress) {
        var selectedShippingMethod = googlePayResponse.shippingOptionData.id;
        var shippingAddressData = googlePayResponse.shippingAddress;
        shippingAddressData.email = googlePayResponse.email;
        var shippingResult = googlePayHelper.setShippingAndBillingAddress(currentBasket, selectedShippingMethod, shippingAddressData, currentBasket.defaultShipment);

        if (shippingResult) {
            out.print(JSON.stringify({
                error: false,
                lastNameError: true,
                redirectUrl: googlePayEntryPoint
                    ? URLUtils.url('Product-Detail', 'pid', productID, 'lastNameError', true).toString()
                    : URLUtils.url('Cart-Show', 'lastNameError', true).toString()
            }));
            return;
        }
    }

    if (!currentBasket.defaultShipment.shippingAddress) {
        out.print(JSON.stringify({
            error: true,
            serverErrors: [Resource.msg('error.no.shipping.address', 'checkout', null)]
        }));
        return;
    }

    if (!currentBasket.billingAddress) {
        var address = currentBasket.defaultShipment.shippingAddress;

        Transaction.wrap(function () {
            var billingAddress = currentBasket.createBillingAddress();

            billingAddress.setFirstName(address.firstName);
            billingAddress.setLastName(address.lastName);
            billingAddress.setCompanyName(address.companyName);
            billingAddress.setAddress1(address.address1);
            billingAddress.setAddress2(address.address2);
            billingAddress.setCity(address.city);
            billingAddress.setPostalCode(address.postalCode);
            billingAddress.setStateCode(address.stateCode);
            billingAddress.setCountryCode(address.countryCode.value || address.countryCode.toString());

            if (!billingAddress.phone) {
                billingAddress.setPhone(address.phone);
            }
        });
    }

    Transaction.wrap(function () {
        cart.calculate();
        googlePayHelper.calculateTax(currentBasket);
    });

    var processor = PaymentMgr.getPaymentMethod(paymentMethodId).paymentProcessor;

    Transaction.wrap(function () {
        if (HookMgr.hasHook('app.payment.processor.' + processor.ID.toLowerCase())) {
            var processorHanlde = HookMgr.callHook(
                'app.payment.processor.' + processor.ID.toLowerCase(),
                'Handle',
                currentBasket,
                constants.GOOGLE_PAY_PAYMENT_METHOD,
                googlePayResponse.paymentMethodData
            );
        }
        if (processorHanlde.error) {
            out.print(JSON.stringify({
                error: true,
                errorMessage: processorHanlde.errorMessage || 'Google Pay processing error'
            }));
            return;
        }
    });

    var cart = Cart.get(currentBasket);
    var paymentCalculation = cart.calculatePaymentTransactionTotal();
    if (paymentCalculation.error) {
        out.print(JSON.stringify({
            error: true,
            serverErrors: [Resource.msg('error.technical', 'checkout', null)]
        }));
        return;
    }

    var order = cart.createOrder();
    if (!order) {
        out.print(JSON.stringify({
            error: true,
            errorMessage: Resource.msg('error.technical', 'checkout', null)
        }));
        return;
    }

    var googlePayInstrument = order.paymentInstruments.toArray().find(pi => pi.paymentMethod === paymentMethodId);

    if (HookMgr.hasHook('app.payment.processor.' + processor.ID.toLowerCase())) {
        var googlePayAuthResult = HookMgr.callHook(
            'app.payment.processor.' + processor.ID.toLowerCase(),
            'Authorize',
            constants.GOOGLE_PAY_PAYMENT_METHOD,
            order.orderNo,
            googlePayInstrument,
            processor,
            googlePayResponse.paymentMethodData.tokenizationData.token
        );
    }
    if (googlePayAuthResult.error) {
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

        return Transaction.wrap(function () {
            OrderMgr.failOrder(order);
            return {
                error: true,
                PlaceOrderError: new Status(
                    Status.ERROR,
                    'confirm.error.technical',
                    googlePayAuthResult.errorMessage || 'Google Pay processing error'
                )
            };
        });

    }

    var PaymentInstrument = require('dw/order/PaymentInstrument');
    var paymentInstruments = order.getPaymentInstruments();

    var it = paymentInstruments.iterator();
    while (it.hasNext()) {
        var pi = it.next();
        if (pi.paymentMethod === PaymentInstrument.METHOD_GIFT_CERTIFICATE) {
            var giftCertProcessor = PaymentMgr.getPaymentMethod(PaymentInstrument.METHOD_GIFT_CERTIFICATE).getPaymentProcessor();
            var giftCertAuthResult = HookMgr.callHook(
                'app.payment.processor.basic_gift_certificate',
                'Authorize',
                constants.GOOGLE_PAY_PAYMENT_METHOD,
                order.orderNo,
                pi,
                giftCertProcessor,
            );

            if (giftCertAuthResult.error) {

                var refundParams = {
                    capturedAmount: googlePayAuthResult.capturedAmount,
                    orderNo: order.orderNo
                }

                globalpayServiceHelper.globalPayRefundOrVoidPayment(refundParams, googlePayAuthResult);
                globalpayServiceHelper.globalPayGiftRefundPayment(order, googlePayAuthResult, giftCertAuthResult.redeemAmount, giftCertAuthResult.giftCertificateToken, order.totalGrossPrice.value);

                return Transaction.wrap(function () {
                    OrderMgr.failOrder(order, true);

                    return {
                        error: true,
                        PlaceOrderError: new Status(
                            Status.ERROR,
                            'confirm.error.technical',
                            giftCertAuthResult.errorMessage || 'Gift certificate authorization error'
                        )
                    };
                });
            }
        }
    }

    var fraudDetectionStatus = googlePayHelper.fraudDetection(order)
    if (fraudDetectionStatus.status === 'fail') {
        Transaction.wrap(function () {
            OrderMgr.failOrder(order, true);
        });

        session.privacyCache.set('fraudDetectionStatus', true);

        out.print(JSON.stringify({
            error: true,
            cartError: true,
            redirectUrl: URLUtils.url('Error-ErrorCode', 'err', fraudDetectionStatus.errorCode).toString(),
            errorMessage: Resource.msg('error.technical', 'checkout', null)
        }));
        return;
    }
    var Order = app.getModel('Order');

    var orderPlacementStatus = Order.submit(order);
    if (orderPlacementStatus.error) {

        out.print(JSON.stringify({
            error: true,
            errorMessage: Resource.msg('error.technical', 'checkout', null)
        }));
        return;
    } else {
        return app.getController('COSummary').ShowConfirmation(order);
        app.getController('COSummary').Start();
    }



}

exports.ProcessPayments = guard.ensure(['post'], ProcessPayments);