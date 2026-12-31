/*
 * The panel with the access code turned on, as on the shared DEV environment: the store and the panel have separate codes.
 * Runs alone, because the code is turned on for the whole environment; it is turned off again at the end.
 */
const { after } = require('node:test');
const { A, URLS, ok, run, staff } = require('./lib.cjs');
const { GATE_CODE } = require('../environment/config.cjs');
const { ADMIN_PAGES } = require('./pages.cjs');

const TABS = ['overview', 'sales', 'orders', 'products', 'categories', 'brands', 'customers', 'payments', 'delivery', 'returns', 'reports'];
const AFFECTED = ['products', 'categories', 'brands'];
const setGate = (on) => fetch(`${URLS.mail}/gate-${on ? 'on' : 'off'}`, { method: 'POST', headers: { Origin: URLS.mail }, redirect: 'manual' });
after(() => setGate(false));

const locked = (p) => p.locator('.gate').isVisible();
const enter = async (p) => {
  await p.locator('.gate input').fill(GATE_CODE);
  await p.locator('.gate button[type=submit]').click();
  await p.locator('#content').waitFor();
};
/** The code is entered once and its session is reused: the server limits how often codes may be tried */
let gateSession = null;
/** Signed in and past the access code. p.gated: requests that the server refused because of the code */
const open = async (email, options) => {
  await setGate(false);
  const p = await staff(email, options);
  await setGate(true);
  p.gated = [];
  p.on('response', async (r) => r.status() === 403 && /ACCESS_GATE/.test(await r.text().catch(() => '')) && p.gated.push(new URL(r.url()).pathname));
  if (gateSession) {
    await p.context().addCookies(gateSession);
    return p;
  }
  await p.goto(`${A}/analytics`);
  await enter(p);
  gateSession = (await p.context().cookies()).filter((c) => c.name === 'arigato_gate_admin');
  return p;
};
const visit = async (p, tab, wait = 500) => p.visit(`/analytics?tab=${tab}`, wait);
const loaded = async (p, name) => {
  ok(!(await locked(p)), `${name}: the access code is not asked again`);
  ok((await p.locator('.page-tabs').count()) && (await p.locator('.kpis, .table, .report-list').count()), `${name}: shows its content`, (await p.text()).slice(0, 200));
  ok(!p.gated.length, `${name}: no request is refused because of the code`, p.gated.splice(0).join());
};
const tabButton = (p, name) => p.locator('.page-tabs').getByRole('button', { name, exact: true }).or(p.locator('.page-tabs').getByRole('tab', { name, exact: true }));
const refuse = (status, body) => (route) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': A, 'Access-Control-Allow-Credentials': 'true' }, body: JSON.stringify(body) });
const PRODUCTS = '**/api/analytics-products?**';

