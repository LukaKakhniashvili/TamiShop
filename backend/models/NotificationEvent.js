const mongoose = require('mongoose');

/*
 * Outbox: ბიზნესმოვლენა იმავე ტრანზაქციაში იწერება, რომელშიც შეკვეთა ან დაბრუნება იცვლება. შეტყობინებების შექმნა და გაგზავნა
 * ცალკეა (services/notifications/outbox.js), ამიტომ წერილის შეცდომა შეკვეთას ვერ აუქმებს. key უნიკალურია: ერთი მოვლენა ორჯერ ვერ შეიქმნება.
 */
const notificationEventSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    event: { type: String, required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    returnRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'ReturnRequest' },
    data: { type: Object, default: {} }, // მხოლოდ არაპერსონალური მნიშვნელობები (სტატუსი, თანხა, ნომერი)
    status: { type: String, enum: ['pending', 'done', 'failed'], default: 'pending' },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    lockedUntil: { type: Date },
    error: { type: String, default: '', maxlength: 200 },
  },
  { timestamps: true, collection: 'notification_events' }
);
notificationEventSchema.index({ status: 1, nextAttemptAt: 1 });
notificationEventSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60, partialFilterExpression: { status: 'done' } });

module.exports = mongoose.model('NotificationEvent', notificationEventSchema);
