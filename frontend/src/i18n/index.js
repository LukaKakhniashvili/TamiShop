/*
 * ლოკალიზაცია. ტექსტი კოდში ქართულად იწერება და თვითონაა გასაღები: t('კალათა'), t('დარჩა {n} ცალი', { n }).
 * თარგმანი — en.js; თუ არ არის, ჩანს ქართული. ენის დამატება: ახალი ფაილი + LANGUAGES-ში ჩანაწერი.
 */
export const LANGUAGES = { ka: { label: 'ქართული' }, en: { label: 'English' } };
const loaders = { en: () => import('./en.js') };
const KEY = 'lang';

const saved = (() => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
})();
export const lang = LANGUAGES[saved] ? saved : 'ka';
let dictionary = {};

export const loadDictionary = async () => {
  document.documentElement.lang = lang;
  if (loaders[lang]) dictionary = (await loaders[lang]()).default;
};

// სერვერის ტექსტი ჩასმული რიცხვით: „მარაგშია მხოლოდ 3 ცალი" → გასაღები „მარაგშია მხოლოდ {n} ცალი"
const translateNumbered = (text) => {
  const number = /\d+(?:[.,]\d+)?/.exec(text || '')?.[0];
  return number && dictionary[text.replace(number, '{n}')]?.replace('{n}', number);
};

export const t = (text, vars) => {
  const result = dictionary[text] ?? translateNumbered(text) ?? text;
  return vars ? result.replace(/\{(\w+)\}/g, (m, name) => vars[name] ?? m) : result;
};

export const setLanguage = (next) => {
  localStorage.setItem(KEY, next);
  window.location.reload();
};
