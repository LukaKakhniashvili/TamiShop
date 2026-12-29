require('dotenv').config();
const connectDB = require('./config/db');
const app = require('./app');
const { expireUnpaidOrders } = require('./services/orderPayments');
const { warnGateConfig } = require('./services/accessGate');
const { warnMfaConfig } = require('./services/staffMfa');
const { warnEmailConfig } = require('./services/email/config');
const { assertTokenConfig } = require('./services/tokens');

assertTokenConfig();
warnGateConfig();
warnMfaConfig();
warnEmailConfig();

const EXPIRY_INTERVAL_MS = 5 * 60 * 1000;
const PORT = process.env.PORT || 5000;

connectDB().then(() => {
  // გადაუხდელი ბარათის შეკვეთების მარაგის გათავისუფლება
  const run = () => expireUnpaidOrders().catch((err) => console.error('[orders] expiry failed:', err.message));
  run();
  setInterval(run, EXPIRY_INTERVAL_MS).unref();
});

app.listen(PORT, () => console.log(`სერვერი გაშვებულია პორტზე: ${PORT}`));
