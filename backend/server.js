require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const app = require('./app');
const { startJobs, stopJobs } = require('./services/jobs');
const { warnGateConfig } = require('./services/accessGate');
const { warnMfaConfig } = require('./services/staffMfa');
const { warnEmailConfig } = require('./services/email/config');
const { assertTokenConfig } = require('./services/tokens');
const { log } = require('./utils/logger');

assertTokenConfig();
warnGateConfig();
warnMfaConfig();
warnEmailConfig();

const PORT = process.env.PORT || 5000;
const SHUTDOWN_MS = 10 * 1000; // Render გაჩერებამდე 30 წამს აძლევს

// განრიგი ბაზაშია: გაშვებისას გამოტოვებული სამუშაოები მაშინვე სრულდება (services/jobs.js)
connectDB().then(startJobs);
const server = app.listen(PORT, () => console.log(`სერვერი გაშვებულია პორტზე: ${PORT}`));

let closing = false;
/** ახალი მოთხოვნა და სამუშაო აღარ იწყება; მიმდინარე მთავრდება, შემდეგ იხურება ბაზა */
const shutdown = async (signal) => {
  if (closing) return;
  closing = true;
  log('info', 'shutdown', { signal });
  setTimeout(() => process.exit(1), SHUTDOWN_MS).unref();
  const closed = new Promise((resolve) => { server.close(resolve); server.closeIdleConnections?.(); });
  await Promise.allSettled([closed, stopJobs()]);
  await mongoose.disconnect().catch(() => {});
  process.exit(0);
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
