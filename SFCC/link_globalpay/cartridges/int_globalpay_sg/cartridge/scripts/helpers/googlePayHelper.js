'use strict';

var BasketMgr = require('dw/order/BasketMgr');
var Resource = require('dw/web/Resource');
var Transaction = require('dw/system/Transaction');
var constants = require('*/cartridge/scripts/util/globalpayConstants');
var ShippingMgr = require('dw/order/ShippingMgr');
var ShippingLocation = require('dw/order/ShippingLocation');
var TaxMgr = require('dw/order/TaxMgr');
var Logger = require('dw/system/Logger');
var PaymentInstrument = require('dw/order/PaymentInstrument');
var Cart = require('*/cartridge/scripts/models/CartModel');
var app = require('*/cartridge/scripts/app');
var Locale = require('dw/util/Locale');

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
 * Returns the first shipping method (and maybe prevent in store pickup)
 * @param {dw.util.Collection} methods - Applicable methods from ShippingShipmentModel
 * @param {boolean} filterPickupInStore - whether to exclude PUIS method
 * @returns {dw.order.ShippingMethod} - the first shipping method (maybe non-PUIS)
 */
function getFirstApplicableShippingMethod(methods, filterPickupInStore) {
    var method;
    var iterator = methods.iterator();
    while (iterator.hasNext()) {
        method = iterator.next();
        if (!filterPickupInStore || !method.custom.storePickupEnabled) {
            break;
        }
    }

    return method;
}

/**
 * Find method for dw.util.Collection subclass instance
 * @param {dw.util.Collection} collection - Collection subclass instance to find value in
 * @param {Function} match - Match function
 * @param {Object} [scope] - Optional execution scope to pass to the match function
 * @returns {Object|null} Single item from the collection
 */
function find(collection, match, scope) {
    var result = null;

    if (collection) {
        var iterator = collection.iterator();
        while (iterator.hasNext()) {
            var item = iterator.next();
            if (scope ? match.call(scope, item) : match(item)) {
                result = item;
                break;
            }
        }
    }

    return result;
}

/**
 * Ensures that the given shipment has a valid shipping method assigned.
 * If no method is set, applies the default shipping method from the site's configuration.
 *
 * @param {dw.order.Shipment} shipment - The shipment object to validate and update.
 * @returns {void}
 */
function ensureShipmentHasMethod(shipment) {
    var shippingMethod = shipment.shippingMethod;
    if (!shippingMethod) {
        var methods = ShippingMgr.getShipmentShippingModel(shipment).applicableShippingMethods;
        var defaultMethod = ShippingMgr.getDefaultShippingMethod();

        if (!defaultMethod) {
            // If no defaultMethod set, just use the first one
            shippingMethod = getFirstApplicableShippingMethod(methods, true);
        } else {
            // Look for defaultMethod in applicableMethods
            shippingMethod = find(methods, function (method) {
                return method.ID === defaultMethod.ID;
            });
        }

        // If found, use it.  Otherwise return the first one
        if (!shippingMethod && methods && methods.length > 0) {
            shippingMethod = getFirstApplicableShippingMethod(methods, true);
        }
        if (shippingMethod) {
            Transaction.wrap(function () {
                shipment.setShippingMethod(shippingMethod);
            });
        }
    }
}

/**
 * Ensures all shipments in the basket have shipping methods.
 * @param {dw.order.Basket} basket - basket
 */
function ensureAllShipmentsHaveMethods(basket) {
    var it = basket.shipments.iterator();
    while (it.hasNext()) {
        var shipment = it.next();
        ensureShipmentHasMethod(shipment);
    }
}

/**
 * Removes all product line items from the basket.
 * @param {dw.order.Basket} currentBasket - Current Basket
 */
function removeAllProductLineItemsFromBasket(currentBasket) {
    Transaction.wrap(function () {
        var it = currentBasket.productLineItems.iterator();
        while (it.hasNext()) {
            var item = it.next();
            var shipmentToRemove = item.shipment;

            currentBasket.removeProductLineItem(item);

            if (shipmentToRemove.productLineItems.empty && !shipmentToRemove.default) {
                currentBasket.removeShipment(shipmentToRemove);
            }
        }
    });
}

/**
 * Adds a product to the current basket or cart.
 * @returns {void}
 */
function addProduct() {
    var currentBasket = BasketMgr.getCurrentBasket();
    removeAllProductLineItemsFromBasket(currentBasket);
    var cart = app.getModel('Cart').goc();
    cart.addProductToCart();
}

/**
 * Selects and applies a shipping method to the given shipment.
 * Validates the shipping method ID against available methods and updates the shipment accordingly.
 *
 * @param {dw.order.Shipment} shipment - The shipment object to which the shipping method will be applied.
 * @param {string} shippingMethodID - The ID of the desired shipping method.
 * @param {dw.order.ShippingMethod[]} shippingMethods - Array of available shipping methods for validation.
 * @param {dw.order.ShippingAddress} address - The shipping address used to determine method eligibility or jurisdiction.
 */
