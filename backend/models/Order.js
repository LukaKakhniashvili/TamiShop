const mongoose = require('mongoose');
const { PAYMENT_METHODS, PAYMENT_BANKS, PAYMENT_STATUSES } = require('../constants/checkout');
const { ORDER_STATUSES, FULFILLMENT_STATUSES, RETURN_SUMMARIES } = require('../constants/orderStatus');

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
    // ანალიტიკისთვის: შეკვეთის მომენტის კატეგორია და ბრენდი. ძველ შეკვეთებს არ აქვს
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category' },
    brand: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand' },
    discount: { type: Number }, // ხაზის წილი ფასდაკლებაში; მხოლოდ მაშინ, როცა წესი ყველა ნივთს არ ეხება
  },
  { _id: false }
);

const str = { type: String, default: '' };
/** გატანისას საცხოვრებელი მისამართი საჭირო არ არის */
function needsAddress() {
  return this.delivery?.type !== 'pickup';
}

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
      // გამოყენებული წესები; promo მათი ჯამია. ძველ შეკვეთას მხოლოდ promoCode აქვს
      promotions: { type: [new mongoose.Schema({ code: String, title: String, titleEn: String, kind: String, type: { type: String }, amount: Number, automatic: Boolean }, { _id: false })], default: undefined },
      exchange: { type: Number, default: 0 }, // გაცვლა: დაბრუნებული ნივთების ღირებულება, რომელიც ამ შეკვეთას ეკლება
    },

    customerInfo: {
      firstName: { type: String, required: true },
      lastName: { type: String, required: true },
      phone: { type: String, required: true },
      email: { type: String, default: '', lowercase: true, trim: true },
      address: {
        city: { type: String, required: needsAddress },
        // დეტალური მისამართი: ქუჩა, სახლი, ბინა...
        street: { type: String, required: needsAddress },
        details: { type: String, default: '' },
        postalCode: { type: String, default: '' },
        building: str,
        apartment: str,
        floor: str,
        // ადგილის სახელები შეკვეთის მომენტში; ძველ შეკვეთებს მხოლოდ city აქვთ
        cityEn: str,
        country: str,
        countryEn: str,
        region: str,
        regionEn: str,
        area: str,
        areaEn: str,
        locationId: str,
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
      type: { type: String, enum: ['delivery', 'pickup'], default: 'delivery' },
      baseCost: { type: Number }, // ტარიფი ფასდაკლებამდე
      discount: { type: Number, default: 0 },
      freeReason: { type: String, enum: ['threshold', 'promo', null] },
      minTime: { type: Number },
      maxTime: { type: Number },
      timeUnit: { type: String },
      instructions: { type: String },
      instructionsEn: { type: String },
      // გატანის წერტილის ასლი
      pickup: { type: new mongoose.Schema({ id: String, name: String, nameEn: String, address: String, addressEn: String, city: String, cityEn: String, phone: String, email: String, workingHours: String, workingHoursEn: String, instructions: String, instructionsEn: String }, { _id: false }), default: undefined },
    },

    // მიწოდების მდგომარეობა — შეკვეთისა და გადახდის სტატუსისგან დამოუკიდებელი (constants/orderStatus.js)
    fulfillment: {
      status: { type: String, enum: FULFILLMENT_STATUSES },
      at: { type: Date },
      courier: str,
      trackingNumber: str,
      trackingUrl: str,
      dispatchedAt: { type: Date },
      estimatedAt: { type: Date },
      deliveredAt: { type: Date },
      internalNote: str,
      customerNote: str,
    },

    // ბარათის მონაცემებს მხოლოდ ბანკი იღებს. აქ ინახება მხოლოდ ბანკის სესიის ID,
    // ტრანზაქციის ID და (თუ ბანკი აბრუნებს) ბარათის ბრენდი/ბოლო 4 ციფრი.
    payment: {
      // exchange — ჩანაცვლების შეკვეთა, რომელსაც დამატებითი გადახდა არ სჭირდება
      method: { type: String, enum: [...Object.keys(PAYMENT_METHODS), 'exchange'] },
      // სახელი და ინსტრუქცია შეკვეთის მომენტში
      label: { type: String },
      labelEn: { type: String },
      instructions: { type: String },
      instructionsEn: { type: String },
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
            reason: String,
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    termsAcceptedAt: { type: Date },
    // რომელი პოლიტიკის რომელ ვერსიას დაეთანხმა. ჩანაწერი შემდეგ აღარ იცვლება
    acknowledgements: { type: [new mongoose.Schema({ page: mongoose.Schema.Types.ObjectId, slug: String, title: String, version: Number, language: String, at: Date }, { _id: false })], default: undefined },
    // დაბრუნების წესი შეკვეთის მომენტში (services/returns.js)
    returnPolicy: { type: new mongoose.Schema({ enabled: Boolean, periodDays: Number, statuses: [String], exchanges: Boolean, page: String, version: Number }, { _id: false }), default: undefined },
    language: { type: String, enum: ['ka', 'en'] }, // რომელ ენაზე გააფორმა კლიენტმა — შეტყობინებებისთვის

    assignee: { staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser' }, name: String, at: Date },
    // internal კლიენტს არასდროს ეგზავნება (services/orderAccess.js)
    notes: { type: [new mongoose.Schema({ text: { type: String, required: true, maxlength: 1000 }, visibility: { type: String, enum: ['internal', 'customer'], required: true }, staff: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffUser' }, staffName: String, at: { type: Date, default: Date.now } })], default: undefined },

    // დაბრუნებისა და თანხის დაბრუნების შეჯამება; წყარო — returns და refunds კოლექციები
    returnStatus: { type: String, enum: RETURN_SUMMARIES },
    refundedTotal: { type: Number },
    // ჩანაცვლების შეკვეთა: რომელი შეკვეთისა და მოთხოვნის გაცვლაა
    exchangeOf: { order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' }, orderNumber: String, returnRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'ReturnRequest' }, returnNumber: String },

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
orderSchema.index({ 'payment.paidAt': 1 }, { sparse: true });
orderSchema.index({ 'discounts.promotions.code': 1 }, { sparse: true });
orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ 'assignee.staff': 1, status: 1 }, { sparse: true });
orderSchema.index({ 'discounts.promoCode': 1 }, { sparse: true });
orderSchema.index({ reservationExpiresAt: 1 }, { sparse: true });

module.exports = mongoose.model('Order', orderSchema);
