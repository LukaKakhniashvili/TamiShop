const Location = require('../models/Location');
const DeliveryMethod = require('../models/DeliveryMethod');
const PickupLocation = require('../models/PickupLocation');
const { GEORGIAN_CITIES } = require('../constants/checkout');
const { cached } = require('../utils/configCache');
const { toMinor, fromMinor } = require('../utils/money');
const { httpError } = require('../utils/helpers');
const { storeConfig } = require('./storeSettings');

/*
 * მიწოდების ერთადერთი სერვისი: სად, რით, რა ფასად და რა ვადაში. კალათის გადათვლა და შეკვეთის შექმნა ერთსა და იმავე
 * resolveOptions-ს იყენებს; კლიენტის გამოგზავნილი საფასური არსად მიიღება.
 *
 * ტარიფის წესი (დეტერმინირებული):
 *   1. დანიშნულების ადგილიდან ზემოთ: უბანი → ქალაქი → რეგიონი → ქვეყანა. პირველი აქტიური ტარიფი მოქმედებს.
 *   2. ტარიფი არ არის — მეთოდის საერთო საფასური.
 *   3. უფასო მიწოდება: ფასდაკლებების შემდეგ დარჩენილი პროდუქტების ჯამი ≥ ტარიფის ზღვარი (თუ არ აქვს — მეთოდის), ან მიწოდების პრომოკოდი.
 * ერთ ლოკაციაზე ორი აქტიური ტარიფი ერთ მეთოდში ვერ შეინახება (validateMethod), ამიტომ ორაზროვნება არ ჩნდება.
 *
 * თუ კოლექცია ცარიელია (მიგრაციამდე), მოქმედებს ძველი კონფიგურაცია: constants/checkout.js-ის ქალაქები და StoreSettings.deliveryMethods.
 */

const legacyLocations = () => [
  { _id: 'ge', code: 'ge', type: 'country', name: 'საქართველო', nameEn: 'Georgia', parent: null, isActive: true, deliveryAvailable: true },
  ...GEORGIAN_CITIES.map((c, i) => ({ _id: `city-${c.latin.toLowerCase()}`, code: c.latin.toLowerCase(), type: 'city', name: c.name, nameEn: c.latin, parent: 'ge', order: i, isActive: true, deliveryAvailable: true })),
];
const legacyMethod = (m, i) => ({
  code: m.id, type: 'delivery', name: m.label, nameEn: m.labelEn || '', description: m.coverage || '', descriptionEn: m.coverageEn || '', instructions: '', instructionsEn: '',
  fee: m.cost, freeFrom: m.freeFrom ?? null, minTime: m.minDays, maxTime: m.maxDays, timeUnit: 'business_days', estimate: m.estimate, estimateEn: m.estimateEn,
  minOrder: null, maxOrder: null, paymentMethods: [], locations: [], rates: [], order: i, isActive: m.isActive,
});

const loadConfig = cached('delivery', async () => {
  const [storedLocations, storedMethods, pickups, settings] = await Promise.all([
    Location.find().sort('order name').lean(),
    DeliveryMethod.find().sort('order createdAt').lean(),
    PickupLocation.find({ isActive: true }).sort('order name').lean(),
    storeConfig(),
  ]);
  const locations = storedLocations.length ? storedLocations : legacyLocations();
  const methods = storedMethods.length ? storedMethods : settings.deliveryMethods.map(legacyMethod);
  const byId = new Map(locations.map((l) => [String(l._id), l]));
  /** ლოკაცია და მისი მშობლები, უახლოესი პირველი */
  const chain = (id) => {
    const result = [];
    for (let l = byId.get(String(id)); l && !result.includes(l); l = l.parent && byId.get(String(l.parent))) result.push(l);
    return result;
  };
  const isOpen = (id) => {
    const path = chain(id);
    return path.length > 0 && path.at(-1).type === 'country' && path.every((l) => l.isActive && l.deliveryAvailable);
  };
  const isVisible = (id) => chain(id).every((l) => l.isActive);
  return { locations, byId, chain, isOpen, isVisible, methods: methods.filter((m) => m.isActive), pickups, configured: storedMethods.length > 0, defaultMethod: settings.commerce?.defaultDeliveryMethod || '' };
});

