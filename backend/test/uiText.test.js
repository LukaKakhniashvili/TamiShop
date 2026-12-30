// სტატიკურ ტექსტებში გრძელი ტირე (U+2014) აღარ გამოიყენება — ორივე საიტი და სერვერის ის შეტყობინებები, რომლებიც მათზე ჩანს.
// კომენტარები, წერილების შაბლონები, ბრძანებები (utils/) და console.* შემოწმებაში არ შედის.
const fs = require('fs');
const path = require('path');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '../..');
const DASH = '\u2014';
const SOURCES = [
  { dir: 'frontend', files: /\.(jsx?|html)$/ },
  { dir: 'admin-frontend', files: /\.(jsx?|html)$/ },
  { dir: 'backend', files: /\.js$/, skip: /^backend\/(test|utils|services\/email)\// },
];
const walk = (dir) =>
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    if (e.name === 'node_modules' || e.name === 'dist') return [];
    const file = `${dir}/${e.name}`;
    return e.isDirectory() ? walk(file) : [file];
  });

/** კომენტარი იცვლება იმავე სიგრძის ცარიელი ადგილით, რომ სტრიქონის ნომერი შენარჩუნდეს. "image/*" კომენტარი არ არის */
const blank = (m) => m.replace(/[^\n]/g, ' ');
const withoutComments = (source) =>
  source
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/(?<=^|[\s{(,;])\/\*[\s\S]*?\*\//gm, blank)
    .replace(/(?<=^|\s)\/\/.*$/gm, blank);

const findDashes = () =>
  SOURCES.flatMap(({ dir, files, skip }) =>
    walk(dir)
      .filter((f) => files.test(f) && !skip?.test(f))
      .flatMap((f) =>
        withoutComments(fs.readFileSync(path.join(ROOT, f), 'utf8'))
          .split('\n')
          .flatMap((line, i) => (line.includes(DASH) && !/console\.(log|warn|error)/.test(line) ? [`${f}:${i + 1}`] : []))
      )
  );

test('სტატიკურ ტექსტში გრძელი ტირე არ არის', () => assert.deepEqual(findDashes(), []));

test('შემოწმება პოულობს ტექსტში და არ ეხება კომენტარს', () => {
  assert.ok(withoutComments(`const a = 'x ${DASH} y'; // z`).includes(DASH));
  assert.ok(withoutComments(`<input accept="image/*" title="a ${DASH} b" /> {/* c */}`).includes(DASH));
  assert.ok(!withoutComments(`a(); // x ${DASH} y\n/* ${DASH}\n${DASH} */\n{/* ${DASH} */}`).includes(DASH));
});

test('ინგლისური ლექსიკონი: გასაღები და თარგმანი ცარიელი არ არის, ცვლადები ემთხვევა', async () => {
  const { default: dictionary } = await import('../../frontend/src/i18n/en.js');
  const vars = (s) => [...new Set(s.match(/\{\w+\}/g) || [])].sort().join();
  const broken = Object.entries(dictionary).filter(([ka, en]) => !ka.trim() || !String(en).trim() || vars(ka) !== vars(en)).map(([ka]) => ka);
  assert.deepEqual(broken, []);
});
