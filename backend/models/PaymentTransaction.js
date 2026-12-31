const mongoose = require('mongoose');
const { CURRENCY, PAYMENT_BANKS, PAYMENT_METHODS } = require('../constants/checkout');

/** კანონიკური მდგომარეობები; პროვაიდერის სტატუსები მათზე აისახება (services/ledger.js) */
const TRANSACTION_STATUSES = ['pending', 'processing', 'paid', 'failed', 'cancelled', 'expired', 'partially_refunded', 'refunded'];
const EXCEPTIONS = ['late_payment', 'duplicate_payment', 'amount_mismatch', 'currency_mismatch', 'reference_mismatch'];
const minor = { type: Number, default: 0, min: 0, validate: Number.isInteger };

/*
 * გადახდის ჟურნალი: თითო მცდელობა — ერთი ჩანაწერი. order.payment მხოლოდ მიმდინარე შეჯამებაა, თანხების წყარო აქ არის.
 * თანხები მთელ თეთრებშია (…Minor). ბარათის ნომერი, კოდი და ბანკის გასაღები არასდროს ინახება.
 */
const transactionSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    kind: { type: String, enum: ['payment', 'exchange_credit'], default: 'payment' },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: { type: String, default: '' },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    method: { type: String, enum: [...Object.keys(PAYMENT_METHODS), 'exchange'], required: true },
    provider: { type: String, enum: Object.keys(PAYMENT_BANKS) },
    mode: { type: String, enum: ['live', 'sandbox'] },
    sessionId: { type: String },
    providerReference: { type: String, default: '' },
    expectedMinor: { ...minor, required: true },
    paidMinor: minor,
    refundedMinor: minor,
    refundPendingMinor: minor, // შექმნილი, ჯერ დაუდასტურებელი დაბრუნებები: ერთსა და იმავე თანხას ორჯერ ვერ დავაბრუნებთ
    creditedMinor: minor, // გაცვლაზე გადატანილი
    creditSource: { type: mongoose.Schema.Types.ObjectId, ref: 'PaymentTransaction' }, // exchange_credit: რომელი ტრანზაქციის თანხით
    currency: { type: String, default: CURRENCY },
    status: { type: String, enum: TRANSACTION_STATUSES, default: 'pending' },
    paidAt: { type: Date },
    failure: { type: String, default: '', maxlength: 200 },
    history: { type: [new mongoose.Schema({ from: String, status: String, at: { type: Date, default: Date.now }, source: String }, { _id: false })], default: [] },
    // გადაწყვეტას საჭიროებს თანამშრომლისგან
    exception: {
      type: new mongoose.Schema({ type: { type: String, enum: EXCEPTIONS }, at: Date, resolvedAt: Date, resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser' }, resolvedByName: String, resolution: String }, { _id: false }),
      default: undefined,
    },
    manual: { type: new mongoose.Schema({ staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser' }, staffName: String, reason: String, at: Date }, { _id: false }), default: undefined },
    origin: { type: String, enum: ['checkout', 'migration'], default: 'checkout' },
  },
  { timestamps: true, collection: 'payment_transactions' }
);
transactionSchema.index({ sessionId: 1 }, { unique: true, partialFilterExpression: { sessionId: { $type: 'string' } } });
transactionSchema.index({ createdAt: -1 });
transactionSchema.index({ paidAt: 1 }, { sparse: true });
transactionSchema.index({ status: 1, createdAt: -1 });
transactionSchema.index({ 'exception.at': 1 }, { sparse: true });

module.exports = mongoose.model('PaymentTransaction', transactionSchema);
module.exports.TRANSACTION_STATUSES = TRANSACTION_STATUSES;
module.exports.EXCEPTIONS = EXCEPTIONS;