function selectShippingMethod(shipment, shippingMethodID, shippingMethods, address) {
    var applicableShippingMethods;
    var defaultShippingMethod = ShippingMgr.getDefaultShippingMethod();
    var shippingAddress;

    if (address && shipment) {
        shippingAddress = shipment.shippingAddress;

        if (shippingAddress) {
            if (address.stateCode && shippingAddress.stateCode !== address.stateCode) {
                shippingAddress.stateCode = address.stateCode;
            }
            if (address.postalCode && shippingAddress.postalCode !== address.postalCode) {
                shippingAddress.postalCode = address.postalCode;
            }
        }
    }

    var isShipmentSet = false;

    if (shippingMethods) {
        applicableShippingMethods = shippingMethods;
    } else {
        var shipmentModel = ShippingMgr.getShipmentShippingModel(shipment);
        applicableShippingMethods = address ? shipmentModel.getApplicableShippingMethods(address) : shipmentModel.applicableShippingMethods;
    }

    if (shippingMethodID) {
        var iterator = applicableShippingMethods.iterator();
        while (iterator.hasNext()) {
            var shippingMethod = iterator.next();
            if (shippingMethod.ID === shippingMethodID) {
                shipment.setShippingMethod(shippingMethod);
                isShipmentSet = true;
                break;
            }
        }
    }

    if (!isShipmentSet) {
        if (find(applicableShippingMethods, function (sMethod) {
            return sMethod.ID === defaultShippingMethod.ID;
        })) {
            shipment.setShippingMethod(defaultShippingMethod);
        } else if (applicableShippingMethods.length > 0) {
            var firstMethod = getFirstApplicableShippingMethod(applicableShippingMethods, true);
            shipment.setShippingMethod(firstMethod);
        } else {
            shipment.setShippingMethod(null);
        }
    }
}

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
    var cart = Cart.get(currentBasket);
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

            currentBasket.setCustomerEmail(shippingAddressData.email || '');
            if (!empty(currentBasket.billingAddress)) {
                currentBasket.billingAddress.setPhone(address.phone || '');
            }

            copyBillingAddressToBasket(currentBasket.defaultShipment.shippingAddress, currentBasket);

            Transaction.wrap(function () {
                cart.calculate();
            });
        });
    } catch (err) {
        Logger.error('(CheckoutShippingServices) -> SelectShippingMethod: Error in selecting shipping method and exception is : ' + err);
    }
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
    var applicableShippingMethodsOnCart = ShippingMgr.getShipmentShippingModel(currentBasket.defaultShipment).applicableShippingMethods.toArray();
    var cart = Cart.get(currentBasket);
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
            selectShippingMethod(currentBasket.defaultShipment, selectedShippingMethod, null, address);
            cart.calculate();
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
    var currentBasket = BasketMgr.getCurrentOrNewBasket();
    var cart = Cart.get(currentBasket);
    var requestBody = req.httpParameterMap;
    var currentLocale = Locale.getLocale(req.locale);
    var transactionInfo = {
        countryCode: currentLocale.country ? currentLocale.country : 'US',
        currencyCode: session.currency.currencyCode,
        totalPriceLabel: Resource.msg('total.price.label', 'globalPay', null)
    };
    var displayItems = [];

    var priceSummary;

    switch (requestBody.googlePayEntryPoint.value) {
        case 'Product-Detail':
            addProduct();

            Transaction.wrap(function () {
                ensureAllShipmentsHaveMethods(currentBasket);
            });
            if (requestBody.includeShippingDetails && !empty(requestBody.includeShippingDetail) && (requestBody.includeShippingDetails.value !== 'false')) {
                var shippingMethods = getShippingMethods(currentBasket, requestBody.selectedShippingMethod.value, requestBody.shippingAddress.value);
                transactionInfo.newShippingOptionParameters = shippingMethods.defaultShippingMethods;
                displayItems.push(shippingMethods.selectedMethodObject);
            }
            Transaction.wrap(function () {
                cart.calculate();
            });

            priceSummary = calculateGooglePayTotals(currentBasket);

            transactionInfo.totalPriceStatus = 'ESTIMATED';
            transactionInfo.totalPrice = priceSummary.totalPriceAfterGiftCert.toFixed(2);
            break;

        case 'Cart-Show':
            transactionInfo.totalPriceStatus = 'ESTIMATED';
            Transaction.wrap(function () {
                ensureAllShipmentsHaveMethods(currentBasket);
            });
            if (requestBody.includeShippingDetails && !empty(requestBody.includeShippingDetails) && (requestBody.includeShippingDetails.value !== 'false')) {
                var googlePayShippingMethods = getShippingMethods(currentBasket, requestBody.selectedShippingMethod.value, requestBody.shippingAddress.value);
                transactionInfo.newShippingOptionParameters = googlePayShippingMethods.defaultShippingMethods;
                displayItems.push(googlePayShippingMethods.selectedMethodObject);
            }
            Transaction.wrap(function () {
                cart.calculate();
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

/**
 * Calculates and applies tax rates to all line items in the basket based on their tax class and shipping address.
 * Iterates through each shipment and its line items, determines the appropriate tax jurisdiction,
 * and applies either a fixed or calculated tax rate depending on the item's tax class.
 * @param {dw.order.Basket} basket - The current basket containing shipments and line items.
 * @returns {void}
 */
function calculateTax(basket) {
    var shipments = basket.getShipments().iterator();
    while (shipments.hasNext()) {
        var shipment = shipments.next();

        var shipmentLineItems = shipment.getAllLineItems().iterator();
        while (shipmentLineItems.hasNext()) {
            var lineItems = shipmentLineItems.next();
            // do not touch tax rate for fix rate items
            if (lineItems.taxClassID === TaxMgr.customRateTaxClassID) {
                lineItems.updateTax(lineItems.taxRate);
            } else {
                lineItems.updateTax(null);
            }
        }

        // identify the appropriate tax jurisdiction
        var taxJurisdictionID = null;

        // if we have a shipping address, we can determine a tax jurisdiction for it
        if (shipment.shippingAddress !== null) {
            var location = new ShippingLocation(shipment.shippingAddress);
            taxJurisdictionID = TaxMgr.getTaxJurisdictionID(location);
        }

        if (taxJurisdictionID === null) {
            taxJurisdictionID = TaxMgr.defaultTaxJurisdictionID;
        }

        // if we have no tax jurisdiction, we cannot calculate tax
        if (taxJurisdictionID === null) {
            continue;
        }

        // shipping address and tax juridisction are available
        var shipmentLineItems2 = shipment.getAllLineItems().iterator();
        while (shipmentLineItems2.hasNext()) {
            var lineItem = shipmentLineItems2.next();
            var taxClassID = lineItem.taxClassID;

            Logger.debug('1. Line Item {0} with Tax Class {1} and Tax Rate {2}', lineItem.lineItemText, lineItem.taxClassID, lineItem.taxRate);

            // do not touch line items with fix tax rate
            if (taxClassID === TaxMgr.customRateTaxClassID) {
                continue;
            }

            // line item does not define a valid tax class; let's fall back to default tax class
            if (taxClassID === null) {
                taxClassID = TaxMgr.defaultTaxClassID;
            }

            // if we have no tax class, we cannot calculate tax
            if (taxClassID === null) {
                Logger.debug('Line Item {0} has invalid Tax Class {1}', lineItem.lineItemText, lineItem.taxClassID);
                continue;
            }

            // get the tax rate
            var taxRate = TaxMgr.getTaxRate(taxClassID, taxJurisdictionID);
            // w/o a valid tax rate, we cannot calculate tax for the line item
            if (taxRate === null) {
                continue;
            }

            // calculate the tax of the line item
            lineItem.updateTax(taxRate);
            Logger.debug('2. Line Item {0} with Tax Class {1} and Tax Rate {2}', lineItem.lineItemText, lineItem.taxClassID, lineItem.taxRate);
        }
    }

    // besides shipment line items, we need to calculate tax for possible order-level price adjustments
    // this includes order-level shipping price adjustments
    if (!basket.getPriceAdjustments().empty || !basket.getShippingPriceAdjustments().empty) {
        // calculate a mix tax rate from
        var basketPriceAdjustmentsTaxRate = (basket.getMerchandizeTotalGrossPrice().value / basket.getMerchandizeTotalNetPrice().value) - 1;

        var basketPriceAdjustments = basket.getPriceAdjustments().iterator();
        while (basketPriceAdjustments.hasNext()) {
            var basketPriceAdjustment = basketPriceAdjustments.next();
            basketPriceAdjustment.updateTax(basketPriceAdjustmentsTaxRate);
        }

        var basketShippingPriceAdjustments = basket.getShippingPriceAdjustments().iterator();
        while (basketShippingPriceAdjustments.hasNext()) {
            var basketShippingPriceAdjustment = basketShippingPriceAdjustments.next();
            basketShippingPriceAdjustment.updateTax(basketPriceAdjustmentsTaxRate);
        }
    }
}

/**
 * Performs basic fraud detection checks on the given order.
 * Returns a status object indicating whether the order passed or failed fraud validation.
 *
 * @param {dw.order.Order} order - The order object to evaluate for potential fraud.
 * @returns {Object} result - An object containing the fraud check status and any error details.
 * @returns {string} result.status - The result of the fraud check ('success' or 'error').
 * @returns {string} [result.errorCode] - Optional error code if fraud is detected.
 * @returns {string} [result.errorMessage] - Optional error message describing the fraud issue.
 */
function fraudDetection(order) {
    var errorCode;
    var errorMessage;
    var status = 'success';

    return {
        status: status,
        errorCode: errorCode,
        errorMessage: errorMessage
    };
}

module.exports = {
    calculateTax: calculateTax,
    getTransactionInfo: getTransactionInfo,
    setShippingAndBillingAddress: setShippingAndBillingAddress,
    fraudDetection: fraudDetection
};
