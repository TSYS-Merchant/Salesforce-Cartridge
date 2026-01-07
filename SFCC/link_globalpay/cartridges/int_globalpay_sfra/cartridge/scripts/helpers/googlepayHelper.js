'use strict';

var BasketMgr = require('dw/order/BasketMgr');
var Resource = require('dw/web/Resource');
var ShippingMgr = require('dw/order/ShippingMgr');
var Transaction = require('dw/system/Transaction');
var Logger = require('dw/system/Logger');

var constants = require('*/cartridge/scripts/util/globalpayConstants');
var PaymentInstrument = require('dw/order/PaymentInstrument');

/**
 * Copies a raw address object to the baasket billing address
 * @param {Object} address - an address-similar Object (firstName, ...)
 * @param {Object} currentBasket - the current shopping basket
 */
function copyBillingAddressToBasket(address, currentBasket) {
    var billingAddress = currentBasket.billingAddress;

    Transaction.wrap(function () {
        if (!billingAddress) {
            billingAddress = currentBasket.createBillingAddress();
        }

        billingAddress.setFirstName(address.firstName);
        billingAddress.setLastName(address.lastName);
        billingAddress.setCompanyName(address.companyName);
        billingAddress.setAddress1(address.address1);
        billingAddress.setAddress2(address.address2);
        billingAddress.setCity(address.city);
        billingAddress.setPostalCode(address.postalCode);
        billingAddress.setStateCode(address.stateCode);
        billingAddress.setCountryCode(address.countryCode.value);
        if (!billingAddress.phone) {
            billingAddress.setPhone(address.phone);
        }
    });
}

/**
 * Sets shipping and billing address on the basket and shipment
 * @param {dw.order.Basket} currentBasket - The current basket
 * @param {string} selectedShippingMethod - The selected shipping method ID
 * @param {Object} shippingAddressData - The shipping address form data
 * @param {dw.order.Shipment} shipment - The shipment to update
 * @returns {void}
 */
function setShippingAndBillingAddress(currentBasket, selectedShippingMethod, shippingAddressData, shipment) {
    var COHelpers = require('*/cartridge/scripts/checkout/checkoutHelpers');
    var firstName = shippingAddressData.name;
    var lastName = shippingAddressData.name;
    var googlePayShipment = shipment;
    var profileLastName = currentBasket.customer.profile && currentBasket.customer.profile.lastName ? currentBasket.customer.profile.lastName : '';

    if (empty(shipment)) {
        googlePayShipment = shipment || currentBasket.defaultShipment;
    }

    if (!empty(shippingAddressData.name)) {
        var fullName = shippingAddressData.name;
        var splitFullName = fullName.split(" ");

        if (splitFullName.length > 0) {
            firstName = splitFullName[0];
            lastName = splitFullName[1];
            if (empty(lastName)) {
                if (currentBasket.customer.registered === true) {
                    lastName = profileLastName;
                } else {
                    var errorMessage = Resource.msg('error.last.name', 'checkout', null);
                    return { serverErrors: errorMessage, error: true };
                }
            }
        }
    }

    var address = {
        firstName: firstName || '',
        lastName: lastName || '',
        companyName: shippingAddressData.companyName || '',
        address1: shippingAddressData.address1 || '',
        address2: shippingAddressData.address2 || '',
        city: shippingAddressData.locality || '',
        stateCode: shippingAddressData.administrativeArea,
        postalCode: shippingAddressData.postalCode || '',
        countryCode: shippingAddressData.countryCode || '',
        phone: shippingAddressData.phoneNumber || ''
    };

    try {
        Transaction.wrap(function () {
            var shippingAddress = googlePayShipment.shippingAddress;

            if (!shippingAddress) {
                shippingAddress = googlePayShipment.createShippingAddress();
            }

            shippingAddress.setFirstName(address.firstName || '');
            shippingAddress.setLastName(address.lastName || '');
            shippingAddress.setCompanyName(address.companyName || '');
            shippingAddress.setAddress1(address.address1 || '');
            shippingAddress.setAddress2(address.address2 || '');
            shippingAddress.setCity(address.city || '');
            shippingAddress.setPostalCode(address.postalCode || '');
            shippingAddress.setStateCode(address.stateCode || '');
            shippingAddress.setCountryCode(address.countryCode || '');
            shippingAddress.setPhone(address.phone || '');

            currentBasket.setCustomerEmail(shippingAddressData.email || ''); // ToDo Set email from google pay
            if (!empty(currentBasket.billingAddress)) {
                currentBasket.billingAddress.setPhone(address.phone || '');
            }

            // Copy over first shipping address (use shipmentUUID for matching)
            copyBillingAddressToBasket(currentBasket.defaultShipment.shippingAddress, currentBasket);
            // Re calculating basket
            COHelpers.recalculateBasket(currentBasket);
        });
    } catch (err) {
        Logger.error('(CheckoutShippingServices) -> SelectShippingMethod: Error in selecting shipping method and exception is : ' + err);
    }
}

