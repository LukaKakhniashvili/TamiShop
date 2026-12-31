const crypto = require('crypto');
const JobState = require('../models/JobState');
const { log } = require('../utils/logger');

/*
 * ფონური სამუშაოები ერთი პროცესის შიგნით, გარე რიგის გარეშე. განრიგი და საკეტი ბაზაშია (job_states):
 *   - ორი პროცესი ერთსა და იმავე სამუშაოს ერთდროულად ვერ უშვებს
 *   - გადატვირთვის ან Render-ის ძილის შემდეგ პირველივე შემოწმება გამოტოვებულს ასრულებს
 *   - ჩამოვარდნილი პროცესის საკეტს ვადა გაუდის და სამუშაო თავიდან იწყება, ამიტომ ყოველი სამუშაო განმეორებას უნდა უძლებდეს
 * შეზღუდვა: სანამ სერვერს სძინავს, არაფერი სრულდება.
 */
const MINUTE = 60 * 1000;
const LOCK_MS = 10 * MINUTE;
const OWNER = `${process.pid}-${crypto.randomBytes(4).toString('hex')}`;

// run() აბრუნებს რაოდენობებს: { processed: 3 }
const JOBS = {
  'order-expiry': { everyMs: 5 * MINUTE, run: async () => ({ cancelled: await require('./orderPayments').expireUnpaidOrders() }) },
  'notification-outbox': { everyMs: MINUTE / 2, run: () => require('./notifications/outbox').processOutbox() },
  'notification-cleanup': { everyMs: 24 * 60 * MINUTE, run: () => require('./notifications/retention').cleanup() },
  'cart-recovery': { everyMs: 10 * MINUTE, run: () => require('./marketing/carts').detectAbandoned() },
  'product-alerts': { everyMs: 5 * MINUTE, run: () => require('./marketing/alerts').processAlerts() },
  'campaign-dispatch': { everyMs: MINUTE, run: () => require('./marketing/campaigns').dispatch() },
};

let stopping = false;
const running = new Map(); // სახელი → Promise

const claim = async (name, now, force) => {
  const { everyMs } = JOBS[name];
  const due = new Date(now - everyMs + 1000);
  try {
    return await JobState.findOneAndUpdate(
      { _id: name, $and: [{ $or: [{ lockedUntil: null }, { lockedUntil: { $lt: new Date(now) } }] }, ...(force ? [] : [{ $or: [{ lastStartedAt: null }, { lastStartedAt: { $lte: due } }] }])] },
      { $set: { owner: OWNER, lockedUntil: new Date(now + LOCK_MS), lastStartedAt: new Date(now) }, $inc: { runs: 1 } },
      { upsert: true, returnDocument: 'after' }
    ).lean();
  } catch (err) {
    if (err.code === 11000) return null; // ჩანაწერი არსებობს, მაგრამ დაკავებულია ან დრო ჯერ არ მოსულა
    throw err;
  }
};

/** ერთი სამუშაოს გაშვება. force — განრიგის მოლოდინის გარეშე (საკეტი მაინც მოქმედებს). null — ახლა არ გაშვებულა */
const runJob = async (name, { force = false } = {}) => {
  if (!Object.hasOwn(JOBS, name)) throw new Error(`უცნობი სამუშაო: ${name}`);
  if (stopping || running.has(name)) return null;
  const started = Date.now();
  const execute = async () => {
    if (!(await claim(name, started, force))) return null;
    let result;
    let error = '';
    try {
      result = (await JOBS[name].run()) || {};
    } catch (err) {
      error = String(err.code || err.name || 'Error').slice(0, 100);
      log('error', 'job_failed', { job: name, error });
      console.error(`[jobs] ${name}:`, err.message);
    }
    const now = new Date();
    await JobState.updateOne(
      { _id: name, owner: OWNER },
      {
        $set: { lockedUntil: null, lastFinishedAt: now, durationMs: now - started, lastError: error, ...(error ? {} : { lastSuccessAt: now, lastResult: result, failuresInRow: 0 }) },
        ...(error ? { $inc: { failures: 1, failuresInRow: 1 } } : {}),
      }
    );
    return error ? { error } : result;
  };
  const promise = execute().finally(() => running.delete(name));
  running.set(name, promise);
  return promise;
};

const timers = [];
const startJobs = () => {
  stopping = false;
  for (const [name, { everyMs }] of Object.entries(JOBS)) {
    const tick = () => runJob(name).catch((err) => console.error(`[jobs] ${name}:`, err.message));
    tick();
    timers.push(setInterval(tick, everyMs).unref());
  }
};
/** ახალი აღარ იწყება; მიმდინარე სრულდება */
const stopJobs = async () => {
  stopping = true;
  timers.splice(0).forEach(clearInterval);
  await Promise.allSettled([...running.values()]);
};

/** პანელისთვის: მდგომარეობა და ვადაგადაცილება */
const jobStatus = async (now = Date.now()) => {
  const states = new Map((await JobState.find().lean()).map((s) => [s._id, s]));
  return Object.entries(JOBS).map(([name, { everyMs }]) => {
    const s = states.get(name);
    const late = !s?.lastStartedAt || now - s.lastStartedAt > everyMs * 3 + LOCK_MS;
    const locked = Boolean(s?.lockedUntil && s.lockedUntil > now);
    return {
      name, everyMs, status: locked ? 'running' : !s?.runs ? 'never' : s.lastError ? 'failed' : late ? 'late' : 'ok',
      lastStartedAt: s?.lastStartedAt || null, lastSuccessAt: s?.lastSuccessAt || null, durationMs: s?.durationMs ?? null, lastResult: s?.lastResult || {}, lastError: s?.lastError || '', runs: s?.runs || 0, failures: s?.failures || 0,
    };
  });
};

module.exports = { JOBS, runJob, startJobs, stopJobs, jobStatus };
