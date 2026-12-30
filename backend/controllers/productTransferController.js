/* პროდუქტების იმპორტი და ექსპორტი (CSV, XLSX): services/transfer. ფაილი დისკზე არ ინახება */
const asyncHandler = require('express-async-handler');
const ImportBatch = require('../models/ImportBatch');
const ImportPlan = require('../models/ImportPlan');
const Product = require('../models/Product');
const { hasPermission, recordAudit, staffName } = require('../middleware/auth');
const { LIMITS, MODES, PLAN_MINUTES } = require('../constants/transfer');
const { STOCK_STATUSES } = require('../constants/inventory');
const { buildConditions, combine } = require('./productController');
const { loadCategoryTree } = require('../services/categoryTree');
const { statusOf } = require('../services/transfer/columns');
const { exportFile, templateFile } = require('../services/transfer/exporter');
const { readFile } = require('../services/transfer/fileReader');
const { analyze, loadContext } = require('../services/transfer/planner');
const { markInterrupted, rollbackBatch, runBatch, startBatch } = require('../services/transfer/runner');
const { csvCell, csvDate } = require('../utils/csv');
const { httpError, isId, text, toId } = require('../utils/helpers');

const TYPES = { csv: 'text/csv; charset=utf-8', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
const sendFile = (res, buffer, name, format) =>
  res.set({ 'Content-Type': TYPES[format], 'Content-Disposition': `attachment; filename="${name}.${format}"`, 'Cache-Control': 'no-store' }).send(buffer);
const formatOf = (value) => (value === 'csv' ? 'csv' : 'xlsx');
const today = () => csvDate(Date.now()).slice(0, 10);

// @desc  ფილტრები იგივეა, რაც პანელის სიაში; stock — მარაგის სტატუსი; ids — მონიშნული პროდუქტები
// @route GET /api/product-export?format=&ids=&category=&brand=&active=&stock=&sku=&search=&translation=
const exportProducts = asyncHandler(async (req, res) => {
  const context = await loadContext();
  const ids = text(req.query.ids, 30 * LIMITS.selected).split(',').filter(isId);
  const filter = ids.length ? { _id: { $in: ids.slice(0, LIMITS.selected).map(toId) } } : combine(await buildConditions(req.query, { tree: context.tree, staff: true }));
  const products = await Product.find(filter).sort('name _id').limit(LIMITS.exportRows + 1).select('-relatedProducts -compatibleProducts').lean();
  const wanted = Object.hasOwn(STOCK_STATUSES, String(req.query.stock)) ? req.query.stock : null;
  const matches = (product) => (product.variants?.length ? product.variants.filter((v) => v.isActive !== false) : [product]).some((i) => statusOf(i, { ...context, product }) === wanted);
  const selected = wanted && !ids.length ? products.filter(matches) : products;
  if (selected.reduce((n, p) => n + 1 + (p.variants?.length || 0), 0) > LIMITS.exportRows) throw httpError(413, 'ძალიან ბევრი ჩანაწერია - დააზუსტეთ ფილტრი', { code: 'EXPORT_TOO_LARGE' });
  const format = formatOf(req.query.format);
  const file = exportFile(selected, format, context);
  res.locals.audit = { details: `${format.toUpperCase()}: ${selected.length} პროდუქტი` };
  sendFile(res, file, `arigato_products_${today()}`, format);
});

// @route GET /api/product-import-template?format=
const downloadTemplate = asyncHandler(async (req, res) => {
  const format = formatOf(req.query.format);
  sendFile(res, templateFile(format, await loadCategoryTree()), 'arigato_products_template_v1', format);
});

const fileNameOf = (req) => {
  let name = '';
  try {
    name = decodeURIComponent(req.get('X-File-Name') || '');
  } catch { /* არასწორი კოდირება — ქვემოთ უარყოფილი იქნება */ }
  return name.replace(/[\u0000-\u001f\\/]/g, '').slice(0, 150);
};
const errorsOf = (reports) => reports.flatMap((r) => r.errors.map((e) => ({ row: r.row, kind: r.kind, sku: r.sku, ...e }))).slice(0, 5000);

// @desc  ფაილის შემოწმება და preview; პროდუქტები არ იცვლება
// @route POST /api/product-import-validate?mode=create|update|upsert   body: ფაილი; X-File-Name: encodeURIComponent(სახელი)
const validateImport = asyncHandler(async (req, res) => {
  const mode = String(req.query.mode || '');
  if (!Object.hasOwn(MODES, mode)) throw httpError(400, 'აირჩიეთ იმპორტის რეჟიმი', { code: 'MODE_REQUIRED' });
  const fileName = fileNameOf(req);
  const { format, fileHash, ...records } = readFile(req.body, fileName);
  const { reports, summary, signature } = await analyze(records, mode, (p) => hasPermission(req, p));
  const errors = errorsOf(reports);
  const changes = summary.productsCreated + summary.productsUpdated + summary.variantsCreated + summary.variantsUpdated;
  const status = errors.length || !changes ? 'invalid' : 'ready';
  await ImportPlan.deleteMany({ staff: req.staff._id, status: { $ne: 'used' } }); // თანამშრომელს ერთი აქტიური გეგმა აქვს
  const [plan, repeated] = await Promise.all([
    ImportPlan.create({ staff: req.staff._id, status, mode, fileName, format, fileHash, records: JSON.stringify(records), signature, summary, issues: errors, expiresAt: new Date(Date.now() + PLAN_MINUTES * 60 * 1000) }),
    ImportBatch.findOne({ fileHash, status: { $in: ['processing', 'completed', 'partial'] } }).sort('-createdAt').select('createdAt staffName').lean(),
  ]);
  res.locals.audit = { target: plan._id, details: `${fileName}: ${summary.total} სტრიქონი, ${summary.invalid} შეცდომით` };
  res.json({ plan: plan._id, ready: status === 'ready', mode, fileName, format, expiresAt: plan.expiresAt, summary, rows: reports, ...(repeated ? { importedBefore: repeated } : {}) });
});

// @desc  დადასტურებული გეგმის შესრულება. ყველაფერი თავიდან მოწმდება; მუშაობს ფონურად — პროგრესი: product-import-details
// @route POST /api/product-import-execute/:id   (:id — გეგმა)
const executeImport = asyncHandler(async (req, res) => {
  const plan = isId(req.params.id) ? await ImportPlan.findOne({ _id: req.params.id, staff: req.staff._id }) : null;
  if (plan?.status === 'used') throw httpError(409, 'ეს იმპორტი უკვე შესრულდა', { code: 'PLAN_USED' });
  if (!plan || plan.expiresAt < new Date()) throw httpError(410, 'გეგმას ვადა გაუვიდა - შეამოწმეთ ფაილი თავიდან', { code: 'PLAN_EXPIRED' });
  if (plan.status !== 'ready') throw httpError(409, 'ფაილში შეცდომებია - გაასწორეთ და შეამოწმეთ თავიდან', { code: 'PLAN_INVALID' });
  const can = (p) => hasPermission(req, p);
  const { context, groups, signature } = await analyze(JSON.parse(plan.records), plan.mode, can);
  if (signature !== plan.signature) throw httpError(409, 'პროდუქტები ან უფლებები შემოწმების შემდეგ შეიცვალა - შეამოწმეთ ფაილი თავიდან', { code: 'PLAN_STALE' });

  const claimed = await ImportPlan.findOneAndUpdate({ _id: plan._id, status: 'ready' }, { $set: { status: 'used', records: '{}' } });
  if (!claimed) throw httpError(409, 'ეს იმპორტი უკვე შესრულდა', { code: 'PLAN_USED' });
  const batch = await startBatch(plan, req.staff, staffName(req.staff), groups.length);
  res.locals.audit = { target: batch._id, details: `${batch.fileName} (${MODES[batch.mode].ka})`, next: plan.summary };
  res.status(202).json({ batch: batch._id });

  runBatch(batch, groups, {
    context, can,
    actor: { staff: req.staff._id, staffName: staffName(req.staff) },
    onSku: (product, { previous, next }) => recordAudit(req, req.staff, 'product-sku-change', product._id, product.name, { previous: { sku: previous }, next: { sku: next } }),
    onAttributes: (product, { previous, next }) => recordAudit(req, req.staff, 'product-attribute-update', product._id, product.name, { previous: previous.split('\n').filter(Boolean), next: next.split('\n').filter(Boolean) }),
    onFinish: (status, result) => recordAudit(req, req.staff, 'product-import-finish', batch._id, `${batch.fileName}: ${status}`, { next: result, ...(status === 'completed' ? {} : { result: 'failed' }) }),
  });
});

const ownOrAll = (req) => (hasPermission(req, 'products.import.history.view') ? {} : { staff: req.staff._id });
const findBatch = async (req) => {
  await markInterrupted();
  const batch = isId(req.params.id) ? await ImportBatch.findOne({ _id: req.params.id, ...ownOrAll(req) }).lean() : null;
  if (!batch) throw httpError(404, 'იმპორტი ვერ მოიძებნა');
  return batch;
};
// @route GET /api/product-import-list?page=&status= — საკუთარი; ყველასი — products.import.history.view
const listImports = asyncHandler(async (req, res) => {
  await markInterrupted();
  const filter = { ...ownOrAll(req), ...(ImportBatch.IMPORT_STATUSES.includes(req.query.status) ? { status: req.query.status } : {}) };
  const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
  const [items, total] = await Promise.all([ImportBatch.find(filter).sort('-createdAt').skip((page - 1) * 30).limit(30).select('-fileHash -plan').lean(), ImportBatch.countDocuments(filter)]);
  res.json({ items: items.map(({ issues, ...b }) => ({ ...b, errorCount: issues.length, errorSummary: issues[0]?.message || '' })), total, page, pages: Math.max(1, Math.ceil(total / 30)) });
});
// @route GET /api/product-import-details/:id
const getImport = asyncHandler(async (req, res) => {
  const { fileHash, plan, issues, ...batch } = await findBatch(req);
  res.json({ ...batch, errorCount: issues.length, errors: issues.slice(0, 100) });
});
// @desc  შეცდომების ანგარიში (CSV): შესრულებული იმპორტის ან ჯერ კიდევ მოქმედი საკუთარი გეგმის
// @route GET /api/product-import-report/:id
const downloadReport = asyncHandler(async (req, res) => {
  const plan = isId(req.params.id) ? await ImportPlan.findOne({ _id: req.params.id, staff: req.staff._id }).select('issues').lean() : null;
  const { issues: errors } = plan || (await findBatch(req));
  if (!errors.length) throw httpError(404, 'შეცდომები არ არის', { code: 'EXPORT_EMPTY' });
  const rows = [['სტრიქონი / Row', 'ტიპი / Type', 'SKU', 'ველი / Field', 'შეცდომა', 'Error'], ...errors.map((e) => [e.row, e.kind, e.sku, e.field, e.message, e.messageEn])];
  sendFile(res, Buffer.from(`\uFEFF${rows.map((r) => `${r.map(csvCell).join(',')}\r\n`).join('')}`), `import_errors_${today()}`, 'csv');
});

// @desc  იმპორტის გაუქმება, თუ მისი ჩანაწერები მას შემდეგ არ შეცვლილა
// @route POST /api/product-import-rollback/:id — products.import.rollback
const rollbackImport = asyncHandler(async (req, res) => {
  const batch = await findBatch(req);
  if (batch.status === 'rolled_back') throw httpError(409, 'იმპორტი უკვე გაუქმებულია', { code: 'ALREADY_ROLLED_BACK' });
  if (batch.status === 'processing') throw httpError(409, 'იმპორტი ჯერ არ დასრულებულა', { code: 'IMPORT_RUNNING' });
  const products = await rollbackBatch(batch, { staff: req.staff._id, staffName: staffName(req.staff) });
  await ImportBatch.updateOne({ _id: batch._id }, { $set: { status: 'rolled_back', rollback: { at: new Date(), staff: req.staff._id, staffName: staffName(req.staff), products } } });
  res.locals.audit = { details: `${batch.fileName}: ${products} პროდუქტი` };
  res.json({ message: 'იმპორტი გაუქმდა', products });
});

module.exports = { exportProducts, downloadTemplate, validateImport, executeImport, listImports, getImport, downloadReport, rollbackImport };
