const mongoose = require('mongoose');

// კლიენტის ელ. ფოსტის შეცვლის მოთხოვნა: კოდი ახალ მისამართზე იგზავნება და ღია სახით არ ინახება
const emailChangeSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    codeHash: { type: String },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    lastSentAt: { type: Date, required: true },
    windowStartedAt: { type: Date, required: true },
    sendCount: { type: Number, default: 1 },
    purgeAt: { type: Date, required: true, expires: 0 },
  },
  { collection: 'email_changes' }
);

module.exports = mongoose.model('EmailChange', emailChangeSchema);
