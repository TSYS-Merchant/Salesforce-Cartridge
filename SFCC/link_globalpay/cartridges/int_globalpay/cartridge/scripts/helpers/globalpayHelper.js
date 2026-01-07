'use strict';

/**
 * Checks if Global Pay integration is enabled.
 *
 * @return {boolean} - True if sitepreference is set to true.
 */
exports.isGlobalPayEnable = function () {
    var Site = require('dw/system/Site');
    return Site.getCurrent().getCustomPreferenceValue('globalPayEnabled');
};

/**
 * Checks if Global Pay Apple Pay is enabled.
 *
 * @return {boolean} - True if sitepreference is set to true.
 */
exports.isGPEnableApplePay = function () {
    var Site = require('dw/system/Site');
    return Site.getCurrent().getCustomPreferenceValue('gpEnabledApplePay');
};

/**
* Gets the Global pay Merchant Name from Site Preferences.
*
* @returns {string} Merchant Name.
*/
exports.getGlobalPayMerchantName = function () {
    return require('dw/system/Site').current.getCustomPreferenceValue('gloabalPayMerchantName');
};

/**
* Gets the Global pay Merchant Site ID from Site Preferences.
*
* @returns {string} Merchant Site ID.
*/
exports.getGlobalPayMerchantSiteID = function () {
    return require('dw/system/Site').current.getCustomPreferenceValue('globalPayMerchantSiteId');
};

/**
* Gets the Global pay Merchant Key from Site Preferences.
*
* @returns {password} Merchant Key.
*/
exports.getGlobalPayMerchantKey = function () {
    return require('dw/system/Site').current.getCustomPreferenceValue('globalPayMerchantKey');
};

/**
* Gets the Global pay Web API Key from Site Preferences.
*
* @returns {string} Web API Key.
*/
exports.getGlobalPayWebApiKey = function () {
    return require('dw/system/Site').current.getCustomPreferenceValue('globalPayWebApiKey');
};

/**
* Gets the Global pay Capture Mode from Site Preferences.
*
* @returns {boolean} Capture Mode.
*/
exports.getGlobalPayCaptureMode = function () {
    return require('dw/system/Site').current.getCustomPreferenceValue('globalPayImmediateCapture');
};

/**
* Gets the Global pay enabled mode from Site Preferences.
*
* @returns {boolean} Enabled Mode.
*/
exports.isGooglePayEnabled = function () {
    var Site = require('dw/system/Site');
    return Site.current.getCustomPreferenceValue('gpEnabledGooglePay');
};

/**
 * Gets google pay merchant ID required for production
 * @returns {string} Merchant ID
 */
exports.getGooglePayMerchantID = function () {
    var Site = require('dw/system/Site');
    return Site.current.getCustomPreferenceValue('googlePayMerchantID');
};

/**
 * Gets google pay environment mode
 * @returns {string} Google Pay Environment
 */
exports.getGooglePayEnvironment = function () {
    var Site = require('dw/system/Site');
    return Site.current.getCustomPreferenceValue('googlePayEnvironment');
};

/**
 * Gets google pay button color
 * @returns {string} Color
 */
exports.getGooglePayButtonColor = function () {
    var Site = require('dw/system/Site');
    return Site.current.getCustomPreferenceValue('googlePayButtonColor');
};

/**
 * Gets google pay button type. This controls text  with google pay icon
 * @returns {string} Button Type
 */
exports.getGooglePayButtonType = function () {
    var Site = require('dw/system/Site');
    return Site.current.getCustomPreferenceValue('googlePayButtonType');
};

/**
 * Gets google pay button size mode
 * @returns {boolean} Boolean
 */
exports.isEnabledGooglePayCustomSize = function () {
    var Site = require('dw/system/Site');
    return Site.current.getCustomPreferenceValue('isEnabledGooglePayCustomSize');
};

/**
 * Gets Net or Gross indicator
 * @returns {string} 'Net' or 'Gross'
 */
exports.getNetOrGrossIndicator = function () {
    var Site = require('dw/system/Site');
    return Site.current.getCustomPreferenceValue('globalPayNetOrGrossIndicator');
};

/**
 * Gets Debit or Credit indicator
 * @returns {string} 'Debit' or 'Credit'
 */
exports.getDebitOrCreditIndicator = function () {
    var Site = require('dw/system/Site');
    return Site.current.getCustomPreferenceValue('globalPayDebitOrCreditIndicator');
};

/**
 * Gets Ship from Postal Code
 * @returns {string} 'Postal Code'
 */
exports.getShipFromPostalCode = function () {
    var Site = require('dw/system/Site');
    return Site.current.getCustomPreferenceValue('globalPayShipFromPostalCode');
};

/**
 * Gets Destination Country Code
 * @param {string} countryCode - Alpha-2 or country name
 * @returns {string} - ISO Numeric Country Code
 */
exports.getDestinationCountryCode = function (countryCode) {
    var Site = require('dw/system/Site');
    var Logger = require('dw/system/Logger').getLogger('GlobalPay', 'globalpay');

    var destinationCountryCodes = Site.current.getCustomPreferenceValue('globalPayDestinationCountryCode');

    try {
        var countryCodeMapping = JSON.parse(destinationCountryCodes);
        return countryCodeMapping[countryCode] || '';
    } catch (e) {
        Logger.error('Error parsing Destination Country Code: {0}', e.message);
        return '';
    }
};
