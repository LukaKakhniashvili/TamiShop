const mongoose = require('mongoose');

/** შემოწმებული ფაილის მოკლევადიანი გეგმა. შესრულებისას ყველაფერი თავიდან ითვლება; კლიენტი მხოლოდ _id-ს აგზავნის */
const planSchema = new mongoose.Schema(
  {
    staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser', required: true },
    status: { type: String, enum: ['ready', 'invalid', 'used'], required: true },
    mode: { type: String, required: true },
    fileName: String,
    format: String,
    fileHash: String,
    records: { type: String, required: true }, // წაკითხული სტრიქონები (JSON); თვითონ ფაილი არ ინახება
    signature: String, // ნაჩვენები ცვლილებების ანაბეჭდი
    summary: Object,
    issues: { type: [Object], default: [] },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, collection: 'import_plans' }
);
planSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('ImportPlan', planSchema);
