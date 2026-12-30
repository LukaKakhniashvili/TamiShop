require('dotenv').config();
const connectDB = require('./config/db');
const app = require('./app');
const { expireUnpaidOrders } = require('./services/orderPayments');
const { processOutbox } = require('./services/notifications/outbox');
const { warnGateConfig } = require('./services/accessGate');
const { warnMfaConfig } = require('./services/staffMfa');
const { warnEmailConfig } = require('./services/email/config');
const { assertTokenConfig } = require('./services/tokens');

assertTokenConfig();
warnGateConfig();
warnMfaConfig();
warnEmailConfig();

const EXPIRY_INTERVAL_MS = 5 * 60 * 1000;
const OUTBOX_INTERVAL_MS = 30 * 1000;
const PORT = process.env.PORT || 5000;

connectDB().then(() => {
  // გადაუხდელი ონლაინ შეკვეთების მარაგის გათავისუფლება
  const run = () => expireUnpaidOrders().catch((err) => console.error('[orders] expiry failed:', err.message));
  run();
  setInterval(run, EXPIRY_INTERVAL_MS).unref();
  // შეტყობინებების რიგი: გადატვირთვამდე დარჩენილი და განმეორებით გასაგზავნი წერილები
  const send = () => processOutbox().catch((err) => console.error('[notifications] outbox failed:', err.message));
  send();
  setInterval(send, OUTBOX_INTERVAL_MS).unref();
});

app.listen(PORT, () => console.log(`სერვერი გაშვებულია პორტზე: ${PORT}`));
