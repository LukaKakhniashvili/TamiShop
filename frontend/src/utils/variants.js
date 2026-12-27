export const activeVariants = (product) => (product?.variants || []).filter((v) => v.isActive !== false);

/** ნაგულისხმევი: ყველაზე იაფი მარაგში მყოფი (იგივე წესი, რითაც სერვერი ითვლის პროდუქტის ფასს) */
export const defaultVariant = (product) => {
  const all = activeVariants(product);
  const inStock = all.filter((v) => v.stockQuantity > 0);
  return [...(inStock.length ? inStock : all)].sort((a, b) => a.price - b.price)[0] || null;
};

const optionValue = (variant, key) => variant?.options.find((o) => o.key === key)?.value;

/**
 * არჩევის ჯგუფები იერარქიულად: პირველი (მაგ. ფერი) ყოველთვის თავისუფალია, ყოველი შემდეგი ზღუდავს თავის
 * მნიშვნელობებს წინა არჩევანით. variant: null — ასეთი კომბინაცია არ არსებობს (ან ამოწურულია) → გამორთულია.
 */
export const variantGroups = (product, selected) => {
  const all = activeVariants(product);
  const keys = [...new Set(all.flatMap((v) => v.options.map((o) => o.key)))];
  return keys.map((key, index) => {
    const previous = keys.slice(0, index);
    const later = keys.slice(index + 1);
    const values = [...new Set(all.map((v) => optionValue(v, key)).filter(Boolean))].map((value) => {
      const candidates = all.filter((v) => optionValue(v, key) === value && previous.every((k) => optionValue(v, k) === optionValue(selected, k)) && v.stockQuantity > 0);
      const closest = [...candidates].sort((a, b) => {
        const score = (v) => later.filter((k) => optionValue(v, k) === optionValue(selected, k)).length;
        return score(b) - score(a);
      })[0];
      return { value, selected: optionValue(selected, key) === value, variant: closest || null };
    });
    return { key, values };
  });
};