run({
  'administrator: all analytics tabs open directly, after a refresh, by clicking and with back and forward': async () => {
    for (const lang of ['ka', 'en']) {
      const p = await open('admin@arigato.test', { lang });
      for (const dark of [false, true]) {
        await p.evaluate((d) => localStorage.setItem('arigato_admin_theme', d ? 'dark' : 'light'), dark);
        for (const tab of TABS) {
          await visit(p, tab, 300);
          await loaded(p, `${tab} ${lang} ${dark ? 'dark' : 'light'}`);
        }
      }
      for (const tab of AFFECTED) {
        await visit(p, tab);
        await p.reload();
        await p.locator('#content .table').first().waitFor();
        await loaded(p, `${tab} after a refresh`);
      }
      if (lang === 'ka') continue;
      await visit(p, 'overview');
      for (const name of ['Products', 'Categories', 'Brands', 'Customers']) {
        await tabButton(p, name).click();
        await p.waitForTimeout(700);
        await loaded(p, `click on ${name}`);
      }
      for (const step of ['goBack', 'goBack', 'goForward']) {
        await p[step]();
        await p.waitForTimeout(700);
        await loaded(p, step);
      }
    }
  },

  'analyst sees the tabs; a tab without permission is an access message, not the code': async () => {
    const analyst = await open('analyst@arigato.test');
    for (const tab of TABS) {
      await visit(analyst, tab, 300);
      await loaded(analyst, `analyst ${tab}`);
    }
    const viewer = await open('viewer@arigato.test');
    for (const tab of AFFECTED) {
      await visit(viewer, tab);
      ok(/Access denied/i.test(await viewer.text()) && !(await locked(viewer)), `${tab}: access denied for another role`);
    }
    // a role that lost one section: the address stays and explains why
    const partial = await open('admin@arigato.test');
    await partial.route('**/api/admin-auth-profile', async (route) => {
      const r = await route.fetch();
      const data = await r.json();
      await route.fulfill({ response: r, json: { ...data, permissions: data.permissions.filter((x) => x !== 'analytics.products.view') } });
    });
    await visit(partial, 'products');
    ok(/Access denied/i.test(await partial.text()) && !(await tabButton(partial, 'Products').count()), 'a tab without permission says access denied');
  },

  'a missing or forged code session asks for the code and returns to the same page; the staff session stays': async () => {
    const p = await open('admin@arigato.test');
    p.expect = [403];
    for (const session of [null, 'forged']) {
      await p.context().clearCookies({ name: 'arigato_gate_admin' });
      if (session) await p.context().addCookies([{ name: 'arigato_gate_admin', value: session, url: URLS.api }]);
      await visit(p, 'products');
      ok(await locked(p), 'the code is asked for');
      await enter(p);
      await p.locator('#content .table').first().waitFor();
      ok(p.url().endsWith('/analytics?tab=products'), 'the same page opens', p.url());
    }
    // the session ends while the page is open
    await p.context().clearCookies({ name: 'arigato_gate_admin' });
    await tabButton(p, 'Sales').click();
    await p.locator('.gate').waitFor();
    ok(await p.evaluate(() => Boolean(localStorage.getItem('arigato_admin_token'))), 'the staff session is kept');
  },

  'an expired staff session leads to sign-in, not to the code': async () => {
    const p = await open('admin@arigato.test');
    p.expect = [401];
    await p.evaluate(() => localStorage.setItem('arigato_admin_token', 'expired'));
    await visit(p, 'brands');
    ok(p.url().endsWith('/login') && !(await locked(p)), 'sign-in page', p.url());
  },

  'every other failure stays on the page, with its own message and a retry': async () => {
    const p = await open('admin@arigato.test');
    p.expect = [400, 403, 500];
    const failures = [
      ['server error', refuse(500, { message: 'სერვერის შეცდომა. სცადეთ მოგვიანებით.' }), /Could not load/, true],
      ['invalid request', refuse(400, { message: 'არასწორი პერიოდი' }), /Could not load/, true],
      ['no connection', (route) => route.abort(), /Could not connect/, true],
      ['no permission', refuse(403, { message: 'წვდომა აკრძალულია - არასაკმარისი უფლებები', code: 'FORBIDDEN' }), /Access denied/i, false],
      ['refused by the code of another application', refuse(403, { message: 'საჭიროა წვდომის კოდი', code: 'ACCESS_GATE_REQUIRED' }), /Could not load/, true],
    ];
    for (const [name, answer, message, retry] of failures) {
      await p.route(PRODUCTS, answer);
      await visit(p, 'categories', 900);
      ok(!(await locked(p)) && message.test(await p.text()), `${name}: explained on the page`, (await p.text()).slice(-500));
      await p.unroute(PRODUCTS);
      const button = p.getByRole('button', { name: 'Try again' });
      ok(Boolean(await button.count()) === retry, `${name}: retry`);
      if (await button.count()) {
        await button.first().click();
        await p.locator('#content .table').first().waitFor();
      }
      ok(await p.evaluate(() => Boolean(localStorage.getItem('arigato_admin_token'))), `${name}: the staff session is kept`);
    }
  },

  'no page of the panel uses addresses of the store': async () => {
    const p = await open('admin@arigato.test');
    for (const route of ADMIN_PAGES) {
      await p.visit(route, 150);
      ok(!(await locked(p)) && !p.gated.length, `${route}: opens`, p.gated.splice(0).join());
      if (await locked(p)) await enter(p);
    }
    for (const [route, button] of [['/promo-codes', /add|new/i], ['/marketing?tab=offers', /add|new/i]]) {
      await p.visit(route);
      await p.locator('#content button.btn-primary').filter({ hasText: button }).first().click();
      await p.waitForTimeout(1200);
      ok(!(await locked(p)) && /Brands/.test(await p.text()) && !p.gated.length, `${route}: the form with brands opens`, p.gated.splice(0).join());
    }
  },
});
