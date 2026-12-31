const mongoose = require('mongoose');

/** შეტყობინება აპლიკაციაში. კლიენტისა მხოლოდ მისია (user); თანამშრომლისას მხოლოდ permission-ის მფლობელი ხედავს */
const notificationSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    audience: { type: String, enum: ['customer', 'staff'], required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    permission: { type: String },
    event: { type: String, required: true },
    severity: { type: String, enum: ['info', 'warning'], default: 'info' },
    title: { type: String, required: true, maxlength: 200 },
    titleEn: { type: String, default: '', maxlength: 200 },
    body: { type: String, default: '', maxlength: 1000 },
    bodyEn: { type: String, default: '', maxlength: 1000 },
    link: { type: new mongoose.Schema({ type: { type: String, enum: ['order', 'return', 'transaction', 'refund', 'inventory', 'delivery', 'account', 'product', 'cart', 'offer', 'page'] }, id: String }, { _id: false }) },
    readAt: { type: Date, default: null },
    readBy: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser' }], default: undefined },
    // შენახვის ვადა პარამეტრებშია და სამუშაო შლის (services/notifications/retention.js). ვადიანი ინდექსი აღარ იქმნება:
    // ის წინა ვერსიის შეტყობინებებსაც წაშლიდა. ბაზაში დარჩენილ ინდექსს მიგრაცია ხსნის (npm run migrate:business)
    createdAt: { type: Date, default: Date.now },
  },
  { collection: 'notifications' }
);
// კოლექციაში წინა ვერსიის შეტყობინებებიცაა, key-ის გარეშე: უნიკალურობა მხოლოდ ტექსტურ key-ს ეხება.
// $gt: '' და არა $type: 'string' — მეორეს შემთხვევაში key-ით ძებნა ინდექსს ვერ იყენებს
notificationSchema.index({ key: 1 }, { unique: true, partialFilterExpression: { key: { $gt: '' } } });
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, readAt: 1 });
notificationSchema.index({ audience: 1, permission: 1, createdAt: -1 });
notificationSchema.index({ audience: 1, createdAt: 1 });
// წინა ვერსიის ჩანაწერები (services/notifications/legacy.js)
notificationSchema.index({ recipient: 1, createdAt: -1 }, { partialFilterExpression: { recipient: { $exists: true } } });

module.exports = mongoose.model('Notification', notificationSchema);
