/*
 * Settings of the isolated environment. Real settings are never read: every variable listed in backend/.env.example is first set to an empty
 * string, so backend/.env cannot fill it in later (dotenv does not override existing variables), and only then the test values are applied.
 * Keys are random for every start and are useless anywhere else.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '../..');
const TMP = path.join(ROOT, 'testing/.tmp');
const HOST = '127.0.0.1';
const PORTS = { api: 5100, mail: 5101, store: 5183, admin: 5184 };
const url = (name) => `http://${HOST}:${PORTS[name]}`;
const URLS = { api: `${url('api')}/api`, mail: url('mail'), store: url('store'), admin: url('admin') };
const DATABASE = 'arigato_local_test';
const PASSWORD = 'LocalTest1'; // synthetic accounts only
const GATE_CODE = 'LocalGate1'; // access code of both applications, when it is turned on (start.cjs)

const random = () => crypto.randomBytes(32).toString('hex');
const isolatedEnv = () => {
  const names = [...fs.readFileSync(path.join(ROOT, 'backend/.env.example'), 'utf8').matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]);
  return {
    ...Object.fromEntries(names.map((name) => [name, ''])),
    MONGO_URI: '',
    NODE_ENV: 'development',
    PORT: String(PORTS.api),
    CLIENT_URL: url('store'),
    ADMIN_URL: url('admin'),
    PUBLIC_API_URL: url('api'),
    SERVE_FRONTEND: 'false',
    JWT_SECRET: random(),
    STAFF_JWT_SECRET: random(),
    STAFF_MFA_ENCRYPTION_KEY: crypto.randomBytes(32).toString('base64'),
    CUSTOMER_ACCESS_GATE_ENABLED: 'false',
    ADMIN_ACCESS_GATE_ENABLED: 'false',
    EMAIL_DELIVERY: 'log',
    MARKETING_DELIVERY: 'enabled', // safe only here: mail is captured and the SMS provider is a test one
    SMS_PROVIDER: 'test',
    OTP_TEST_MODE: 'true',
    CARD_PAYMENTS_ENABLED: 'true',
    RESERVATION_MINUTES: '60',
    SKU_PREFIX: 'ARG',
    MONGOMS_VERSION: require(path.join(ROOT, 'backend/package.json')).config.mongodbMemoryServer.version,
    // the temporary database lives inside the project folder and is removed at the next start even after a crash
    TMPDIR: TMP,
    TEMP: TMP,
    TMP,
  };
};

/** The only place that may open a database connection in this process: anything except the temporary local one is refused */
const guardDatabase = (mongoose) => {
  const connect = mongoose.connect.bind(mongoose);
  const assertLocal = (uri) => {
    if (!new RegExp(`^mongodb://127\\.0\\.0\\.1:\\d+/${DATABASE}(\\?|$)`).test(String(uri)))
      throw new Error('The isolated environment connects only to its own temporary database');
  };
  mongoose.connect = async (uri, ...rest) => {
    assertLocal(uri);
    return connect(uri, ...rest);
  };
  mongoose.createConnection = () => {
    throw new Error('The isolated environment connects only to its own temporary database');
  };
};

module.exports = { ROOT, TMP, HOST, PORTS, URLS, DATABASE, PASSWORD, GATE_CODE, isolatedEnv, guardDatabase };
