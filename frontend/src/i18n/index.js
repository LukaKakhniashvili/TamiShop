/*
 * ლოკალიზაცია. ტექსტი კოდში ქართულად იწერება და თვითონაა გასაღები: t('კალათა'), t('მარაგშია მხოლოდ {n} ცალი', { n }).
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
export const hasSavedLanguage = Boolean(LANGUAGES[saved]);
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

// სერვერის ტექსტი პროდუქტის სახელით: „iPhone: მოთხოვნილი რაოდენობა მარაგში არ არის."
const translatePrefixed = (text) => {
  const at = String(text || '').indexOf(': ');
  const rest = at > 0 && (dictionary[text.slice(at + 2)] ?? translateNumbered(text.slice(at + 2)));
  return rest ? `${text.slice(0, at)}: ${rest}` : undefined;
};
const lookup = (text) => dictionary[text] ?? translateNumbered(text) ?? translatePrefixed(text);

export const t = (text, vars) => {
  // ძველ შეკვეთებში შენახულ შეტყობინებებს ჯერ კიდევ გრძელი ტირე აქვს
  const result = lookup(text) ?? (typeof text === 'string' && text.includes('\u2014') ? lookup(text.replaceAll('\u2014', '-')) : undefined) ?? text;
  return vars ? result.replace(/\{(\w+)\}/g, (m, name) => vars[name] ?? m) : result;
};

export const setLanguage = (next) => {
  try {
    localStorage.setItem(KEY, next);
  } catch {
    return; // შენახვის გარეშე გვერდის გადატვირთვა ენას ვერ შეცვლის
  }
  window.location.reload();
};
