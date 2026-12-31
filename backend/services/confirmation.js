const StaffUser = require('../models/StaffUser');
const { hasLevel, isSensitive } = require('../constants/permissions');
const { recordAudit } = require('../middleware/auth');
const { isAdministrator, permissionsOf } = require('./staffAccess');
const mfa = require('./staffMfa');
const { httpError } = require('../utils/helpers');

/*
 * რა დადასტურება სჭირდება პანელის თითოეულ ცვლილებას — ერთადერთი ადგილი.
 *
 *   none           მხოლოდ სესია და უფლება
 *   confirmation   პანელი ჩვეულებრივ ფანჯარას აჩვენებს; ეს მოხერხებულობაა და არა დაცვა — სერვერი მას ვერ ამოწმებს
 *   password       მოქმედი თანამშრომლის პაროლი, იმავე მოთხოვნაში
 *   password_mfa   პაროლი და ახალი კოდი — მხოლოდ მეორე ფაქტორის შემცვლელი მოქმედებები
 *
 * პოლიტიკა უფლებას არ ანაცვლებს და დონეს კლიენტის მონაცემით არასდროს განსაზღვრავს. პაროლი თვითონ მოქმედების მოთხოვნას
 * მოჰყვება: მრავალჯერადი „დადასტურებული" მდგომარეობა არ არსებობს, ამიტომ გადასატანი ან ხელახლა გამოსაყენებელიც არაფერია.
 * ახალი ცვლილების endpoint აქ უნდა ჩაიწეროს (test/confirmation.test.js ამოწმებს).
 */
const LEVELS = ['none', 'confirmation', 'password', 'password_mfa'];
const [NONE, CONFIRMATION, PASSWORD, PASSWORD_MFA] = LEVELS;

/** მგრძნობიარე როლი: ადმინისტრატორი ან როლი ერთი მგრძნობიარე უფლებით მაინც (ექსპორტი, აუდიტი, ანგარიშები) */
const isSensitiveRole = (role) => Boolean(role) && permissionsOf(role).some(isSensitive);
/** პრივილეგირებული: ადმინისტრატორი ან როლი, რომელიც სხვა თანამშრომლების ანგარიშებს მართავს */
const isPrivilegedRole = (role) => isAdministrator(role) || (Boolean(role) && hasLevel(permissionsOf(role), 'security'));

