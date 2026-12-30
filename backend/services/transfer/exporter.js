/* ექსპორტი და შაბლონი: ორივე იმავე სვეტებით იწერება, რომლებითაც იმპორტი კითხულობს */
const { CLEAR, KEEP, LIMITS, MODES, ROLLBACK_DAYS, STOCK_MODES, TEMPLATE_VERSION } = require('../../constants/transfer');
const { csvCell } = require('../../utils/csv');
const { httpError } = require('../../utils/helpers');
const { EXCEL_CELL_MAX, writeXlsx } = require('../../utils/xlsx');
const { BY_KEY } = require('./columns');
const { LAYOUTS } = require('./fileReader');

const BOM = '\uFEFF';
const NUMERIC = new Set(['price', 'old_price', 'on_hand', 'reserved', 'available', 'low_stock_threshold']);
const titleOf = (key) => {
  const c = BY_KEY.get(key);
  return c?.readOnly ? `${key} (read-only)` : c?.required || key === 'template_version' || key === 'row_type' ? `${key}*` : key;
};
const fit = (key, value) => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' || NUMERIC.has(key)) return value;
  return String(value).length > EXCEL_CELL_MAX ? KEEP : String(value);
};
const rowOf = (layout, kind, item, context, extra = {}) => {
  const product = kind === 'product' ? item : context.product;
  return LAYOUTS[layout].map((key) => {
    if (key === 'template_version') return TEMPLATE_VERSION;
    if (key in extra) return extra[key];
    const column = BY_KEY.get(key);
    return column?.kinds.includes(kind) ? fit(key, column.get(item, { ...context, product })) : '';
  });
};

const csvFile = (rows) => Buffer.from(BOM + rows.map((r) => `${r.map(csvCell).join(',')}\r\n`).join(''));
const sheet = (name, rows, { validations = true } = {}) => {
  const keys = LAYOUTS[name];
  return {
    name, rows,
    columns: keys.map((key) => {
      const c = BY_KEY.get(key);
      const title = titleOf(key);
      return { title, width: c?.width || Math.max(14, title.length + 2), wrap: c?.wrap, style: c?.readOnly ? 3 : title.endsWith('*') ? 2 : 1 };
    }),
    validations: validations ? keys.flatMap((key, column) => (BY_KEY.get(key)?.values ? [{ column, values: BY_KEY.get(key).values }] : [])) : [],
  };
};

