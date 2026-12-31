const mongoose = require('mongoose');

/** გაგზავნის ისტორია (ელ. ფოსტა, SMS). სრული მისამართი და ტექსტი არ ინახება — მიმღები გაგზავნისას შეკვეთიდან ან ანგარიშიდან იკითხება */
const notificationDeliverySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true }, // იგივე გასაღები გადაეცემა პროვაიდერს
    event: { type: String, required: true },
    channel: { type: String, enum: ['email', 'sms', 'in_app'], required: true },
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
    // queued → processing → sent | captured | retry (დაგეგმილი განმეორება) | failed | skipped. sent — პროვაიდერმა მიიღო, მიმღებამდე მისვლას არ ნიშნავს
    status: { type: String, enum: ['queued', 'processing', 'sent', 'captured', 'retry', 'failed', 'skipped'], default: 'queued' },
    category: { type: String, enum: ['transactional', 'marketing'], default: 'transactional' },
    campaign: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketingCampaign' },
    attempts: { type: Number, default: 0 },
    manualRetries: { type: Number, default: 0 },
    sentAt: Date,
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
notificationDeliverySchema.index({ user: 1, category: 1, createdAt: -1 });
notificationDeliverySchema.index({ lastAttemptAt: 1 });
notificationDeliverySchema.index({ campaign: 1, status: 1 }, { partialFilterExpression: { campaign: { $exists: true } } });

module.exports = mongoose.model('NotificationDelivery', notificationDeliverySchema);
