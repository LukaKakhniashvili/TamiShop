/*
 * ფაილის სვეტები — ერთადერთი წყარო ექსპორტის, შაბლონის, ინსტრუქციისა და იმპორტისთვის.
 *   kinds     product | variant — რომელ სტრიქონს ეკუთვნის
 *   get       ბაზიდან უჯრაში; უჯრა, რომელიც ამას უდრის, ცვლილებად არ ითვლება
 *   parse     უჯრიდან მნიშვნელობა ან issue
 *   set       (body, value) — applyProductInput-ის შესატანი; readOnly სვეტს parse არ აქვს და იმპორტისას იგნორირდება
 */
const { CLEAR, KEEP, STOCK_MODES, issue } = require('../../constants/transfer');
const { STOCK_STATUSES } = require('../../constants/inventory');
const { LIMITS } = require('../productInput');
const { availableOf, isTracked, reservedOf, stockStatus, thresholdOf } = require('../inventory');
const { csvDate } = require('../../utils/csv');
const { cleanHtml, safeUrl } = require('../../utils/sanitize');

const fail = (code, params) => ({ issue: [code, params] });
const failed = (value) => Array.isArray(value?.issue);

// ---------------------------------------------------------------- უჯრების ტიპები

const line = (max) => (cell) => (cell.length > max ? fail('TOO_LONG', { max }) : cell.replace(/\s+/g, ' '));
const html = (cell) => (cell.length > LIMITS.description ? fail('TOO_LONG', { max: LIMITS.description }) : cleanHtml(cell));
const money = (cell) => {
  // Excel 19.99-ს ზოგჯერ 19.989999999999998-ად ინახავს
  const n = Number(cell.replace(',', '.'));
  const rounded = Math.round(n * 100) / 100;
  return /^\d+([.,]\d+)?$/.test(cell) && Math.abs(n - rounded) < 1e-6 && n <= 10_000_000 ? rounded : fail('MONEY');
};
const integer = (cell) => (/^\d+(\.0+)?$/.test(cell) && Number(cell) <= 1_000_000 ? Number(cell) : fail('INTEGER'));
const choice = (map) => (cell) => {
  const key = cell.toLowerCase();
  return Object.hasOwn(map, key) ? map[key] : fail('CHOICE', { values: Object.keys(map).filter((k) => !['true', 'false'].includes(k)).join(', ') });
};
const boolean = choice({ yes: true, no: false, true: true, false: false });

/* რამდენიმე მნიშვნელობა ერთ უჯრაში: თითო ხაზზე ერთი, ნაწილები „|"-ით. ტექსტის შიგნით: \| , \\ და \n */
const escapePart = (value) => String(value ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '\\n');
const splitLine = (source) => {
  const parts = [''];
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '\\' && i + 1 < source.length) {
      i += 1;
      parts[parts.length - 1] += source[i] === 'n' ? '\n' : source[i];
    } else if (source[i] === '|') parts.push('');
    else parts[parts.length - 1] += source[i];
  }
  return parts.map((p) => p.trim());
};
/** fields: ['key', 'keyEn', ...]; required — რამდენი პირველი ნაწილია სავალდებულო პოზიციებით */
const table = (fields, required, max) => ({
  get: (rows) => (rows || []).map((r) => fields.map((f) => escapePart(r[f])).join(' | ').replace(/( \| )+$/, '')).join('\n'),
  parse: (cell) => {
    const result = [];
    for (const source of cell.split(/\r?\n/)) {
      if (!source.trim()) continue;
      const parts = splitLine(source);
      const row = Object.fromEntries(fields.map((f, i) => [f, parts[i] || '']));
      if (parts.length > fields.length || required.some((f) => !row[f])) return fail('PAIRS', { line: source.trim().slice(0, 60) });
      if (fields.some((f) => row[f].length > max(f))) return fail('TOO_LONG', { max: max(fields.find((f) => row[f].length > max(f))) });
      result.push(row);
    }
    return result.length > LIMITS.rows ? fail('TOO_LONG', { max: LIMITS.rows }) : result;
  },
});
const pairMax = (f) => (f.startsWith('key') ? LIMITS.key : LIMITS.value);
const FEATURES = table(['text', 'textEn'], ['text'], () => LIMITS.feature);
const ATTRIBUTES = table(['key', 'value', 'valueEn'], ['key', 'value'], pairMax);
const PAIRS = table(['key', 'keyEn', 'value', 'valueEn'], ['key', 'value'], pairMax);

