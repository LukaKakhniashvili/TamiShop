const express = require('express');
const router = express.Router();
const { googleLogin, register, login, sendOtp, verifyOtp, getMe, updateMe } = require('../controllers/authController');
const { limits } = require('../middleware/security');
const { protect } = require('../middleware/auth');

router.post('/google', limits.token, googleLogin);
router.post('/register', limits.token, register);
router.post('/login', limits.login, login);
router.post('/send-otp', limits.email, sendOtp);
router.post('/verify-otp', limits.token, verifyOtp);
router.get('/me', protect, getMe);
router.put('/me', protect, updateMe);

module.exports = router;
