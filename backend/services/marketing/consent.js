const crypto = require('crypto');
const ConsentRecord = require('../../models/ConsentRecord');
const User = require('../../models/User');
const { storeConfig } = require('../storeSettings');
const { inTransaction } = require('../../utils/transaction');
const { httpError, isId } = require('../../utils/helpers');

/*
 * მარკეტინგული თანხმობა. გაგზავნას ორი თანხმობა სჭირდება: არხზე (სად) და თემაზე (რა).
 * არცერთი წინასწარ არ არის მონიშნული და არსებული კლიენტის ქცევიდან ან ძველი პარამეტრიდან არ გამოიყვანება.
 * შეკვეთისა და უსაფრთხოების შეტყობინებები ამაზე დამოკიდებული არ არის.
 */
const CHANNELS = {
  inApp: { ka: 'შეტყობინებები ანგარიშში', en: 'Notifications in your account' },
  email: { ka: 'ელ. ფოსტა', en: 'Email' },
  sms: { ka: 'SMS', en: 'SMS' },
};
const TOPICS = {
  promotional: { ka: 'აქციები, შეთავაზებები და კალათის შეხსენება', en: 'Promotions, offers and cart reminders' },
  availability: { ka: 'პროდუქტის მარაგში დაბრუნება', en: 'Product back in stock' },
  priceDrop: { ka: 'ფასის შემცირება', en: 'Price drops' },
};
const KEYS = [...Object.keys(CHANNELS), ...Object.keys(TOPICS)];

const granted = (user, key) => user?.marketingConsent?.[key]?.granted === true;
const viewConsent = (user) => Object.fromEntries(KEYS.map((k) => [k, { granted: granted(user, k), at: user?.marketingConsent?.[k]?.at || null }]));

/** changes: { email: true, promotional: false }. იწერება მხოლოდ რეალური ცვლილება, ისტორიასთან ერთად */
const updateConsent = async (userId, changes, { source, language = 'ka' }) => {
  const entries = Object.entries(changes || {});
  if (!entries.length || entries.some(([k, v]) => !KEYS.includes(k) || typeof v !== 'boolean')) throw httpError(400, 'თანხმობის მონაცემები არასწორია', { code: 'CONSENT_INVALID' });
  const version = (await storeConfig()).marketing.consentVersion;
  return inTransaction(async (session) => {
    const user = await User.findById(userId).select('marketingConsent').session(session).lean();
    if (!user) throw httpError(404, 'კლიენტი ვერ მოიძებნა');
    const at = new Date();
    const changed = entries.filter(([k, v]) => granted(user, k) !== v);
    if (changed.length) {
      const next = Object.fromEntries(changed.map(([k, v]) => [`marketingConsent.${k}`, { granted: v, at, source, version }]));
      await User.updateOne({ _id: userId }, { $set: { ...next, 'marketingConsent.language': language } }, { session });
      await ConsentRecord.insertMany(changed.map(([key, v]) => ({ user: userId, key, granted: v, source, version, language, at })), { session });
    }
    return { consent: viewConsent(await User.findById(userId).select('marketingConsent').session(session).lean()), changed: changed.map(([k]) => k) };
  });
};

// ---- გამოწერის გაუქმება წერილიდან, შესვლის გარეშე. ბმული მხოლოდ ერთ არხს თიშავს და სხვას არაფერს ხსნის
const signature = (body) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`marketing-unsubscribe:${body}`).digest('base64url').slice(0, 32);
const unsubscribeToken = (userId, channel) => { const body = `${userId}.${channel}`; return `${body}.${signature(body)}`; };
const unsubscribe = async (token) => {
  const [id, channel, given = '', ...rest] = String(token || '').split('.');
  const expected = Buffer.from(signature(`${id}.${channel}`));
  const received = Buffer.from(given); // სიგრძე ბაიტებში: timingSafeEqual განსხვავებულ სიგრძეზე შეცდომას ისვრის
  const valid = !rest.length && isId(id) && Object.hasOwn(CHANNELS, channel) && received.length === expected.length && crypto.timingSafeEqual(received, expected);
  if (!valid) throw httpError(400, 'ბმული არასწორია', { code: 'UNSUBSCRIBE_INVALID' });
  const user = await User.findById(id).select('marketingConsent').lean();
  if (user) await updateConsent(id, { [channel]: false }, { source: 'unsubscribe_link', language: user.marketingConsent?.language || 'ka' });
  return channel;
};

module.exports = { CHANNELS, TOPICS, KEYS, granted, viewConsent, updateConsent, unsubscribeToken, unsubscribe };
