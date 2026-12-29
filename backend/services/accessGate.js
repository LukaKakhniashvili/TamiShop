const crypto = require('crypto');
const jwt = require('jsonwebtoken');

/*
 * სატესტო გარემოს წვდომის კოდი: მაღაზია (customer) და პანელი (admin) დამოუკიდებლად ირთვება, კოდი საერთოა.
 * ეს ანგარიშით შესვლას არ ცვლის და არცერთ უფლებას არ იძლევა — მხოლოდ აპლიკაციასთან მისვლას.
 *
 * სესია ხელმოწერილი ტოკენია. გასაღები გამოიყვანება JWT_SECRET-იდან, აპლიკაციის სახელიდან და კოდის ჰეშიდან, ამიტომ
 * ერთი აპლიკაციის სესია მეორეში არ გამოდგება, ჰეშის შეცვლა კი ყველა გაცემულ სესიას აუქმებს.
 */
const FLAGS = { customer: 'CUSTOMER_ACCESS_GATE_ENABLED', admin: 'ADMIN_ACCESS_GATE_ENABLED' };
const SCOPES = Object.keys(FLAGS);
const HEADER = 'x-access-gate';
const HASH_RE = /^\$2[aby]\$(1\d|2\d|3[01])\$[./A-Za-z0-9]{53}$/; // bcrypt, cost ≥ 10
const DEFAULT_TTL_HOURS = 12;

const cookieName = (scope) => `arigato_gate_${scope}`;
/** გამორთულია მხოლოდ მაშინ, როცა ცვლადი ცარიელია ან false; შეცდომით ჩაწერილი მნიშვნელობა წვდომას არ ხსნის */
const isEnabled = (scope) => !['', 'false'].includes(String(process.env[FLAGS[scope]] ?? '').trim().toLowerCase());
const codeHash = () => {
  const hash = String(process.env.APP_ACCESS_CODE_HASH || '').trim();
  return HASH_RE.test(hash) ? hash : '';
};
const isConfigured = () => Boolean(codeHash() && process.env.JWT_SECRET);
const ttlSeconds = () => {
  const hours = Number(process.env.ACCESS_GATE_SESSION_TTL_HOURS);
  return Math.round((hours > 0 && hours <= 720 ? hours : DEFAULT_TTL_HOURS) * 3600);
};

const key = (scope) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(`arigato-access-gate:${scope}:${codeHash()}`).digest('hex');
const audience = (scope) => `arigato-gate-${scope}`;

const issue = (scope) => {
  const token = jwt.sign({}, key(scope), { audience: audience(scope), expiresIn: ttlSeconds() });
  return { token, expiresAt: new Date(jwt.decode(token).exp * 1000) };
};
/** მოქმედი სესია cookie-დან ან header-იდან (ბრაუზერისთვის, რომელიც cookie-ს არ ინახავს); null — არ არის */
const readSession = (req, scope) => {
  if (!isConfigured()) return null;
  for (const token of [req.cookies?.[cookieName(scope)], req.get(HEADER)]) {
    try {
      if (token) return { expiresAt: new Date(jwt.verify(token, key(scope), { audience: audience(scope), algorithms: ['HS256'] }).exp * 1000) };
    } catch {
      // ვადაგასული, სხვა აპლიკაციის ან ძველი კოდით მიღებული
    }
  }
  return null;
};

const warnGateConfig = () => {
  const enabled = SCOPES.filter(isEnabled);
  if (enabled.length && !isConfigured()) console.error(`[access-gate] ჩართულია (${enabled.join(', ')}), მაგრამ APP_ACCESS_CODE_HASH არ არის ან არასწორია — წვდომა დაბლოკილია`);
};

module.exports = { SCOPES, cookieName, isEnabled, isConfigured, codeHash, ttlSeconds, issue, readSession, warnGateConfig };
