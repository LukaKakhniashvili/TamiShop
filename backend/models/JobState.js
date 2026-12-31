const mongoose = require('mongoose');

/** ფონური სამუშაოს მდგომარეობა (services/jobs.js). ბაზაშია, რომ გადატვირთვა და რამდენიმე პროცესი განრიგს არ არღვევდეს */
const jobStateSchema = new mongoose.Schema(
  {
    _id: { type: String },
    owner: { type: String, default: '' },
    lockedUntil: { type: Date, default: null },
    lastStartedAt: Date,
    lastFinishedAt: Date,
    lastSuccessAt: Date,
    durationMs: Number,
    lastResult: { type: Object, default: {} }, // მხოლოდ რაოდენობები
    lastError: { type: String, default: '', maxlength: 200 },
    runs: { type: Number, default: 0 },
    failures: { type: Number, default: 0 },
    failuresInRow: { type: Number, default: 0 },
  },
  { collection: 'job_states' }
);

module.exports = mongoose.model('JobState', jobStateSchema);
