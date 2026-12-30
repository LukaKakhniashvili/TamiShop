const mongoose = require('mongoose');

/** გვერდის შიგთავსი ორ ენაზე; HTML სანიტიზებულია (utils/sanitize.js) */
const CONTENT = {
  title: { type: String, default: '', trim: true, maxlength: 150 },
  titleEn: { type: String, default: '', trim: true, maxlength: 150 },
  content: { type: String, default: '', maxlength: 200000 },
  contentEn: { type: String, default: '', maxlength: 200000 },
  metaTitle: { type: String, default: '', trim: true, maxlength: 150 },
  metaTitleEn: { type: String, default: '', trim: true, maxlength: 150 },
  metaDescription: { type: String, default: '', trim: true, maxlength: 300 },
  metaDescriptionEn: { type: String, default: '', trim: true, maxlength: 300 },
};
const staffRef = { staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser' }, name: String };

/*
 * რედაქტირება მხოლოდ draft-ს ცვლის; საიტზე ჩანს published — ბოლო გამოქვეყნებული ასლი. ყოველი გამოქვეყნება ახალ ვერსიას ქმნის
 * (PageRevision): შეკვეთაში ჩაწერილი თანხმობა ვერსიას მიუთითებს, ამიტომ ვერსიის ტექსტი აღარ იცვლება.
 */
const pageSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, match: [/^[a-z0-9]+(-[a-z0-9]+)*$/, 'მისამართი: პატარა ლათინური ასოები, ციფრები და დეფისი'], maxlength: 80 },
    status: { type: String, enum: ['draft', 'published', 'archived'], default: 'draft' },
    draft: { type: new mongoose.Schema(CONTENT, { _id: false }), required: true },
    published: { type: new mongoose.Schema(CONTENT, { _id: false }), default: undefined },
    hasChanges: { type: Boolean, default: true }, // draft განსხვავდება გამოქვეყნებულისგან
    version: { type: Number, default: 0 },
    publishedAt: Date,
    order: { type: Number, default: 0 },
    inFooter: { type: Boolean, default: true },
    inHeader: { type: Boolean, default: false },
    checkoutAcknowledgement: { type: Boolean, default: false }, // შეკვეთისას მყიდველი ამ გვერდს ეთანხმება
    createdBy: staffRef,
    updatedBy: staffRef,
  },
  { timestamps: true, collection: 'pages' }
);
require('../utils/configCache').invalidates(pageSchema, 'pages');

const revisionSchema = new mongoose.Schema(
  { page: { type: mongoose.Schema.Types.ObjectId, ref: 'Page', required: true }, version: { type: Number, required: true }, slug: String, content: { type: new mongoose.Schema(CONTENT, { _id: false }) }, publishedBy: staffRef, at: { type: Date, default: Date.now } },
  { collection: 'page_revisions' }
);
revisionSchema.index({ page: 1, version: -1 }, { unique: true });

module.exports = mongoose.model('Page', pageSchema);
module.exports.PageRevision = mongoose.model('PageRevision', revisionSchema);
module.exports.CONTENT_FIELDS = Object.keys(CONTENT);
