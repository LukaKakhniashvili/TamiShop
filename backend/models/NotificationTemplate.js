const mongoose = require('mongoose');

/** ნაგულისხმევი ტექსტის ცვლილება. ჩანაწერი არ არსებობს — მოქმედებს constants/notifications.js */
const content = { subject: { type: String, default: '', maxlength: 200 }, subjectEn: { type: String, default: '', maxlength: 200 }, body: { type: String, default: '', maxlength: 10000 }, bodyEn: { type: String, default: '', maxlength: 10000 } };
const notificationTemplateSchema = new mongoose.Schema(
  {
    event: { type: String, required: true },
    channel: { type: String, enum: ['in_app', 'email', 'sms'], required: true },
    ...content,
    isActive: { type: Boolean, default: true },
    version: { type: Number, default: 1 },
    updatedBy: { staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser' }, name: String },
    history: { type: [new mongoose.Schema({ version: Number, ...content, isActive: Boolean, at: Date, name: String }, { _id: false })], default: [] }, // ბოლო 20
  },
  { timestamps: true, collection: 'notification_templates' }
);
notificationTemplateSchema.index({ event: 1, channel: 1 }, { unique: true });

module.exports = mongoose.model('NotificationTemplate', notificationTemplateSchema);