const UNITS = {
  hours: ['საათი', 'hour', 'hours'],
  days: ['დღე', 'day', 'days'],
  business_days: ['სამუშაო დღე', 'business day', 'business days'],
};
/** { estimate, estimateEn }: „2-6 სამუშაო დღე" */
const estimateText = ({ minTime, maxTime, timeUnit, estimate, estimateEn }) => {
  if (estimate) return { estimate, estimateEn: estimateEn || '' };
  const from = minTime ?? maxTime;
  const to = maxTime ?? minTime;
  if (to === null || to === undefined) return { estimate: '', estimateEn: '' };
  const range = from === to ? `${to}` : `${from}-${to}`;
  const [ka, one, many] = UNITS[timeUnit] || UNITS.days;
  return { estimate: `${range} ${ka}`, estimateEn: `${range} ${range === '1' ? one : many}` };
};

const cityOf = (config, id) => config.chain(id).find((l) => l.type === 'city') || null;

/** მოთხოვნიდან მიღებული ადგილი: locationId (ქალაქი ან უბანი) ან ქალაქის სახელი (ძველი მისამართი). უცნობი — null */
const findDestination = (config, { locationId, city } = {}) => {
  const byId = locationId ? config.byId.get(String(locationId)) : null;
  if (byId && ['city', 'area'].includes(byId.type)) return byId;
  const name = String(city || '').trim();
  return (name && config.locations.find((l) => l.type === 'city' && l.name === name)) || null;
};

const unavailable = (code, params = {}) => ({ available: false, reason: { code, ...params } });

/**
 * ყველა აქტიური მეთოდი ამ ადგილისა და თანხისთვის. subtotal — ფასდაკლებების შემდეგ (ლარი).
 * destination: ლოკაცია, null — ჯერ არ არის არჩეული (ჩანს საერთო საფასური), 'unknown' — სიაში არ არის.
 */
const resolveOptions = (config, { destination, subtotal = 0, freeDelivery = false, pickupEnabled = true }) => {
  const amount = toMinor(subtotal);
  const path = destination && destination !== 'unknown' ? config.chain(destination._id) : [];
  const ids = path.map((l) => String(l._id));
  return config.methods
    .filter((m) => m.type !== 'pickup' || (pickupEnabled && config.pickups.length))
    .map((m) => {
      const pickup = m.type === 'pickup';
      // უახლოესი ლოკაციის ტარიფი
      const rate = pickup ? null : ids.map((id) => m.rates.find((r) => r.isActive !== false && String(r.location) === id)).find(Boolean) || null;
      const base = toMinor(rate ? rate.fee : m.fee);
      const freeFrom = rate?.noFree ? null : rate?.freeFrom ?? m.freeFrom ?? null;
      const free = freeDelivery || (freeFrom !== null && amount >= toMinor(freeFrom));
      const cost = free ? 0 : base;
      const time = { minTime: rate?.minTime ?? m.minTime, maxTime: rate?.maxTime ?? m.maxTime, timeUnit: m.timeUnit };
      const option = {
        id: m.code, type: m.type, label: m.name, labelEn: m.nameEn, coverage: m.description, coverageEn: m.descriptionEn, instructions: m.instructions, instructionsEn: m.instructionsEn,
        baseCost: fromMinor(base), cost: fromMinor(cost), discount: fromMinor(base - cost), freeFrom, freeReason: cost < base ? (freeDelivery ? 'promo' : 'threshold') : null,
        ...time, minDays: time.minTime, maxDays: time.maxTime, ...estimateText(rate && (rate.minTime !== null || rate.maxTime !== null) ? time : { ...m, ...time }),
        paymentMethods: m.paymentMethods, minOrder: m.minOrder, maxOrder: m.maxOrder, available: true, reason: null,
      };
      if (!pickup) {
        if (destination === 'unknown') return { ...option, ...unavailable('DESTINATION_UNKNOWN') };
        if (destination && !config.isOpen(destination._id)) return { ...option, ...unavailable('DESTINATION_UNAVAILABLE') };
        if (destination && m.locations.length && !m.locations.some((id) => ids.includes(String(id)))) return { ...option, ...unavailable('METHOD_NOT_IN_AREA') };
      }
      if (m.minOrder && amount < toMinor(m.minOrder)) return { ...option, ...unavailable('ORDER_TOO_SMALL', { amount: m.minOrder }) };
      if (m.maxOrder && amount > toMinor(m.maxOrder)) return { ...option, ...unavailable('ORDER_TOO_LARGE', { amount: m.maxOrder }) };
      return option;
    });
};