/**
 * Calculates Google Pay totals considering gift certificates, tax, and shipping.
 * @param {dw.order.Basket} currentBasket - Current basket.
 * @returns {Object} Totals breakdown.
 * @returns {number} return.totalGiftCertAmount - Total applied gift certificates.
 * @returns {number} return.remainingMerchSubtotal - Merchandise subtotal after deductions.
 * @returns {number} return.taxAmount - Total tax.
 * @returns {number} return.shippingAmount - Shipping cost.
 * @returns {number} return.totalPriceAfterGiftCert - Final payable amount.
 */
function calculateGooglePayTotals(currentBasket) {
    var totalGiftCertAmount = 0;
    var giftCertPIs = currentBasket.getPaymentInstruments(PaymentInstrument.METHOD_GIFT_CERTIFICATE);
    var giftIter = giftCertPIs.iterator();

    while (giftIter.hasNext()) {
        var gcPI = giftIter.next();
        totalGiftCertAmount += gcPI.paymentTransaction.amount.value;
    }

    var totalMerchAmount = currentBasket.adjustedMerchandizeTotalNetPrice ? currentBasket.adjustedMerchandizeTotalNetPrice.value : 0;
    var remainingMerchSubtotal = parseFloat((totalMerchAmount - totalGiftCertAmount).toFixed(2));
    if (remainingMerchSubtotal < 0) remainingMerchSubtotal = 0;

    var taxAmount = currentBasket.totalTax ? currentBasket.totalTax.value : 0;
    var shippingAmount = currentBasket.adjustedShippingTotalNetPrice ? currentBasket.adjustedShippingTotalNetPrice.value : 0;

    var totalPriceAfterGiftCert = parseFloat((remainingMerchSubtotal + taxAmount + shippingAmount).toFixed(2));

    return {
        totalGiftCertAmount: totalGiftCertAmount,
        remainingMerchSubtotal: remainingMerchSubtotal,
        taxAmount: taxAmount,
        shippingAmount: shippingAmount,
        totalPriceAfterGiftCert: totalPriceAfterGiftCert
    };
}

/**
 * Removes all product line items from the basket.
 * @param {dw.order.Basket} currentBasket - Current Basket
 */
function removeAllProductLineItemsFromBasket(currentBasket) {
    var collections = require('*/cartridge/scripts/util/collections');
    Transaction.wrap(function () {
        collections.forEach(currentBasket.productLineItems, function (item) {
            var shipmentToRemove = item.shipment;
            currentBasket.removeProductLineItem(item);
            if (shipmentToRemove.productLineItems.empty && !shipmentToRemove.default) {
                currentBasket.removeShipment(shipmentToRemove);
            }
        });
    });
}

/**
 * Adds a product to the basket for express checkout.
 * @param {dw.order.Basket} currentBasket - The active basket.
 * @param {string} productId - ID of the product to add.
 * @param {string} quantity - Quantity to add.
 * @param {string} childProducts - Variation or bundled child products.
 * @param {string} options - Selected product options.
 * @param {string} form - Form identifier or payload source.
 * @returns {boolean} True if the product was added successfully.
 */