const POLICY = {
  // როლები. changed — დამატებული და მოხსნილი უფლებები; დასახელება და აღწერა პაროლს არ ითხოვს
  'role-create': ({ changed }) => (changed.some(isSensitive) ? PASSWORD : NONE),
  'role-update': ({ changed }) => (changed.some(isSensitive) ? PASSWORD : NONE),
  'role-duplicate': ({ role }) => (isSensitiveRole(role) ? PASSWORD : NONE),
  'role-status-update': ({ role, isActive }) => (isActive ? (isSensitiveRole(role) ? PASSWORD : NONE) : isPrivilegedRole(role) ? PASSWORD : CONFIRMATION),
  'role-delete': ({ role }) => (isPrivilegedRole(role) ? PASSWORD : CONFIRMATION),

  // თანამშრომლები. role — სამიზნე ანგარიშის მიმდინარე როლი
  'admin-user-create': ({ next }) => (isSensitiveRole(next) ? PASSWORD : NONE),
  'admin-user-role-update': ({ role, next }) => (isSensitiveRole(role) || isSensitiveRole(next) ? PASSWORD : CONFIRMATION),
  // ელ. ფოსტით შედიან და 2FA-ს პირველი ჩართვის კოდიც იქ მიდის
  'admin-user-update': ({ role, emailChanged }) => (emailChanged && isPrivilegedRole(role) ? PASSWORD : NONE),
  'admin-user-status-update': ({ role, isActive }) => (isPrivilegedRole(role) ? PASSWORD : isActive ? NONE : CONFIRMATION),
  'admin-user-delete': ({ role }) => (isPrivilegedRole(role) ? PASSWORD : CONFIRMATION),
  'admin-user-password-reset': PASSWORD,
  'admin-user-password-expire': CONFIRMATION,
  'admin-user-sessions-revoke': ({ role }) => (isPrivilegedRole(role) ? PASSWORD : CONFIRMATION),

  // მეორე ფაქტორი
  'admin-user-mfa-reset': PASSWORD_MFA,
  'admin-auth-mfa-replace': PASSWORD_MFA,
  'admin-auth-mfa-recovery-codes': PASSWORD_MFA,

  // საკუთარი ანგარიში. პაროლის შეცვლა მიმდინარე პაროლს თვითონ ამოწმებს (staffAuthController)
  'admin-auth-password-change': PASSWORD,
  'admin-auth-device-revoke': CONFIRMATION,
  'admin-auth-device-revoke-all': CONFIRMATION,
  'admin-auth-logout': NONE,

  // მაღაზია
  ...Object.fromEntries(['product', 'category', 'brand', 'banner', 'campaign', 'promo-code', 'bundle', 'shipping-method', 'shipping-location', 'pickup-location', 'return-reason', 'faq'].flatMap((r) => [[`${r}-create`, NONE], [`${r}-update`, NONE], [`${r}-delete`, CONFIRMATION]])),
  // SKU-ს შეცვლა, მარაგის კორექტირება და იმპორტი პანელში ჩვეულებრივი ფანჯრით დასტურდება
  'product-sku-generate': NONE,
  'inventory-adjust': CONFIRMATION,
  'inventory-tracking-update': CONFIRMATION,
  'inventory-threshold-update': NONE,
  'inventory-settings-update': NONE,
  'product-import-validate': NONE, // ბაზის მონაცემები არ იცვლება
  'product-import-execute': CONFIRMATION,
  'product-import-rollback': CONFIRMATION,
  'category-reorder': NONE,
  'image-upload': NONE,
  'review-moderate': NONE,
  'review-delete': CONFIRMATION,
  'order-status-update': ({ status }) => (status === 'cancelled' ? CONFIRMATION : NONE),
  // დაბრუნება გაუქმებასა და უარყოფაზე ჩვეულებრივი ფანჯრით დასტურდება
  'order-shipping-update': NONE,
  'order-assign': NONE,
  'order-note-create': NONE,
  'order-bulk-assign': NONE,
  'order-bulk-status': CONFIRMATION,
  // ფულის მოძრაობა: თანხა მხოლოდ სერვერის მონაცემით მოწმდება, მოქმედი თანამშრომელი კი — პაროლით
  'transaction-confirm': PASSWORD,
  'transaction-sync': NONE,
  'transaction-exception-resolve': CONFIRMATION,
  'refund-create': PASSWORD,
  'refund-confirm': PASSWORD,
  'refund-cancel': CONFIRMATION,
  'return-status-update': ({ status }) => (['rejected', 'cancelled'].includes(status) ? CONFIRMATION : NONE),
  'return-inspect': CONFIRMATION,
  'return-note-create': NONE,
  'return-exchange-quote': NONE, // არაფერი იცვლება
  'return-exchange-create': PASSWORD,
  'payment-method-update': ({ isActive }) => (isActive === false ? CONFIRMATION : NONE),
  'admin-notification-read': NONE,
  'notification-template-update': NONE,
  'notification-template-reset': CONFIRMATION,
  'notification-template-preview': NONE,
  'notification-delivery-retry': NONE,
  'page-create': NONE,
  'page-update': NONE,
  'page-publish': CONFIRMATION,
  'page-unpublish': CONFIRMATION,
  'page-archive': CONFIRMATION,
  'page-revision-restore': CONFIRMATION,
  'homepage-update': NONE,
  'homepage-publish': CONFIRMATION,
  'homepage-restore': CONFIRMATION,
  'media-upload': NONE,
  'media-update': NONE,
  'media-status-update': NONE,
  'media-delete': CONFIRMATION,
  'store-settings-section-update': ({ section }) => (['maintenance', 'features', 'marketing'].includes(section) ? CONFIRMATION : NONE),
  // CRM და მარკეტინგი: პაროლი არ სჭირდება; მასობრივ მოქმედებას წინ რაოდენობის გადახედვა უძღვის, რომელსაც სერვერიც ამოწმებს (expected)
  ...Object.fromEntries(['crm-tag', 'crm-segment', 'crm-note', 'marketing-offer', 'marketing-template', 'marketing-campaign'].flatMap((r) => [[`${r}-create`, NONE], [`${r}-update`, NONE], [`${r}-delete`, CONFIRMATION]])),
  'crm-tag-assign': NONE,
  'crm-tag-bulk-assign': CONFIRMATION,
  'crm-segment-preview': NONE,
  'crm-segment-recalculate': NONE,
  'marketing-campaign-preview': NONE,
  'marketing-campaign-send': CONFIRMATION,
  'marketing-campaign-schedule': CONFIRMATION,
  'marketing-campaign-pause': NONE,
  'marketing-campaign-resume': CONFIRMATION,
  'marketing-campaign-cancel': CONFIRMATION,
  'marketing-campaign-archive': NONE,
  'customer-status-update': ({ isActive }) => (isActive ? NONE : CONFIRMATION),
  'store-settings-update': NONE,
};

