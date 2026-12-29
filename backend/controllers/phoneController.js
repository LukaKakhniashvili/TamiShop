const asyncHandler = require('express-async-handler');
const { sendPhoneCode, verifyPhoneCode, cancelPhoneCode } = require('../services/phoneVerification');
const { sessionUser } = require('./authController');

// ტელეფონის დადასტურება: ნომრის დამატება (checkout, პროფილი) და შეცვლა (პროფილი). ყოველთვის საკუთარი ანგარიში

// @route POST /api/phone-verification-send   body: { phone } → { requestId, phone, ტაიმერები }
const sendCode = asyncHandler(async (req, res) => {
  try {
    res.json({ message: 'ვერიფიკაციის კოდი გაიგზავნა', ...(await sendPhoneCode(req.user, req.body.phone)) });
  } catch (err) {
    if (err.statusCode === 429) res.set('Retry-After', String(err.details.resendAvailableInSeconds));
    throw err;
  }
});

// @route POST /api/phone-verification-verify   body: { requestId, phone, code } → { user }
const verifyCode = asyncHandler(async (req, res) => {
  const user = await verifyPhoneCode(req.user, req.body);
  res.json({ message: 'ტელეფონის ნომერი დადასტურდა', user: sessionUser(user) });
});

// @route POST /api/phone-verification-cancel   body: { requestId }
const cancelCode = asyncHandler(async (req, res) => {
  await cancelPhoneCode(req.user, req.body.requestId);
  res.json({ cancelled: true });
});

module.exports = { sendCode, verifyCode, cancelCode };
