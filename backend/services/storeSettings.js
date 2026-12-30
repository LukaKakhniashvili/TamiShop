const StoreSettings = require('../models/StoreSettings');
const { cached } = require('../utils/configCache');
const { loadCategoryTree } = require('./categoryTree');
const { publicStock } = require('./inventory');
const { withAttributes } = require('./productService');

/** პარამეტრები ყოველთვის არსებობს — პირველ მოთხოვნაზე იქმნება ნაგულისხმევი მნიშვნელობებით. დოკუმენტი — ცვლილებისთვის */
const getStoreSettings = async () =>
  (await StoreSettings.findOne({ key: 'store' })) ||
  StoreSettings.findOneAndUpdate({ key: 'store' }, {}, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });

/** იგივე მონაცემი მხოლოდ კითხვისთვის, ქეშიდან; ძველ ჩანაწერში დაკარგულ ველებს ნაგულისხმევი მნიშვნელობა აქვს */
const storeConfig = cached('settings', async () => (await getStoreSettings()).toObject());

/** პროდუქტები მაღაზიისთვის: შიდა რაოდენობების გარეშე (services/inventory.js), ბარათის მახასიათებლებით (services/attributes.js) */
const toPublic = async (products) => {
  if (!products.length) return [];
  const [{ lowStockThreshold }, tree] = await Promise.all([storeConfig(), loadCategoryTree()]);
  return products.map((p) => withAttributes(publicStock(p, lowStockThreshold), tree));
};

module.exports = { toPublic, getStoreSettings, storeConfig };
