const mongoose = require('mongoose');

/** მარკეტინგული თანხმობის ისტორია: მხოლოდ ემატება. მოქმედი მდგომარეობა — User.marketingConsent */
const consentRecordSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    key: { type: String, required: true }, // services/marketing/consent.js — KEYS
    granted: { type: Boolean, required: true },
    source: { type: String, enum: ['account', 'product_alert', 'unsubscribe_link'], required: true },
    version: { type: String, default: '' }, // თანხმობის ტექსტის ვერსია
    language: { type: String, default: 'ka' },
    at: { type: Date, default: Date.now, immutable: true },
  },
  { collection: 'consent_records' }
);
consentRecordSchema.index({ user: 1, at: -1 });

module.exports = mongoose.model('ConsentRecord', consentRecordSchema);
