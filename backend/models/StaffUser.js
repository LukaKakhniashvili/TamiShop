const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { STAFF_ROLES } = require('../constants/staff');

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
    role: { type: String, enum: STAFF_ROLES, required: true },
    isActive: { type: Boolean, default: true },
    // დროებითი პაროლი: სანამ არ შეიცვლება, სხვა არცერთი მოქმედება არ სრულდება (middleware/auth.js)
    mustChangePassword: { type: Boolean, default: false },
    lastLoginAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser', default: null },
    // გადმოტანილია ძველი User კოლექციიდან (utils/migrateStaff.js); _id იგივეა, რომ აუდიტის ჩანაწერები არ გაწყდეს
    migratedAt: { type: Date },
  },
  { timestamps: true, collection: 'staff_users' }
);

staffSchema.pre('save', async function (next) {
  if (this.isModified('password') && this.password) this.password = await bcrypt.hash(this.password, 10);
  next();
});

// ანგარიშის არარსებობისას შედარება მაინც სრულდება — პასუხის დრო არ უნდა ამჟღავნებდეს, არსებობს თუ არა ის
const DUMMY_HASH = bcrypt.hashSync('no-such-account', 10);
staffSchema.statics.passwordMatches = (staff, password) => bcrypt.compare(password, staff?.password || DUMMY_HASH).then((ok) => ok && Boolean(staff?.password));

staffSchema.set('toJSON', {
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.model('StaffUser', staffSchema);
