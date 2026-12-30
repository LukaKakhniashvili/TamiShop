const mongoose = require('mongoose');

/** გაგზავნის ისტორია (ელ. ფოსტა, SMS). სრული მისამართი და ტექსტი არ ინახება — მიმღები გაგზავნისას შეკვეთიდან ან ანგარიშიდან იკითხება */
const notificationDeliverySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true }, // იგივე გასაღები გადაეცემა პროვაიდერს
    event: { type: String, required: true },
    channel: { type: String, enum: ['email', 'sms'], required: true },
    recipient: { type: String, default: '' }, // დაფარული: ნ***@example.com
    language: { type: String, enum: ['ka', 'en'], default: 'ka' },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    orderNumber: { type: String, default: '' },
    returnRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'ReturnRequest' },
    returnNumber: { type: String, default: '' },
    data: { type: Object, default: {} },
    templateVersion: { type: Number, default: 0 },
    // captured — სატესტო რეჟიმი: შეტყობინება გარეთ არ გასულა
    status: { type: String, enum: ['queued', 'sent', 'captured', 'failed', 'skipped'], default: 'queued' },
    attempts: { type: Number, default: 0 },
    lastAttemptAt: Date,
    nextAttemptAt: { type: Date, default: Date.now },
    lockedUntil: Date,
    error: { type: String, default: '', maxlength: 100 },
  },
  { timestamps: true, collection: 'notification_deliveries' }
);
notificationDeliverySchema.index({ status: 1, nextAttemptAt: 1 });
notificationDeliverySchema.index({ createdAt: -1 });
notificationDeliverySchema.index({ order: 1 }, { sparse: true });

module.exports = mongoose.model('NotificationDelivery', notificationDeliverySchema);
