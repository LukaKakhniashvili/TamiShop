const mongoose = require('mongoose');

/** მიტოვებული კალათა: ერთი ჩანაწერი კალათის ერთ მდგომარეობაზე. მხოლოდ ანგარიშიანი კლიენტის; სტუმრის კალათა სერვერზე არ ინახება */
const cartRecoverySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    cartUpdatedAt: { type: Date, required: true },
    // open → recovered (იყიდა) | removed (დაცალა) | resumed (შეცვალა) | expired
    status: { type: String, enum: ['open', 'recovered', 'removed', 'resumed', 'expired'], default: 'open' },
    items: { type: [new mongoose.Schema({ product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' }, variantId: mongoose.Schema.Types.ObjectId, name: String, nameEn: String, quantity: Number, price: Number }, { _id: false })], default: [] },
    value: { type: Number, default: 0 },
    reminders: { type: Number, default: 0 },
    lastReminderAt: { type: Date, default: null },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    recoveredValue: { type: Number, default: 0 },
    closedAt: Date,
  },
  { timestamps: true, collection: 'cart_recoveries' }
);
cartRecoverySchema.index({ user: 1, cartUpdatedAt: 1 }, { unique: true });
cartRecoverySchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('CartRecovery', cartRecoverySchema);