const MESSAGES = {
  DESTINATION_UNKNOWN: 'აირჩიეთ ქალაქი სიიდან',
  DESTINATION_UNAVAILABLE: 'ამ მისამართზე მიწოდება დროებით მიუწვდომელია',
  METHOD_NOT_IN_AREA: 'ეს მეთოდი არჩეულ ადგილზე არ მოქმედებს',
  ORDER_TOO_SMALL: 'შეკვეთის თანხა ამ მეთოდისთვის მცირეა',
  ORDER_TOO_LARGE: 'შეკვეთის თანხა ამ მეთოდისთვის დიდია',
};
const reasonMessage = (reason) => MESSAGES[reason?.code] || 'მიწოდების მეთოდი მიუწვდომელია';

const pickupView = (config, p) => {
  const city = p.city ? config.byId.get(String(p.city)) : null;
  return { id: String(p._id), name: p.name, nameEn: p.nameEn, address: p.address, addressEn: p.addressEn, city: city?.name || '', cityEn: city?.nameEn || '', phone: p.phone, email: p.email, workingHours: p.workingHours, workingHoursEn: p.workingHoursEn, instructions: p.instructions, instructionsEn: p.instructionsEn };
};

/** checkout-ის ფორმისთვის: ხილული რეგიონები და ქალაქები; მიუწვდომელი ქალაქი სიაში რჩება მინიშნებით */
const destinationTree = (config) => {
  const visible = config.locations.filter((l) => config.isVisible(l._id));
  const regionOf = (id) => config.chain(id).find((l) => l.type === 'region') || null;
  return {
    regions: visible.filter((l) => l.type === 'region').map((l) => ({ id: String(l._id), name: l.name, nameEn: l.nameEn })),
    cities: visible.filter((l) => l.type === 'city').map((l) => {
      const region = regionOf(l._id);
      return {
        id: String(l._id), name: l.name, nameEn: l.nameEn, latin: l.nameEn || l.name, regionId: region ? String(region._id) : null, available: config.isOpen(l._id),
        areas: visible.filter((a) => a.type === 'area' && String(a.parent) === String(l._id)).map((a) => ({ id: String(a._id), name: a.name, nameEn: a.nameEn, available: config.isOpen(a._id) })),
      };
    }),
  };
};

/** მისამართის ასლი შეკვეთაში: სახელები იმ მომენტის, ID — მხოლოდ მინიშნება */
const addressSnapshot = (config, destination) => {
  const path = config.chain(destination._id);
  const pick = (type, prefix) => {
    const l = path.find((x) => x.type === type);
    return l ? { [prefix]: l.name, [`${prefix}En`]: l.nameEn || '' } : {};
  };
  return { ...pick('country', 'country'), ...pick('region', 'region'), ...pick('city', 'city'), ...pick('area', 'area'), locationId: String(destination._id) };
};

// ---------------------------------------------------------------- ადმინის შემოწმებები

