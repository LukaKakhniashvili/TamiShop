/* აუდიტის ჟურნალი — მხოლოდ ნახვა და ექსპორტი. შეცვლის ან წაშლის endpoint არ არსებობს */
const asyncHandler = require('express-async-handler');
const StaffAudit = require('../models/StaffAudit');
const { csvDate, sendCsv } = require('../utils/csv');
const { escapeRegex, httpError, isId, text } = require('../utils/helpers');

const PAGE_SIZE = 30;
const RESULTS = { success: 'შესრულდა', denied: 'უარყოფილია', failed: 'ვერ შესრულდა' };
const CONFIRMATIONS = { password: 'პაროლი', password_mfa: 'პაროლი და კოდი' };
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const buildFilter = ({ search, action, result, from, to }) => {
  const filter = {};
  const q = text(search, 100);
  if (q) filter.$or = isId(q) ? [{ staff: q }, { target: q }] : ['staffName', 'details'].map((f) => ({ [f]: { $regex: escapeRegex(q), $options: 'i' } }));
  const name = text(action, 60);
  if (name) filter.action = { $regex: `^${escapeRegex(name)}` };
  // ძველ ჩანაწერებს result არ აქვს — ისინი შესრულებული მოქმედებებია
  if (result === 'success') filter.result = { $nin: ['denied', 'failed'] };
  else if (RESULTS[result]) filter.result = result;
  if (DAY_RE.test(from) || DAY_RE.test(to)) {
    filter.createdAt = { ...(DAY_RE.test(from) ? { $gte: new Date(`${from}T00:00:00.000+04:00`) } : {}), ...(DAY_RE.test(to) ? { $lte: new Date(`${to}T23:59:59.999+04:00`) } : {}) };
  }
  return filter;
};

// @route   GET /api/audit-list?search=&action=&result=&from=&to=&page=
const listAudit = asyncHandler(async (req, res) => {
  const filter = buildFilter(req.query);
  const page = Math.max(1, Math.trunc(Number(req.query.page)) || 1);
  const [items, total] = await Promise.all([
    StaffAudit.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).select('staff staffName action details result createdAt').lean(),
    StaffAudit.countDocuments(filter),
  ]);
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) });
});

// @route   GET /api/audit-details/:id
const getAudit = asyncHandler(async (req, res) => {
  const record = isId(req.params.id) ? await StaffAudit.findById(req.params.id).select('-__v').populate('staff', 'email').lean() : null;
  if (!record) throw httpError(404, 'ჩანაწერი ვერ მოიძებნა');
  res.json(record);
});

const json = (value) => (value === undefined || value === null ? '' : JSON.stringify(value));
const COLUMNS = [
  ['თარიღი', (a) => csvDate(a.createdAt)],
  ['თანამშრომელი', (a) => a.staffName],
  ['თანამშრომლის ID', (a) => String(a.staff || '')],
  ['მოქმედება', (a) => a.action],
  ['შედეგი', (a) => RESULTS[a.result] || RESULTS.success],
  ['დადასტურება', (a) => CONFIRMATIONS[a.confirmation] || ''],
  ['ობიექტი', (a) => a.target],
  ['დეტალები', (a) => a.details],
  ['წინა მნიშვნელობა', (a) => json(a.previous)],
  ['ახალი მნიშვნელობა', (a) => json(a.next)],
  ['IP', (a) => a.ip],
  ['მოთხოვნის ID', (a) => a.requestId],
];
// @route   GET /api/audit-export — იგივე ფილტრები, რაც audit-list
const exportAudit = asyncHandler(async (req, res) => {
  await sendCsv(res, { name: 'arigato_audit', columns: COLUMNS, cursor: StaffAudit.find(buildFilter(req.query)).sort({ createdAt: -1 }).lean().cursor() });
});

module.exports = { listAudit, getAudit, exportAudit };
