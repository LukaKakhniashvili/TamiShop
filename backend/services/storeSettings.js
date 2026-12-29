const StoreSettings = require('../models/StoreSettings');

/** პარამეტრები ყოველთვის არსებობს — პირველ მოთხოვნაზე იქმნება ნაგულისხმევი მნიშვნელობებით */
const getStoreSettings = async () =>
  (await StoreSettings.findOne({ key: 'store' })) ||
  StoreSettings.findOneAndUpdate({ key: 'store' }, {}, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });

const getActiveDeliveryMethods = async () => (await getStoreSettings()).toObject().deliveryMethods.filter((m) => m.isActive);

const deliveryCost = (method, subtotal) => (method.freeFrom !== null && method.freeFrom !== undefined && subtotal >= method.freeFrom ? 0 : method.cost);

module.exports = { getStoreSettings, getActiveDeliveryMethods, deliveryCost };
