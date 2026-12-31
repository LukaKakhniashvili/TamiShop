const mongoose = require('mongoose');
const { CURRENCY } = require('../constants/checkout');

/*
 *   pending      შექმნილია; ხელით დაბრუნება თანამშრომლის დადასტურებას ელოდება
 *   processing   პროვაიდერმა მიიღო, საბოლოო პასუხი ჯერ არ არის
 *   completed / failed / cancelled   საბოლოო
 */
const REFUND_STATUSES = ['pending', 'processing', 'completed', 'failed', 'cancelled'];

const refundSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    idempotencyKey: { type: String, required: true, unique: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: String,
    transaction: { type: mongoose.Schema.Types.ObjectId, ref: 'PaymentTransaction', required: true, index: true },
    returnRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'ReturnRequest', index: true, sparse: true },
    returnNumber: String,
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    channel: { type: String, enum: ['provider', 'manual'], required: true },
    mode: { type: String, enum: ['live', 'sandbox'] },
    amountMinor: { type: Number, required: true, min: 1, validate: Number.isInteger },
    // რისგან შედგება თანხა: ნივთები (შეკვეთის ხაზის ნომრით), მიწოდება და სხვა
    items: { type: [new mongoose.Schema({ line: Number, name: String, sku: String, quantity: Number, amountMinor: Number }, { _id: false })], default: [] },
    deliveryMinor: { type: Number, default: 0 },
    otherMinor: { type: Number, default: 0 },
    currency: { type: String, default: CURRENCY },
    reason: { type: String, required: [true, 'მიუთითეთ დაბრუნების მიზეზი'], trim: true, maxlength: 300 },
    status: { type: String, enum: REFUND_STATUSES, default: 'pending' },
    providerReference: { type: String, default: '', maxlength: 100 },
    failure: { type: String, default: '', maxlength: 200 },
    history: { type: [new mongoose.Schema({ from: String, status: String, at: { type: Date, default: Date.now }, staffName: String }, { _id: false })], default: [] },
    createdBy: { staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser' }, name: String },
    confirmedBy: { staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser' }, name: String, at: Date },
    completedAt: Date,
  },
  { timestamps: true, collection: 'refunds' }
);
refundSchema.index({ status: 1, createdAt: -1 });
refundSchema.index({ completedAt: 1 }, { sparse: true });

module.exports = mongoose.model('Refund', refundSchema);
module.exports.REFUND_STATUSES = REFUND_STATUSES;
