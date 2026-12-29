const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { httpError } = require('./helpers');

const BOM = '\uFEFF'; // Excel-ში ქართული ასოების სწორად წასაკითხად
const TIME_ZONE = 'Asia/Tbilisi';

/** ერთი უჯრა. ტექსტი, რომელსაც Excel ფორმულად აღიქვამს (= + - @ ...), აპოსტროფით იწყება */
const csvCell = (value) => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  let cell = String(value);
  if (/^[\s\u0000]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/.test(cell) || /^[\t\r\n]/.test(cell)) cell = `'${cell}`;
  return /[",;\r\n]/.test(cell) || cell !== cell.trim() ? `"${cell.replace(/"/g, '""')}"` : cell;
};
const csvRow = (values) => `${values.map(csvCell).join(',')}\r\n`;

// sv-SE → 2026-12-28 14:05:00
const dateTimeFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE, dateStyle: 'short', timeStyle: 'medium' });
const csvDate = (value) => (value ? dateTimeFormat.format(new Date(value)) : '');
/** ფრჩხილებით ნომერი Excel-ში ტექსტად რჩება და არც ფორმულაა, არც 9.96E+11 */
const csvPhone = (value) => String(value || '').replace(/^\+995(\d+)$/, '(+995) $1');

/**
 * CSV ფაილის ჩამოტვირთვა ბაზის cursor-იდან — სრული სია მეხსიერებაში არ იტვირთება.
 * @param columns [[სათაური, (doc) => მნიშვნელობა]]
 */
const sendCsv = async (res, { name, columns, cursor }) => {
  const first = await cursor.next(); // მოთხოვნის შეცდომა ჯერ კიდევ JSON-ით ბრუნდება
  if (!first) throw httpError(404, 'ექსპორტისთვის მონაცემები ვერ მოიძებნა', { code: 'EXPORT_EMPTY' });

  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${name}_${csvDate(Date.now()).slice(0, 10)}.csv"`,
    'Cache-Control': 'no-store',
  });
  const rows = async function* () {
    yield BOM + csvRow(columns.map(([title]) => title));
    for (let doc = first; doc; doc = await cursor.next()) yield csvRow(columns.map(([, get]) => get(doc)));
  };
  try {
    await pipeline(Readable.from(rows()), res);
  } catch (err) {
    // პასუხი უკვე დაწყებულია: pipeline კავშირს წყვეტს, რომ არასრული ფაილი სრულად არ ჩაითვალოს
    console.error(`[export] ${name} failed:`, err.message);
  } finally {
    await cursor.close().catch(() => {});
  }
};

module.exports = { sendCsv, csvCell, csvDate, csvPhone };
