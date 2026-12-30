const { httpError } = require('./helpers');

const bad = (message) => httpError(400, message, { code: 'FILE_INVALID' });
/** Excel ქართული პარამეტრებით „;"-ს წერს: გამყოფი სათაურის სტრიქონიდან დგინდება */
const detectDelimiter = (source) => {
  const header = source.slice(0, source.search(/[\r\n]|$/));
  return [',', ';', '\t'].map((d) => [d, header.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
};

/** CSV (RFC 4180, UTF-8) → [{ row, cells }]; row — ჩანაწერის საწყისი ხაზი ფაილში */
const parseCsv = (buffer, { maxRows, maxColumns }) => {
  let source;
  try {
    source = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw bad('CSV ფაილი UTF-8 კოდირებით უნდა იყოს შენახული');
  }
  if (source.includes('\u0000')) throw bad('CSV ფაილი UTF-8 კოდირებით უნდა იყოს შენახული');
  const delimiter = detectDelimiter(source);
  const rows = [];
  let cells = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let started = 1;
  const endCell = () => {
    cells.push(cell);
    cell = '';
    if (cells.length > maxColumns && cells.at(-1).trim()) throw bad(`სვეტები ძალიან ბევრია (მაქსიმუმ ${maxColumns})`);
  };
  const endRow = () => {
    endCell();
    if (cells.some((c) => c.trim())) rows.push({ row: started, cells });
    if (rows.length > maxRows + 1) throw httpError(413, `სტრიქონები ძალიან ბევრია: მაქსიმუმ ${maxRows}`, { code: 'FILE_TOO_LARGE' });
    cells = [];
  };
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '\n') line += 1;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (source[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (ch === '"' && !cell) quoted = true;
    else if (ch === delimiter) endCell();
    else if (ch === '\n') {
      endRow();
      started = line;
    } else if (ch !== '\r') cell += ch;
  }
  if (quoted) throw bad(`CSV ფაილში დაუხურავი ბრჭყალია (ხაზი ${started})`);
  if (cell || cells.length) endRow();
  return rows;
};

/** ექსპორტისას ფორმულისგან დამცავი აპოსტროფი იმპორტისას იხსნება */
const unprotect = (value) => (/^'[\s\u0000]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20\t\r\n]/.test(value) ? value.slice(1) : value);

module.exports = { parseCsv, unprotect };