const EMBEDDED = /^data:/i;
const image = (cell) => (cell.length <= 2000 && safeUrl(cell) ? cell : fail('IMAGE'));
const images = (cell) => {
  const list = cell.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  return list.length <= LIMITS.rows && list.every((x) => !failed(image(x))) ? list : fail('IMAGE');
};
const imagesCell = (list) => ((list || []).some((x) => EMBEDDED.test(x)) ? KEEP : (list || []).join('\n'));

// ---------------------------------------------------------------- სვეტები

const text = (key, field, ka, en, max, extra) => ({ key, ka, en, kinds: ['product'], get: (p) => p[field], parse: line(max), set: (b, v) => (b[field] = v), clearable: true, ...extra });
const direct = (field) => (b, v) => (b[field] = v);
const hasVariants = (item) => Boolean(item.variants?.length);
const both = ['product', 'variant'];

const COLUMNS = [
  { key: 'product_id', ka: 'პროდუქტის უცვლელი ID; ახალს ცარიელი აქვს', en: 'Stable product ID; empty for new products', kinds: both, identity: true, get: (i, c) => String(c.product._id) },
  { key: 'parent_sku', ka: 'ვარიანტის მშობელი პროდუქტის SKU (თუ product_id ცარიელია)', en: 'SKU of the parent product (when product_id is empty)', kinds: ['variant'], identity: true, get: (i, c) => c.product.sku },
  { key: 'variant_id', ka: 'ვარიანტის უცვლელი ID; ახალს ცარიელი აქვს', en: 'Stable variant ID; empty for new variants', kinds: ['variant'], identity: true, get: (v) => String(v._id) },
  { key: 'sku', ka: 'სტრიქონის საკუთარი SKU. ახალს ცარიელზე ავტომატურად ენიჭება; არსებულის შესაცვლელად აუცილებელია ID', en: 'SKU of this row. Assigned automatically when a new record has none; changing an existing SKU requires the ID', kinds: both, identity: true, get: (i) => i.sku },
  text('name_ka', 'name', 'დასახელება ქართულად', 'Name in Georgian', LIMITS.name, { clearable: false, required: true }),
  text('name_en', 'nameEn', 'დასახელება ინგლისურად', 'Name in English', LIMITS.name),
  { key: 'options', ka: 'ვარიანტის თვისებები, თითო ხაზზე: სახელი KA | სახელი EN | მნიშვნელობა KA | მნიშვნელობა EN', en: 'Variant options, one per line: name KA | name EN | value KA | value EN', kinds: ['variant'], required: true, get: (v) => PAIRS.get(v.options), parse: PAIRS.parse, set: direct('options'), width: 34, wrap: true },
  { key: 'category', ka: 'არსებული კატეგორიის ან ქვეკატეგორიის slug ან ID', en: 'Slug or ID of an existing category or subcategory', kinds: ['product'], required: true, get: (p, c) => c.tree.byId.get(String(p.category))?.slug, parse: (cell, c) => c.tree.find(cell.toLowerCase())?._id || fail('CATEGORY'), set: (b, v) => (b.category = String(v)) },
  { key: 'category_name_ka', ka: 'კატეგორიის სახელი', en: 'Category name (Georgian)', kinds: ['product'], readOnly: true, get: (p, c) => c.tree.path(p.category).map((x) => x.name).join(' / ') },
  { key: 'category_name_en', ka: 'კატეგორიის სახელი ინგლისურად', en: 'Category name (English)', kinds: ['product'], readOnly: true, get: (p, c) => c.tree.path(p.category).map((x) => x.nameEn || x.name).join(' / ') },
  { key: 'brand', ka: 'არსებული ბრენდის slug ან ID', en: 'Slug or ID of an existing brand', kinds: ['product'], clearable: true, get: (p, c) => c.brands.byId.get(String(p.brand))?.slug, parse: (cell, c) => c.brands.find(cell)?._id || fail('BRAND'), set: (b, v) => (b.brand = v ? String(v) : null) },
  { key: 'brand_name', ka: 'ბრენდის სახელი', en: 'Brand name', kinds: ['product'], readOnly: true, get: (p, c) => c.brands.byId.get(String(p.brand))?.name },
  text('short_description_ka', 'shortDescription', 'მოკლე აღწერა ქართულად', 'Short description in Georgian', LIMITS.shortDescription, { width: 34, wrap: true }),
  text('short_description_en', 'shortDescriptionEn', 'მოკლე აღწერა ინგლისურად', 'Short description in English', LIMITS.shortDescription, { width: 34, wrap: true }),
  text('description_ka', 'description', 'სრული აღწერა ქართულად (HTML; სახიფათო კოდი იშლება)', 'Full description in Georgian (HTML; unsafe code is removed)', 0, { parse: html, width: 34 }),
  text('description_en', 'descriptionEn', 'სრული აღწერა ინგლისურად (HTML)', 'Full description in English (HTML)', 0, { parse: html, width: 34 }),
  { key: 'features', ka: 'მთავარი უპირატესობები, თითო ხაზზე: ტექსტი KA | ტექსტი EN', en: 'Key features, one per line: text KA | text EN', kinds: ['product'], clearable: true, get: (p) => FEATURES.get(p.features), parse: FEATURES.parse, set: direct('features'), width: 34, wrap: true },
  { key: 'specifications', csvOnly: true, ka: 'მახასიათებლები, თითო ხაზზე: სახელი KA | სახელი EN | მნიშვნელობა KA | მნიშვნელობა EN. სია მთლიანად იცვლება', en: 'Specifications, one per line: name KA | name EN | value KA | value EN. The whole list is replaced', kinds: ['product'], clearable: true, get: (p) => PAIRS.get(p.specifications), parse: PAIRS.parse, set: direct('specifications') },
  { key: 'attributes', ka: 'კატეგორიის მახასიათებლები, თითო ხაზზე: გასაღები | მნიშვნელობა KA | მნიშვნელობა EN (იხ. ფურცელი Attributes)', en: 'Category attributes, one per line: key | value KA | value EN (see the Attributes sheet)', kinds: ['product'], clearable: true, get: (p) => ATTRIBUTES.get(p.attributes), parse: ATTRIBUTES.parse, set: direct('attributes'), width: 34, wrap: true },
  text('warranty_ka', 'warranty', 'გარანტია ქართულად', 'Warranty in Georgian', LIMITS.warranty),
  text('warranty_en', 'warrantyEn', 'გარანტია ინგლისურად', 'Warranty in English', LIMITS.warranty),
  { key: 'condition', ka: 'მდგომარეობა', en: 'Condition', kinds: ['product'], values: ['new', 'refurbished', 'used'], get: (p) => p.condition, parse: choice({ new: 'new', refurbished: 'refurbished', used: 'used' }), set: direct('condition') },
  { key: 'price', ka: 'საბოლოო ფასი. ვარიანტებიან პროდუქტს ცარიელი აქვს', en: 'Final price. Empty for products with variants', kinds: both, required: true, variantOwned: true, get: (i) => (hasVariants(i) ? '' : i.price), parse: money, set: direct('price') },
  { key: 'old_price', ka: 'ფასი ფასდაკლებამდე; ფასზე მეტი უნდა იყოს', en: 'Price before the discount; must be higher than the price', kinds: both, variantOwned: true, clearable: true, get: (i) => (hasVariants(i) ? '' : i.oldPrice), parse: money, set: direct('oldPrice') },
  { key: 'currency', ka: 'ვალუტა', en: 'Currency', kinds: both, readOnly: true, get: () => 'GEL' },
  { key: 'tracking', ka: 'მარაგის აღრიცხვა', en: 'Stock tracking', kinds: both, variantOwned: true, stock: true, values: ['tracked', 'untracked'], get: (i) => (hasVariants(i) ? '' : isTracked(i) ? 'tracked' : 'untracked'), parse: choice({ tracked: 'tracked', untracked: 'untracked' }) },
  { key: 'stock_adjustment', ka: 'რა უქნას რაოდენობას; ცარიელი - უცვლელი', en: 'What to do with the quantity; empty means unchanged', kinds: both, variantOwned: true, stock: true, values: Object.keys(STOCK_MODES), get: () => '', parse: choice(Object.fromEntries(Object.keys(STOCK_MODES).map((k) => [k, k]))) },
  { key: 'stock_quantity', ka: 'რაოდენობა კორექტირებისთვის ან ახალი ჩანაწერის საწყისი მარაგი', en: 'Quantity for the adjustment, or opening stock of a new record', kinds: both, variantOwned: true, stock: true, get: () => '', parse: integer },
  { key: 'on_hand', ka: 'ფაქტობრივი რაოდენობა', en: 'On-hand quantity', kinds: both, readOnly: true, get: (i) => i.stockQuantity },
  { key: 'reserved', ka: 'დაჯავშნილი', en: 'Reserved', kinds: both, readOnly: true, get: (i) => (isTracked(i) ? reservedOf(i) : '') },
  { key: 'available', ka: 'ხელმისაწვდომი', en: 'Available', kinds: both, readOnly: true, get: (i) => availableOf(i) },
  { key: 'inventory_status', ka: 'მარაგის სტატუსი', en: 'Inventory status', kinds: both, readOnly: true, get: (i, c) => STOCK_STATUSES[statusOf(i, c)].en },
  { key: 'low_stock_threshold', ka: 'დაბალი მარაგის ზღვარი; ცარიელი - საერთო', en: 'Low stock threshold; empty means the store default', kinds: both, clearable: true, get: (i) => i.lowStockThreshold, parse: integer, set: direct('lowStockThreshold') },
  { key: 'availability', ka: 'ხელმისაწვდომობა, როცა რაოდენობა არ აღირიცხება', en: 'Availability when stock is not tracked', kinds: both, variantOwned: true, stock: true, values: ['in_stock', 'out_of_stock'], get: (i) => (hasVariants(i) || isTracked(i) ? '' : i.inStock === false ? 'out_of_stock' : 'in_stock'), parse: choice({ in_stock: true, out_of_stock: false }) },
  { key: 'status', ka: 'ჩანს თუ არა მაღაზიაში', en: 'Whether it is shown in the store', kinds: both, values: ['active', 'inactive'], get: (i) => (i.isActive === false ? 'inactive' : 'active'), parse: choice({ active: true, inactive: false }), set: direct('isActive') },
  { key: 'featured', ka: 'რჩეული', en: 'Featured', kinds: ['product'], values: ['yes', 'no'], get: (p) => (p.isFeatured ? 'yes' : 'no'), parse: boolean, set: direct('isFeatured') },
  { key: 'main_image', ka: 'მთავარი სურათის არსებული ბმული (ფაილი არ იტვირთება)', en: 'Existing link of the main image (nothing is downloaded)', kinds: ['product'], clearable: true, get: (p) => (EMBEDDED.test(p.image || '') ? KEEP : p.image), parse: image, set: direct('image') },
  { key: 'images', ka: 'დამატებითი სურათების ბმულები, თითო ხაზზე ერთი', en: 'Links of additional images, one per line', kinds: both, clearable: true, get: (i) => imagesCell(i.images), parse: images, set: direct('images'), wrap: true },
  { key: 'translation_status', ka: 'ინგლისური თარგმანის სისრულე', en: 'English translation completeness', kinds: ['product'], readOnly: true, get: (p) => p.translationStatus || 'missing' },
  { key: 'created_at', ka: 'შექმნის დრო', en: 'Created', kinds: ['product'], readOnly: true, get: (p) => csvDate(p.createdAt) },
  { key: 'updated_at', ka: 'განახლების დრო', en: 'Updated', kinds: ['product'], readOnly: true, get: (p) => csvDate(p.updatedAt) },
];
const statusOf = (item, { product, lowStock }) => stockStatus(item, thresholdOf(item, product, lowStock));

const BY_KEY = new Map(COLUMNS.map((c) => [c.key, c]));
/** უჯრის ტექსტი შედარებისთვის: ხაზების დაბოლოება და კიდეები მნიშვნელობას არ ცვლის */
const cellText = (value) => String(value ?? '').replace(/\r\n?/g, '\n').trim();

/** უჯრა → { value } | { clear } | { skip } | { error } */
const readCell = (column, cell, current, context) => {
  const value = cellText(cell);
  if (!value || value === KEEP || (current !== undefined && value === cellText(current))) return { skip: true };
  if (value.toUpperCase() === CLEAR) return column.clearable ? { clear: true } : { error: issue(column.key, 'NO_CLEAR') };
  const parsed = column.parse(value, context);
  return failed(parsed) ? { error: issue(column.key, ...parsed.issue) } : { value: parsed };
};

module.exports = { COLUMNS, BY_KEY, PAIRS, FEATURES, ATTRIBUTES, cellText, readCell, statusOf };
