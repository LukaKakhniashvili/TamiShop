const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const addressSchema = new mongoose.Schema(
  {
    city: { type: String, default: "" },
    street: { type: String, default: "" },
    postalCode: { type: String, default: "" },
  },
  { _id: false },
);

const savedAddressSchema = new mongoose.Schema({
  label: { type: String, default: "", trim: true, maxlength: 40 },
  firstName: { type: String, default: "", trim: true },
  lastName: { type: String, default: "", trim: true },
  phone: { type: String, default: "", trim: true },
  city: { type: String, required: true, trim: true },
  street: { type: String, required: true, trim: true },
  details: { type: String, default: "", trim: true },
  postalCode: { type: String, default: "", trim: true },
  // სტრუქტურირებული ველები; ძველ მისამართებს მხოლოდ city, street და details აქვთ
  country: { type: String, default: "", trim: true },
  region: { type: String, default: "", trim: true },
  locationId: { type: String, default: "" }, // მიწოდების ლოკაცია (ქალაქი ან უბანი)
  building: { type: String, default: "", trim: true },
  apartment: { type: String, default: "", trim: true },
  floor: { type: String, default: "", trim: true },
  instructions: { type: String, default: "", trim: true, maxlength: 500 },
  isDefault: { type: Boolean, default: false },
});

const cartLineSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    variantId: { type: mongoose.Schema.Types.ObjectId, default: null },
    quantity: { type: Number, required: true, min: 1, max: 99 },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true, trim: true, default: "" },
    lastName: { type: String, trim: true, default: "" },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: { type: String, select: false },
    // იცვლება მხოლოდ SMS კოდით დადასტურების შემდეგ (services/phoneVerification.js).
    // ძველ ანგარიშებზე phoneVerified არ არის, მაგრამ მათი ნომერი მოქმედია
    phone: { type: String, default: "" },
    phoneVerified: { type: Boolean, default: false },
    phoneVerifiedAt: { type: Date },
    address: { type: addressSchema, default: () => ({}) },

    // Google-based auth (no password needed for MVP)
    googleId: { type: String, unique: true, sparse: true },
    avatar: { type: String, default: "" },

    // მხოლოდ ისტორიული: ადრე აქვე ინახებოდნენ თანამშრომლებიც. ახლა ისინი StaffUser-შია, ხოლო ძველი
    // admin/manager ჩანაწერი კლიენტად აღარ მოქმედებს (CUSTOMERS). უფლებას ეს ველი არსად იძლევა
    role: { type: String, enum: ["customer", "admin", "manager"], default: "customer", immutable: true },

    isActive: { type: Boolean, default: true },

    addresses: { type: [savedAddressSchema], default: [] },
    cart: { type: [cartLineSchema], default: [] },
    cartUpdatedAt: { type: Date }, // მიტოვებული კალათისთვის; ამ ველის გარეშე კალათის დრო უცნობია
    lastActiveAt: { type: Date },
    recentlyViewed: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Product" }], default: [] },
    notificationPreferences: {
      orderUpdates: { type: Boolean, default: true },
      promotions: { type: Boolean, default: false },
      sms: { type: Boolean, default: false }, // შეკვეთის SMS; მუშაობს მხოლოდ გამართული SMS სერვისით
    },

    // მარკეტინგული თანხმობა: არხიც და თემაც მხოლოდ კლიენტის აშკარა არჩევანით. ცარიელი — თანხმობა არ არის.
    // ისტორია: consent_records (services/marketing/consent.js)
    marketingConsent: { type: Object, default: undefined },
    // შიდა მონაცემი: კლიენტის API-ში არასდროს ხვდება (select: false)
    crm: { type: new mongoose.Schema({ tags: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: "CustomerTag" }], default: [] } }, { _id: false }), select: false },

    // Tokens issued before this moment are rejected (middleware/auth.js)
    passwordChangedAt: { type: Date },
    resetTokenHash: { type: String, select: false },
    resetTokenExpiresAt: { type: Date, select: false },
  },
  { timestamps: true },
);

userSchema.pre("save", async function () {
  if (!this.isModified("password") || !this.password) return;
  if (!this.isNew) this.passwordChangedAt = new Date();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.matchPassword = async function (enteredPassword) {
  // Google-only accounts have no password
  if (!this.password || typeof enteredPassword !== "string") return false;
  return await bcrypt.compare(enteredPassword, this.password);
};

userSchema.index({ createdAt: -1 });
userSchema.index({ "crm.tags": 1 }, { sparse: true });
userSchema.index({ cartUpdatedAt: 1 }, { sparse: true });

// კლიენტის ანგარიშების ფილტრი — ყოველი ძებნა კლიენტის დომენში ამას იყენებს
userSchema.statics.CUSTOMERS = Object.freeze({ role: { $in: ["customer", null] } });

// Secrets never leave the server, whichever controller serialises the document
userSchema.set("toJSON", {
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.resetTokenHash;
    delete ret.resetTokenExpiresAt;
    delete ret.crm;
    return ret;
  },
});

module.exports = mongoose.model("User", userSchema);
