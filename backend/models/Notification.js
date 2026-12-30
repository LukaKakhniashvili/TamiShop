const mongoose = require('mongoose');

/** შეტყობინება აპლიკაციაში. კლიენტისა მხოლოდ მისია (user); თანამშრომლისას მხოლოდ permission-ის მფლობელი ხედავს */
const notificationSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    audience: { type: String, enum: ['customer', 'staff'], required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    permission: { type: String },
    event: { type: String, required: true },
    severity: { type: String, enum: ['info', 'warning'], default: 'info' },
    title: { type: String, required: true, maxlength: 200 },
    titleEn: { type: String, default: '', maxlength: 200 },
    body: { type: String, default: '', maxlength: 1000 },
    bodyEn: { type: String, default: '', maxlength: 1000 },
    link: { type: new mongoose.Schema({ type: { type: String, enum: ['order', 'return', 'transaction', 'refund', 'inventory', 'delivery', 'account'] }, id: String }, { _id: false }) },
    readAt: { type: Date, default: null },
    readBy: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser' }], default: undefined },
    createdAt: { type: Date, default: Date.now, expires: 365 * 24 * 60 * 60 },
  },
  { collection: 'notifications' }
);
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, readAt: 1 });
notificationSchema.index({ audience: 1, permission: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
