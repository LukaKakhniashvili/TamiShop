/** პროვაიდერისგან დამოუკიდებელი შეცდომის კოდები — ლოგში და შეკვეთის ჩანაწერში მხოლოდ ესენი ჩანს */
const EMAIL_ERRORS = {
  NOT_CONFIGURED: 'EMAIL_NOT_CONFIGURED',
  AUTH: 'EMAIL_AUTH_FAILED',
  SENDER: 'EMAIL_SENDER_REJECTED',
  DOMAIN: 'EMAIL_DOMAIN_NOT_VERIFIED',
  RESTRICTED: 'EMAIL_RECIPIENT_RESTRICTED',
  RECIPIENT: 'EMAIL_RECIPIENT_INVALID',
  RATE_LIMIT: 'EMAIL_RATE_LIMITED',
  QUOTA: 'EMAIL_QUOTA_EXCEEDED',
  TIMEOUT: 'EMAIL_TIMEOUT',
  NETWORK: 'EMAIL_NETWORK_ERROR',
  PROVIDER: 'EMAIL_PROVIDER_ERROR',
};

/**
 * პროვაიდერის შეცდომა. პროვაიდერის ტექსტი განზრახ არ ინახება: ის შეიძლება შეიცავდეს მისამართებს
 * (Resend 403-ში ანგარიშის მფლობელის ელ. ფოსტას წერს). providerCode — მხოლოდ მოკლე ტექნიკური კოდი.
 */
class EmailError extends Error {
  constructor(code, providerCode) {
    super(code);
    this.name = 'EmailError';
    this.code = code;
    this.providerCode = /^[\w.:-]{1,60}$/.test(String(providerCode ?? '')) ? String(providerCode) : undefined;
  }
}

module.exports = { EMAIL_ERRORS, EmailError };
