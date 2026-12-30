const mongoose = require('mongoose');
const { PAYMENT_METHODS, PAYMENT_BANKS, PAYMENT_STATUSES } = require('../constants/checkout');
const { ORDER_STATUSES } = require('../constants/orderStatus');

const orderItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    nameEn: { type: String, default: '' }, // ორივე ენის ასლი შეკვეთის მომენტში
    price: { type: Number, required: true },
    // თავდაპირველი ფასი შეკვეთის მომენტში (ფასდაკლების ჩვენებისთვის)
    oldPrice: { type: Number, default: null },
    quantity: { type: Number, required: true, min: 1 },
    variantId: { type: mongoose.Schema.Types.ObjectId, default: null },
    variantLabel: { type: String, default: '' },
    variantLabelEn: { type: String, default: '' },
    sku: { type: String, default: '' },
    image: { type: String, default: '' },
    slug: { type: String, default: '' },
    // true — ამ ხაზზე მარაგი რეალურად ჩამოიჭრა (გაუქმებისას ბრუნდება)
    stockTracked: { type: Boolean, default: false },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    // ადამიანისთვის წაკითხვადი ნომერი (მაგ. AR-260930-4K7QA; ძველებს აქვთ TM-); ძველ შეკვეთებს შეიძლება არ ჰქონდეთ
    orderNumber: { type: String, unique: true, sparse: true },
    // null — ძველი სტუმრის შეკვეთა (ახალი მხოლოდ ანგარიშით იქმნება); წვდომა order access token-ით (services/orderAccess.js)
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    isGuest: { type: Boolean, default: false },
    // კლიენტის გენერირებული გასაღები — ორმაგი გაგზავნისას მეორე შეკვეთა არ იქმნება
    idempotencyKey: { type: String, unique: true, sparse: true },
    items: { type: [orderItemSchema], required: true },
    // itemsTotal + delivery.cost (ძველ შეკვეთებში მხოლოდ ნივთების ჯამი)
    totalPrice: { type: Number, required: true },
    itemsTotal: { type: Number },
    discounts: {
      bundle: { type: Number, default: 0 },
      promo: { type: Number, default: 0 },
      promoCode: { type: String },
    },

    customerInfo: {
      firstName: { type: String, required: true },
      lastName: { type: String, required: true },
      phone: { type: String, required: true },
      email: { type: String, default: '', lowercase: true, trim: true },
      address: {
        city: { type: String, required: true },
        // დეტალური მისამართი: ქუჩა, სახლი, ბინა...
        street: { type: String, required: true },
        details: { type: String, default: '' },
        postalCode: { type: String, default: '' },
      },
      // თუ მიმღები სხვა ადამიანია
      recipient: { name: { type: String, default: '' }, phone: { type: String, default: '' } },
      instructions: { type: String, default: '' },
    },

    delivery: {
      method: { type: String },
      label: { type: String },
      labelEn: { type: String },
      cost: { type: Number, default: 0 },
      estimate: { type: String },
      estimateEn: { type: String },
    },

    // ბარათის მონაცემებს მხოლოდ ბანკი იღებს. აქ ინახება მხოლოდ ბანკის სესიის ID,
    // ტრანზაქციის ID და (თუ ბანკი აბრუნებს) ბარათის ბრენდი/ბოლო 4 ციფრი.
    payment: {
      method: { type: String, enum: Object.keys(PAYMENT_METHODS) },
      status: { type: String, enum: PAYMENT_STATUSES, default: 'pending' },
      provider: { type: String, enum: [...Object.keys(PAYMENT_BANKS), 'mock'] },
      mode: { type: String, enum: ['live', 'sandbox'] },
      sessionId: { type: String, index: true, sparse: true },
      transactionId: { type: String },
      cardBrand: { type: String },
      cardLast4: { type: String },
      paidAt: { type: Date },
      failureReason: { type: String },
      // გადახდა შესრულდა უკვე გაუქმებულ შეკვეთაზე (ძველი სესიით) — თანხა უნდა დაბრუნდეს
      refundRequired: { type: Boolean },
    },

    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: 'pending',
    },

    // აუდიტი: from → status, ვინ და როდის. ძველ ჩანაწერებში მხოლოდ status და at არის
    statusHistory: {
      type: [
        new mongoose.Schema(
          {
            from: String,
            status: String,
            at: { type: Date, default: Date.now },
            actor: { type: String, enum: ['admin', 'customer', 'system'] },
            admin: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser' },
            adminName: String,
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    termsAcceptedAt: { type: Date },

    // შიდა მდგომარეობა — ერთჯერადი ეფექტების დასაცავად (services/orderInventory.js)
    // stockReserved — შეკვეთას მარაგი უჭირავს (რეზერვი ან ჩამოწერა). inventory.state: reserved → deducted | released | restocked | not_returned.
    // ძველ შეკვეთას state არ აქვს: მისი მარაგი შექმნისთანავე ჩამოიწერა, ამიტომ გაუქმებისას ფაქტობრივ რაოდენობას უბრუნდება
    stockReserved: { type: Boolean, default: false },
    inventory: {
      state: { type: String, enum: ['reserved', 'deducted', 'released', 'restocked', 'not_returned'] },
      at: { type: Date },
      reviewReason: { type: String }, // შეუსაბამობა, რომელიც თანამშრომელმა უნდა ნახოს
    },
    salesCounted: { type: Boolean, default: false },
    // გადაუხდელი ბარათის შეკვეთის რეზერვი ამ დრომდე ინახება
    reservationExpiresAt: { type: Date },

    // დადასტურების წერილის მდგომარეობა (წარუმატებლობა შეკვეთაზე გავლენას არ ახდენს)
    notifications: {
      confirmationEmailSentAt: { type: Date },
      confirmationEmailError: { type: String },
    },
  },
  { timestamps: true }
);

orderSchema.index({ createdAt: -1 });
orderSchema.index({ 'discounts.promoCode': 1 }, { sparse: true });
orderSchema.index({ reservationExpiresAt: 1 }, { sparse: true });

module.exports = mongoose.model('Order', orderSchema);
