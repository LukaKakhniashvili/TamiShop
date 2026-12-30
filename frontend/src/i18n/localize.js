import { lang } from './index';

/*
 * კატალოგის ორენოვანი ტექსტი. სერვერი ორივე ენას აბრუნებს (name + nameEn), აქ კი ერთ ადგილას ირჩევა მიმდინარე ენა: კომპონენტი ყოველთვის
 * name-ს კითხულობს. შეუვსებელი თარგმანის ნაცვლად რჩება ქართული. ქართული ორიგინალი ინახება nameKa-ში — იდენტიფიკატორად
 * (ხატულა, ვარიანტის ჯგუფი), რომელიც ენაზე არ უნდა იყოს დამოკიდებული.
 */
const SUFFIXES = { en: 'En' };
const isBlank = (value) => typeof value !== 'string' || !value.replace(/<[^>]*>|&nbsp;/g, ' ').trim();

export const localize = (value, suffix = SUFFIXES[lang]) => {
  if (!suffix || !value || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    value.forEach((item) => localize(item, suffix));
    return value;
  }
  if (Object.getPrototypeOf(value) !== Object.prototype) return value; // Blob და სხვა
  for (const key of Object.keys(value)) {
    const base = key.endsWith(suffix) ? key.slice(0, -suffix.length) : '';
    if (!base || !(base in value)) localize(value[key], suffix);
    else if (!isBlank(value[key])) {
      value[`${base}Ka`] = value[base];
      value[base] = value[key];
    }
  }
  return value;
};

/** ენაზე დამოუკიდებელი მნიშვნელობა: original(option, 'key') */
export const original = (item, field) => item?.[`${field}Ka`] ?? item?.[field];
