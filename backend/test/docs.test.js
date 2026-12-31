// დოკუმენტაცია კოდს უნდა ემთხვეოდეს: openapi.json - მისამართებსა და უფლებებს, KA და EN - ერთმანეთს, ბმული - ფაილს ან სათაურს.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'docs-test-customer-secret-0123456789';
process.env.STAFF_JWT_SECRET = process.env.STAFF_JWT_SECRET || 'docs-test-staff-secret-0123456789abc';
const fs = require('fs');
const path = require('path');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const DOCS = path.join(__dirname, '../../docs');
const read = (file) => fs.readFileSync(path.join(DOCS, file), 'utf8').replace(/\r\n/g, '\n');

// staff() უფლებებს დახურულ ფუნქციაში ინახავს, ამიტომ მარშრუტების ჩატვირთვამდე გვერდით ვიწერთ
const auth = require('../middleware/auth');
const granted = new Map();
const recording = (create) => (...permissions) => {
  const handlers = create(...permissions);
  const list = [handlers].flat(Infinity);
  const first = (...args) => list[0](...args);
  granted.set(first, permissions);
  return [first, ...list.slice(1)];
};
const originalStaff = auth.staff;
auth.staff = Object.assign(recording(originalStaff), { any: recording(originalStaff.any) });
const router = require('../routes/apiRoutes');

const actual = new Map();
for (const { route } of router.stack.filter((l) => l.route)) {
  const permissions = route.stack.map((l) => granted.get(l.handle)).find(Boolean) || [];
  for (const method of Object.keys(route.methods)) actual.set(`${method} ${route.path.replace(/:(\w+)/g, '{$1}')}`, [...permissions].sort());
}

test('openapi.json აღწერს ზუსტად იმ მისამართებსა და უფლებებს, რომლებიც კოდშია', () => {
  const spec = JSON.parse(read('technical/openapi.json'));
  const documented = new Map(Object.entries(spec.paths).flatMap(([url, methods]) => Object.entries(methods).map(([method, op]) => [`${method} ${url.replace(/^\/api/, '')}`, [...(op['x-permissions']?.keys || [])].sort()])));
  assert.deepEqual([...documented.keys()].sort(), [...actual.keys()].sort());
  assert.deepEqual([...documented].filter(([key, permissions]) => String(permissions) !== String(actual.get(key))), []);
});

const PAIRS = ['setup/Development_Setup', 'technical/Arigato_Technical_Documentation', 'technical/Arigato_API_Reference', 'technical/Arigato_Commerce_Core_Release', 'technical/Arigato_Business_Release', 'user/Arigato_Admin_User_Guide', 'user/Arigato_Customer_User_Guide'];
const withoutCode = (text) => text.replace(/^```[\s\S]*?^```$/gm, '');
const headings = (text) => [...withoutCode(text).matchAll(/^(#{1,6}) (.+)$/gm)].map(([, level, title]) => ({ level: level.length, title }));
const anchor = (title) => title.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');
const count = (text, pattern) => (text.match(pattern) || []).length;

for (const pair of PAIRS) {
  test(`${pair}: ქართული და ინგლისური ერთნაირი აგებულებისაა`, () => {
    const [ka, en] = ['KA', 'EN'].map((lang) => read(`${pair}_${lang}.md`));
    const shape = (text) => headings(text).map((h) => `${h.level} ${h.title.match(/^[\d.]+(?= )/)?.[0] || ''}`);
    assert.deepEqual(shape(ka), shape(en));
    for (const pattern of [/^\|/gm, /^!\[/gm, /^```/gm, /^\s*(?:-|\d+\.) /gm, /^> /gm]) assert.equal(count(ka, pattern), count(en, pattern), String(pattern));
  });
}

test('დოკუმენტების ბმულები და სურათები არსებობს', () => {
  const files = ['README.md', ...PAIRS.flatMap((p) => [`${p}_KA.md`, `${p}_EN.md`])];
  const broken = [];
  for (const file of files) {
    for (const [, target] of withoutCode(read(file)).matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(https?|mailto):/.test(target)) continue;
      const [name, hash] = target.split('#');
      const full = name ? path.join(DOCS, path.dirname(file), name) : path.join(DOCS, file);
      if (!fs.existsSync(full)) broken.push(`${file} → ${target}`);
      else if (hash && !headings(fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n')).some((h) => anchor(h.title) === decodeURIComponent(hash))) broken.push(`${file} → ${target}`);
    }
  }
  assert.deepEqual(broken, []);
});