const INSTRUCTIONS = [
  ['შაბლონის ვერსია / Template version', TEMPLATE_VERSION],
  ['', ''],
  ['რეჟიმები / Import modes', Object.entries(MODES).map(([k, m]) => `${k}: ${m.ka} / ${m.en}`).join('\n')],
  ['შესაბამისობა / Matching', 'არსებული ჩანაწერი მხოლოდ product_id / variant_id ან SKU-ით იძებნება, სახელით - არასდროს. ფაილში არარსებული პროდუქტი უცვლელი რჩება.\nRecords are matched only by product_id / variant_id or SKU, never by name. Products missing from the file stay as they are.'],
  ['ცარიელი უჯრა / Empty cell', `ცარიელი უჯრა ან გამოტოვებული სვეტი არსებულ მნიშვნელობას არ ცვლის. გასასუფთავებლად ჩაწერეთ ${CLEAR} (მხოლოდ არასავალდებულო ველებში). ${KEEP} ნიშნავს, რომ მნიშვნელობა უჯრაში ვერ ჩაეტია და უცვლელი რჩება.\nAn empty cell or a missing column keeps the current value. Write ${CLEAR} to erase an optional field. ${KEEP} marks a value that did not fit into a cell; it stays unchanged.`],
  ['SKU', 'A-Z, 0-9, - და _, მაქსიმუმ 64 სიმბოლო; უნიკალურია ყველა პროდუქტსა და ვარიანტს შორის. ახალ ჩანაწერს ცარიელზე ავტომატურად ენიჭება. არსებულის შესაცვლელად მიუთითეთ product_id ან variant_id; საჭიროა SKU-ს მართვის უფლება.\nUse A-Z, 0-9, - and _, at most 64 characters; unique across all products and variants. A new record without one gets it automatically. To change an existing SKU provide product_id or variant_id; the Manage SKU permission is required.'],
  ['კატეგორია და ბრენდი / Category and brand', 'მიუთითეთ არსებული slug ან ID (იხ. ექსპორტი). ახალი კატეგორია ან ბრენდი იმპორტით არ იქმნება.\nUse an existing slug or ID (see an export). Imports never create categories or brands.'],
  ['მახასიათებლები / Attributes', 'attributes სვეტში იწერება კატეგორიის მახასიათებლები: გასაღები | მნიშვნელობა KA | მნიშვნელობა EN. რამდენიმე მნიშვნელობა - რამდენიმე ხაზი ერთი გასაღებით. გასაღებები და დასაშვები მნიშვნელობები ჩამოთვლილია ფურცელზე Attributes; უცნობი გასაღები შეცდომაა და ახალ მახასიათებელს არ ქმნის. მახასიათებელი ვარიანტს არ ქმნის.\nThe attributes column holds the attributes of the category: key | value KA | value EN. For several values repeat the key on another line. Keys and allowed values are listed on the Attributes sheet; an unknown key is an error and never creates an attribute. Attributes do not create variants.'],
  ['ვარიანტები / Variants', 'ვარიანტის სტრიქონს სჭირდება product_id ან parent_sku. ვარიანტებიან ახალ პროდუქტს SKU ფაილში უნდა ჰქონდეს, რომ ვარიანტები მიებას. მისი ფასი და მარაგი მხოლოდ ვარიანტების სტრიქონებში იწერება.\nA variant row needs product_id or parent_sku. A new product with variants must have a SKU in the file so its variants can refer to it. Its price and stock belong to the variant rows only.'],
  ['მარაგი / Stock', `stock_adjustment: ${Object.entries(STOCK_MODES).map(([k, ka]) => `${k} (${ka})`).join(', ')}. ცარიელი - უცვლელი. ახალ ჩანაწერს საწყისი რაოდენობა stock_quantity-ით ეთითება. აღრიცხვის ჩასართავად: tracking = tracked, stock_adjustment = set და რაოდენობა. on_hand, reserved და available მხოლოდ სანახავია.\nEmpty stock_adjustment keeps the quantity. For a new record stock_quantity is the opening stock. To start tracking: tracking = tracked, stock_adjustment = set and a quantity. on_hand, reserved and available are read-only.`],
  ['თარგმანი / Translations', '..._en სვეტები არასავალდებულოა; ცარიელის ნაცვლად მაღაზიაში ქართული ჩანს.\nThe ..._en columns are optional; the store falls back to Georgian.'],
  ['სია უჯრაში / Lists in a cell', 'თითო ხაზზე ერთი ჩანაწერი, ნაწილები გამოყოფილია |-ით. ტექსტის შიგნით გამოიყენეთ \\|. სია მთლიანად იცვლება.\nOne entry per line, parts separated by |. Write \\| for a literal |. The whole list is replaced.'],
  ['ლიმიტები / Limits', `${LIMITS.fileBytes / 1024 / 1024} MB, ${LIMITS.rows} პროდუქტი და ვარიანტი / products and variants. .xlsm, ფორმულები და მაკროსები არ მიიღება / .xlsm, formulas and macros are rejected.`],
  ['შემოწმება / Validation', `ბაზა მხოლოდ preview-ის დადასტურების შემდეგ იცვლება; ერთი შეცდომაც კი მთელ იმპორტს აჩერებს. გაუქმება შესაძლებელია ${ROLLBACK_DAYS} დღე, თუ ჩანაწერები არ შეცვლილა.\nNothing is written before you confirm the preview; a single error blocks the whole import. An import can be rolled back for ${ROLLBACK_DAYS} days while its records are unchanged.`],
];
const example = {
  product: { sku: 'EXAMPLE-01', name_ka: 'მაგალითი: სმარტფონი', name_en: 'Example: Smartphone', category: 'smartphones', brand: 'example-brand', short_description_ka: 'მოკლე აღწერა', short_description_en: 'Short description', description_ka: '<p>სრული აღწერა</p>', description_en: '<p>Full description</p>', features: '5G მხარდაჭერა | 5G support', specifications: 'ეკრანი | Display | 6.1 ინჩი | 6.1 inches', attributes: 'ფერი | შავი | Black', condition: 'new', status: 'inactive', featured: 'no', low_stock_threshold: 3 },
  variant: { parent_sku: 'EXAMPLE-01', sku: 'EXAMPLE-01-BLK', options: 'ფერი | Color | შავი | Black', price: 999.99, old_price: 1099.99, tracking: 'tracked', stock_adjustment: 'set', stock_quantity: 10, status: 'active' },
};
const exampleRow = (layout, kind, extra = {}) => LAYOUTS[layout].map((key) => (key === 'template_version' ? TEMPLATE_VERSION : extra[key] ?? (BY_KEY.get(key)?.kinds.includes(kind) ? example[kind][key] ?? '' : '')));

