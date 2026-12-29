const mongoose = require('mongoose');

/**
 * შესვლის შეზღუდული, ერთჯერადი ეტაპი პაროლსა და სრულ სესიას შორის. პანელის API-ზე უფლებას არ იძლევა.
 * _id — ტოკენის ჰეში; თვითონ ტოკენი მხოლოდ ბრაუზერის მეხსიერებაშია.
 */
const staffMfaChallengeSchema = new mongoose.Schema(
  {
    _id: { type: String },
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser', required: true, index: true },
    purpose: { type: String, enum: ['verify', 'enroll'], required: true },
    attempts: { type: Number, default: 0 },
    // მხოლოდ enroll
    replace: { type: Boolean, default: false }, // არსებული authenticator-ის შეცვლა — მხოლოდ სრული სესიიდან, ხელახალი შემოწმებით
    identityVerified: { type: Boolean, default: false },
    emailCodeHash: { type: String },
    emailCodeExpiresAt: { type: Date },
    emailSends: { type: Number, default: 0 },
    emailSentAt: { type: Date },
    secretEncrypted: { type: String },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'staff_mfa_challenges' }
);

module.exports = mongoose.model('StaffMfaChallenge', staffMfaChallengeSchema);
