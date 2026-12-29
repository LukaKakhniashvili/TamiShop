const mongoose = require('mongoose');

/** ბრაუზერი, რომელზეც პაროლის შემდეგ კოდი 30 დღე აღარ მოითხოვება. ტოკენი HttpOnly cookie-შია, აქ — მხოლოდ ჰეში */
const staffTrustedDeviceSchema = new mongoose.Schema(
  {
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    browser: { type: String, default: '' },
    os: { type: String, default: '' },
    lastUsedAt: { type: Date },
    // ვადა და გაუქმება ყოველ შესვლაზე მოწმდება; TTL მხოლოდ ძველ ჩანაწერებს ასუფთავებს
    expiresAt: { type: Date, required: true, expires: 7 * 24 * 3600 },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'staff_trusted_devices' }
);

module.exports = mongoose.model('StaffTrustedDevice', staffTrustedDeviceSchema);
