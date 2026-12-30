import { tr } from './i18n';

/*
 * კატეგორიის მახასიათებლები ფორმებში. წესები იგივეა, რაც სერვერზე (backend/services/attributes.js): აქ მხოლოდ ჩვენებისა და
 * მინიშნებისთვის, საბოლოოდ ყოველთვის სერვერი ამოწმებს.
 */
export const TYPES = ['text', 'number', 'boolean', 'single', 'multi', 'range'];
export const isListed = (type) => type === 'single' || type === 'multi';
export const isNumeric = (type) => type === 'number' || type === 'range';
export const MAX_CARD_LIMIT = 5;
export const OVERRIDABLE = ['isActive', 'required', 'filterable', 'searchable', 'showInDetails', 'showOnCard', 'order', 'filterOrder', 'cardOrder', 'cardSuffix', 'cardSuffixEn'];
const DEFINITION = ['key', 'label', 'labelEn', 'type', 'unit', 'unitEn', 'values', 'min', 'max'];

export const attributeKey = (value) => String(value ?? '').trim().toLowerCase().replace(/[\s.$]+/g, '-');
export const sameKey = (value) => String(value ?? '').toLowerCase().replace(/\s+/g, '');

const byOrder = (field) => (a, b) => a[field] - b[field];
export const byField = (attributes, field) => [...attributes].sort(byOrder(field));
const nextOrder = (attributes, field) => attributes.reduce((max, a) => Math.max(max, a[field]), -1) + 1;
export const newAttribute = (attributes) => ({
  key: '', label: '', labelEn: '', type: 'text', unit: '', unitEn: '', values: [], min: null, max: null, isActive: true, required: false, filterable: true, searchable: true, showInDetails: true, showOnCard: false,
  order: nextOrder(attributes, 'order'), filterOrder: nextOrder(attributes, 'filterOrder'), cardOrder: nextOrder(attributes, 'cardOrder'), cardSuffix: '', cardSuffixEn: '', inherited: false,
});

/** list-ის ახალი თანმიმდევრობა field ველში; სიაში არმყოფი მახასიათებლები უცვლელია */
export const reorder = (attributes, field, list) => {
  const slots = list.map((a) => a[field]).sort((a, b) => a - b);
  // ერთნაირი რიგითობა (ძველი მონაცემი) გადანაწილდება, რომ თანმიმდევრობა ცალსახა იყოს
  const unique = slots.every((s, i) => !i || s > slots[i - 1]) ? slots : slots.map((_, i) => slots[0] + i);
  const position = new Map(list.map((a, i) => [a.key, unique[i]]));
  return attributes.map((a) => (position.has(a.key) ? { ...a, [field]: position.get(a.key) } : a));
};

const pick = (source, fields) => Object.fromEntries(fields.map((f) => [f, source[f]]));
/** მემკვიდრეობით მიღებულს მხოლოდ ჩვენების პარამეტრები ეგზავნება; სერვერი მხოლოდ განსხვავებას ინახავს */
export const attributesPayload = (attributes) => attributes.map((a) => (a.inherited ? { key: a.key, override: true, ...pick(a, OVERRIDABLE) } : pick(a, [...DEFINITION, ...OVERRIDABLE])));
export const overridesOf = (attribute, parent) => (parent ? OVERRIDABLE.filter((f) => attribute[f] !== parent[f]) : []);
/** მშობლის შეცვლისას: შეუნახავი ცვლილებები რჩება, მემკვიდრეობა ახალი მშობლისაა */
export const rebase = (current, loaded) => {
  const known = new Map(current.map((a) => [a.key, a]));
  const inherited = loaded.filter((a) => a.inherited).map((a) => (known.get(a.key)?.inherited ? { ...a, ...pick(known.get(a.key), OVERRIDABLE) } : a));
  return [...inherited, ...current.filter((a) => !a.inherited && !inherited.some((i) => i.key === a.key))];
};

// ---------------------------------------------------------------- მნიშვნელობა

const BOOLEAN = { true: 'true', yes: 'true', კი: 'true', 1: 'true', false: 'false', no: 'false', არა: 'false', 0: 'false' };
const NUMBER = /^(-?\d+(?:[.,]\d+)?)(?:\s*-\s*(-?\d+(?:[.,]\d+)?))?$/;
const withoutUnit = (value, def) => {
  const unit = [def.unit, def.unitEn].find((u) => u && sameKey(value).endsWith(sameKey(u)));
  return unit ? value.trim().slice(0, value.trim().length - unit.length).trim() : value.trim();
};
export const rangeOf = (value, def = {}) => {
  const [, low = '', high = ''] = NUMBER.exec(withoutUnit(String(value ?? ''), def)) || [];
  return [low.replace(',', '.'), (high || low).replace(',', '.')];
};
/** შენახული მნიშვნელობა ფორმისთვის ან null, თუ კატეგორიის წესს აღარ შეესაბამება */
export const compatible = (def, row) => {
  const value = String(row.value ?? '');
  if (isListed(def.type)) {
    const found = def.values.find((v) => sameKey(v.value) === sameKey(value)) || def.values.find((v) => v.valueEn && sameKey(v.valueEn) === sameKey(value));
    return found ? { ...row, value: found.value, valueEn: found.valueEn } : null;
  }
  if (def.type === 'boolean') return BOOLEAN[value.trim().toLowerCase()] ? { ...row, value: BOOLEAN[value.trim().toLowerCase()] } : null;
  if (isNumeric(def.type)) {
    const match = NUMBER.exec(withoutUnit(value, def));
    if (!match || (def.type === 'number' && match[2] !== undefined)) return null;
    const [low, high] = rangeOf(value, def).map(Number);
    return low <= high && (def.min === null || low >= def.min) && (def.max === null || high <= def.max) ? row : null;
  }
  return value.trim() ? row : null;
};

