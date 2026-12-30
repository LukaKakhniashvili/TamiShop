const StoreSettings = require('../models/StoreSettings');
const { loadCategoryTree } = require('./categoryTree');
const { publicStock } = require('./inventory');
const { withAttributes } = require('./productService');

/** პარამეტრები ყოველთვის არსებობს — პირველ მოთხოვნაზე იქმნება ნაგულისხმევი მნიშვნელობებით */
const getStoreSettings = async () =>
  (await StoreSettings.findOne({ key: 'store' })) ||
  StoreSettings.findOneAndUpdate({ key: 'store' }, {}, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });

const getActiveDeliveryMethods = async () => (await getStoreSettings()).toObject().deliveryMethods.filter((m) => m.isActive);

const deliveryCost = (method, subtotal) => (method.freeFrom !== null && method.freeFrom !== undefined && subtotal >= method.freeFrom ? 0 : method.cost);

/** პროდუქტები მაღაზიისთვის: შიდა რაოდენობების გარეშე (services/inventory.js), ბარათის მახასიათებლებით (services/attributes.js) */
const toPublic = async (products) => {
  if (!products.length) return [];
  const [{ lowStockThreshold }, tree] = await Promise.all([getStoreSettings(), loadCategoryTree()]);
  return products.map((p) => withAttributes(publicStock(p, lowStockThreshold), tree));
};

module.exports = { toPublic, getStoreSettings, getActiveDeliveryMethods, deliveryCost };
