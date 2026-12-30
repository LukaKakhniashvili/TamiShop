const zlib = require('zlib');
const { Parser } = require('htmlparser2');
const { httpError } = require('./helpers');

/*
 * XLSX — მხოლოდ ის, რაც იმპორტსა და ექსპორტს სჭირდება: ტექსტი, რიცხვი და boolean. ფორმულა არასდროს გამოითვლება, მაკროსი და გარე
 * ბმული არ სრულდება. არქივი უცხო ფაილია: ზომები გახსნამდეც და გახსნისასაც მოწმდება (zip bomb), XML-ში DOCTYPE აკრძალულია.
 */
const MAX_ENTRIES = 200;
const MAX_ENTRY = 24 * 1024 * 1024;
const MAX_TOTAL = 48 * 1024 * 1024;
const bad = (message = 'XLSX ფაილი დაზიანებულია ან არასწორია') => httpError(400, message, { code: 'FILE_INVALID' });

// ---------------------------------------------------------------- ZIP

const openZip = (buffer) => {
  let end = buffer.length - 22;
  const lowest = Math.max(0, end - 0xffff);
  while (end >= lowest && buffer.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < lowest) throw bad();
  const count = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  if (!count || count > MAX_ENTRIES) throw bad();
  const entries = new Map();
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > buffer.length || buffer.readUInt32LE(at) !== 0x02014b50) throw bad();
    const [flags, method, compressed, size] = [buffer.readUInt16LE(at + 8), buffer.readUInt16LE(at + 10), buffer.readUInt32LE(at + 20), buffer.readUInt32LE(at + 24)];
    const [nameLength, extra, comment, offset] = [buffer.readUInt16LE(at + 28), buffer.readUInt16LE(at + 30), buffer.readUInt16LE(at + 32), buffer.readUInt32LE(at + 42)];
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength).replace(/^\//, '');
    if (flags & 1) throw bad('პაროლით დაცული ფაილი არ მიიღება');
    total += size;
    if (size > MAX_ENTRY || total > MAX_TOTAL) throw bad('ფაილი გახსნის შემდეგ ძალიან დიდია');
    entries.set(name, { method, compressed, size, offset });
    at += 46 + nameLength + extra + comment;
  }
  let opened = 0;
  const read = (name) => {
    const e = entries.get(name);
    if (!e) return null;
    if (e.offset + 30 > buffer.length || buffer.readUInt32LE(e.offset) !== 0x04034b50) throw bad();
    const start = e.offset + 30 + buffer.readUInt16LE(e.offset + 26) + buffer.readUInt16LE(e.offset + 28);
    const data = buffer.subarray(start, start + e.compressed);
    if (data.length !== e.compressed) throw bad();
    let result;
    try {
      // მითითებულ ზომას არ ვენდობით: რეალური გახსნაც იზღუდება
      if (e.method === 0) result = data;
      else if (e.method === 8) result = zlib.inflateRawSync(data, { maxOutputLength: MAX_ENTRY });
      else throw bad();
    } catch (err) {
      throw err.statusCode ? err : bad(err.code === 'ERR_BUFFER_TOO_LARGE' ? 'ფაილი გახსნის შემდეგ ძალიან დიდია' : undefined);
    }
    opened += result.length;
    if (opened > MAX_TOTAL) throw bad('ფაილი გახსნის შემდეგ ძალიან დიდია');
    return result.toString('utf8');
  };
  return { names: [...entries.keys()], read };
};

let table;
const crc32 = (buffer) => {
  table ||= Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
    return n;
  });
  let c = ~0;
  for (const byte of buffer) c = table[(c ^ byte) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
};
const writeZip = (files) => {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const path = Buffer.from(name);
    const raw = Buffer.from(content);
    const data = zlib.deflateRawSync(raw);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0); // ვერსია
    common.writeUInt16LE(0x0800, 2); // სახელები UTF-8-ში
    common.writeUInt16LE(8, 4);
    common.writeUInt16LE(0x21, 8); // 1980-01-01: ფაილი შინაარსის მიხედვით ერთნაირია
    common.writeUInt32LE(crc32(raw), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(raw.length, 18);
    common.writeUInt16LE(path.length, 22);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    local.push(Buffer.from([0x50, 0x4b, 3, 4]), common, path, data);
    central.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), common, tail, path);
    offset += 30 + path.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
};

