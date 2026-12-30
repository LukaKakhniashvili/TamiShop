const { storeConfig } = require('./storeSettings');

/** ტექნიკური რეჟიმი: ჩართულია და განრიგში ჯდება (თარიღის გარეშე — დაუყოვნებლივ და გამორთვამდე) */
const maintenanceState = async (now = new Date()) => {
  const { enabled, message, messageEn, startsAt, endsAt } = (await storeConfig()).maintenance || {};
  const active = Boolean(enabled) && (!startsAt || new Date(startsAt) <= now) && (!endsAt || new Date(endsAt) > now);
  return { active, message, messageEn, endsAt: endsAt || null };
};
module.exports = { maintenanceState };
