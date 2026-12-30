/* In English mode the interface of the panel has no Georgian text, and server messages are translated. Record data may be Georgian. */
const { API, ok, run, staff } = require('./lib.cjs');
const { ADMIN_PAGES } = require('./pages.cjs');

/** Interface elements only: headings, labels, buttons, hints, placeholders. Elements with record data carry their own language or are listed here */
const georgianInterface = () => {
  // names of the sample people and categories, and the button that switches to Georgian
  const records = /(კლიენტი|ნინო|გიორგი|ოპერატორი)\s+(ტესტი|სატესტო)|^Hello\s*,\s*\S+$|სმარტფონები|^ქართული$/g;
  const georgian = /[\u10D0-\u10FF]/;
  const own = (e) =>
    [...e.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.data)
      .join(' ')
      .trim();
  const data =
    'td, option, .language-switch, body [lang=ka], .account, .crumbs, .rte-content, .plain-list, .builder-row, .media-tile, .toast, .row-actions, .category-tree, .profile-card';
  const found = [];
  for (const e of document.querySelectorAll(
    'h1, h2, h3, h4, th, dt, label, label span, legend, button, .btn, .field-hint, .muted, .alert, .pill, .chips *, .tabs *, .sidebar *, input, textarea',
  )) {
    if (e.closest(data)) continue;
    for (const text of [e.tagName === 'TEXTAREA' ? '' : own(e), e.getAttribute('placeholder'), e.getAttribute('aria-label'), e.getAttribute('title')])
      if (text && georgian.test(text.replace(records, ''))) found.push(`${e.tagName.toLowerCase()}.${e.className}: ${text.slice(0, 80)}`);
  }
  return [...new Set(found)];
};

run({
  'the check itself finds Georgian text': async () => {
    const p = await staff('operator@arigato.test', { lang: 'ka' });
    await p.visit('/orders', 700);
    ok((await p.evaluate(georgianInterface)).length > 10, 'Georgian interface is detected');
  },
  'panel pages': async () => {
    const p = await staff('operator@arigato.test');
    for (const route of ADMIN_PAGES) {
      await p.visit(route, 700);
      const found = await p.evaluate(georgianInterface);
      ok(!found.length, route, found.slice(0, 6).join(' | '));
    }
    await p.visit('/users');
    ok(/Administrator/.test(await p.innerText('table')), 'role names are in English');
    ok((await p.evaluate(() => document.documentElement.lang)) === 'en', 'the page language is declared');
  },
  'forms and dialogs': async () => {
    const p = await staff('operator@arigato.test');
    for (const [route, button] of [
      ['/products', 'New product'],
      ['/products', 'Export'],
      ['/users', 'Add staff member'],
      ['/brands', 'Add'],
      ['/banners', 'Add'],
      ['/campaigns', 'Add'],
      ['/promo-codes', 'Add'],
      ['/bundles', 'Add'],
      ['/faq', 'Add'],
      ['/categories', 'New category'],
    ]) {
      await p.visit(route);
      await p.getByRole('button', { name: button }).first().click();
      await p.waitForTimeout(500);
      const found = await p.evaluate(georgianInterface);
      ok(!found.length, `${route}: ${button}`, found.slice(0, 6).join(' | '));
    }
  },
  'server messages': async () => {
    const p = await staff('operator@arigato.test');
    await p.visit('/users');
    p.expect = [400];
    await p.getByRole('button', { name: 'Add staff member' }).first().click();
    await p.locator('.overlay-panel input').nth(0).fill('Test');
    await p.locator('.overlay-panel input[type=email]').fill('manager@arigato.test');
    await p.locator('.overlay-panel').getByRole('button', { name: 'Generate' }).click();
    await p.locator('.overlay-panel select').selectOption({ index: 1 });
    await p.locator('.overlay-panel button[type=submit]').click();
    await p.waitForTimeout(700);
    if (await p.locator('.dialog input[type=password]').count()) await p.confirmPassword(/./);
    ok(
      /A staff member with this email already exists/.test(await p.text()),
      'the message is in English',
      await p
        .locator('.overlay-panel .alert')
        .first()
        .innerText()
        .catch(() => 'no message'),
    );
    ok(
      (await p.evaluate(async ([api, t]) => (await fetch(`${api}/admin-auth-profile`, { headers: { Authorization: `Bearer ${t}` } })).status, [API, p.token])) < 500,
      'the session is alive',
    );
  },
});