// ---------------------------------------------------------------- წაკითხვა

const parseXml = (xml, handlers) => {
  if (/<!(DOCTYPE|ENTITY)/i.test(xml)) throw bad();
  const local = (name) => name.slice(name.indexOf(':') + 1);
  const parser = new Parser({ onopentag: (name, attrs) => handlers.open?.(local(name), attrs), onclosetag: (name) => handlers.close?.(local(name)), ontext: (t) => handlers.text?.(t) }, { xmlMode: true, decodeEntities: true });
  parser.end(xml);
};
const columnIndex = (ref) => {
  let n = 0;
  for (const ch of /^[A-Z]*/.exec(ref)[0]) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
};
const sharedStrings = (xml) => {
  const strings = [];
  let value = null;
  let inText = false;
  let phonetic = false;
  if (xml) parseXml(xml, {
    open: (n) => {
      if (n === 'si') value = '';
      else if (n === 't') inText = true;
      else if (n === 'rPh') phonetic = true;
    },
    text: (t) => inText && !phonetic && value !== null && (value += t),
    close: (n) => {
      if (n === 't') inText = false;
      else if (n === 'rPh') phonetic = false;
      else if (n === 'si') strings.push(value);
    },
  });
  return strings;
};

const FORMULA = Symbol('formula');
/** [{ row: 5, cells: ['ა', 12, FORMULA] }] — ცარიელი სტრიქონების გარეშე; row — ნომერი Excel-ში */
const readSheet = (xml, strings, { maxRows, maxColumns }) => {
  const rows = [];
  let row = null;
  let cell = null;
  let capture = false;
  let next = 0;
  parseXml(xml, {
    open: (name, attrs) => {
      if (name === 'row') {
        const number = Number(attrs.r) || next + 1;
        next = number;
        row = { row: number, cells: [] };
      } else if (name === 'c' && row) cell = { index: attrs.r ? columnIndex(attrs.r) : row.cells.length, type: attrs.t || 'n', value: '', formula: false };
      else if (name === 'f' && cell) cell.formula = true;
      else if ((name === 'v' || name === 't') && cell) capture = true;
    },
    text: (t) => capture && cell && (cell.value += t),
    close: (name) => {
      if (name === 'v' || name === 't') capture = false;
      else if (name === 'c' && cell) {
        if (cell.index < 0 || cell.index >= maxColumns) {
          if (cell.value || cell.formula) throw bad(`სვეტები ძალიან ბევრია (მაქსიმუმ ${maxColumns})`);
        } else if (cell.formula) row.cells[cell.index] = FORMULA;
        else if (cell.value !== '') {
          const v = cell.value;
          row.cells[cell.index] = cell.type === 's' ? strings[Number(v)] ?? '' : cell.type === 'n' ? Number(v) : cell.type === 'b' ? (v === '1' ? 'true' : 'false') : v;
        }
        cell = null;
      } else if (name === 'row' && row) {
        if (row.cells.some((c) => c === FORMULA || String(c ?? '').trim() !== '')) {
          rows.push(row);
          if (rows.length > maxRows + 1) throw httpError(413, `სტრიქონები ძალიან ბევრია: მაქსიმუმ ${maxRows}`, { code: 'FILE_TOO_LARGE' });
        }
        row = null;
      }
    },
  });
  return rows;
};

