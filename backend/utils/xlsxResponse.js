const { csvDate } = require('./csv');
const { httpError } = require('./helpers');
const { writeXlsx } = require('./xlsx');

/** ცხრილი იმავე სვეტებით, რასაც sendCsv იყენებს: [[სათაური, (row) => მნიშვნელობა]] */
const sendXlsx = (res, { name, columns, rows }) => {
  if (!rows.length) throw httpError(404, 'ექსპორტისთვის მონაცემები ვერ მოიძებნა', { code: 'EXPORT_EMPTY' });
  const buffer = writeXlsx([{ name: 'Data', columns: columns.map(([title]) => ({ title, width: 20 })), rows: rows.map((r) => columns.map(([, get]) => get(r) ?? '')) }]);
  res.set({ 'Content-Disposition': `attachment; filename="${name}_${csvDate(Date.now()).slice(0, 10)}.xlsx"`, 'Cache-Control': 'no-store' }).type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(buffer);
};
module.exports = { sendXlsx };