function addProductToCart(currentBasket, productId, quantity, childProducts, options, form) {
    var basketCalculationHelpers = require('*/cartridge/scripts/helpers/basketCalculationHelpers');
    var cartHelper = require('*/cartridge/scripts/cart/cartHelpers');
    var result = {
        error: true
    };
    removeAllProductLineItemsFromBasket(currentBasket);
    Transaction.wrap(function () {
        result = cartHelper.addProductToCart(
            currentBasket,
            productId,
            quantity,
            childProducts,
            options,
            form
        );
        if (!result.error) {
            cartHelper.ensureAllShipmentsHaveMethods(currentBasket);
            basketCalculationHelpers.calculateTotals(currentBasket);
        }
    });

    return false;
}

/**
 * Prepares shipping method data for google pay
 * @param {dw.order.Basket} currentBasket - The current basket containing items and shipments.
 * @param {Object} selectedShippingMethod - The currently selected shipping method, if any.
 * @param {Object} shippingAddressData - The shipping address data used to determine available methods.
 * @returns {Object} An object containing formatted shipping methods for Google Pa
 * @returns {Object} defaultShippingMethods
 */
function getShippingMethods(currentBasket, selectedShippingMethod, shippingAddressData) {
    var basketCalculationHelpers = require('*/cartridge/scripts/helpers/basketCalculationHelpers');
    var ShippingHelper = require('*/cartridge/scripts/checkout/shippingHelpers');

    var applicableShippingMethodsOnCart = ShippingMgr.getShipmentShippingModel(currentBasket.defaultShipment).applicableShippingMethods.toArray();
    var shippingMethodData = {
        defaultShippingMethods: {},
        selectedMethodObject: {}
    };
    var defaultShippingMethods = {
        defaultSelectedOptionId: '',
        shippingOptions: []
    };
    var shippingOptions = [];

    if (empty(selectedShippingMethod) || selectedShippingMethod === 'null') {
        defaultShippingMethods.defaultSelectedOptionId = currentBasket.defaultShipment.shippingMethod.ID;
        shippingMethodData.selectedMethodObject = {
            type: 'LINE_ITEM',
            label: Resource.msg('shipping.cost.label', 'globalPay', null),
            price: currentBasket.shippingTotalNetPrice.value.toString(),
            status: 'FINAL'
        };
    } else {
        var shippingAddress = JSON.parse(shippingAddressData);
        setShippingAndBillingAddress(currentBasket, selectedShippingMethod, shippingAddress, currentBasket.defaultShipment);
        var address = {
            countryCode: shippingAddress.countryCode,
            stateCode: shippingAddress.administrativeArea
        };
        Transaction.wrap(function () {
            ShippingHelper.selectShippingMethod(currentBasket.defaultShipment, selectedShippingMethod, null, address);
            basketCalculationHelpers.calculateTotals(currentBasket);
        });
        applicableShippingMethodsOnCart = ShippingMgr.getShipmentShippingModel(currentBasket.defaultShipment).getApplicableShippingMethods(address).toArray();
        defaultShippingMethods.defaultSelectedOptionId = currentBasket.defaultShipment.shippingMethod.ID;
        shippingMethodData.selectedMethodObject = {
            type: 'LINE_ITEM',
            label: Resource.msg('shipping.cost.label', 'globalPay', null),
            price: currentBasket.shippingTotalNetPrice.value.toString(),
            status: 'FINAL'
        };
    }

    for (let index = 0; index < applicableShippingMethodsOnCart.length; index++) { // eslint-disable-line
        var shippingMethod = applicableShippingMethodsOnCart[index];
        var shippingOption;
        var shippingMethodDescription = !empty(shippingMethod.description) ? shippingMethod.description : '';

        if (shippingMethod && !empty(shippingMethodDescription) && shippingMethodDescription.length > 195) {
            shippingMethodDescription = shippingMethodDescription.substr(0, 195) + constants.GOOGLE_PAY_SHIPPING_ELLIPSIS;
        }

        shippingOption = {
            id: shippingMethod.ID,
            label: shippingMethod.displayName ? shippingMethod.displayName : '',
            description: shippingMethodDescription || ''
        };
        shippingOptions.push(shippingOption);
    }
    defaultShippingMethods.shippingOptions = shippingOptions;
    shippingMethodData.defaultShippingMethods = defaultShippingMethods;
    return shippingMethodData;
}

