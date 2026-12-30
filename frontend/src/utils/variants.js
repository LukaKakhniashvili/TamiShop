import { original } from '../i18n/localize';

export const activeVariants = (product) => (product?.variants || []).filter((v) => v.isActive !== false);
/** stockQuantity: null — რაოდენობა არ აღირიცხება და მოქმედებს inStock */
export const isAvailable = (item) => (item.stockQuantity == null ? item.inStock !== false : item.stockQuantity > 0);

/** ნაგულისხმევი: ყველაზე იაფი მარაგში მყოფი (იგივე წესი, რითაც სერვერი ითვლის პროდუქტის ფასს) */
export const defaultVariant = (product) => {
  const all = activeVariants(product);
  const inStock = all.filter(isAvailable);
  return [...(inStock.length ? inStock : all)].sort((a, b) => a.price - b.price)[0] || null;
};

// შედარება ქართული ორიგინალით: ნაწილობრივ ნათარგმნი ვარიანტები ცალკე ჯგუფებად არ იშლება
const optionOf = (variant, key) => variant?.options.find((o) => original(o, 'key') === key);
const optionValue = (variant, key) => original(optionOf(variant, key), 'value');

/**
 * არჩევის ჯგუფები იერარქიულად: პირველი (მაგ. ფერი) ყოველთვის თავისუფალია, ყოველი შემდეგი ზღუდავს თავის
 * მნიშვნელობებს წინა არჩევანით. variant: null — ასეთი კომბინაცია არ არსებობს (ან ამოწურულია) → გამორთულია.
 */
export const variantGroups = (product, selected) => {
  const all = activeVariants(product);
  const keys = [...new Set(all.flatMap((v) => v.options.map((o) => original(o, 'key'))))];
  const labelOf = (field, options) => (options.find((o) => o[`${field}Ka`] !== undefined) || options[0])?.[field];
  return keys.map((key, index) => {
    const previous = keys.slice(0, index);
    const later = keys.slice(index + 1);
    const options = all.map((v) => optionOf(v, key)).filter(Boolean);
    const values = [...new Set(options.map((o) => original(o, 'value')))].map((value) => {
      const candidates = all.filter((v) => optionValue(v, key) === value && previous.every((k) => optionValue(v, k) === optionValue(selected, k)) && isAvailable(v));
      const closest = [...candidates].sort((a, b) => {
        const score = (v) => later.filter((k) => optionValue(v, k) === optionValue(selected, k)).length;
        return score(b) - score(a);
      })[0];
      return { value, label: labelOf('value', options.filter((o) => original(o, 'value') === value)), selected: optionValue(selected, key) === value, variant: closest || null };
    });
    return { key, label: labelOf('key', options), values };
  });
};
