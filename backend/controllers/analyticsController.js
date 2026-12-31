/* ანალიტიკა: მხოლოდ კითხვა და ექსპორტი. გამოთვლები — services/analytics */
const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const PaymentTransaction = require('../models/PaymentTransaction');
const ReturnRequest = require('../models/ReturnRequest');
const { PAYMENT_METHODS, PAYMENT_STATUS_LABELS } = require('../constants/checkout');
const { ORDER_STATUS_LABELS, ORDER_STATUS_LABELS_EN } = require('../constants/orderStatus');
const { assertPermission, hasPermission } = require('../middleware/auth');
const analytics = require('../services/analytics');
const { parseRange, within } = require('../services/analytics/range');
const { sendCsv, csvDate } = require('../utils/csv');
const { sendXlsx } = require('../utils/xlsxResponse');
const { httpError } = require('../utils/helpers');

const paging = (q) => ({ limit: Math.min(100, Math.max(1, Number(q.limit) || 20)), page: Math.max(1, Number(q.page) || 1) });
const view = (load) => asyncHandler(async (req, res) => {
  const range = parseRange(req.query);
  res.set('Cache-Control', 'no-store').json({ range: range.view, ...(await load(range, req)) });
});
const paged = ({ items, total, ...rest }, { page, limit }) => ({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)), ...rest });

const getOverview = view((range) => analytics.overview(range));
const getSales = view(async (range) => ({ ...(await analytics.sales(range)), limitations: await analytics.limitations(range) }));
const getOrders = view((range) => analytics.orders(range));
const getProducts = view(async (range, req) => {
  const p = paging(req.query);
  return paged(await (req.query.view === 'unsold' ? analytics.unsold(range, p) : analytics.products(range, req.query, p)), p);
});
const nameOf = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(' ');
/** სახელი და ელ. ფოსტა მხოლოდ კლიენტების ნახვის უფლებით */
const getCustomers = view(async (range, req) => {
  const p = paging(req.query);
  const [summary, top] = await Promise.all([analytics.customers(range), analytics.topCustomers(range, { ...p, sort: req.query.sort })]);
  const named = hasPermission(req, 'customers.view');
  return { ...summary, named, top: paged({ ...top, items: top.items.map(({ u, _id, ...x }) => ({ id: String(_id), ...x, ...(named ? { name: nameOf(u), email: u?.email || '' } : {}) })) }, p) };
});
const getPayments = view((range) => analytics.payments(range));
const getDelivery = view((range) => analytics.delivery(range));
const getReturns = view((range) => analytics.returns(range));

