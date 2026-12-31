const mongoose = require('mongoose');

/**
 * ერთი კლიენტის პარალელური შეკვეთების რიგში ჩაყენება: ერთსა და იმავე კოდზე ორი ტრანზაქცია ერთსა და იმავე ჩანაწერს ცვლის,
 * ამიტომ ლიმიტს რიგრიგობით ამოწმებს (services/orderInventory.js). რაოდენობა აქედან არ იკითხება.
 */
const promoClaimSchema = new mongoose.Schema({ _id: String, n: { type: Number, default: 0 }, at: Date }, { collection: 'promo_claims' });

module.exports = mongoose.model('PromoClaim', promoClaimSchema);
