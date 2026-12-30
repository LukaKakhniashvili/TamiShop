const mongoose = require('mongoose');

/** ვინ რა მოქმედება შეასრულა პანელში. მოთხოვნის შინაარსი არ ინახება (შეიძლება პაროლს შეიცავდეს) */
const staffAuditSchema = new mongoose.Schema(
  {
    // system — სერვერის ბრძანება (npm run ...), რომელსაც ანგარიში არ აქვს
    system: { type: Boolean },
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser', required() { return !this.system; }, index: true },
    staffName: { type: String, default: '' },
    action: { type: String, required: true }, // endpoint-ის სახელი, მაგ. product-update
    target: { type: String, default: '', index: true },
    details: { type: String, default: '', maxlength: 300 }, // მიზეზი, მოწყობილობა; კოდები და საიდუმლოებები — არასდროს
    ip: { type: String, default: '' },
    result: { type: String, enum: ['success', 'denied', 'failed'], default: 'success' },
    requestId: { type: String },
    confirmation: { type: String, enum: ['password', 'password_mfa'] }, // რით დაადასტურა თანამშრომელმა; პაროლი და კოდი არ ინახება
    // როლებისა და უფლებების ცვლილება: რომელი როლი, წინა და ახალი მნიშვნელობები
    role: { type: mongoose.Schema.Types.ObjectId, ref: 'Role' },
    previous: { type: mongoose.Schema.Types.Mixed },
    next: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'staff_audit' }
);
staffAuditSchema.index({ createdAt: -1 });

// ჩანაწერი მხოლოდ ემატება — აპლიკაცია ვერც შეცვლის, ვერც წაშლის
const immutable = () => {
  throw new Error('აუდიტის ჩანაწერი უცვლელია');
};
staffAuditSchema.pre(['updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate', 'findOneAndReplace', 'findOneAndDelete', 'deleteOne', 'deleteMany'], immutable);
staffAuditSchema.pre(['updateOne', 'deleteOne'], { document: true, query: false }, immutable);
staffAuditSchema.pre('save', function () {
  if (!this.isNew) immutable();
});

module.exports = mongoose.model('StaffAudit', staffAuditSchema);