/**
 * Extracts transaction-related information from the current HTTP request.
 * Typically used to retrieve query parameters, session data, or custom attributes
 * relevant to payment or order processing.
 *
 * @param {dw.system.Request} req - The current HTTP request object.
 * @returns {Object} transactionInfo - An object containing extracted transaction details.
 */
function getTransactionInfo(req) {
    var basketCalculationHelpers = require('*/cartridge/scripts/helpers/basketCalculationHelpers');
    var cartHelper = require('*/cartridge/scripts/cart/cartHelpers');

    var currentBasket = BasketMgr.getCurrentOrNewBasket();
    var Locale = require('dw/util/Locale');
    var currentLocale = Locale.getLocale(req.locale.id);
    var transactionInfo = {
        countryCode: currentLocale.country ? currentLocale.country : 'US',
        currencyCode: session.currency.currencyCode,
        totalPriceLabel: Resource.msg('total.price.label', 'globalPay', null)
    };
    var displayItems = [];
    var productId = req.form.pid;
    var form = req.form;
    var quantity = req.form && req.form.quantityPDP && req.form.quantityPDP > 0 && req.form.quantityPDP != null ? Number(req.form.quantityPDP) : 1;
    var childProducts = [];
    var options = [];
    form.options = [];

    var priceSummary;

    switch (req.form.googlePayEntryPoint) {
        case 'Product-Show':
            addProductToCart(currentBasket, productId, quantity, childProducts, options, form);

            if (req.form.includeShippingDetails && !empty(req.form.includeShippingDetails) && (req.form.includeShippingDetails !== 'false')) {
                var shippingMethods = getShippingMethods(currentBasket, req.form.selectedShippingMethod, req.form.shippingAddress);
                transactionInfo.newShippingOptionParameters = shippingMethods.defaultShippingMethods;
                displayItems.push(shippingMethods.selectedMethodObject);
            }
            priceSummary = calculateGooglePayTotals(currentBasket);

            transactionInfo.totalPriceStatus = 'ESTIMATED';
            transactionInfo.totalPrice = priceSummary.totalPriceAfterGiftCert.toFixed(2);
            break;

        case 'Cart-Show':
            transactionInfo.totalPriceStatus = 'ESTIMATED';
            Transaction.wrap(function () {
                cartHelper.ensureAllShipmentsHaveMethods(currentBasket);
            });
            if (req.form.includeShippingDetails && !empty(req.form.includeShippingDetails) && (req.form.includeShippingDetails !== 'false')) {
                var googlePayShippingMethods = getShippingMethods(currentBasket, req.form.selectedShippingMethod, req.form.shippingAddress);
                transactionInfo.newShippingOptionParameters = googlePayShippingMethods.defaultShippingMethods;
                displayItems.push(googlePayShippingMethods.selectedMethodObject);
            }
            Transaction.wrap(function () {
                basketCalculationHelpers.calculateTotals(currentBasket);
            });
            priceSummary = calculateGooglePayTotals(currentBasket);

            transactionInfo.totalPriceStatus = 'ESTIMATED';
            transactionInfo.totalPrice = priceSummary.totalPriceAfterGiftCert.toFixed(2);
            break;

        default:
            priceSummary = calculateGooglePayTotals(currentBasket);
            transactionInfo.totalPriceStatus = 'FINAL';
            transactionInfo.totalPrice = priceSummary.totalPriceAfterGiftCert.toFixed(2);
            break;
    }

    var subTotal = {
        label: Resource.msg('subtotal.label', 'globalPay', null),
        type: 'SUBTOTAL',
        price: priceSummary.remainingMerchSubtotal.toFixed(2)
    };
    var taxTotal = {
        label: Resource.msg('tax.label', 'globalPay', null),
        type: 'TAX',
        price: priceSummary.taxAmount.toFixed(2)
    };
    displayItems.push(subTotal);
    displayItems.push(taxTotal);
    transactionInfo.displayItems = displayItems;
    return transactionInfo;
}

exports.setShippingAndBillingAddress = setShippingAndBillingAddress;
exports.getTransactionInfo = getTransactionInfo;
exports.getShippingMethods = getShippingMethods;
exports.addProductToCart = addProductToCart;
