const { sendEmail } = require('./mailer');
const { staffIdentityEmail, passwordResetEmail, orderStatusEmail, verificationEmail, orderConfirmationEmail } = require('./templates');

/*
 * ტრანზაქციული წერილები — ორივე იყენებს ერთსა და იმავე sendEmail-ს (transporter, გამგზავნი,
 * ჰედერები, შეცდომების დამუშავება, ლოგირება). განსხვავდება მხოლოდ შაბლონი.
 */

/** რეგისტრაციის ვერიფიკაციის კოდი */
const sendVerificationEmail = ({ to, code, expiresInMinutes }) =>
  sendEmail({ type: 'verification', to, ...verificationEmail({ code, expiresInMinutes }) });

/** თანამშრომლის ვინაობის დადასტურება ორეტაპიანი ავტორიზაციის ჩართვამდე */
const sendStaffIdentityEmail = ({ to, code, expiresInMinutes }) => sendEmail({ type: 'staff_identity', to, ...staffIdentityEmail({ code, expiresInMinutes }) });

/** შეკვეთის დადასტურება */
const sendOrderConfirmationEmail = ({ to, order, orderUrl }) =>
  sendEmail({ type: 'order_confirmation', to, ...orderConfirmationEmail({ order, orderUrl }) });

const sendPasswordResetEmail = ({ to, url, expiresInMinutes }) =>
  sendEmail({ type: 'password_reset', to, ...passwordResetEmail({ url, expiresInMinutes }) });

const sendOrderStatusEmail = ({ to, order, orderUrl }) => sendEmail({ type: 'order_status', to, ...orderStatusEmail({ order, orderUrl }) });

module.exports = { sendStaffIdentityEmail, sendPasswordResetEmail, sendOrderStatusEmail, sendVerificationEmail, sendOrderConfirmationEmail };
