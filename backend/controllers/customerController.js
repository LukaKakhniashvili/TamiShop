/* კლიენტების მართვა პანელიდან (customers.* უფლებები). თანამშრომლები: staffController.js */
const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const Order = require('../models/Order');
const { assertPermission, hasPermission } = require('../middleware/auth');
const { sendCsv, csvDate, csvPhone } = require('../utils/csv');
const { escapeRegex, httpError, isId, text } = require('../utils/helpers');

const FIELDS = 'firstName lastName email phone phoneVerified phoneVerifiedAt address addresses isActive avatar createdAt updatedAt';

// @route   GET /api/customer-list
const listCustomers = asyncHandler(async (req, res) => res.json(await User.find(User.CUSTOMERS).select(FIELDS).sort('-createdAt').lean()));

const findCustomer = async (id) => {
  const customer = isId(id) ? await User.findOne({ _id: id, ...User.CUSTOMERS }).select(FIELDS) : null;
  if (!customer) throw httpError(404, 'კლიენტი ვერ მოიძებნა');
  return customer;
};

// @desc    კლიენტი და (orders.view უფლებით) მისი ბოლო შეკვეთები
// @route   GET /api/customer-details/:id
const getCustomer = asyncHandler(async (req, res) => {
  const customer = await findCustomer(req.params.id);
  if (!hasPermission(req, 'orders.view')) return res.json({ ...customer.toObject(), orders: null, orderCount: null });
  const [orders, orderCount] = await Promise.all([
    Order.find({ user: customer._id }).sort('-createdAt').limit(20).select('orderNumber status totalPrice createdAt').lean(),
    Order.countDocuments({ user: customer._id }),
  ]);
  return res.json({ ...customer.toObject(), orders, orderCount });
});

// @desc    ანგარიშის გათიშვა/გააქტიურება. გათიშულის ტოკენი მაშინვე აღარ მოქმედებს (middleware/auth.js)
// @route   PUT /api/customer-status-update/:id   body: { isActive: boolean }
const updateCustomerStatus = asyncHandler(async (req, res) => {
  if (typeof req.body.isActive !== 'boolean') throw httpError(400, 'არასწორი სტატუსი');
  assertPermission(req, req.body.isActive ? 'customers.activate' : 'customers.deactivate');
  const customer = await findCustomer(req.params.id);
  customer.isActive = req.body.isActive;
  await customer.save();
  res.json({ _id: customer._id, isActive: customer.isActive });
});

const CUSTOMER_COLUMNS = [
  ['კლიენტის ID', (u) => String(u._id)],
  ['სახელი', (u) => u.firstName],
  ['გვარი', (u) => u.lastName],
  ['ელ. ფოსტა', (u) => u.email],
  ['ტელეფონი', (u) => csvPhone(u.phone)],
  ['ტელეფონი დადასტურებულია', (u) => (u.phone ? (u.phoneVerified ? 'დიახ' : 'არა') : '')],
  ['ანგარიშის სტატუსი', (u) => (u.isActive === false ? 'გამორთული' : 'აქტიური')],
  ['რეგისტრაციის თარიღი', (u) => csvDate(u.createdAt)],
  ['ბოლო განახლება', (u) => csvDate(u.updatedAt)],
];

// @desc    კლიენტების ექსპორტი CSV-ში — თანამშრომლები სხვა კოლექციაშია და აქ არასდროს ხვდება
// @route   GET /api/customer-export?search=&status=active|inactive&from=YYYY-MM-DD&to=YYYY-MM-DD
// @access  customers.export
const exportCustomers = asyncHandler(async (req, res) => {
  const { status, from, to } = req.query;
  const filter = { ...User.CUSTOMERS };
  const search = text(req.query.search, 100);
  if (search) filter.$or = ['firstName', 'lastName', 'email', 'phone'].map((f) => ({ [f]: { $regex: escapeRegex(search), $options: 'i' } }));
  if (status === 'active') filter.isActive = { $ne: false };
  if (status === 'inactive') filter.isActive = false;
  if (from || to) {
    filter.createdAt = {
      ...(from ? { $gte: new Date(`${from}T00:00:00.000+04:00`) } : {}),
      ...(to ? { $lte: new Date(`${to}T23:59:59.999+04:00`) } : {}),
    };
  }
  // მხოლოდ საჭირო ველები — პაროლის ჰეში, ტოკენები და სხვა ბაზიდანაც არ იკითხება
  const cursor = User.find(filter).select('firstName lastName email phone phoneVerified isActive createdAt updatedAt').sort('-createdAt').lean().cursor();
  await sendCsv(res, { name: 'arigato_customers', columns: CUSTOMER_COLUMNS, cursor });
});

module.exports = { listCustomers, getCustomer, updateCustomerStatus, exportCustomers };
