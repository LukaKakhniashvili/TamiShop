const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers');
const { TEMPLATE_VERSION } = require('../constants/transfer');
const { LAYOUTS } = require('../services/transfer/fileReader');
const { readXlsx, writeXlsx, writeZip } = require('../utils/xlsx');
const { parseCsv } = require('../utils/csvParse');
const { csvCell } = require('../utils/csv');

let admin;
let phones;
let brand;
let buyer;
before(async () => {
  await h.start();
  admin = await h.makeStaff();
  phones = await h.makeCategory({ name: 'სმარტფონები', nameEn: 'Smartphones', slug: 'phones', filterConfiguration: [{ key: 'მეხსიერება', label: 'მეხსიერება' }] });
  brand = await h.Brand.create({ name: 'Acme', slug: 'acme' });
  buyer = await h.makeBuyer();
});
after(h.stop);

// ---------------------------------------------------------------- დამხმარეები

/** rows: [{ type, ...სვეტები }] → CSV; სვეტები მხოლოდ ის, რაც გამოიყენება */
const csvOf = (rows, columns) => {
  const keys = columns || [...new Set(['template_version', 'row_type', 'sku', ...rows.flatMap((r) => Object.keys(r))])];
  const line = (r) => keys.map((k) => csvCell(k === 'template_version' ? TEMPLATE_VERSION : r[k] ?? '')).join(',');
  return Buffer.from(`\uFEFF${[keys.join(','), ...rows.map(line)].join('\r\n')}`);
};
const xlsxOf = (sheets) => writeXlsx(Object.entries(sheets).map(([name, rows]) => {
  const keys = [...new Set(['template_version', 'sku', ...(name === 'Variants' ? ['parent_sku'] : []), ...rows.flatMap((r) => Object.keys(r))])].filter((k) => name !== 'Specifications' || LAYOUTS.Specifications.includes(k));
  return { name, columns: keys.map((title) => ({ title })), rows: rows.map((r) => keys.map((k) => (k === 'template_version' ? TEMPLATE_VERSION : r[k] ?? ''))) };
}));
const validate = (file, { mode = 'upsert', name = 'test.csv', token = admin.token } = {}) =>
  h.call('POST', `product-import-validate?mode=${mode}`, { raw: file, token, headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(name) } });
const execute = (plan, token = admin.token) => h.post(`product-import-execute/${plan}`, {}, { token });
const finished = (id, token = admin.token) => h.waitFor(async () => {
  const { data } = await h.get(`product-import-details/${id}`, { token });
  return data.status !== 'processing' && data;
});
const run = async (file, options) => {
  const v = await validate(file, options);
  assert.equal(v.status, 200, JSON.stringify(v.data));
  assert.ok(v.data.ready, JSON.stringify(v.data.rows.filter((r) => r.errors.length)));
  const e = await execute(v.data.plan, options?.token);
  assert.equal(e.status, 202, JSON.stringify(e.data));
  return { preview: v.data, batch: await finished(e.data.batch, options?.token) };
};
const codes = (data) => data.rows.flatMap((r) => r.errors.map((e) => `${e.field}:${e.code}`));
const bySku = (sku) => h.Product.findOne({ $or: [{ sku }, { 'variants.sku': sku }] });
const product = (fields = {}) => h.post('product-create', { name: 'საიმპორტო', category: phones._id, price: 100, stockQuantity: 10, ...fields }, { token: admin.token }).then((r) => {
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data;
});
const color = (ka, en) => [{ key: 'ფერი', keyEn: 'Color', value: ka, valueEn: en }];
const NEW = { row_type: 'product', name_ka: 'ახალი', category: 'phones', price: '10' };

// ---------------------------------------------------------------- ფაილი

