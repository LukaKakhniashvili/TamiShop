/*
 * Isolated local test environment. Start it from the testing folder with "npm start" (docs/setup/Development_Setup_EN.md).
 * - database: temporary, on 127.0.0.1; everything disappears when it stops. backend/.env is not used (config.cjs)
 * - own ports, so it can run next to the normal development servers and does not share their cookies
 * - card payments use the built-in sandbox page, email is captured on the mailbox page, SMS codes are always 000000
 */
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');
const { ROOT, TMP, HOST, PORTS, URLS, DATABASE, PASSWORD, GATE_CODE, isolatedEnv, guardDatabase } = require('./config.cjs');

const req = require('module').createRequire(path.join(ROOT, 'backend/app.js'));
const free = (port) =>
  new Promise((ok, no) => {
    const s = net.createServer();
    s.once('error', () => no(new Error(`Port ${port} is in use - stop that program first`)));
    s.once('listening', () => s.close(ok));
    s.listen(port, HOST);
  });
const esc = (v) => String(v).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const children = [];
let mongo;
let stopping = false;
const stop = async (code = 0) => {
  if (stopping) return;
  stopping = true;
  children.forEach((c) => c.kill());
  await mongo?.stop().catch(() => {});
  process.exit(code);
};
process.on('SIGINT', () => stop()).on('SIGTERM', () => stop());
process.on('message', (m) => m === 'stop' && stop()); // from browser/run.cjs

const installed = () => {
  for (const dir of ['backend', 'frontend', 'admin-frontend']) if (!fs.existsSync(path.join(ROOT, dir, 'node_modules'))) throw new Error(`Run "npm ci" in ${dir} first`);
};

