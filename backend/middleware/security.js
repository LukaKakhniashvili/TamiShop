const rateLimit = require('express-rate-limit');

/** NoSQL ინექციისგან დაცვა: `$`-ით დაწყებული გასაღებები (მაგ. { email: { $ne: null } }) იშლება */
const stripOperators = (value) => {
  if (Array.isArray(value)) value.forEach(stripOperators);
  else if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (key.startsWith('$') || key === '__proto__') delete value[key];
      else stripOperators(value[key]);
    }
  }
};
const noSqlGuard = (req, res, next) => {
  [req.body, req.query, req.params].forEach((v) => !Buffer.isBuffer(v) && stripOperators(v));
  next();
};

const limiter = (windowMinutes, limit, { byEmail = false, byUser = false, skip } = {}) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    // ტესტებში ერთი IP-დან ასობით მოთხოვნა მოდის
    skip: (req) => (process.env.NODE_ENV === 'test' && process.env.TEST_RATE_LIMITS !== 'true') || Boolean(skip?.(req)),
    ...(byEmail ? { keyGenerator: (req) => `${req.ip}|${String(req.body?.email || '').toLowerCase()}` } : {}),
    // protect-ის შემდეგ: ლიმიტი ანგარიშზეა და არა საერთო IP-ზე (მობილური ქსელი)
    ...(byUser ? { keyGenerator: (req) => String((req.user || req.staff)._id) } : {}),
    validate: { trustProxy: false, xForwardedForHeader: false },
    message: { message: 'ძალიან ბევრი მოთხოვნა. სცადეთ ცოტა ხანში.', code: 'RATE_LIMITED' },
  });

const limits = {
  login: limiter(15, 10, { byEmail: true }),
  email: limiter(60, 10), // წერილის გამგზავნი endpoint-ები (კოდი, პაროლის აღდგენა)
  token: limiter(15, 20),
  order: limiter(15, 30),
  phoneSend: limiter(60, 15, { byUser: true }), // SMS-ის ლიმიტი უფრო მკაცრია: services/phoneVerification.js
  phoneVerify: limiter(15, 20, { byUser: true }),
  staffPassword: limiter(15, 10, { byUser: true }),
  export: limiter(5, 20, { byUser: true }),
  review: limiter(60, 20),
  // პრომოკოდების გამოცნობისგან დაცვა; კოდის გარეშე გადათვლა არ იზღუდება (ერთ IP-ს ბევრი მობილური მომხმარებელი იყოფს)
  promo: limiter(5, 60, { skip: (req) => !req.body?.promoCode }),
};

module.exports = { noSqlGuard, limits };