test('XLSX და CSV: ქართული, ბრჭყალები, გამყოფი, მაკროსი, zip bomb, დაზიანებული ფაილი', async () => {
  const options = { wanted: ['Products'], maxRows: 5, maxColumns: 5 };
  const file = writeXlsx([{ name: 'Products', columns: [{ title: 'a' }], rows: [['=1+1'], ['ა<b>&"\nბ']] }]);
  assert.deepEqual(readXlsx(file, options).sheets.Products.map((r) => r.cells), [['a'], ['=1+1'], ['ა<b>&"\nბ']]);
  assert.deepEqual(parseCsv(Buffer.from('\uFEFFa;b\r\n"ა;""ბ""\n2";3\r\n;\r\n'), options).map((r) => r.cells), [['a', 'b'], ['ა;"ბ"\n2', '3']]);
  assert.throws(() => parseCsv(Buffer.from('a,b\n"x'), options), /ბრჭყალი/);
  assert.throws(() => parseCsv(Buffer.from([0x61, 0xff, 0xfe]), options), /UTF-8/);
  assert.throws(() => parseCsv(Buffer.from(`a\n${'1\n'.repeat(7)}`), options), /მაქსიმუმ 5/);

  const parts = (extra) => [['[Content_Types].xml', '<Types/>'], ['xl/workbook.xml', '<workbook/>'], ...extra];
  assert.throws(() => readXlsx(writeZip(parts([['xl/vbaProject.bin', 'x']])), options), /მაკროსიანი/);
  assert.throws(() => readXlsx(writeZip(parts([['xl/big.xml', Buffer.alloc(30 * 1024 * 1024)]])), options), /დიდია/);
  // არქივში მითითებული ზომა ტყუილია: რეალური გახსნაც იზღუდება
  const bomb = writeZip([['[Content_Types].xml', Buffer.alloc(30 * 1024 * 1024)], ['xl/workbook.xml', '<workbook/>']]);
  bomb.writeUInt32LE(10, bomb.indexOf(Buffer.from([0x50, 0x4b, 1, 2])) + 24);
  assert.throws(() => readXlsx(bomb, options), /დიდია/);
  assert.throws(() => readXlsx(writeZip([['[Content_Types].xml', '<!DOCTYPE x [<!ENTITY a "b">]><Types/>'], ['xl/workbook.xml', '<!DOCTYPE x><workbook/>']]), options), /დაზიანებულია/);
  assert.throws(() => readXlsx(Buffer.from('PK\u0003\u0004 not a zip at all, definitely'), options), /დაზიანებულია/);

  const bad = async (buffer, name, code) => {
    const r = await validate(buffer, { name });
    assert.ok([400, 413].includes(r.status), `${name}: ${r.status}`);
    assert.equal(r.data.code, code, `${name}: ${r.data.message}`);
  };
  await bad(file, 'book.xlsm', 'FILE_TYPE');
  await bad(file, 'renamed.csv', 'FILE_TYPE');
  await bad(csvOf([NEW]), 'renamed.xlsx', 'FILE_TYPE');
  await bad(Buffer.from('<html>'), 'page.html', 'FILE_TYPE');
  await bad(csvOf([{ ...NEW, hacker: '1' }]), 'a.csv', 'COLUMNS_UNKNOWN');
  await bad(Buffer.from('name_ka\nx'), 'a.csv', 'COLUMNS_MISSING');
  await bad(Buffer.from('template_version,row_type,sku\n9,product,A'), 'a.csv', 'TEMPLATE_VERSION');
  await bad(csvOf([]), 'a.csv', 'FILE_EMPTY');
  await bad(csvOf(Array.from({ length: 2001 }, () => NEW)), 'a.csv', 'FILE_TOO_LARGE');
  assert.equal((await validate(csvOf([NEW]), { mode: 'delete' })).data.code, 'MODE_REQUIRED');
  assert.equal(await h.Product.countDocuments(), 0);
});

test('ფორმულა უჯრაში უარყოფილია და არ გამოითვლება', async () => {
  const sheet = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>template_version</t></is></c><c r="B1" t="inlineStr"><is><t>sku</t></is></c><c r="C1" t="inlineStr"><is><t>price</t></is></c></row><row r="2"><c r="A2"><v>1</v></c><c r="B2" t="inlineStr"><is><t>F-1</t></is></c><c r="C2"><f>1+1</f><v>2</v></c></row></sheetData></worksheet>';
  const file = writeZip([
    ['[Content_Types].xml', '<Types/>'],
    ['xl/workbook.xml', '<workbook xmlns:r="r"><sheets><sheet name="Products" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml', sheet],
  ]);
  const { data } = await validate(file, { name: 'f.xlsx' });
  assert.ok(codes(data).includes('price:FORMULA'), JSON.stringify(data));
  assert.equal(data.ready, false);
});

// ---------------------------------------------------------------- ექსპორტი და შაბლონი

