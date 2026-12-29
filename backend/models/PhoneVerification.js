const mongoose = require('mongoose');

/*
 * ტელეფონის დადასტურების მოთხოვნა — ერთი ჩანაწერი მომხმარებელზე. დაუდასტურებელი ნომერი მხოლოდ აქ ინახება;
 * User.phone იცვლება მხოლოდ კოდის დადასტურების შემდეგ (services/phoneVerification.js).
 */
const phoneVerificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  // ყოველი გაგზავნა ახალ requestId-ს ქმნის — წინა მოთხოვნა და კოდი უქმდება
  requestId: { type: String, required: true },
  purpose: { type: String, enum: ['register', 'change'], required: true },
  phone: { type: String, required: true },
  // ანგარიშის ნომერი მოთხოვნის მომენტში: თუ ამასობაში შეიცვალა, დადასტურება აღარ მოქმედებს
  previousPhone: { type: String, default: '' },
  // იშლება დადასტურებისას და გაუქმებისას — კოდი მეორედ ვეღარ გამოიყენება
  codeHash: { type: String },
  expiresAt: { type: Date, required: true },
  attempts: { type: Number, default: 0 },
  // გაგზავნის ლიმიტები; გაუქმება ან სხვა ნომერი მათ არ ანულებს
  lastSentAt: { type: Date, required: true },
  windowStartedAt: { type: Date, required: true },
  sendCount: { type: Number, default: 0 },
  purgeAt: { type: Date, required: true, expires: 0 },
});

module.exports = mongoose.model('PhoneVerification', phoneVerificationSchema);