const instructionsSheet = () => {
  const rows = [...INSTRUCTIONS, ['', ''], ['სვეტი / Column', 'აღწერა / Description', 'ფურცელი / Sheet', 'მნიშვნელობები / Values', 'მაგალითი / Example']];
  for (const c of BY_KEY.values()) {
    const flags = [c.required && 'სავალდებულო ახალი ჩანაწერისთვის / required for new records', c.readOnly && 'მხოლოდ სანახავი / read-only', c.clearable && `${CLEAR} დასაშვებია / allowed`].filter(Boolean).join('; ');
    rows.push([c.key, `${c.ka}\n${c.en}${flags ? `\n(${flags})` : ''}`, c.csvOnly ? 'CSV; XLSX: Specifications' : c.kinds.map((k) => (k === 'product' ? 'Products' : 'Variants')).join(', '), (c.values || []).join(', '), String(c.kinds.map((k) => example[k][c.key]).find((v) => v !== undefined) ?? '')]);
  }
  return { name: 'Instructions', columns: [{ width: 34, wrap: true }, { width: 90, wrap: true }, { width: 26, wrap: true }, { width: 34, wrap: true }, { width: 44, wrap: true }], rows };
};

/** ცნობარი თანამშრომლისთვის: რომელ კატეგორიას რა მახასიათებლები აქვს. იმპორტი ამ ფურცელს არ კითხულობს */
const attributesSheet = (tree, categories) => {
  const titles = ['category', 'category_name', 'key', 'name_ka', 'name_en', 'type', 'unit', 'required', 'allowed_values (KA | EN)'];
  const rows = categories.flatMap((c) => {
    const place = tree.path(c._id).map((x) => x.name).join(' / ');
    return tree.attributes(c._id).filter((a) => a.isActive).map((a) => [
      c.slug, place, a.key, a.label, a.labelEn, a.type, a.unit, a.required ? 'yes' : 'no',
      a.type === 'boolean' ? 'yes\nno' : a.values.length ? a.values.map((v) => [v.value, v.valueEn].filter(Boolean).join(' | ')).join('\n') : a.min !== null || a.max !== null ? `${a.min ?? '...'} - ${a.max ?? '...'}` : '',
    ]);
  });
  return { name: 'Attributes', columns: titles.map((title, i) => ({ title, width: [22, 44, 26, 26, 26, 12, 12, 12, 44][i], wrap: i === 8, style: 3 })), rows: rows.map((r) => r.map((v) => (String(v).length > EXCEL_CELL_MAX ? String(v).slice(0, EXCEL_CELL_MAX) : v))) };
};

/** products — დალაგებული lean დოკუმენტები; context: { tree, brands, lowStock } */
const exportFile = (products, format, context) => {
  if (!products.length) throw httpError(404, 'ექსპორტისთვის მონაცემები ვერ მოიძებნა', { code: 'EXPORT_EMPTY' });
  if (format === 'csv') {
    const rows = [LAYOUTS.csv.map(titleOf)];
    for (const product of products) {
      rows.push(rowOf('csv', 'product', product, context, { row_type: 'product' }));
      for (const v of product.variants || []) rows.push(rowOf('csv', 'variant', v, { ...context, product }, { row_type: 'variant' }));
    }
    return csvFile(rows);
  }
  const specs = products.flatMap((p) => (p.specifications || []).map((s) => [TEMPLATE_VERSION, String(p._id), p.sku || '', s.key, s.keyEn || '', s.value, s.valueEn || '']));
  return writeXlsx([
    sheet('Products', products.map((p) => rowOf('Products', 'product', p, context))),
    sheet('Variants', products.flatMap((product) => (product.variants || []).map((v) => rowOf('Variants', 'variant', v, { ...context, product })))),
    sheet('Specifications', specs, { validations: false }),
    attributesSheet(context.tree, [...new Set(products.map((p) => String(p.category)))].map((id) => context.tree.byId.get(id)).filter(Boolean)),
    instructionsSheet(),
  ]);
};
const templateFile = (format, tree) =>
  format === 'csv'
    ? csvFile([LAYOUTS.csv.map(titleOf), exampleRow('csv', 'product', { row_type: 'example' }), exampleRow('csv', 'variant', { row_type: 'example' })])
    : writeXlsx([sheet('Products', []), sheet('Variants', []), sheet('Specifications', [], { validations: false }), attributesSheet(tree, tree.all.filter((c) => c.isActive)), instructionsSheet()]);

module.exports = { exportFile, templateFile };
