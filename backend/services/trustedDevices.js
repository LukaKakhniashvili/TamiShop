const StaffAudit = require('../models/StaffAudit');
const StaffTrustedDevice = require('../models/StaffTrustedDevice');
const { randomToken, sha256 } = require('./staffMfa');
const { dropCookie, setCookie } = require('../utils/cookies');

/*
 * სანდო მოწყობილობა მხოლოდ კოდის შეყვანას ცვლის: პაროლი, ანგარიშის სტატუსი და უფლებები ყოველთვის მოწმდება.
 * ტოკენი შემთხვევითია, HttpOnly cookie-შია და პანელის API-ზე არ მოქმედებს. ვადა შესვლისას არ გრძელდება.
 */
const DAY = 24 * 3600 * 1000;
const RISK = { failedLogins: 5, minutes: 15 };

const ttlDays = () => {
  const days = Number(process.env.STAFF_TRUSTED_DEVICE_TTL_DAYS || 30);
  return Number.isInteger(days) && days >= 1 && days <= 30 ? days : 30;
};
/** ერთ ბრაუზერს შეიძლება რამდენიმე თანამშრომელი იყენებდეს — თითოეულს საკუთარი cookie აქვს */
const cookieName = (staffId) => `arigato_device_${sha256(staffId).slice(0, 12)}`;
const readToken = (req, staffId) => {
  const token = req.cookies?.[cookieName(staffId)];
  return typeof token === 'string' && token.length === 43 ? token : null;
};

const match = (list, ua) => list.find(([re]) => re.test(ua))?.[1] || '';
const describe = (ua = '') => ({
  browser: match([[/Edg(e|A|iOS)?\//, 'Edge'], [/OPR\/|Opera/, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox\/|FxiOS/, 'Firefox'], [/Chrome\/|CriOS/, 'Chrome'], [/Safari\//, 'Safari']], ua),
  os: match([[/Windows/, 'Windows'], [/Android/, 'Android'], [/iPhone|iPad|iPod/, 'iOS'], [/Mac OS X|Macintosh/, 'macOS'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux']], ua),
});

const current = (req, staffId) => {
  const token = readToken(req, staffId);
  return token ? StaffTrustedDevice.findOne({ tokenHash: sha256(token), staff: staffId, revokedAt: null, expiresAt: { $gt: new Date() } }) : null;
};

/** @returns მოწყობილობა, თუ კოდი აღარ არის საჭირო; null — საჭიროა */
const use = async (req, staff) => {
  const device = await current(req, staff._id);
  if (!device) return null;
  // საეჭვო ვითარებაში კოდი მაინც მოითხოვება: cookie სხვა ბრაუზერიდან მოვიდა ან ახლახან პაროლს არჩევდნენ
  const { browser, os } = describe(req.get('User-Agent'));
  if (browser !== device.browser || os !== device.os) return null;
  const failures = await StaffAudit.countDocuments({ staff: staff._id, action: 'admin-auth-login-failed', createdAt: { $gt: new Date(Date.now() - RISK.minutes * 60 * 1000) } });
  if (failures >= RISK.failedLogins) return null;
  const { modifiedCount } = await StaffTrustedDevice.updateOne({ _id: device._id, revokedAt: null }, { $set: { lastUsedAt: new Date() } });
  return modifiedCount ? device : null;
};

const trust = async (req, res, staff) => {
  await forget(req, res, staff); // იმავე ბრაუზერის ძველი ჩანაწერი
  const token = randomToken();
  const now = new Date();
  const device = await StaffTrustedDevice.create({ staff: staff._id, tokenHash: sha256(token), ...describe(req.get('User-Agent')), lastUsedAt: now, expiresAt: new Date(+now + ttlDays() * DAY) });
  setCookie(req, res, cookieName(staff._id), token, device.expiresAt);
  return device;
};

/** მიმდინარე ბრაუზერის დავიწყება */
const forget = async (req, res, staff) => {
  const device = await current(req, staff._id);
  if (device) await StaffTrustedDevice.updateOne({ _id: device._id }, { $set: { revokedAt: new Date() } });
  if (readToken(req, staff._id)) dropCookie(req, res, cookieName(staff._id));
  return device;
};

const label = (d) => [d.browser || 'უცნობი ბრაუზერი', d.os].filter(Boolean).join(' · ');
const list = async (req, staff) => {
  const [devices, own] = await Promise.all([StaffTrustedDevice.find({ staff: staff._id }).sort('-createdAt').limit(50).select('-tokenHash -__v -staff').lean(), current(req, staff._id)]);
  return devices.map((d) => ({
    ...d,
    deviceName: label(d),
    current: String(d._id) === String(own?._id),
    status: d.revokedAt ? 'revoked' : d.expiresAt <= new Date() ? 'expired' : 'active',
  }));
};

module.exports = { ttlDays, use, trust, forget, list, label, describe };
