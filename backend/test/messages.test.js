// სერვერის შეცდომების ტექსტს პანელი ინგლისურ რეჟიმში ლექსიკონით თარგმნის - ახალი შეტყობინება ლექსიკონის გარეშე არ უნდა დარჩეს.
const fs = require('fs');
const path = require('path');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..');
const FOLDERS = ['config', 'controllers', 'middleware', 'models', 'routes', 'services', 'utils'];
const COMMANDS = /^utils\/(migrate|seed|backup|copy|import|provision|reset|security|sendTest|reindex)/; // მხოლოდ ტერმინალში ჩანს
const GEORGIAN = /[\u10D0-\u10FF]/;
const CALL = /(?<![\w.])(?:httpError|invalid|bad|quantityError|skuError)\(/g;

const walk = (dir) =>
  fs.existsSync(path.join(ROOT, dir))
    ? fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name.endsWith('.js') ? [`${dir}/${e.name}`] : []))
    : [];

/** სტრიქონი source[i] ბრჭყალიდან: ჩასმული გამოსახულებები {0}, {1}-ით იცვლება */
const readString = (source, start) => {
  const quote = source[start];
  let text = '';
  let slot = 0;
  let i = start + 1;
  while (source[i] !== quote) {
    if (quote === '`' && source.startsWith('${', i)) {
      let depth = 1;
      for (i += 2; depth; i++) {
        if (/['"`]/.test(source[i])) i = readString(source, i).end - 1;
        else depth += { '{': 1, '}': -1 }[source[i]] || 0;
      }
      text += `{${slot++}}`;
    } else {
      if (source[i] === '\\') i++;
      text += source[i++];
    }
  }
  return { text, end: i + 1 };
};
/** ერთი გამოძახების არგუმენტებში მოთავსებული ქართული ტექსტები */
const textsOf = (source, from) => {
  const texts = [];
  let depth = 1;
  for (let i = from; depth && i < source.length; ) {
    if (/['"`]/.test(source[i])) {
      const { text, end } = readString(source, i);
      if (GEORGIAN.test(text)) texts.push(text);
      i = end;
    } else depth += { '(': 1, ')': -1 }[source[i++]] || 0;
  }
  return texts;
};
const messages = () =>
  [...FOLDERS.flatMap(walk), 'app.js'].filter((f) => !COMMANDS.test(f)).flatMap((file) => {
    const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
    return [...source.matchAll(CALL)].flatMap((m) => textsOf(source, m.index + m[0].length).map((text) => ({ file: `${file}:${source.slice(0, m.index).split('\n').length}`, text })));
  });
const slots = (s) => [...new Set(s.match(/\{\w+\}/g) || [])].sort().join();
const panel = async () => (await import('../../admin-frontend/src/utils/serverMessages.js')).default;

test('ტექსტის ამოღება: ჩასმული გამოსახულება და ჩადგმული ბრჭყალი', () => {
  const source = "httpError(400, `ა ${x ? 'ბ' : `${y}`} გ`, { a: 'დ' })";
  assert.deepEqual(textsOf(source, source.indexOf('(') + 1), ['ა {0} გ', 'დ']);
});

test('სერვერის ყველა შეტყობინება პანელის ინგლისურ ლექსიკონშია', async () => {
  const dictionary = await panel();
  const found = messages();
  assert.ok(found.length > 300, `ნაპოვნია ${found.length}`);
  assert.deepEqual(found.filter(({ text }) => !dictionary[text]).map(({ file, text }) => `${file} ${text}`), []);
});

test('პანელის ლექსიკონი: თარგმანი ცარიელი ან ქართული არ არის, ჩასმული მნიშვნელობები ემთხვევა', async () => {
  const broken = Object.entries(await panel()).filter(([ka, en]) => !en.trim() || GEORGIAN.test(en) || slots(ka) !== slots(en));
  assert.deepEqual(broken, []);
});
