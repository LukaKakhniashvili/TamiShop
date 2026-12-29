const { sendEmail } = require('./mailer');
const { testEmail, staffIdentityEmail, passwordResetEmail, orderStatusEmail, verificationEmail, orderConfirmationEmail } = require('./templates');

/*
 * ტრანზაქციული წერილები — ყველა იყენებს ერთსა და იმავე sendEmail-ს (პროვაიდერი, გამგზავნი,
 * შეცდომების დამუშავება, ლოგირება). განსხვავდება მხოლოდ შაბლონი.
 */

/** რეგისტრაციის ვერიფიკაციის კოდი */
const sendVerificationEmail = ({ to, code, expiresInMinutes }) =>
  sendEmail({ type: 'verification', to, ...verificationEmail({ code, expiresInMinutes }) });

/** თანამშრომლის ვინაობის დადასტურება ორეტაპიანი ავტორიზაციის ჩართვამდე */
const sendStaffIdentityEmail = ({ to, code, expiresInMinutes }) => sendEmail({ type: 'staff_identity', to, ...staffIdentityEmail({ code, expiresInMinutes }) });

/** შეკვეთის დადასტურება */
const sendOrderConfirmationEmail = ({ to, order, orderUrl }) =>
  sendEmail({ type: 'order_confirmation', to, idempotencyKey: `order-confirmation/${order._id}`, ...orderConfirmationEmail({ order, orderUrl }) });

const sendPasswordResetEmail = ({ to, url, expiresInMinutes }) =>
  sendEmail({ type: 'password_reset', to, ...passwordResetEmail({ url, expiresInMinutes }) });

const sendOrderStatusEmail = ({ to, order, orderUrl }) =>
  sendEmail({ type: 'order_status', to, idempotencyKey: `order-status/${order._id}/${order.status}`, ...orderStatusEmail({ order, orderUrl }) });

/** საცდელი წერილი (npm run email:test) — კოდისა და პერსონალური მონაცემის გარეშე */
const sendTestEmail = ({ to }) => sendEmail({ type: 'smoke_test', to, ...testEmail() });

module.exports = { sendTestEmail, sendStaffIdentityEmail, sendPasswordResetEmail, sendOrderStatusEmail, sendVerificationEmail, sendOrderConfirmationEmail };
