const mongoose = require('mongoose');

/** ვინ რა მოქმედება შეასრულა პანელში. მოთხოვნის შინაარსი არ ინახება (შეიძლება პაროლს შეიცავდეს) */
const staffAuditSchema = new mongoose.Schema(
  {
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser', required: true, index: true },
    staffName: { type: String, default: '' },
    action: { type: String, required: true }, // endpoint-ის სახელი, მაგ. product-update
    target: { type: String, default: '', index: true },
    details: { type: String, default: '', maxlength: 300 }, // მიზეზი, მოწყობილობა; კოდები და საიდუმლოებები — არასდროს
    ip: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'staff_audit' }
);
staffAuditSchema.index({ createdAt: -1 });

module.exports = mongoose.model('StaffAudit', staffAuditSchema);
