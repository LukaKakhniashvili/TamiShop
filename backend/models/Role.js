const mongoose = require('mongoose');

/*
 * თანამშრომლის როლი. autoCreate/autoIndex გამორთულია: კოლექციასა და ინდექსებს მხოლოდ მიგრაცია ქმნის (utils/migrateRoles.js),
 * სერვერის გაშვება ბაზას არ ცვლის.
 */
const roleSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, immutable: true }, // ტექნიკური იდენტიფიკატორი; წაშლილი როლისაც აღარ გამოიყენება ხელახლა
    name: { type: String, required: true, maxlength: 60 }, // ქართული დასახელება
    nameEn: { type: String, default: '', maxlength: 60 },
    nameKey: { type: String, required: true }, // უნიკალურობისთვის: პატარა ასოებით, ზედმეტი სივრცის გარეშე
    description: { type: String, default: '', maxlength: 300 },
    permissions: { type: [String], default: [] }, // ადმინისტრატორისთვის არ გამოიყენება — მას რეესტრის ყველა უფლება აქვს
    isSystem: { type: Boolean, default: false, immutable: true },
    isProtected: { type: Boolean, default: false, immutable: true },
    isActive: { type: Boolean, default: false },
    isDeleted: { type: Boolean, default: false }, // ლოგიკური წაშლა — აუდიტის ბმულები რჩება
    deletedAt: { type: Date },
    version: { type: Number, default: 1 }, // ერთდროული რედაქტირებისგან დაცვა
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser', default: null },
  },
  { timestamps: true, collection: 'roles', autoCreate: false, autoIndex: false }
);
roleSchema.index({ key: 1 }, { unique: true });
roleSchema.index({ nameKey: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });

roleSchema.statics.nameKeyOf = (name) => String(name).trim().replace(/\s+/g, ' ').toLowerCase();

module.exports = mongoose.model('Role', roleSchema);
