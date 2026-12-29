const asyncHandler = require('express-async-handler');
const bcrypt = require('bcryptjs');
const gate = require('../services/accessGate');
const { dropCookie, setCookie } = require('../utils/cookies');
const { httpError } = require('../utils/helpers');

const scopeInput = (value) => {
  if (!gate.SCOPES.includes(value)) throw httpError(400, 'არასწორი აპლიკაცია');
  return value;
};
const assertConfigured = () => {
  if (!gate.isConfigured()) throw httpError(503, 'წვდომის შემოწმება მიუწვდომელია', { code: 'ACCESS_GATE_UNAVAILABLE' });
};
const OPEN = { enabled: false, granted: true };

// @route   GET /api/access-gate-status?app=customer|admin
const getStatus = asyncHandler(async (req, res) => {
  const scope = scopeInput(req.query.app);
  res.set('Cache-Control', 'no-store');
  if (!gate.isEnabled(scope)) return res.json(OPEN);
  assertConfigured();
  const session = gate.readSession(req, scope);
  return res.json({ enabled: true, granted: Boolean(session), ...(session || {}) });
});

// @desc    სესია cookie-ში ინახება. token პასუხში მხოლოდ იმ ბრაუზერისთვისაა, რომელიც cookie-ს არ იღებს
// @route   POST /api/access-gate-verify   body: { app, code }
const verify = asyncHandler(async (req, res) => {
  const scope = scopeInput(req.body.app);
  res.set('Cache-Control', 'no-store');
  if (!gate.isEnabled(scope)) return res.json(OPEN);
  assertConfigured();
  const { code } = req.body;
  // bcrypt 72 ბაიტის მერე ტექსტს აღარ ადარებს
  const valid = typeof code === 'string' && code && Buffer.byteLength(code) <= 72 && (await bcrypt.compare(code, gate.codeHash()));
  if (!valid) throw httpError(400, 'წვდომის კოდი არასწორია.', { code: 'ACCESS_CODE_INVALID' });
  const { token, expiresAt } = gate.issue(scope);
  setCookie(req, res, gate.cookieName(scope), token, expiresAt);
  return res.json({ enabled: true, granted: true, expiresAt, token });
});

// @route   POST /api/access-gate-logout   body: { app }
const logout = asyncHandler(async (req, res) => {
  dropCookie(req, res, gate.cookieName(scopeInput(req.body.app)));
  res.json({ message: 'წვდომა დასრულდა' });
});

module.exports = { getStatus, verify, logout };