/** { 'Products': [{ row, cells }] } მხოლოდ wanted სახელის ფურცლებისთვის; sheets — ყველა სახელი */
const readXlsx = (buffer, { wanted, maxRows, maxColumns }) => {
  const zip = openZip(buffer);
  const types = zip.read('[Content_Types].xml');
  if (!types || !zip.names.includes('xl/workbook.xml')) throw bad();
  if (/macroEnabled/i.test(types) || zip.names.some((n) => /vbaProject|macrosheets/i.test(n))) throw bad('მაკროსიანი ფაილი არ მიიღება - შეინახეთ როგორც .xlsx');
  const targets = new Map();
  parseXml(zip.read('xl/_rels/workbook.xml.rels') || '', { open: (n, a) => n === 'Relationship' && a.TargetMode !== 'External' && targets.set(a.Id, a.Target.startsWith('/') ? a.Target.slice(1) : `xl/${a.Target}`) });
  const names = [];
  parseXml(zip.read('xl/workbook.xml'), { open: (n, a) => n === 'sheet' && names.push([a.name || '', targets.get(a['r:id'] ?? Object.entries(a).find(([k]) => k.endsWith(':id'))?.[1])]) });
  const strings = sharedStrings(zip.read('xl/sharedStrings.xml'));
  const sheets = {};
  for (const [name, path] of names) {
    const key = wanted.find((w) => w.toLowerCase() === name.trim().toLowerCase());
    if (!key) continue;
    const xml = path && zip.read(path);
    if (!xml) throw bad();
    sheets[key] = readSheet(xml, strings, { maxRows: typeof maxRows === 'function' ? maxRows(key) : maxRows, maxColumns });
  }
  return { names: names.map(([n]) => n), sheets };
};

// ---------------------------------------------------------------- ჩაწერა

const EXCEL_CELL_MAX = 32767;
const escapeXml = (value) => String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const columnName = (index) => {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
};
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
// სტილები: 0 ჩვეულებრივი, 1 სათაური, 2 სავალდებულო სათაური, 3 მხოლოდ სანახავი (ნაცრისფერი), 4 გადატანილი ტექსტი
const STYLES = `${XML}<styleSheet ${MAIN}><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FF777777"/><name val="Calibri"/></font></fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F5"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFE3A8"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDEDED"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf xfId="0" fontId="1" fillId="3" applyFont="1" applyFill="1"/><xf xfId="0" fontId="2" fillId="4" applyFont="1" applyFill="1"/><xf xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs></styleSheet>`;

const sheetXml = ({ columns, rows, freeze = true, validations = [] }) => {
  const line = (cells, number, styleOf) =>
    `<row r="${number}">${cells.map((value, i) => {
      if (value === null || value === undefined || value === '') return '';
      const ref = `${columnName(i)}${number}`;
      const style = styleOf(i);
      // ტექსტი ყოველთვის ტექსტად ინახება: „=..." Excel-ში ფორმულად არ იქცევა
      return typeof value === 'number' && Number.isFinite(value) ? `<c r="${ref}" s="${style}"><v>${value}</v></c>` : `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value).slice(0, EXCEL_CELL_MAX * 2)}</t></is></c>`;
    }).join('')}</row>`;
  const header = columns.some((c) => c.title) ? [line(columns.map((c) => c.title), 1, (i) => columns[i].style ?? 1)] : [];
  const body = rows.map((cells, i) => line(cells, i + 1 + header.length, (c) => (columns[c]?.style === 3 ? 3 : columns[c]?.wrap ? 4 : 0)));
  const lists = validations.map(({ column, values }) => `<dataValidation type="list" allowBlank="1" sqref="${columnName(column)}2:${columnName(column)}5000"><formula1>"${values.join(',')}"</formula1></dataValidation>`);
  return `${XML}<worksheet ${MAIN}>${freeze && header.length ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : ''}<cols>${columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || 18}" customWidth="1"/>`).join('')}</cols><sheetData>${header.join('')}${body.join('')}</sheetData>${lists.length ? `<dataValidations count="${lists.length}">${lists.join('')}</dataValidations>` : ''}</worksheet>`;
};
/** sheets: [{ name, columns: [{ title, width, style, wrap }], rows: [[...]], validations }] → Buffer */
const writeXlsx = (sheets) =>
  writeZip([
    ['[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${XML}<workbook ${MAIN} xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ]);

module.exports = { FORMULA, EXCEL_CELL_MAX, readXlsx, writeXlsx, writeZip };
