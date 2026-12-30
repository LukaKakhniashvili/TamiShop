const crypto = require('crypto');
const { LIMITS, TEMPLATE_VERSION, issue } = require('../../constants/transfer');
const { FORMULA, readXlsx } = require('../../utils/xlsx');
const { parseCsv, unprotect } = require('../../utils/csvParse');
const { httpError } = require('../../utils/helpers');
const { COLUMNS, cellText } = require('./columns');

const bad = (message, code = 'FILE_INVALID') => httpError(400, message, { code });
const SPEC_COLUMNS = ['product_id', 'product_sku', 'name_ka', 'name_en', 'value_ka', 'value_en'];
const keysOf = (kind, csv) => COLUMNS.filter((c) => (kind === 'csv' || c.kinds.includes(kind)) && (csv || !c.csvOnly)).map((c) => c.key);
const LAYOUTS = {
  csv: ['template_version', 'row_type', ...keysOf('csv', true)],
  Products: ['template_version', ...keysOf('product')],
  Variants: ['template_version', ...keysOf('variant')],
  Specifications: ['template_version', ...SPEC_COLUMNS],
};
const header = (value) => String(value ?? '').trim().toLowerCase().replace(/\s*(\*|\(read-only\))$/, '').trim();

/** [{ row, cells: [...] }] → [{ row, cells: { სვეტი: ტექსტი }, formulas: [სვეტი] }] */
const toRecords = (rows, sheet, budget) => {
  const [head, ...body] = rows || [];
  if (!head) return [];
  const known = new Set(LAYOUTS[sheet]);
  const keys = Array.from(head.cells, (c) => (c === FORMULA ? '' : header(c)));
  const label = sheet === 'csv' ? '' : ` (${sheet})`;
  const unknown = keys.filter((k) => k && !known.has(k));
  if (unknown.length) throw bad(`უცნობი სვეტები${label}: ${unknown.slice(0, 10).join(', ')}`, 'COLUMNS_UNKNOWN');
  const repeated = keys.filter((k, i) => k && keys.indexOf(k) !== i);
  if (repeated.length) throw bad(`სვეტები მეორდება${label}: ${repeated.join(', ')}`, 'COLUMNS_REPEATED');
  const required = { csv: ['template_version', 'row_type', 'sku'], Products: ['template_version', 'sku'], Variants: ['template_version', 'sku', 'parent_sku'], Specifications: ['name_ka', 'value_ka'] }[sheet];
  const missing = required.filter((k) => !keys.includes(k));
  if (missing.length) throw bad(`აკლია სავალდებულო სვეტები${label}: ${missing.join(', ')}`, 'COLUMNS_MISSING');
  return body.map(({ row, cells }) => {
    const record = { row, cells: {}, formulas: [] };
    keys.forEach((key, i) => {
      const raw = cells[i];
      if (raw === FORMULA) return record.formulas.push(key || `#${i + 1}`);
      const value = cellText(sheet === 'csv' ? unprotect(String(raw ?? '')) : raw).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
      if (!value) return undefined;
      if (!key) throw bad(`სტრიქონი ${row}: მნიშვნელობა სვეტის სათაურის გარეშეა`, 'COLUMNS_UNKNOWN');
      budget.left -= Buffer.byteLength(value);
      if (budget.left < 0) throw httpError(413, 'ფაილში ძალიან ბევრი ტექსტია - გაყავით რამდენიმე ფაილად', { code: 'FILE_TOO_LARGE' });
      record.cells[key] = value;
      return undefined;
    });
    const version = record.cells.template_version;
    if (sheet !== 'Specifications' && version !== TEMPLATE_VERSION) {
      throw bad(version ? `შაბლონის ვერსია ${version.slice(0, 20)} აღარ მიიღება - ჩამოტვირთეთ ახალი (ვერსია ${TEMPLATE_VERSION})` : `სტრიქონი ${row}${label}: template_version სავალდებულოა (${TEMPLATE_VERSION})`, 'TEMPLATE_VERSION');
    }
    return record;
  });
};

/** ფაილი → { format, fileHash, products, variants, specs }. ბაზას არ ეხება */
const readFile = (buffer, fileName) => {
  const extension = /\.([a-z0-9]+)$/i.exec(String(fileName || ''))?.[1]?.toLowerCase();
  if (!['csv', 'xlsx'].includes(extension)) throw bad('მიიღება მხოლოდ .csv და .xlsx ფაილი', 'FILE_TYPE');
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw bad('ფაილი ცარიელია');
  if (buffer.length > LIMITS.fileBytes) throw httpError(413, `ფაილი ძალიან დიდია (მაქსიმუმ ${LIMITS.fileBytes / 1024 / 1024} MB)`, { code: 'FILE_TOO_LARGE' });
  const zipped = buffer.length >= 4 && buffer.readUInt32LE(0) === 0x04034b50;
  if (zipped !== (extension === 'xlsx')) throw bad('ფაილის შიგთავსი მის ტიპს არ ემთხვევა', 'FILE_TYPE');
  const budget = { left: LIMITS.textBytes };
  let result;
  if (extension === 'xlsx') {
    const { sheets } = readXlsx(buffer, { wanted: ['Products', 'Variants', 'Specifications'], maxRows: (name) => (name === 'Specifications' ? LIMITS.specRows : LIMITS.rows), maxColumns: LIMITS.columns });
    if (!sheets.Products && !sheets.Variants) throw bad('ფაილში ფურცელი Products ან Variants ვერ მოიძებნა', 'COLUMNS_MISSING');
    result = { products: toRecords(sheets.Products, 'Products', budget), variants: toRecords(sheets.Variants, 'Variants', budget), specs: toRecords(sheets.Specifications, 'Specifications', budget) };
  } else {
    const records = toRecords(parseCsv(buffer, { maxRows: LIMITS.rows, maxColumns: LIMITS.columns }), 'csv', budget);
    const type = (r) => (r.cells.row_type || '').toLowerCase();
    const wrong = records.find((r) => !['product', 'variant', 'example'].includes(type(r)));
    if (wrong) throw bad(`სტრიქონი ${wrong.row}: row_type უნდა იყოს product ან variant`, 'ROW_TYPE');
    result = { products: records.filter((r) => type(r) === 'product'), variants: records.filter((r) => type(r) === 'variant'), specs: [] };
  }
  const rows = result.products.length + result.variants.length;
  if (!rows) throw bad('ფაილში მონაცემები არ არის', 'FILE_EMPTY');
  if (rows > LIMITS.rows) throw httpError(413, `სტრიქონები ძალიან ბევრია: მაქსიმუმ ${LIMITS.rows}`, { code: 'FILE_TOO_LARGE' });
  return { format: extension, fileHash: crypto.createHash('sha256').update(buffer).digest('hex'), ...result };
};

module.exports = { LAYOUTS, SPEC_COLUMNS, readFile, formulaIssues: (record) => record.formulas.map((f) => issue(f, 'FORMULA')) };