const requiredLevel = (operation, context = {}) => {
  const rule = POLICY[operation];
  if (!rule) throw new Error(`${operation}: დადასტურების წესი არ არის განსაზღვრული`);
  return typeof rule === 'function' ? rule(context) : rule;
};

const MESSAGE = { [PASSWORD]: 'ოპერაციის შესასრულებლად შეიყვანეთ თქვენი პაროლი', [PASSWORD_MFA]: 'დაადასტურეთ პაროლითა და Authenticator-ის კოდით' };

/**
 * მოქმედების წინ, უფლებისა და მონაცემების შემოწმების შემდეგ. credentials: { password, code }, ნაგულისხმევად body.stepUp.
 * თუ აკლია — 403 STEP_UP_REQUIRED საჭირო დონით (level), რომლითაც პანელი სწორ ფანჯარას ხსნის.
 */
const confirmOperation = async (req, operation, context, { credentials = req.body?.stepUp, allowRecovery = false } = {}) => {
  const level = requiredLevel(operation, context);
  if (level === NONE || level === CONFIRMATION) return;
  const withCode = level === PASSWORD_MFA;
  if (withCode) mfa.assertConfigured();
  const { password, code } = credentials || {};
  if (!password || (withCode && !code)) throw httpError(403, MESSAGE[level], { code: 'STEP_UP_REQUIRED', level });

  // ცალკე მრიცხველები: სწორი პაროლი კოდის გამოცნობის ლიმიტს არ უნდა ანულებდეს
  const throttle = withCode ? 'mfaThrottle' : 'passwordThrottle';
  const failed = (action) => recordAudit(req, req.staff, action, req.params.id, operation, { confirmation: level });
  await mfa.reserveAttempt(req.staff._id, throttle);
  const staff = await StaffUser.findById(req.staff._id).select('+password');
  if (typeof password !== 'string' || !(await StaffUser.passwordMatches(staff, password))) {
    await failed('admin-auth-confirm-failed');
    throw httpError(400, 'პაროლი არასწორია', { code: 'PASSWORD_INVALID' });
  }
  if (withCode && !(await mfa.consumeTotp(staff._id, code))) {
    if (!allowRecovery || !(await mfa.consumeRecoveryCode(staff._id, code))) {
      await failed('admin-auth-mfa-failed');
      throw httpError(400, 'მითითებული კოდი არასწორია.', { code: 'MFA_CODE_INVALID' });
    }
    await recordAudit(req, req.staff, 'admin-auth-mfa-recovery');
  }
  await mfa.clearAttempts(staff._id, throttle);
  req.confirmation = level; // recordAudit ამ მოთხოვნის ჩანაწერებს უმატებს
};

/** რომელ ფანჯარას გახსნის პანელი; საბოლოოდ მაინც confirmOperation წყვეტს */
const staffConfirmations = (role) => ({
  roleChange: requiredLevel('admin-user-role-update', { role }),
  activate: requiredLevel('admin-user-status-update', { role, isActive: true }),
  deactivate: requiredLevel('admin-user-status-update', { role, isActive: false }),
  delete: requiredLevel('admin-user-delete', { role }),
  passwordReset: requiredLevel('admin-user-password-reset'),
  passwordExpire: requiredLevel('admin-user-password-expire'),
  sessionsRevoke: requiredLevel('admin-user-sessions-revoke', { role }),
});
const roleConfirmations = (role) => ({
  assign: requiredLevel('admin-user-role-update', { next: role }),
  activate: requiredLevel('role-status-update', { role, isActive: true }),
  deactivate: requiredLevel('role-status-update', { role, isActive: false }),
  delete: requiredLevel('role-delete', { role }),
  duplicate: requiredLevel('role-duplicate', { role }),
});

module.exports = { LEVELS, POLICY, requiredLevel, confirmOperation, staffConfirmations, roleConfirmations };