test('ექსპორტი → უცვლელი იმპორტი: ორივე ფორმატი ცვლილებას არ აჩვენებს', async () => {
  const p = await product({
    name: '=HYPERLINK("x") ტელეფონი', nameEn: 'Phone', sku: 'RT-1', brand: brand._id, description: '<p>აღ|წერა &amp; "ბრჭყალი"</p>', features: [{ text: 'ერთი | ორი\\სამი', textEn: 'one' }],
    specifications: [{ key: 'ეკრანი', keyEn: 'Display', value: '6,1 | "', valueEn: '6.1' }], attributes: [{ key: 'მეხსიერება', value: '128 GB' }], images: ['/api/image/a', 'https://x.test/b.png'],
    variants: [{ options: color('შავი', 'Black'), price: 300, oldPrice: 350, stockQuantity: 3, sku: 'RT-1-B' }, { options: color('თეთრი', 'White'), price: 310, stockQuantity: '', sku: 'RT-1-W' }],
  });
  await product({ name: 'მარტივი', sku: 'RT-2', oldPrice: 150, onSale: true, image: 'data:image/png;base64,AAAA' });
  for (const format of ['csv', 'xlsx']) {
    const file = await h.call('GET', `product-export?format=${format}`, { token: admin.token });
    assert.equal(file.status, 200);
    assert.match(file.headers.get('content-disposition'), new RegExp(`arigato_products_.*\\.${format}`));
    const buffer = format === 'csv' ? Buffer.from(`\uFEFF${String(file.data).replace(/^\uFEFF/, '')}`) : file.data;
    if (format === 'csv') assert.match(String(file.data), /"'=HYPERLINK/);
    const { status, data } = await validate(buffer, { mode: 'update', name: `e.${format}` });
    assert.equal(status, 200, JSON.stringify(data));
    assert.deepEqual([codes(data), data.rows.flatMap((r) => r.changes)], [[], []], format);
    assert.deepEqual([data.summary.unchanged, data.ready], [4, false], format);
  }
  assert.equal((await bySku('RT-1')).updatedAt.toISOString(), p.updatedAt);
});

test('ექსპორტის ფილტრები, მონიშნული, ცარიელი; შაბლონი იმპორტით იკითხება', async () => {
  const rows = async (query) => {
    const r = await h.call('GET', `product-export?format=csv&${query}`, { token: admin.token });
    return r.status === 200 ? parseCsv(Buffer.from(r.data), { maxRows: 99, maxColumns: 80 }).slice(1).map((x) => x.cells[5]) : r.status;
  };
  assert.deepEqual(await rows('sku=rt-1-w'), ['RT-1', 'RT-1-B', 'RT-1-W']);
  assert.deepEqual(await rows('stock=not_tracked&category=phones'), ['RT-1', 'RT-1-B', 'RT-1-W']);
  assert.deepEqual(await rows('stock=in_stock'), ['RT-2']);
  assert.equal(await rows('brand=none'), 404);
  assert.deepEqual(await rows(`ids=${(await bySku('RT-2'))._id}`), ['RT-2']);
  assert.deepEqual(await rows('translation=missing'), ['RT-2']);

  const xlsx = await h.call('GET', 'product-import-template?format=xlsx', { token: admin.token });
  const { names, sheets } = readXlsx(xlsx.data, { wanted: ['Products', 'Variants', 'Instructions'], maxRows: 500, maxColumns: 80 });
  assert.deepEqual(names, ['Products', 'Variants', 'Specifications', 'Attributes', 'Instructions']);
  assert.equal(sheets.Products.length, 1);
  assert.match(JSON.stringify(sheets.Instructions), /CLEAR.*parent_sku/);
  const csv = await h.call('GET', 'product-import-template?format=csv', { token: admin.token });
  assert.equal((await validate(Buffer.from(csv.data), { name: 't.csv' })).data.code, 'FILE_EMPTY'); // მაგალითები არ იტვირთება
});

// ---------------------------------------------------------------- რეჟიმები

test('დამატება: პროდუქტი ვარიანტებითა და მახასიათებლებით (XLSX), ავტომატური SKU, საწყისი მარაგი, ისტორია', async () => {
  const file = xlsxOf({
    Products: [{ sku: 'imp-1', name_ka: 'იმპორტი', name_en: 'Imported', category: String(phones._id), brand: 'acme', status: 'active' }, { name_ka: 'კოდის გარეშე', category: 'phones', price: 19.989999999999998, stock_quantity: 4 }],
    Variants: [{ parent_sku: 'IMP-1', sku: 'IMP-1-A', options: 'ფერი | Color | შავი | Black', price: 200, stock_quantity: 7 }, { parent_sku: 'imp-1', options: 'ფერი | Color | თეთრი | White', price: 150, availability: 'out_of_stock' }],
    Specifications: [{ product_sku: 'IMP-1', name_ka: 'წონა', name_en: 'Weight', value_ka: '1 კგ', value_en: '1 kg' }],
  });
  const before = await h.Product.countDocuments();
  const v = await validate(file, { name: 'ახალი.xlsx', mode: 'create' });
  assert.deepEqual([v.status, v.data.ready], [200, true], JSON.stringify(v.data));
  assert.deepEqual([v.data.summary.productsCreated, v.data.summary.variantsCreated, v.data.summary.stockAdjustments], [2, 2, 2]);
  assert.equal(await h.Product.countDocuments(), before); // preview არაფერს წერს
  assert.equal(await h.SkuEntry.countDocuments({ _id: 'IMP-1' }), 0);

  const results = await Promise.all([1, 2, 3].map(() => execute(v.data.plan)));
  assert.deepEqual(results.map((r) => r.status).sort(), [202, 409, 409]); // ერთი გეგმა ერთხელ
  const batch = await finished(results.find((r) => r.status === 202).data.batch);
  assert.deepEqual([batch.status, batch.fileName, batch.result.created, batch.result.variantsCreated, batch.result.stockAdjustments, batch.result.failed], ['completed', 'ახალი.xlsx', 2, 2, 2, 0]);
  const p = await bySku('IMP-1');
  assert.deepEqual([p.nameEn, p.price, p.stockQuantity, p.variants[0].stockQuantity, p.variants[1].stockQuantity, p.variants[1].inStock, p.specifications[0].valueEn, String(p.brand)], ['Imported', 200, 7, 7, null, false, '1 kg', String(brand._id)]);
  assert.match(p.variants[1].sku, /^IMP-1-\d\d$/);
  const auto = await h.Product.findOne({ name: 'კოდის გარეშე' });
  assert.match(auto.sku, /^ARG-\d{6}$/);
  assert.deepEqual([auto.price, auto.stockQuantity], [19.99, 4]);
  const moves = await h.InventoryMovement.find({ importBatch: batch._id });
  assert.deepEqual(moves.map((m) => [m.type, m.source, m.newQuantity, String(m.staff)]).sort(), [['opening', 'import', 4, String(admin.user._id)], ['opening', 'import', 7, String(admin.user._id)]]);
});

test('განახლება: ცარიელი უჯრა ინახავს, [CLEAR] ასუფთავებს, ვარიანტის მარაგი, ფასი; სხვა ველი უცვლელია', async () => {
  const p = await bySku('IMP-1');
  const { preview, batch } = await run(csvOf([
    { row_type: 'product', product_id: String(p._id), name_ka: '', name_en: '[CLEAR]', warranty_ka: '2 წელი' },
    { row_type: 'variant', sku: 'IMP-1-A', price: '180.5', old_price: '200', stock_adjustment: 'decrease', stock_quantity: '2' },
  ]), { mode: 'update' });
  const changes = Object.fromEntries(preview.rows.flatMap((r) => r.changes.map((c) => [`${r.row}.${c.field}`, [c.previous, c.next]])));
  assert.deepEqual(changes, { '2.name_en': ['Imported', ''], '2.warranty_ka': ['', '2 წელი'], '3.price': ['200', '180.5'], '3.old_price': ['', '200'], '3.on_hand': ['7', '5'] });
  assert.deepEqual([batch.result.updated, batch.result.variantsUpdated, batch.result.stockAdjustments], [1, 1, 1]);
  const now = await bySku('IMP-1');
  assert.deepEqual([now.name, now.nameEn, now.warranty, now.variants.length, now.price, now.stockQuantity, now.specifications.length], ['იმპორტი', '', '2 წელი', 2, 180.5, 5, 1]);
  const [move] = await h.InventoryMovement.find({ importBatch: batch._id });
  assert.deepEqual([move.type, move.change, move.previousQuantity, move.newQuantity], ['import', -2, 7, 5]);
});

test('რეჟიმები და იდენტიფიკაცია: სახელით არ ემთხვევა, დუბლიკატი, უცხო კოდი, წაშლილის კოდი', async () => {
  const p = await bySku('RT-2');
  const errors = async (rows, mode) => codes((await validate(csvOf(rows), { mode })).data);
  assert.deepEqual(await errors([{ ...NEW, sku: 'RT-2' }], 'create'), ['sku:SKU_EXISTS']);
  assert.deepEqual(await errors([{ row_type: 'product', product_id: String(p._id) }], 'create'), ['product_id:CREATE_WITH_ID']);
  assert.deepEqual(await errors([{ row_type: 'product', sku: 'NOPE', price: '1' }], 'update'), ['sku:SKU_UNKNOWN']);
  assert.deepEqual(await errors([{ row_type: 'product', name_ka: 'მარტივი', price: '1' }], 'update'), ['product_id:IDENTITY']);
  assert.deepEqual(await errors([{ ...NEW, sku: 'DUP' }, { ...NEW, sku: 'dup' }], 'upsert'), ['sku:SKU_REPEATED']);
  assert.deepEqual(await errors([{ ...NEW, sku: 'RT-1-B' }], 'upsert'), ['sku:SKU_TAKEN']);
  assert.deepEqual(await errors([{ row_type: 'product', product_id: String(p._id), sku: 'RT-1' }], 'upsert'), ['sku:SKU_TAKEN']);
  assert.deepEqual(await errors([{ row_type: 'product', product_id: String(p._id) }, { row_type: 'product', sku: 'RT-2' }], 'update'), ['product_id:ROW_REPEATED']);
  assert.deepEqual(await errors([{ row_type: 'variant', parent_sku: 'RT-2', options: 'ფერი | | შავი' }], 'upsert').then((e) => e[0]), 'parent_sku:FIRST_VARIANT');
  assert.deepEqual(await errors([{ row_type: 'variant', parent_sku: 'NONE', options: 'ფერი | | შავი' }], 'upsert'), ['parent_sku:PARENT_NOT_FOUND']);
  assert.deepEqual(await errors([{ row_type: 'variant', parent_sku: 'IMP-1', sku: 'RT-1-B' }], 'update').then((e) => e[0]), 'sku:SKU_TAKEN');

  const gone = await product({ name: 'წასაშლელი', sku: 'GONE-1' });
  assert.equal((await h.del(`product-delete/${gone._id}`, { token: admin.token })).status, 200);
  assert.deepEqual(await errors([{ ...NEW, sku: 'GONE-1' }], 'upsert'), ['sku:SKU_RETIRED']);

  // იგივე სახელი — ახალი პროდუქტია და არა არსებულის განახლება
  const same = await validate(csvOf([{ ...NEW, name_ka: 'მარტივი' }]));
  assert.equal(same.data.rows[0].operation, 'create');
});

test('უჯრების შემოწმება: კატეგორია, ბრენდი, რიცხვები, სტატუსი, სურათი, ფასდაკლება, მარაგის წესები', async () => {
  const one = async (fields, row = { ...NEW }) => codes((await validate(csvOf([{ ...row, ...fields }]))).data);
  const cases = [
    [{ category: 'სმარტფონები' }, 'category:CATEGORY'], [{ category: '' }, 'category:REQUIRED'], [{ name_ka: '' }, 'name_ka:REQUIRED'], [{ price: '' }, 'price:REQUIRED'],
    [{ brand: 'unknown' }, 'brand:BRAND'], [{ price: '-5' }, 'price:MONEY'], [{ price: '12.345' }, 'price:MONEY'], [{ price: 'NaN' }, 'price:MONEY'], [{ price: '1e9' }, 'price:MONEY'],
    [{ status: 'maybe' }, 'status:CHOICE'], [{ tracking: 'x' }, 'tracking:CHOICE'], [{ stock_quantity: '1.5' }, 'stock_quantity:INTEGER'], [{ stock_quantity: '-1' }, 'stock_quantity:INTEGER'],
    [{ low_stock_threshold: '-1' }, 'low_stock_threshold:INTEGER'], [{ name_en: 'x'.repeat(301) }, 'name_en:TOO_LONG'], [{ main_image: 'javascript:alert(1)' }, 'main_image:IMAGE'], [{ images: 'file:///etc/passwd' }, 'images:IMAGE'],
    [{ old_price: '5' }, 'old_price:OLD_PRICE'], [{ sku: 'ა' }, 'sku:SKU_INVALID'], [{ sku: 'A B' }, 'sku:SKU_INVALID'], [{ name_ka: '[CLEAR]' }, 'name_ka:NO_CLEAR'],
    [{ tracking: 'tracked' }, 'stock_quantity:STOCK_QUANTITY'], [{ tracking: 'untracked', stock_quantity: '4' }, 'stock_quantity:STOCK_UNTRACKED'], [{ stock_quantity: '4', availability: 'in_stock' }, 'availability:AVAILABILITY'],
    [{ specifications: 'მხოლოდ სახელი' }, 'specifications:PAIRS'], [{ product_id: '123' }, 'product_id:ID'], [{ product_id: 'f'.repeat(24) }, 'product_id:PRODUCT_NOT_FOUND'],
  ];
  for (const [fields, expected] of cases) assert.ok((await one(fields)).includes(expected), `${JSON.stringify(fields).slice(0, 80)} → ${await one(fields)}`);

  const old = { row_type: 'product', sku: 'RT-2' };
  assert.deepEqual(await one({ stock_quantity: '5' }, old), ['stock_adjustment:STOCK_MODE']);
  assert.deepEqual(await one({ stock_adjustment: 'set' }, old), ['stock_quantity:STOCK_QUANTITY']);
  assert.deepEqual(await one({ stock_adjustment: 'decrease', stock_quantity: '99' }, old), ['stock_quantity:STOCK_NEGATIVE']);
  assert.deepEqual(await one({ price: '200' }, old), ['old_price:OLD_PRICE']); // ძველი ფასი 150-ია
  assert.deepEqual(await one({ price: '5', stock_quantity: '4' }, { row_type: 'product', sku: 'RT-1' }), ['price:VARIANT_FIELD', 'stock_quantity:VARIANT_FIELD']);
  const html = await validate(csvOf([{ ...NEW, description_ka: '<p onclick="x()">ტექსტი</p><script>alert(1)</script>' }]));
  assert.equal(html.data.rows[0].changes.find((c) => c.field === 'description_ka').next, 'ტექსტი');
  assert.equal(await h.Category.countDocuments(), 1);
  assert.equal(await h.Brand.countDocuments(), 1);
});

test('შეცდომით შესრულება შეუძლებელია; შეცდომების ანგარიში; სხვისი და ვადაგასული გეგმა', async () => {
  const { data } = await validate(csvOf([{ ...NEW, sku: 'OK-1' }, { ...NEW, sku: '=BAD', price: 'x' }]));
  assert.deepEqual([data.ready, data.summary.invalid, data.summary.productsCreated], [false, 1, 1]);
  assert.equal((await execute(data.plan)).data.code, 'PLAN_INVALID');
  assert.equal(await bySku('OK-1'), null);
  const report = await h.get(`product-import-report/${data.plan}`, { token: admin.token });
  assert.match(report.data, /'=BAD/);
  assert.match(report.data, /The price must be/);

  const good = await validate(csvOf([{ ...NEW, sku: 'OK-1' }]));
  const other = await h.makeStaff();
  assert.equal((await execute(good.data.plan, other.token)).status, 410);
  await h.ImportPlan.updateOne({ _id: good.data.plan }, { expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await execute(good.data.plan)).data.code, 'PLAN_EXPIRED');
});

// ---------------------------------------------------------------- პარალელური ცვლილებები

test('preview-ის შემდეგ შეცვლილი პროდუქტი: შესრულება უარყოფილია და არაფერი იცვლება', async () => {
  const p = await product({ sku: 'STALE-1', stockQuantity: 10 });
  const file = csvOf([{ row_type: 'product', sku: 'STALE-1', stock_adjustment: 'increase', stock_quantity: '5' }]);
  const { data } = await validate(file);
  assert.equal((await h.post('order-create', h.orderBody([h.line(p, 1)]), { token: buyer.token })).status, 201);
  const sold = await h.Product.findById(p._id);
  assert.deepEqual([sold.stockQuantity, sold.reservedQuantity], [10, 1]);
  assert.equal((await h.post(`inventory-adjust/${p._id}`, { type: 'decrease', quantity: 1, reason: 'ტესტი' }, { token: admin.token })).status, 200);
  assert.equal((await execute(data.plan)).data.code, 'PLAN_STALE');
  assert.equal((await h.Product.findById(p._id)).stockQuantity, 9);

  // დაჯავშნილზე ნაკლები მარაგი არ დაიშვება; ახალი გეგმით რეზერვი უცვლელი რჩება
  assert.deepEqual(codes((await validate(csvOf([{ row_type: 'product', sku: 'STALE-1', stock_adjustment: 'set', stock_quantity: '0' }]))).data), ['stock_quantity:STOCK_RESERVED']);
  await run(file);
  const now = await h.Product.findById(p._id);
  assert.deepEqual([now.stockQuantity, now.reservedQuantity], [14, 1]);
  const again = await validate(file);
  assert.ok(again.data.importedBefore, 'იგივე ფაილის გაფრთხილება');
});

test('SKU-ს შეცვლა: მხოლოდ ID-ით, გაფრთხილება, აუდიტი, ძველი კოდი დაკავებულია', async () => {
  const p = await product({ sku: 'OLD-SKU' });
  const { preview } = await run(csvOf([{ row_type: 'product', product_id: p._id, sku: 'new-sku' }]), { mode: 'update' });
  assert.deepEqual(preview.rows[0].changes, [{ field: 'sku', previous: 'OLD-SKU', next: 'NEW-SKU' }]);
  assert.equal(preview.rows[0].warnings[0].code, 'SKU_CHANGE');
  assert.equal((await h.SkuEntry.findById('OLD-SKU')).status, 'retired');
  const log = await h.waitFor(() => h.StaffAudit.findOne({ action: 'product-sku-change', target: p._id, 'next.sku': 'NEW-SKU' }));
  assert.equal(log.previous.sku, 'OLD-SKU');
});

// ---------------------------------------------------------------- უფლებები

test('უფლებები: იმპორტი ფასის, მარაგის, SKU-ს და შექმნის უფლებას არ ცვლის; მენეჯერს ავტომატურად არ აქვს', async () => {
  const manager = await h.makeStaff({ role: 'manager' });
  assert.equal((await validate(csvOf([NEW]), { token: manager.token })).status, 403);
  assert.equal((await h.get('product-export', { token: manager.token })).status, 403);

  const limited = await h.makeStaff({ permissions: ['products.import', 'products.update'] });
  const denied = async (fields, permission) => {
    const { data } = await validate(csvOf([{ row_type: 'product', sku: 'RT-2', ...fields }]), { token: limited.token });
    const row = data.rows[0];
    assert.ok(row.errors.some((e) => e.code === 'PERMISSION' && e.message.includes(permission)), `${permission}: ${JSON.stringify(row)}`);
  };
  await denied({ price: '99' }, 'products.price.update');
  await denied({ stock_adjustment: 'increase', stock_quantity: '1' }, 'inventory.adjust');
  await denied({ tracking: 'untracked' }, 'inventory.tracking.manage');
  await denied({ low_stock_threshold: '1' }, 'inventory.threshold.manage');
  await denied({ status: 'inactive' }, 'products.deactivate');
  await denied({ product_id: String((await bySku('RT-2'))._id), sku: 'RT-2X' }, 'products.sku.manage');
  await denied({ main_image: '/api/image/z' }, 'products.images.manage');
  await denied({ ...NEW, sku: 'N-1' }, 'products.create');

  const mine = await run(csvOf([{ row_type: 'product', sku: 'RT-2', name_en: 'Simple' }]), { token: limited.token });
  assert.equal((await bySku('RT-2')).nameEn, 'Simple');
  // უფლების ჩამორთმევა preview-სა და შესრულებას შორის
  const v = await validate(csvOf([{ row_type: 'product', sku: 'RT-2', name_en: 'Later' }]), { token: limited.token });
  await h.Role.updateOne({ _id: limited.role._id }, { $pull: { permissions: 'products.update' } });
  assert.equal((await execute(v.data.plan, limited.token)).data.code, 'PLAN_STALE');

  // ისტორია: საკუთარი; ყველასი — მხოლოდ ცალკე უფლებით
  const list = (await h.get('product-import-list', { token: limited.token })).data;
  assert.deepEqual(list.items.map((b) => b._id), [mine.batch._id]);
  assert.ok((await h.get('product-import-list', { token: admin.token })).data.total > 1);
  const foreign = (await h.ImportBatch.findOne({ staff: admin.user._id }))._id;
  assert.equal((await h.get(`product-import-details/${foreign}`, { token: limited.token })).status, 404);
  assert.equal((await h.post(`product-import-rollback/${mine.batch._id}`, {}, { token: limited.token })).status, 403);
});

// ---------------------------------------------------------------- გაუქმება

test('გაუქმება: ძველი მნიშვნელობები, კომპენსირებული მარაგი, დამატებული პროდუქტი ითიშება; ისტორია რჩება', async () => {
  const p = await product({ sku: 'RB-1', nameEn: 'Before', stockQuantity: 10, variants: undefined });
  const v = await product({ sku: 'RB-2', variants: [{ options: color('შავი', 'Black'), price: 50, stockQuantity: 2, sku: 'RB-2-B' }] });
  const { batch } = await run(csvOf([
    { row_type: 'product', product_id: p._id, sku: 'RB-1X', name_en: 'After', price: '77', stock_adjustment: 'set', stock_quantity: '3' },
    { ...NEW, sku: 'RB-NEW', stock_quantity: '5', status: 'active' },
    { row_type: 'variant', product_id: v._id, sku: 'RB-2-W', options: 'ფერი | Color | თეთრი | White', price: '60', stock_quantity: '4' },
  ]));
  assert.equal(batch.status, 'completed');
  const undo = () => h.post(`product-import-rollback/${batch._id}`, {}, { token: admin.token });
  const ledger = await h.InventoryMovement.countDocuments({ importBatch: batch._id });
  const results = await undo();
  assert.equal(results.status, 200, JSON.stringify(results.data));
  const [a, created, c] = [await h.Product.findById(p._id), await bySku('RB-NEW'), await h.Product.findById(v._id)];
  assert.deepEqual([a.sku, a.nameEn, a.price, a.stockQuantity], ['RB-1', 'Before', 100, 10]);
  assert.deepEqual([created.isActive, created.stockQuantity], [false, 0]);
  assert.deepEqual([c.variants.length, c.stockQuantity], [1, 2]);
  const moves = await h.InventoryMovement.find({ importBatch: batch._id }).sort('_id');
  assert.equal(moves.length, ledger * 2);
  assert.equal(moves.reduce((s, m) => s + m.change, 0), 0);
  assert.equal((await undo()).data.code, 'ALREADY_ROLLED_BACK');
  assert.equal((await h.get(`product-import-details/${batch._id}`, { token: admin.token })).data.status, 'rolled_back');
});

test('გაუქმება უარყოფილია, თუ ჩანაწერი მას შემდეგ შეიცვალა ან შეიკვეთა — და არაფერი იცვლება', async () => {
  const [a, b] = [await product({ sku: 'RC-1' }), await product({ sku: 'RC-2' })];
  const { batch } = await run(csvOf([{ row_type: 'product', sku: 'RC-1', price: '55' }, { row_type: 'product', sku: 'RC-2', price: '66' }]));
  assert.equal((await h.post('order-create', h.orderBody([h.line(b, 1)]), { token: buyer.token })).status, 201);
  const r = await h.post(`product-import-rollback/${batch._id}`, {}, { token: admin.token });
  assert.deepEqual([r.status, r.data.code, r.data.conflicts.map((c) => c.sku)], [409, 'ROLLBACK_CONFLICT', ['RC-2']]);
  assert.equal((await h.Product.findById(a._id)).price, 55);

  const added = await run(csvOf([{ ...NEW, sku: 'RC-3', status: 'active' }])); // რაოდენობის გარეშე: შეკვეთა მარაგს არ ცვლის
  assert.equal((await h.post('order-create', h.orderBody([h.line(await bySku('RC-3'), 1)]), { token: buyer.token })).status, 201);
  assert.equal((await h.post(`product-import-rollback/${added.batch._id}`, {}, { token: admin.token })).data.code, 'ROLLBACK_CONFLICT');
});

test('შეწყვეტილი იმპორტი: სერვერის გათიშვის შემდეგ აღინიშნება და თავიდან არ ეშვება', async () => {
  const batch = await h.ImportBatch.create({ plan: admin.user._id, status: 'processing', mode: 'upsert', fileName: 'x.csv', staff: admin.user._id, heartbeatAt: new Date(Date.now() - 10 * 60 * 1000), expiresAt: new Date(Date.now() + 1e7) });
  const { data } = await h.get(`product-import-details/${batch._id}`, { token: admin.token });
  assert.equal(data.status, 'interrupted');
});

test('აუდიტი: შემოწმება, შესრულება, დასრულება, გაუქმება, ექსპორტი; ფაილის შიგთავსი არ ინახება', async () => {
  for (const action of ['product-import-validate', 'product-import-execute', 'product-import-finish', 'product-import-rollback', 'product-export']) assert.ok(await h.waitFor(() => h.StaffAudit.exists({ action })), action);
  assert.equal(await h.ImportPlan.countDocuments({ status: 'used', records: { $ne: '{}' } }), 0);
  assert.equal(await h.InventoryMovement.countDocuments({ source: 'import', importBatch: null }), 0);
});

test('კატეგორიის მახასიათებლები: ექსპორტი, იმპორტი, უცნობი და დაუშვებელი მნიშვნელობა preview-ში, აუდიტი, გაუქმება', async () => {
  const category = await h.makeCategory({
    slug: 'attr-phones',
    filterConfiguration: [
      { key: 'ram', label: 'ოპერატიული', type: 'single', values: [{ value: '8 GB' }, { value: '16 GB' }], required: true }, { key: 'ფერი', label: 'ფერი', type: 'multi', values: [{ value: 'შავი', valueEn: 'Black' }, { value: 'თეთრი', valueEn: 'White' }] },
      { key: 'ეკრანი', label: 'ეკრანი', type: 'number', max: 10 }, { key: 'ძველი', label: 'ძველი', isActive: false },
    ],
  });
  const p = await product({ category: category._id, sku: 'ATTR-1', attributes: [{ key: 'ram', value: '8 GB' }] });
  const stored = async () => (await h.Product.findById(p._id).lean()).attributes.map((a) => [a.key, a.value, a.valueEn || ''].join('|'));

  // ცნობარი ფურცელი კატეგორიის წესებით; იმპორტი მას არ კითხულობს და ფაილი უცვლელად ბრუნდება
  const exported = await h.get('product-export?format=xlsx&search=ATTR-1', { token: admin.token });
  const rows = readXlsx(exported.data, { wanted: ['Attributes'], maxRows: 50, maxColumns: 20 }).sheets.Attributes.map((r) => r.cells);
  assert.deepEqual(rows.slice(1).map((r) => [r[0], r[2], r[5]]), [['attr-phones', 'ram', 'single'], ['attr-phones', 'ფერი', 'multi'], ['attr-phones', 'ეკრანი', 'number']]);
  const same = await validate(exported.data, { name: 'e.xlsx' });
  assert.equal(same.status, 200, JSON.stringify(same.data));
  assert.deepEqual(codes(same.data), []);

  const preview = async (attributes) => (await validate(csvOf([{ row_type: 'product', sku: 'ATTR-1', attributes }]), { mode: 'update' })).data;
  for (const [attributes, code] of [['ram | 8 GB\nბატარეა | 5000', 'ATTRIBUTE_UNKNOWN'], ['ram | 12 GB', 'ATTRIBUTE_VALUE'], ['ram | 8 GB\nram | 16 GB', 'ATTRIBUTE_SINGLE'], ['ram | 8 GB\nეკრანი | დიდი', 'ATTRIBUTE_NUMBER'], ['ram | 8 GB\nეკრანი | 11', 'ATTRIBUTE_LIMITS'], ['ram | 8 GB\nძველი | x', 'ATTRIBUTE_INACTIVE'], ['ფერი | შავი', 'ATTRIBUTE_REQUIRED']]) {
    const data = await preview(attributes);
    assert.ok(data.rows, JSON.stringify(data));
    assert.deepEqual([data.ready, codes(data)], [false, [`attributes:${code}`]], attributes);
  }
  assert.deepEqual(await stored(), ['ram|8 GB|']);
  assert.equal((await h.Category.findById(category._id)).filterConfiguration.length, 4); // უცნობი მახასიათებელი თვითონ არ იქმნება

  const before = await h.Product.findById(p._id).lean();
  const { batch } = await run(csvOf([{ row_type: 'product', sku: 'ATTR-1', attributes: 'ram | 16gb\nფერი | black\nფერი | თეთრი' }]), { mode: 'update' });
  assert.deepEqual(await stored(), ['ram|16 GB|', 'ფერი|შავი|Black', 'ფერი|თეთრი|White']);
  const after = await h.Product.findById(p._id).lean();
  assert.deepEqual([after.price, after.sku, after.stockQuantity, after.variants.length], [before.price, before.sku, before.stockQuantity, 0]);
  const audit = await h.waitFor(() => h.StaffAudit.findOne({ action: 'product-attribute-update', target: String(p._id) }).lean());
  assert.equal(audit.next.length > 0, true);

  // ფაილს კოდის ან ფასის უფლება არ სჭირდება, მახასიათებლისა — კი
  const limited = await h.makeStaff({ permissions: ['products.import', 'products.update'] });
  const denied = await validate(csvOf([{ row_type: 'product', sku: 'ATTR-1', attributes: 'ram | 8 GB' }]), { mode: 'update', token: limited.token });
  assert.equal(denied.data.ready, false, JSON.stringify(denied.data));

  assert.equal((await h.post(`product-import-rollback/${batch._id}`, {}, { token: admin.token })).status, 200);
  assert.deepEqual(await stored(), ['ram|8 GB|']);
});
