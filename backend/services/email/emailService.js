const { sendEmail } = require('./mailer');
const { testEmail, staffIdentityEmail, passwordResetEmail, verificationEmail, emailChangeCode, emailChangedNotice } = require('./templates');

/*
 * უსაფრთხოების წერილები (შეკვეთისა და დაბრუნების — services/notifications). ყველა იყენებს ერთსა და იმავე sendEmail-ს (პროვაიდერი, გამგზავნი,
 * შეცდომების დამუშავება, ლოგირება). განსხვავდება მხოლოდ შაბლონი.
 */

/** რეგისტრაციის ვერიფიკაციის კოდი */
const sendVerificationEmail = ({ to, code, expiresInMinutes }) =>
  sendEmail({ type: 'verification', to, ...verificationEmail({ code, expiresInMinutes }) });

/** თანამშრომლის ვინაობის დადასტურება ორეტაპიანი ავტორიზაციის ჩართვამდე */
const sendStaffIdentityEmail = ({ to, code, expiresInMinutes }) => sendEmail({ type: 'staff_identity', to, ...staffIdentityEmail({ code, expiresInMinutes }) });

const sendPasswordResetEmail = ({ to, url, expiresInMinutes }) =>
  sendEmail({ type: 'password_reset', to, ...passwordResetEmail({ url, expiresInMinutes }) });

const sendEmailChangeCode = ({ to, code, expiresInMinutes }) => sendEmail({ type: 'email_change', to, ...emailChangeCode({ code, expiresInMinutes }) });
const sendEmailChangedNotice = ({ to }) => sendEmail({ type: 'email_changed', to, ...emailChangedNotice() });

/** საცდელი წერილი (npm run email:test) — კოდისა და პერსონალური მონაცემის გარეშე */
const sendTestEmail = ({ to }) => sendEmail({ type: 'smoke_test', to, ...testEmail() });

module.exports = { sendTestEmail, sendStaffIdentityEmail, sendPasswordResetEmail, sendVerificationEmail, sendEmailChangeCode, sendEmailChangedNotice };