/** მეთოდი შენახვამდე: ტარიფების კონფლიქტი, დიაპაზონები და მიუწვდომელი ტარიფი */
const validateMethod = async (doc) => {
  const bad = (message, code = 'DELIVERY_METHOD_INVALID') => { throw httpError(400, message, { code }); };
  if (doc.minTime !== null && doc.maxTime !== null && doc.minTime > doc.maxTime) bad('მინიმალური ვადა მაქსიმალურზე მეტია');
  if (doc.minOrder !== null && doc.maxOrder !== null && doc.minOrder > doc.maxOrder) bad('შეკვეთის მინიმალური თანხა მაქსიმალურზე მეტია');
  if (doc.type === 'pickup' && (doc.rates.length || doc.locations.length)) bad('გატანის მეთოდს ლოკაციები და ტარიფები არ სჭირდება');
  const config = await loadConfig();
  const ids = doc.locations.map(String);
  const unknown = [...ids, ...doc.rates.map((r) => String(r.location))].filter((id) => !config.byId.has(id));
  if (unknown.length) bad('ლოკაცია ვერ მოიძებნა', 'LOCATION_NOT_FOUND');
  const seen = new Set();
  for (const r of doc.rates) {
    const id = String(r.location);
    const { name } = config.byId.get(id);
    if (r.minTime !== null && r.maxTime !== null && r.minTime > r.maxTime) bad(`${name}: მინიმალური ვადა მაქსიმალურზე მეტია`);
    if (!r.isActive) continue;
    if (seen.has(id)) bad(`${name}: ამ ლოკაციას უკვე აქვს აქტიური ტარიფი`, 'RATE_CONFLICT');
    seen.add(id);
    // ტარიფი მოქმედებს, თუ თვითონ ან მისი მშობელი/შვილი მეთოდის ლოკაციებშია
    const inside = config.chain(id).some((l) => ids.includes(String(l._id))) || ids.some((x) => config.chain(x).some((l) => String(l._id) === id));
    if (ids.length && !inside) bad(`${name}: ტარიფის ლოკაცია მეთოდის მოქმედების ზონაში არ არის`, 'RATE_OUTSIDE_AREA');
  }
};

/** ლოკაცია შენახვამდე: მშობლის ტიპი და წრიული ბმა */
const validateLocation = async (doc) => {
  const allowed = Location.PARENT_TYPES[doc.type] || [];
  const parent = doc.parent ? await Location.findById(doc.parent).lean() : null;
  if (doc.parent && !parent) throw httpError(400, 'მშობელი ლოკაცია ვერ მოიძებნა', { code: 'LOCATION_NOT_FOUND' });
  if (allowed.length ? !parent || !allowed.includes(parent.type) : parent) throw httpError(400, 'მშობელი ლოკაცია ამ ტიპს არ შეესაბამება', { code: 'LOCATION_PARENT_INVALID' });
  if (!doc.isNew && doc.isModified('type') && (await Location.exists({ parent: doc._id }))) throw httpError(409, 'ლოკაციას შვილები აქვს - ტიპი ვერ შეიცვლება', { code: 'LOCATION_HAS_CHILDREN' });
};

/** წაშლა მხოლოდ გამოუყენებლის: შვილები, მეთოდები და გატანის წერტილები */
const assertLocationUnused = async (doc) => {
  const [children, methods, pickups] = await Promise.all([
    Location.countDocuments({ parent: doc._id }),
    DeliveryMethod.countDocuments({ $or: [{ locations: doc._id }, { 'rates.location': doc._id }] }),
    PickupLocation.countDocuments({ city: doc._id }),
  ]);
  if (children || methods || pickups) throw httpError(409, 'ლოკაცია გამოიყენება - წაშლის ნაცვლად გამორთეთ', { code: 'LOCATION_IN_USE', children, methods, pickups });
};

module.exports = { loadConfig, resolveOptions, findDestination, destinationTree, addressSnapshot, pickupView, reasonMessage, estimateText, cityOf, validateMethod, validateLocation, assertLocationUnused };