// ---------------------------------------------------------------- წინასწარი ნახვა

const joinUnit = (value, unit) => (!unit || sameKey(value).endsWith(sameKey(unit)) ? value : `${value}${/^[%°"″']/.test(unit) ? '' : ' '}${unit}`);
export const shownValue = (def, { value, valueEn }, lang) => {
  if (def.type === 'boolean') return { ka: { true: 'კი', false: 'არა' }, en: { true: 'Yes', false: 'No' } }[lang][value] || value;
  const text = lang === 'en' ? valueEn || value : value;
  return joinUnit(isNumeric(def.type) ? text.replace(/^(-?[\d.]+)-(?=[\d-])/, '$1 - ') : text, lang === 'en' ? def.unitEn || def.unit : def.unit);
};
/** მნიშვნელობები ფილტრში: სია კონფიგურაციიდან, დანარჩენი ტიპები — პროდუქტებიდან */
export const previewValues = (def, usage) => {
  const used = new Map((usage?.values || []).map((v) => [compatible(def, v)?.value, v]).filter(([v]) => v !== undefined));
  if (isListed(def.type)) return def.values.filter((v) => v.value).map((v) => ({ ...v, count: used.get(v.value)?.count || 0 }));
  const rows = [...used].map(([value, v]) => ({ value, valueEn: v.valueEn, count: v.count }));
  return isNumeric(def.type) ? rows.sort((a, b) => parseFloat(a.value) - parseFloat(b.value)) : rows;
};
/** ბარათის მაგალითი: ერთი მნიშვნელობა თითო მახასიათებლიდან */
export const previewCard = (attributes, usage, limit, lang) =>
  byField(attributes.filter((a) => a.isActive && a.showOnCard), 'cardOrder')
    .map((a) => {
      const label = (lang === 'en' && a.labelEn) || a.label;
      if (a.type === 'boolean') return label;
      const values = previewValues(a, usage[a.key]);
      const sample = values.find((v) => v.count) || values[0];
      if (!sample) return null;
      const suffix = (lang === 'en' && a.cardSuffixEn) || a.cardSuffix;
      const text = shownValue(a, sample, lang);
      return suffix && !text.toLowerCase().endsWith(suffix.toLowerCase()) ? `${text} ${suffix}` : text;
    })
    .filter(Boolean)
    .slice(0, limit);

// ---------------------------------------------------------------- პროდუქტის ფორმა

const rowKey = (a) => JSON.stringify([a.key, a.value, a.valueEn || '']);
/** რიგები, რომლებსაც კატეგორიის ფორმა ვერ აჩვენებს: { row, index, def, saved }. შენახული რჩება, ახალი შენახვამდე უნდა მოიხსნას */
export const incompatibleRows = (attributes, rows, stored = []) => {
  const defs = new Map(attributes.filter((a) => a.isActive).map((a) => [a.key, a]));
  const known = new Set((stored || []).map(rowKey));
  return rows
    .map((row, index) => ({ row, index, def: attributes.find((a) => a.key === row.key), saved: known.has(rowKey(row)) }))
    .filter(({ row }) => String(row.value ?? '').trim() && (!defs.has(row.key) || (!compatible(defs.get(row.key), row) && (known.has(rowKey(row)) || isListed(defs.get(row.key).type)))));
};
/** ვარიანტების თვისებები, რომლებიც მახასიათებელს ცვლის ფილტრსა და ბარათზე */
export const variantKeys = (variants) => new Set((variants?.rows?.length ? variants.keys : []).map(attributeKey));
/** შეტყობინება, თუ ფორმა სერვერამდე ვერ მივა; null — ყველაფერი რიგზეა */
export const attributesProblem = (attributes, form, stored) => {
  if (!attributes) return null;
  const extra = incompatibleRows(attributes, form.attributes, stored).filter((r) => !r.saved);
  if (extra.length) return tr(`ამ კატეგორიას არ შეესაბამება: ${extra.map((r) => `${r.def?.label || r.row.key} - ${r.row.value}`).join(', ')}. მოხსენით ეს მნიშვნელობები ან აირჩიეთ სხვა კატეგორია.`, `Does not match this category: ${extra.map((r) => `${r.def?.label || r.row.key} - ${r.row.value}`).join(', ')}. Remove these values or choose another category.`);
  return null;
};
