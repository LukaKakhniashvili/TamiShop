/*
 * ორენოვანი შიგთავსი — ერთადერთი წყარო. ქართული ველი უცვლელია, თარგმანი მის გვერდით ინახება სუფიქსით: name → nameEn.
 * მაღაზია სუფიქსით ირჩევს ტექსტს (frontend/src/i18n/localize.js), ცარიელ თარგმანს ქართული ცვლის.
 * ენის დამატება: ჩანაწერი LANGUAGES-ში და იგივე ველები მოდელებში ახალი სუფიქსით.
 */
const LANGUAGES = [{ code: 'en', suffix: 'En' }];

/** fields — ჩვეულებრივი ველები; lists — მასივის ველები: { მასივი: [ველები] }; ორმაგი მასივი წერტილით (variants.options) */
const LOCALIZED = {
  product: {
    fields: ['name', 'shortDescription', 'description', 'warranty'],
    lists: { features: ['text'], specifications: ['key', 'value'], attributes: ['value'], 'variants.options': ['key', 'value'] },
  },
  category: { fields: ['name', 'description'], lists: { filterConfiguration: ['label', 'unit', 'cardSuffix'], 'filterConfiguration.values': ['value'], searchAliases: ['text'] } },
  brand: { fields: ['name', 'description'], lists: {} },
  banner: { fields: ['title', 'subtitle', 'ctaText'], lists: {} },
  campaign: { fields: ['title', 'description'], lists: {} },
  bundle: { fields: ['title'], lists: {} },
  faq: { fields: ['question', 'answer', 'category'], lists: {} },
};

const GEORGIAN = /[\u10A0-\u10FF\u1C90-\u1CBF]/;
/** მოდელის ნომერი, 256 GB, USB-C, Samsung ორივე ენაზე ერთნაირია — თარგმანს მხოლოდ ქართული ტექსტი საჭიროებს */
const needsTranslation = (value) => GEORGIAN.test(String(value ?? '').replace(/<[^>]*>/g, ' '));
const isBlank = (value) => !String(value ?? '').replace(/<[^>]*>|&nbsp;/g, ' ').trim();

const rowsOf = (doc, path) => path.split('.').reduce((items, key) => items.flatMap((item) => item?.[key] || []), [doc]);

const STATUSES = ['full', 'partial', 'missing'];
/** თარგმანის მდგომარეობა: ითვლება მხოლოდ შევსებული ქართული ტექსტები */
const translationStatus = (entity, doc, suffix = 'En') => {
  const { fields, lists } = LOCALIZED[entity];
  let total = 0;
  let done = 0;
  const check = (source, field) => {
    if (!needsTranslation(source[field])) return;
    total += 1;
    if (!isBlank(source[field + suffix])) done += 1;
  };
  fields.forEach((f) => check(doc, f));
  Object.entries(lists).forEach(([path, names]) => rowsOf(doc, path).forEach((row) => names.forEach((f) => check(row, f))));
  return done === total ? 'full' : done ? 'partial' : 'missing';
};

/** ['name'] → ['name', 'nameEn'] */
const withTranslations = (fields) => fields.flatMap((f) => [f, ...LANGUAGES.map((l) => f + l.suffix)]);

module.exports = { LANGUAGES, LOCALIZED, STATUSES, needsTranslation, isBlank, translationStatus, withTranslations };
