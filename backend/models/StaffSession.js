const mongoose = require('mongoose');

/** პანელის აქტიური სესია. ჩანაწერის წაშლა ტოკენს მაშინვე აუქმებს (გასვლა, დეაქტივაცია, პაროლის განახლება) */
const staffSessionSchema = new mongoose.Schema(
  {
    _id: { type: String },
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser', required: true, index: true },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '' },
    // ტოკენი მხოლოდ ორეტაპიანი ავტორიზაციის შემდეგ გაიცემა; ამ ველის გარეშე სესია არ მოქმედებს
    mfaVerifiedAt: { type: Date },
    mfaMethod: { type: String, enum: ['totp', 'recovery', 'device', 'enroll'] },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'staff_sessions' }
);

module.exports = mongoose.model('StaffSession', staffSessionSchema);
