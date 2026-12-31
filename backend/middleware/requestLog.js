const crypto = require('crypto');
const { log } = require('../utils/logger');

/*
 * მოთხოვნის ნომერი და ხანგრძლივობა. ნომერი პასუხის X-Request-Id-შია: თანამშრომელი შეცდომის შესახებ მას გვატყობინებს და ლოგში იპოვება.
 * მისამართიდან მხოლოდ გზა იწერება, ID-ების გარეშე; პარამეტრები, სხეული და IP — არა.
 */
const MINUTE = 60 * 1000;
const WINDOW = 60; // წუთი
const buckets = new Map(); // წუთი → { requests, errors, ms, slow }
const SLOW_MS = 2000;

const route = (url) => url.split('?')[0].replace(/[0-9a-f]{24}/gi, ':id').replace(/\/\d+(?=\/|$)/g, '/:n').slice(0, 120);
const category = (status) => (status >= 500 ? 'server' : status === 401 || status === 403 ? 'access' : status === 429 ? 'rate_limit' : status === 409 ? 'conflict' : status >= 400 ? 'client' : undefined);

const requestLog = (req, res, next) => {
  const given = req.get('X-Request-Id');
  req.id = /^[\w-]{8,64}$/.test(String(given || '')) ? given : crypto.randomUUID();
  res.set('X-Request-Id', req.id);
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Math.round(Number(process.hrtime.bigint() - started) / 1e6);
    const minute = Math.floor(Date.now() / MINUTE);
    const b = buckets.get(minute) || { requests: 0, errors: 0, ms: 0, slow: 0 };
    b.requests += 1;
    b.ms += ms;
    if (res.statusCode >= 500) b.errors += 1;
    if (ms >= SLOW_MS) b.slow += 1;
    buckets.set(minute, b);
    for (const key of buckets.keys()) if (key <= minute - WINDOW) buckets.delete(key);
    if (process.env.NODE_ENV === 'production' || res.statusCode >= 500) {
      if (req.originalUrl.startsWith('/api/health') && res.statusCode < 400) return;
      log(res.statusCode >= 500 ? 'error' : 'info', 'request', { id: req.id, method: req.method, path: route(req.originalUrl), status: res.statusCode, ms, category: category(res.statusCode) });
    }
  });
  next();
};

/** ბოლო საათი, მხოლოდ ამ პროცესის */
const requestStats = () => {
  const oldest = Math.floor(Date.now() / MINUTE) - WINDOW;
  const sum = { requests: 0, errors: 0, ms: 0, slow: 0 };
  for (const [key, b] of buckets) if (key > oldest) for (const f of Object.keys(sum)) sum[f] += b[f];
  return { windowMinutes: WINDOW, requests: sum.requests, errors: sum.errors, slow: sum.slow, averageMs: sum.requests ? Math.round(sum.ms / sum.requests) : 0 };
};

module.exports = { requestLog, requestStats };
