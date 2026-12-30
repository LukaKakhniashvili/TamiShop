const mongoose = require('mongoose');

/** ბანკის შეტყობინებების ჟურნალი: დუბლიკატები და უარყოფილი callback-ები ჩანს. სხეული არ ინახება — მხოლოდ მისი hash */
const paymentEventSchema = new mongoose.Schema(
  {
    _id: { type: String }, // sha256(provider + სხეული)
    provider: { type: String, required: true },
    sessionId: { type: String, default: '', index: true },
    result: { type: String, default: 'received' }, // received | processed | ignored | unknown_session | invalid_signature | error
    count: { type: Number, default: 1 },
    lastAt: { type: Date, default: Date.now, expires: 90 * 24 * 60 * 60 },
  },
  { timestamps: true, collection: 'payment_events' }
);

module.exports = mongoose.model('PaymentEvent', paymentEventSchema);
