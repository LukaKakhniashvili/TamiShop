const PaymentMethod = require('../models/PaymentMethod');
const { PAYMENT_METHODS, PAYMENT_BANKS, isCardAllowed, CURRENCY } = require('../constants/checkout');
const { cached } = require('../utils/configCache');
const { httpError } = require('../utils/helpers');
const { toMinor } = require('../utils/money');
const { getProviderMode } = require('./payments');
const { storeConfig } = require('./storeSettings');

/*
 * რომელი გადახდის მეთოდია ხელმისაწვდომი — ერთადერთი ადგილი.
 *
 * სამი დამოუკიდებელი პირობა: კოდში განხორციელებულია (PAYMENT_METHODS) → სერვერზე გამართულია (technicalIssue) → პანელში ჩართულია.
 * კოლექცია ცარიელია (მიგრაციამდე) — ძველი წესი: ბარათი CARD_PAYMENTS_ENABLED-ით, კურიერი ყოველთვის, გადარიცხვა გამორთული.
 */
const legacy = () => [
  { code: 'card', order: 0, isActive: true, banks: Object.keys(PAYMENT_BANKS) },
  { code: 'cod', order: 1, isActive: true },
];
const withDefaults = (m) => ({
  description: '', nameEn: '', descriptionEn: '', instructions: '', instructionsEn: '', deliveryMethods: [], minAmount: null, maxAmount: null, currency: CURRENCY,
  ...m,
  name: m.name || PAYMENT_METHODS[m.code].label,
  ...(m.name ? {} : { description: PAYMENT_METHODS[m.code].description }),
});

/** რატომ ვერ იმუშავებს მეთოდი ამ გარემოში; null — გამართულია */
const technicalIssue = (m) => {
  if (m.code === 'card') {
    if (!isCardAllowed()) return 'CARD_DISABLED_BY_SERVER';
    if (!banksOf(m).some((b) => b.mode)) return 'PROVIDER_NOT_CONFIGURED';
  }
  if (m.code === 'bank_transfer' && !String(m.instructions || '').trim()) return 'INSTRUCTIONS_REQUIRED';
  return null;
};
const banksOf = (m) => (m.banks?.length ? m.banks : Object.keys(PAYMENT_BANKS)).map((id) => ({ ...PAYMENT_BANKS[id], mode: getProviderMode(id) }));

const loadMethods = cached('payment-methods', async () => {
  const [stored, settings] = await Promise.all([PaymentMethod.find().sort('order').lean(), storeConfig()]);
  const methods = (stored.length ? stored : legacy()).filter((m) => m.isActive && PAYMENT_METHODS[m.code]).map(withDefaults);
  return methods.filter((m) => m.code !== 'cod' || settings.commerce.cashOnDelivery !== false);
});

const publicMethod = (m, enabled) => ({
  id: m.code, label: m.name, labelEn: m.nameEn, description: m.description, descriptionEn: m.descriptionEn, instructions: m.instructions, instructionsEn: m.instructionsEn,
  deliveryMethods: m.deliveryMethods, minAmount: m.minAmount, maxAmount: m.maxAmount, currency: m.currency, enabled,
});
/** checkout-ისთვის. enabled: false — მეთოდი ჩანს, მაგრამ დროებით მიუწვდომელია */
const checkoutMethods = async () => {
  const methods = await loadMethods();
  const card = methods.find((m) => m.code === 'card');
  return { paymentMethods: methods.map((m) => publicMethod(m, !technicalIssue(m))), banks: (card ? banksOf(card) : Object.values(PAYMENT_BANKS).map((b) => ({ ...b, mode: null }))) };
};

/**
 * შეკვეთის მეთოდის შემოწმება; აბრუნებს { method } ან { error }. amount — სრული გადასახდელი (ლარი), delivery — არჩეული მიწოდება (resolveOptions)
 */
const checkMethod = async (code, { amount, delivery, bank } = {}) => {
  if (!Object.hasOwn(PAYMENT_METHODS, String(code))) return { error: { field: 'paymentMethod', message: 'აირჩიეთ გადახდის მეთოდი' } };
  const method = (await loadMethods()).find((m) => m.code === code);
  const fail = (message, field = 'paymentMethod') => ({ error: { field, message } });
  if (!method || technicalIssue(method)) return fail('ეს გადახდის მეთოდი დროებით მიუწვდომელია');
  if (delivery && ((method.deliveryMethods.length && !method.deliveryMethods.includes(delivery.id)) || (delivery.paymentMethods?.length && !delivery.paymentMethods.includes(code)))) {
    return fail('გადახდის ეს მეთოდი არჩეულ მიწოდებასთან მიუწვდომელია');
  }
  if (amount !== undefined) {
    if (code === 'card' && toMinor(amount) === 0) return fail('გადასახდელი თანხა ნულია - აირჩიეთ სხვა გადახდის მეთოდი');
    if (method.minAmount && toMinor(amount) < toMinor(method.minAmount)) return fail('შეკვეთის თანხა ამ გადახდის მეთოდისთვის მცირეა');
    if (method.maxAmount && toMinor(amount) > toMinor(method.maxAmount)) return fail('შეკვეთის თანხა ამ გადახდის მეთოდისთვის დიდია');
  }
  if (code === 'card') {
    const found = banksOf(method).find((b) => b.id === bank);
    if (bank === undefined || !found) return fail('აირჩიეთ ბანკი', 'bank');
    if (!found.mode) return fail('არჩეული ბანკით გადახდა დროებით მიუწვდომელია', 'bank');
  }
  return { method };
};

/** პანელში ჩართვა მხოლოდ გამართული მეთოდისთვის შეიძლება */
const ISSUE_TEXT = {
  CARD_DISABLED_BY_SERVER: 'ბარათით გადახდა სერვერის გარემოში გამორთულია',
  PROVIDER_NOT_CONFIGURED: 'არცერთი ბანკი არ არის გამართული',
  INSTRUCTIONS_REQUIRED: 'გადარიცხვისთვის მიუთითეთ ინსტრუქცია (ქართულად)',
};
const validateMethodConfig = async (doc) => {
  if (doc.minAmount !== null && doc.maxAmount !== null && doc.minAmount > doc.maxAmount) throw httpError(400, 'მინიმალური თანხა მაქსიმალურზე მეტია');
  const issue = doc.isActive && technicalIssue(doc);
  if (issue) throw httpError(409, ISSUE_TEXT[issue], { code: issue });
};

module.exports = { legacy, loadMethods, checkoutMethods, checkMethod, technicalIssue, banksOf, validateMethodConfig };
