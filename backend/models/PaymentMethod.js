const mongoose = require('mongoose');
const { PAYMENT_BANKS, PAYMENT_METHODS, CURRENCY } = require('../constants/checkout');
const { invalidates } = require('../utils/configCache');

const text = { type: String, default: '', trim: true, maxlength: 2000 };

/*
 * გადახდის მეთოდის პარამეტრები. code მხოლოდ კოდში განხორციელებული მეთოდია: ახალი მეთოდი ან ბანკი პანელიდან ვერ იქმნება.
 * ბანკის მისამართები და გასაღებები აქ არასდროს ინახება — ისინი მხოლოდ სერვერის გარემოს ცვლადებშია.
 */
const paymentMethodSchema = new mongoose.Schema(
  {
    code: { type: String, enum: Object.keys(PAYMENT_METHODS), required: true, unique: true },
    name: { ...text, required: [true, 'სახელი სავალდებულოა'], maxlength: 100 },
    nameEn: { ...text, maxlength: 100 },
    description: { ...text, maxlength: 300 },
    descriptionEn: { ...text, maxlength: 300 },
    instructions: text,
    instructionsEn: text,
    // მხოლოდ ბარათისთვის: რომელი ბანკი ჩანს და რა რიგით
    banks: { type: [{ type: String, enum: Object.keys(PAYMENT_BANKS) }], default: undefined },
    deliveryMethods: { type: [String], default: [] }, // მიწოდების მეთოდების კოდები; ცარიელი — ყველა
    minAmount: { type: Number, default: null, min: 0 },
    maxAmount: { type: Number, default: null, min: 0 },
    currency: { type: String, enum: [CURRENCY], default: CURRENCY },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'payment_methods' }
);
invalidates(paymentMethodSchema, 'payment-methods');

module.exports = mongoose.model('PaymentMethod', paymentMethodSchema);
