// ერთი და იგივე წესი სერვერთან (backend/constants/localization.js): თარგმანს მხოლოდ ქართული ტექსტი საჭიროებს
const GEORGIAN = /[\u10A0-\u10FF\u1C90-\u1CBF]/;
const plain = (value) => String(value ?? '').replace(/<[^>]*>|&nbsp;/g, ' ').trim();

/** ქართული შევსებულია, ინგლისური - არა */
export const isMissing = (ka, en) => GEORGIAN.test(plain(ka)) && !plain(en);

export const TRANSLATION = {
  full: ['თარგმნილია', 'pill-success'],
  partial: ['ნაწილობრივ თარგმნილი', 'pill-warning'],
  missing: ['თარგმანი აკლია', 'pill-neutral'],
};
export const translationOf = (item) => TRANSLATION[item.translationStatus] || TRANSLATION.missing;
