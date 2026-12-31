const { httpError } = require('../../utils/helpers');

/*
 * პერიოდი თბილისის დროით (UTC+4, ზაფხულის დრო არ არის). from ჩათვლით, to გამოკლებით.
 * previous — იმავე ხანგრძლივობის წინა პერიოდი; თვესა და წელს წინა თვის ან წლის იგივე ნაწილი შეესაბამება.
 */
const DAY = 24 * 60 * 60 * 1000;
const OFFSET = 4 * 60 * 60 * 1000;
const ZONE = '+04:00';
const PRESETS = ['today', 'yesterday', '7d', '30d', 'month', 'prev_month', 'year', 'custom'];
const UNITS = ['day', 'week', 'month', 'quarter', 'year'];
const MAX_DAYS = 3700;

const dayStart = (ms) => Math.floor((ms + OFFSET) / DAY) * DAY - OFFSET;
const monthStart = (ms, shift = 0) => { const d = new Date(ms + OFFSET); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + shift, 1) - OFFSET; };
const yearStart = (ms, shift = 0) => Date.UTC(new Date(ms + OFFSET).getUTCFullYear() + shift, 0, 1) - OFFSET;
const isoDay = (ms) => new Date(ms + OFFSET).toISOString().slice(0, 10);
const parseDay = (v) => {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? Date.parse(`${v}T00:00:00.000${ZONE}`) : NaN;
  if (Number.isNaN(ms) || isoDay(ms) !== v) throw httpError(400, 'თარიღი არასწორია', { code: 'RANGE_INVALID' });
  return ms;
};

const parseRange = (q = {}, now = Date.now()) => {
  const key = q.range === undefined || q.range === '' ? '30d' : String(q.range);
  if (!PRESETS.includes(key)) throw httpError(400, 'პერიოდი არასწორია', { code: 'RANGE_INVALID' });
  const today = dayStart(now);
  const tomorrow = today + DAY;
  let [from, to] = { today: [today, tomorrow], yesterday: [today - DAY, today], '7d': [tomorrow - 7 * DAY, tomorrow], '30d': [tomorrow - 30 * DAY, tomorrow], month: [monthStart(now), tomorrow], prev_month: [monthStart(now, -1), monthStart(now)], year: [yearStart(now), tomorrow] }[key] || [];
  if (key === 'custom') {
    from = parseDay(q.from);
    to = parseDay(q.to) + DAY;
    if (to <= from) throw httpError(400, 'დასრულების თარიღი უნდა იყოს დაწყების შემდეგ', { code: 'RANGE_INVALID' });
    if (to - from > MAX_DAYS * DAY) throw httpError(400, 'პერიოდი ძალიან დიდია', { code: 'RANGE_INVALID' });
  }
  const length = to - from;
  let previous = [from - length, from];
  if (key === 'month') previous = [monthStart(now, -1), Math.min(monthStart(now, -1) + length, from)];
  if (key === 'prev_month') previous = [monthStart(now, -2), monthStart(now, -1)];
  if (key === 'year') previous = [yearStart(now, -1), Math.min(yearStart(now, -1) + length, from)];

  const days = Math.round(length / DAY);
  const least = days > 750 ? 'month' : days > 200 ? 'week' : 'day'; // წერტილების რაოდენობა გრაფიკზე
  const auto = days <= 45 ? 'day' : days <= 200 ? 'week' : 'month';
  const wanted = UNITS.includes(q.unit) ? q.unit : auto;
  const unit = UNITS.indexOf(wanted) < UNITS.indexOf(least) ? least : wanted;
  const view = ([a, b]) => ({ from: isoDay(a), to: isoDay(b - DAY) });
  return { key, unit, days, from: new Date(from), to: new Date(to), previous: { from: new Date(previous[0]), to: new Date(previous[1]) }, view: { key, unit, days, timezone: 'Asia/Tbilisi', currency: 'GEL', ...view([from, to]), previous: view(previous) } };
};

/** ველის ჯგუფი დროის მიხედვით: "2026-12-31" (კვირა ორშაბათიდან, თვე 1-დან) */
const bucketOf = (field, unit) => ({ $dateToString: { date: { $dateTrunc: { date: field, unit, timezone: ZONE, ...(unit === 'week' ? { startOfWeek: 'monday' } : {}) } }, format: '%Y-%m-%d', timezone: ZONE } });
const bucketStart = (ms, unit) => {
  if (unit === 'day') return dayStart(ms);
  if (unit === 'week') { const d = dayStart(ms); return d - ((new Date(d + OFFSET).getUTCDay() + 6) % 7) * DAY; }
  if (unit === 'month') return monthStart(ms);
  if (unit === 'year') return yearStart(ms);
  const d = new Date(ms + OFFSET);
  return Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1) - OFFSET;
};
/** ყველა ინტერვალი, ცარიელის ჩათვლით */
const buckets = ({ from, to }, unit) => {
  const list = [];
  for (let at = bucketStart(+from, unit); at < +to; ) {
    list.push(isoDay(at));
    at = unit === 'day' ? at + DAY : unit === 'week' ? at + 7 * DAY : unit === 'month' ? monthStart(at, 1) : unit === 'quarter' ? monthStart(at, 3) : yearStart(at, 1);
  }
  return list;
};
const within = ({ from, to }) => ({ $gte: from, $lt: to });

module.exports = { PRESETS, UNITS, parseRange, bucketOf, buckets, within };
