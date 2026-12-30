const asyncHandler = require('express-async-handler');
const { isConfigured, isEnabled, readSession } = require('../services/accessGate');
const { loadStaffSession } = require('./auth');
const { maintenanceState } = require('../services/maintenance');
const { httpError } = require('../utils/helpers');

/*
 * წვდომის კოდის შემოწმება API-ზე. რომელი აპლიკაციაა, endpoint განსაზღვრავს და არა მოთხოვნა (Origin ან პარამეტრი):
 *   customerGate  მაღაზიის endpoint-ები
 *   adminGate     პანელის endpoint-ები, შესვლის ჩათვლით
 *   sharedGate    საჯარო კატალოგი, რომელსაც პანელიც იყენებს: საკმარისია ერთ-ერთის წვდომა ან თანამშრომლის სესია
 * გათიშული აპლიკაციის endpoint-ები ჩვეულებრივ მუშაობს. ღიად რჩება: health, სურათები, ბანკის callback.
 */
const deny = () =>
  isConfigured()
    ? httpError(403, 'საჭიროა წვდომის კოდი', { code: 'ACCESS_GATE_REQUIRED' })
    : httpError(503, 'წვდომის შემოწმება მიუწვდომელია', { code: 'ACCESS_GATE_UNAVAILABLE' });

const gate = (scope) => (req, res, next) => next(!isEnabled(scope) || readSession(req, scope) ? undefined : deny());
/**
 * ტექნიკური რეჟიმი მხოლოდ მაღაზიას აჩერებს: პანელი, ბანკის callback, ფონური სამუშაოები და health მუშაობს. ღია რჩება პარამეტრები (შეტყობინებისთვის)
 * და გადახდის სტატუსი — ბანკიდან დაბრუნებულმა კლიენტმა შედეგი უნდა ნახოს.
 */
const OPEN = /^\/(store-settings|payment-status\/[^/]+)$/;
const maintenance = asyncHandler(async (req, res, next) => {
  if (OPEN.test(req.path)) return next();
  const state = await maintenanceState();
  if (state.active) throw httpError(503, state.message || 'მაღაზიაში ტექნიკური სამუშაოები მიმდინარეობს', { code: 'MAINTENANCE', messageEn: state.messageEn, endsAt: state.endsAt });
  next();
});
const customerAccess = gate('customer');
const customerGate = (req, res, next) => customerAccess(req, res, (err) => (err ? next(err) : maintenance(req, res, next)));
const adminGate = gate('admin');
const sharedGate = asyncHandler(async (req, res, next) => {
  if (isEnabled('customer') && !readSession(req, 'customer') && !readSession(req, 'admin') && !(await loadStaffSession(req))) throw deny();
  next();
});

module.exports = { customerGate, adminGate, sharedGate };