// ---------------------------------------------------------------- ექსპორტი
const MAX_ROWS = 20000;
const arrayCursor = (rows) => { let i = 0; return { next: async () => rows[i++] || null, close: async () => {} }; };
const minor = (v) => (v || 0) / 100;
/** თითო ანგარიში: საჭირო უფლება, სვეტები [ka, en, value] და სტრიქონები (cursor ან მასივი) */
const REPORTS = {
  sales: {
    permission: 'analytics.sales.view',
    columns: [['პერიოდი', 'Period', 'date'], ['შეკვეთები', 'Orders', 'orders'], ['გაყიდული', 'Sold orders', 'sold'], ['მთლიანი გაყიდვები', 'Gross sales', 'gross'], ['ფასდაკლება', 'Discounts', 'discounts'], ['გაცვლის კრედიტი', 'Exchange credit', 'exchangeCredit'], ['დაბრუნებული ნივთები', 'Refunded goods', 'refundedGoods'], ['წმინდა გაყიდვები', 'Net sales', 'net'], ['მიწოდების შემოსავალი', 'Delivery revenue', 'shipping'], ['მიღებული თანხა', 'Received payments', 'received'], ['დაბრუნებული თანხა', 'Refunds', 'refunded'], ['გაუქმებული', 'Cancelled', 'cancelled'], ['გაუქმებული თანხა', 'Cancelled value', 'cancelledValue'], ['საშუალო შეკვეთა', 'Average order', 'averageOrder']],
    rows: async (range) => (await analytics.sales(range)).points,
  },
  orders: {
    permission: 'analytics.sales.view',
    columns: [
      ['ნომერი', 'Number', (o) => o.orderNumber || String(o._id)], ['თარიღი', 'Date', (o) => csvDate(o.createdAt)], ['სტატუსი', 'Status', (o, en) => (en ? ORDER_STATUS_LABELS_EN : ORDER_STATUS_LABELS)[o.status] || o.status], ['გადახდის მეთოდი', 'Payment method', (o, en) => (en ? o.payment?.method : PAYMENT_METHODS[o.payment?.method]?.label || o.payment?.method)], ['გადახდის სტატუსი', 'Payment status', (o, en) => (en ? o.payment?.status : PAYMENT_STATUS_LABELS[o.payment?.status] || o.payment?.status)],
      ['ერთეული', 'Units', (o) => o.items.reduce((s, i) => s + i.quantity, 0)], ['ნივთები', 'Items value', (o) => o.itemsTotal ?? o.items.reduce((s, i) => s + i.price * i.quantity, 0)], ['ფასდაკლება', 'Discount', (o) => (o.discounts?.bundle || 0) + (o.discounts?.promo || 0)], ['მიწოდება', 'Delivery', (o) => o.delivery?.cost || 0], ['ჯამი', 'Total', 'totalPrice'], ['დაბრუნებული', 'Refunded', (o) => o.refundedTotal || 0], ['ქალაქი', 'City', (o, en) => (en && o.customerInfo?.address?.cityEn) || o.customerInfo?.address?.city || ''],
    ],
    cursor: (range) => Order.find({ createdAt: within(range) }).select('orderNumber createdAt status payment.method payment.status items.quantity items.price itemsTotal discounts delivery.cost totalPrice refundedTotal customerInfo.address.city customerInfo.address.cityEn').sort('-createdAt'),
  },
  products: {
    permission: 'analytics.products.view',
    columns: [['დასახელება', 'Name', (r, en) => (en && r.nameEn) || r.name], ['ვარიანტი', 'Variant', (r, en) => (en && r.variantLabelEn) || r.variantLabel || ''], ['SKU', 'SKU', (r) => r.sku || ''], ['შეკვეთები', 'Orders', 'orders'], ['რაოდენობა', 'Quantity', 'quantity'], ['მთლიანი', 'Gross', 'gross'], ['ფასდაკლება', 'Discount', 'discount'], ['დაბრუნებული რაოდენობა', 'Refunded quantity', 'refundedQuantity'], ['დაბრუნებული თანხა', 'Refunded', 'refunded'], ['წმინდა', 'Net', 'net'], ['გაუქმებული რაოდენობა', 'Cancelled quantity', 'cancelledQuantity'], ['წილი %', 'Share %', (r) => r.share ?? '']],
    rows: async (range, req) => (await analytics.products(range, req.query, { page: 1, limit: MAX_ROWS + 1 })).items,
  },
  customers: {
    permission: 'analytics.customers.view',
    // პირადი მონაცემი მხოლოდ კლიენტების ექსპორტის უფლებით; სხვა შემთხვევაში სვეტი საერთოდ არ არის
    columns: [['კლიენტის ID', 'Customer ID', (r) => String(r._id)], ['შესყიდვები', 'Purchases', 'orders'], ['თანხა', 'Value', 'value'], ['სულ შესყიდვები', 'Lifetime purchases', 'lifetimeOrders'], ['სულ თანხა', 'Lifetime value', 'lifetimeValue'], ['ბოლო შესყიდვა', 'Last purchase', (r) => csvDate(r.last)]],
    personal: [['სახელი', 'Name', (r) => nameOf(r.u)], ['ელ. ფოსტა', 'Email', (r) => r.u?.email || '']],
    rows: async (range, req) => (await analytics.topCustomers(range, { page: 1, limit: MAX_ROWS + 1, sort: req.query.sort })).items,
  },
  payments: {
    permission: 'analytics.payments.view',
    columns: [['ტრანზაქცია', 'Transaction', 'number'], ['შეკვეთა', 'Order', 'orderNumber'], ['შექმნა', 'Created', (t) => csvDate(t.createdAt)], ['მეთოდი', 'Method', (t, en) => (en ? t.method : PAYMENT_METHODS[t.method]?.label || t.method)], ['ბანკი', 'Bank', (t) => t.provider || ''], ['სტატუსი', 'Status', 'status'], ['მოსალოდნელი', 'Expected', (t) => minor(t.expectedMinor)], ['მიღებული', 'Received', (t) => minor(t.paidMinor)], ['დაბრუნებული', 'Refunded', (t) => minor(t.refundedMinor)], ['გადახდის დრო', 'Paid at', (t) => csvDate(t.paidAt)]],
    cursor: (range) => PaymentTransaction.find({ kind: 'payment', createdAt: within(range) }).select('number orderNumber createdAt method provider status expectedMinor paidMinor refundedMinor paidAt').sort('-createdAt'),
  },
  delivery: {
    permission: 'analytics.delivery.view',
    columns: [['ჯგუფი', 'Group', (r, en) => (en ? { method: 'Method', city: 'City', region: 'Region', pickup: 'Pickup location' } : { method: 'მეთოდი', city: 'ქალაქი', region: 'რეგიონი', pickup: 'გატანის წერტილი' })[r.group]], ['დასახელება', 'Name', (r, en) => (en && r.nameEn) || r.name], ['შეკვეთები', 'Orders', 'orders'], ['თანხა', 'Value', 'value'], ['მიწოდების შემოსავალი', 'Delivery fees', 'fees'], ['უფასო', 'Free', 'free'], ['ჩაბარებული', 'Delivered', 'delivered'], ['დამუშავება (სთ)', 'Fulfillment (h)', (r) => r.fulfillmentHours ?? ''], ['მიტანა (სთ)', 'Delivery (h)', (r) => r.deliveryHours ?? '']],
    rows: async (range) => { const d = await analytics.delivery(range); return [['method', d.methods], ['region', d.regions], ['city', d.cities], ['pickup', d.pickups]].flatMap(([group, rows]) => rows.map((r) => ({ group, ...r }))); },
  },
  returns: {
    permission: 'analytics.returns.view',
    columns: [['ნომერი', 'Number', 'number'], ['შეკვეთა', 'Order', 'orderNumber'], ['თარიღი', 'Date', (r) => csvDate(r.createdAt)], ['ტიპი', 'Type', (r, en) => (en ? r.type : r.type === 'exchange' ? 'გაცვლა' : 'დაბრუნება')], ['სტატუსი', 'Status', 'status'], ['მიზეზი', 'Reason', (r, en) => (en && r.reason?.nameEn) || r.reason?.name || ''], ['ერთეული', 'Units', (r) => r.items.reduce((s, i) => s + i.quantity, 0)], ['ღირებულება', 'Value', (r) => minor(r.items.reduce((s, i) => s + i.valueMinor, 0))]],
    cursor: (range) => ReturnRequest.find({ createdAt: within(range) }).select('number orderNumber createdAt type status reason items.quantity items.valueMinor').sort('-createdAt'),
  },
};
// @route GET /api/analytics-export?report=sales&range=30d&format=csv|xlsx&lang=ka|en — იგივე ფილტრები, რაც გვერდზე
const exportReport = asyncHandler(async (req, res) => {
  const key = String(req.query.report || '');
  const report = Object.hasOwn(REPORTS, key) ? REPORTS[key] : null;
  if (!report) throw httpError(404, 'ანგარიში ვერ მოიძებნა');
  assertPermission(req, report.permission);
  const range = parseRange(req.query);
  const en = req.query.lang === 'en';
  const columns = [...report.columns, ...(report.personal && hasPermission(req, 'customers.export') ? report.personal : [])].map(([ka, english, get]) => [en ? english : ka, typeof get === 'string' ? (r) => r[get] ?? '' : (r) => get(r, en)]);
  const name = `arigato_${key}_${range.view.from}_${range.view.to}`;
  const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
  res.locals.audit = { target: key, details: `${range.view.from} - ${range.view.to}, ${format}` };
  if (format === 'csv' && report.cursor) return sendCsv(res, { name, columns, cursor: report.cursor(range).lean().cursor() });
  const rows = report.rows ? await report.rows(range, req) : await report.cursor(range).limit(MAX_ROWS + 1).lean();
  if (rows.length > MAX_ROWS) throw httpError(400, `ერთ ფაილში მაქსიმუმ ${MAX_ROWS} სტრიქონია - შეამცირეთ პერიოდი`, { code: 'EXPORT_TOO_LARGE' });
  if (format === 'xlsx') return sendXlsx(res, { name, columns, rows });
  return sendCsv(res, { name, columns, cursor: arrayCursor(rows) });
});

module.exports = { getOverview, getSales, getOrders, getProducts, getCustomers, getPayments, getDelivery, getReturns, exportReport };