(async () => {
  installed();
  for (const p of Object.values(PORTS)) await free(p); // also proves that no other copy is using the temporary folder
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(TMP, { recursive: true });
  Object.assign(process.env, isolatedEnv());
  // the access code is off at the start; the mailbox page turns it on, as on the shared DEV environment
  process.env.APP_ACCESS_CODE_HASH = await req('bcryptjs').hash(GATE_CODE, 10);
  const gateOn = () => process.env.ADMIN_ACCESS_GATE_ENABLED === 'true';
  const setGate = (on) => Object.assign(process.env, { ADMIN_ACCESS_GATE_ENABLED: String(on), CUSTOMER_ACCESS_GATE_ENABLED: String(on) });

  // captured mail; must be replaced before the app loads
  const mails = [];
  const mailer = req('./services/email/mailer');
  mailer.sendEmail = async (m) => {
    mails.unshift({ at: new Date(), to: m.to, subject: m.subject, text: m.text || mailer.htmlToText(m.html) });
    return { sent: true, messageId: 'captured' };
  };

  const mongoose = req('mongoose');
  guardDatabase(mongoose);
  console.log('Starting the temporary database (the first start also downloads MongoDB)...');
  mongo = await req('mongodb-memory-server').MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(mongo.getUri(DATABASE));
  const { host, name } = mongoose.connection;
  if (host !== HOST || name !== DATABASE) throw new Error('unexpected database');
  const app = req('./app');
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const M = (n) => req('./models/' + n);
  await req('./utils/migrateRoles').apply({ log: () => {} });
  const roles = Object.fromEntries((await M('Role').find()).map((r) => [r.key, r._id]));
  const staff = [
    ['admin@arigato.test', 'admin', 'ადმინი'],
    ['admin2@arigato.test', 'admin', 'ადმინი2'],
    ['manager@arigato.test', 'manager', 'მენეჯერი'],
  ];
  for (const [email, role, firstName] of staff) await M('StaffUser').create({ email, role, roleId: roles[role], firstName, lastName: 'ტესტი', password: PASSWORD });
  await M('User').create({ email: 'customer@arigato.test', firstName: 'კლიენტი', lastName: 'ტესტი', password: PASSWORD, phone: '+995599000000', phoneVerified: true });
  const seeded = await require('./seed.cjs')({ req, PASSWORD });
  staff.push(...seeded.emails.map((e) => [e]));
  console.log('sample import files:', JSON.stringify(seeded.sampleCheck));
  // as in server.js: scheduled work runs in this process
  const jobs = req('./services/jobs');
  const expire = () =>
    req('./services/orderPayments')
      .expireUnpaidOrders()
      .catch((e) => console.error(e.message));
  await new Promise((ok) => app.listen(PORTS.api, HOST, ok));
  const commerce = await require('./seedCommerce.cjs')({ req, PASSWORD, api: URLS.api });
  staff.push(...commerce.staff.map((e) => [e]));
  jobs.startJobs();
  setInterval(() => jobs.runJob('notification-outbox', { force: true }).catch((e) => console.error(e.message)), 10000).unref(); // more often than in production

  http
    .createServer(async (q, r) => {
      if (q.method === 'POST' && q.headers.origin === URLS.mail) {
        if (q.url === '/expire') await M('StaffTrustedDevice').updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
        if (q.url === '/expire-orders') {
          await M('Order').updateMany({ reservationExpiresAt: { $gt: new Date() } }, { reservationExpiresAt: new Date(Date.now() - 1000) });
          await expire();
        }
        if (q.url === '/gate-on' || q.url === '/gate-off') setGate(q.url === '/gate-on');
        if (q.url === '/jobs') {
          // carts look old enough and the reminder interval has passed
          const ago = new Date(Date.now() - 25 * 3600000);
          await M('User').updateMany({ 'cart.0': { $exists: true }, cartUpdatedAt: { $gt: ago } }, { cartUpdatedAt: ago });
          await M('CartRecovery').updateMany({ status: 'open', lastReminderAt: { $ne: null } }, { lastReminderAt: ago });
          for (const job of ['cart-recovery', 'product-alerts', 'campaign-dispatch', 'notification-outbox']) await jobs.runJob(job, { force: true });
        }
        r.writeHead(303, { Location: '/' }).end();
        return;
      }
      if (q.url === '/mails.json') {
        r.setHeader('Content-Type', 'application/json; charset=utf-8');
        r.end(JSON.stringify(mails));
        return;
      }
      r.setHeader('Content-Type', 'text/html; charset=utf-8');
      r.end(`<meta http-equiv="refresh" content="5"><title>Local test mail</title><body style="font:16px sans-serif;max-width:720px;margin:32px auto;padding:0 16px">
<h1>Local test mail</h1><p>Database: <b>${name}</b> on ${host} (temporary). Accounts: ${staff
        .map((s) => s[0])
        .map(esc)
        .join(', ')}, customer@arigato.test, ${commerce.customers.join(', ')}. Password: <code>${PASSWORD}</code></p>
<form method="post" action="/expire"><button>Expire all trusted devices now (simulates day 30)</button></form>
<form method="post" action="/expire-orders"><button>Expire all unpaid card orders now (simulates 60 minutes)</button></form>
<form method="post" action="/jobs"><button>Run marketing jobs now: abandoned carts (simulates a day), product alerts, campaigns</button></form>
<form method="post" action="/gate-${gateOn() ? 'off' : 'on'}"><button>Turn the access code ${gateOn() ? 'off' : 'on'} (as on shared DEV; the code is ${GATE_CODE})</button></form><hr>
${mails.map((m) => `<h3>${esc(m.subject)}</h3><small>${esc(m.to)} · ${m.at.toLocaleTimeString()}</small><pre style="white-space:pre-wrap">${esc(m.text)}</pre><hr>`).join('') || '<p>No mail yet.</p>'}`);
    })
    .listen(PORTS.mail, HOST);

  for (const dir of ['frontend', 'admin-frontend']) {
    const port = dir === 'frontend' ? PORTS.store : PORTS.admin;
    const env = {
      ...Object.fromEntries(['PATH', 'Path', 'SystemRoot', 'HOME', 'TEMP', 'TMP', 'TMPDIR'].filter((k) => process.env[k]).map((k) => [k, process.env[k]])),
      VITE_API_URL: URLS.api,
      VITE_STORE_URL: URLS.store,
      VITE_GOOGLE_CLIENT_ID: '',
    };
    children.push(
      spawn(process.execPath, [path.join(ROOT, dir, 'node_modules/vite/bin/vite.js'), '--port', String(port), '--strictPort', '--host', HOST], {
        cwd: path.join(ROOT, dir),
        stdio: ['ignore', 'ignore', 'inherit'],
        env,
      }),
    );
  }
  console.log(
    `READY  database=${name}@${host}  store=${URLS.store}  admin=${URLS.admin}  mail=${URLS.mail}\nAccounts: ${staff.map((s) => s[0]).join(', ')}, customer@arigato.test, ${commerce.customers.join(', ')}. Password: ${PASSWORD}`,
  );
})().catch((e) => {
  console.error(e.message);
  stop(1);
});
