const { FEATURES } = require('../models/StoreSettings');
const { httpError } = require('../utils/helpers');
const { storeConfig } = require('./storeSettings');

/** ჩართულია თუ არა მოდული (პარამეტრები → მოდულები) */
const isFeatureEnabled = async (key) => {
  if (!Object.hasOwn(FEATURES, key)) throw new Error(`უცნობი მოდული: ${key}`);
  return (await storeConfig()).features[key] !== false;
};
const assertFeature = async (key) => {
  if (!(await isFeatureEnabled(key))) throw httpError(403, 'ეს ფუნქცია დროებით გამორთულია', { code: 'FEATURE_DISABLED', feature: key });
};
/** route-ის დაცვა: მაღაზიის endpoint-ები, რომლებიც მოდულს ეკუთვნის */
const requireFeature = (key) => (req, res, next) => assertFeature(key).then(() => next(), next);

module.exports = { isFeatureEnabled, assertFeature, requireFeature };
