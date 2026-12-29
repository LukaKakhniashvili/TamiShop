const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

/*
 * თანამშრომელი (ადმინისტრატორი, მენეჯერი). კლიენტისგან (User) სრულიად დამოუკიდებელი ანგარიშია:
 * ერთი და იგივე ელ. ფოსტა ორივეგან შეიძლება არსებობდეს და ერთმანეთს არ უკავშირდება.
 */
const staffSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true, trim: true, maxlength: 100 },
    lastName: { type: String, default: '', trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, select: false },
    // მინიჭებული როლი — წვდომის ერთადერთი წყარო (services/staffAccess.js). ცარიელი: წვდომა არ აქვს
    roleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Role', default: null },
    // როლის გასაღების ასლი მხოლოდ წინა ვერსიაზე დასაბრუნებლად; ახალი კოდი მას წვდომისთვის არ კითხულობს
    role: { type: String },
    isActive: { type: Boolean, default: true },
    // დროებითი პაროლი: სანამ არ შეიცვლება, სხვა არცერთი მოქმედება არ სრულდება (middleware/auth.js)
    mustChangePassword: { type: Boolean, default: false },
    lastLoginAt: { type: Date },
    // ორეტაპიანი ავტორიზაცია (services/staffMfa.js). საიდუმლო დაშიფრულია, კოდები — ჰეშით; API-ში არასდროს ბრუნდება
    mfaEnabled: { type: Boolean, default: false },
    mfaEnrolledAt: { type: Date },
    mfaLastVerifiedAt: { type: Date },
    mfaSecretEncrypted: { type: String, select: false },
    mfaLastCounter: { type: Number, select: false }, // ბოლო მიღებული კოდის ინტერვალი — კოდი მეორედ არ მიიღება
    mfaRecoveryCodeHashes: { type: [String], default: undefined, select: false },
    mfaEnrollmentCode: { type: new mongoose.Schema({ hash: String, expiresAt: Date }, { _id: false }), select: false },
    mfaThrottle: { type: new mongoose.Schema({ count: Number, until: Date }, { _id: false }), select: false },
    passwordThrottle: { type: new mongoose.Schema({ count: Number, until: Date }, { _id: false }), select: false }, // services/confirmation.js
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser', default: null },
    // გადმოტანილია ძველი User კოლექციიდან (utils/migrateStaff.js); _id იგივეა, რომ აუდიტის ჩანაწერები არ გაწყდეს
    migratedAt: { type: Date },
  },
  { timestamps: true, collection: 'staff_users' }
);

staffSchema.pre('save', async function () {
  if (this.isModified('password') && this.password) this.password = await bcrypt.hash(this.password, 10);
});

// ანგარიშის არარსებობისას შედარება მაინც სრულდება — პასუხის დრო არ უნდა ამჟღავნებდეს, არსებობს თუ არა ის
const DUMMY_HASH = bcrypt.hashSync('no-such-account', 10);
staffSchema.statics.passwordMatches = (staff, password) => bcrypt.compare(password, staff?.password || DUMMY_HASH).then((ok) => ok && Boolean(staff?.password));

const MFA_PRIVATE = ['mfaSecretEncrypted', 'mfaLastCounter', 'mfaRecoveryCodeHashes', 'mfaEnrollmentCode', 'mfaThrottle', 'passwordThrottle'];
staffSchema.set('toJSON', {
  transform: (doc, ret) => {
    for (const field of ['password', '__v', ...MFA_PRIVATE]) delete ret[field];
    return ret;
  },
});

module.exports = mongoose.model('StaffUser', staffSchema);
