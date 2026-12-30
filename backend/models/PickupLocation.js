const mongoose = require('mongoose');
const { invalidates } = require('../utils/configCache');

const text = { type: String, default: '', trim: true, maxlength: 500 };

// საიდან შეუძლია კლიენტს შეკვეთის თვითონ გატანა
const pickupLocationSchema = new mongoose.Schema(
  {
    name: { ...text, required: [true, 'სახელი სავალდებულოა'], maxlength: 100 },
    nameEn: { ...text, maxlength: 100 },
    address: { ...text, required: [true, 'მისამართი სავალდებულოა'] },
    addressEn: text,
    city: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', default: null },
    phone: { ...text, maxlength: 60 },
    email: { ...text, maxlength: 200 },
    workingHours: text,
    workingHoursEn: text,
    instructions: text,
    instructionsEn: text,
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'pickup_locations' }
);
invalidates(pickupLocationSchema, 'delivery');

module.exports = mongoose.model('PickupLocation', pickupLocationSchema);
