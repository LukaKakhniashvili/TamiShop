/* Shared helpers of the browser tests. They run only against the isolated environment (testing/environment). */
const fs = require('fs');
const path = require('path');
const { test, after } = require('node:test');
const { chromium } = require('playwright-core');
const { ROOT, TMP, URLS, PASSWORD } = require('../environment/config.cjs');
const { TOTP, Secret } = require(path.join(ROOT, 'backend/node_modules/otpauth'));

const { store: S, admin: A, api: API } = URLS;
const RESULTS = path.join(ROOT, 'testing/.results');
fs.mkdirSync(RESULTS, { recursive: true });

// ---- checks: a failed check does not stop the scenario; the test fails at the end with the whole list
let failures = [];
const errors = [];
const ok = (condition, message, details = '') => {
  if (!condition) failures.push(`${message}${details === '' ? '' : `: ${String(details).slice(0, 500)}`}`);
};
const run = (scenarios) => {
  for (const [name, scenario] of Object.entries(scenarios))
    test(name, { timeout: 240000 }, async () => {
      failures = [];
      errors.length = 0;
      await scenario();
      ok(!errors.length, 'page errors', [...new Set(errors)].join('\n'));
      if (failures.length) throw new Error(failures.join('\n'));
    });
};

// ---- browser
let browser;
after(() => browser?.close());
/** page.expect: response codes that the current step causes on purpose */
const open = async (options = {}) => {
  browser ||= await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1360, height: 860 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.expect = [];
  page.on('pageerror', (e) => errors.push(`${page.url()} ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/GSI_LOGGER|Failed to load resource/.test(m.text()) && errors.push(`${page.url()} ${m.text().slice(0, 300)}`));
  page.on('response', (r) => r.status() >= 400 && !page.expect.includes(r.status()) && errors.push(`${r.status()} ${r.request().method()} ${r.url()}`));
  return page;
};

// ---- sign-in. Sessions are kept in the temporary folder, which is emptied whenever the environment starts
const session = (email) => path.join(TMP, `session-${email}.txt`);
const saved = (email) => (fs.existsSync(session(email)) ? fs.readFileSync(session(email), 'utf8') : '');
const remember = (email, token) => fs.writeFileSync(session(email), token);

const customer = async (email, { lang = 'ka', ...options } = {}) => {
  const page = await open(options);
  await page.goto(`${S}/favicon.svg`);
  await page.evaluate((l) => localStorage.setItem('lang', l), lang);
  let token = saved(email);
  if (!token) {
    await page.goto(`${S}/login`);
    await page.fill('input[type=email]', email);
    await page.fill('input[type=password]', PASSWORD);
    await page.click('button[type=submit].btn-block');
    await page.waitForURL(`${S}/`);
    token = await page.evaluate(() => localStorage.getItem('token'));
    remember(email, token);
  }
  await page.evaluate((t) => localStorage.setItem('token', t), token);
  page.token = token;
  await page.goto(`${S}/`);
  return page;
};

/** Staff sign-in with the real second factor: the first time through the emailed code, later with the authenticator code */
const staff = async (email, { lang = 'en', ...options } = {}) => {
  const page = await open(options);
  await page.goto(`${A}/favicon.svg`);
  await page.evaluate((l) => localStorage.setItem('arigato_admin_lang', l), lang);
  let token = saved(email);
  if (!token) {
    const post = async (route, body) => (await page.request.post(API + route, { data: body, headers: { Origin: A } })).json();
    const { mfa } = await post('/admin-auth-login', { email, password: PASSWORD });
    if (mfa?.step !== 'enroll') throw new Error(`${email}: restart the environment before running the tests`);
    await post('/admin-auth-mfa-identity-send', { challenge: mfa.challenge });
    const mail = (await (await fetch(`${URLS.mail}/mails.json`)).json()).find((m) => m.to === email);
    const { secret } = await post('/admin-auth-mfa-setup', { challenge: mfa.challenge, identityCode: /\b\d{6}\b/.exec(mail.text)[0] });
    const code = new TOTP({ secret: Secret.fromBase32(secret.replace(/ /g, '')) }).generate();
    ({ token } = await post('/admin-auth-mfa-enable', { challenge: mfa.challenge, code }));
    if (!token) throw new Error(`${email}: sign-in failed`);
    remember(email, token);
  }
  await page.evaluate((t) => localStorage.setItem('arigato_admin_token', t), token);
  page.token = token;

  page.visit = async (route, wait = 900) => {
    await page.goto(A + route);
    await page
      .waitForFunction(() => document.querySelector('#content')?.innerText.trim() && !document.querySelector('#content .loader'), null, { timeout: 15000 })
      .catch(() => {});
    await page.waitForTimeout(wait);
  };
  page.button = (name, exact = true) => page.getByRole('button', { name, exact });
  page.text = () => page.innerText('body');
  page.confirm = async (label) => {
    await page.locator('.dialog button', { hasText: label }).last().click();
    await page.waitForTimeout(1200);
  };
  page.confirmPassword = async (label) => {
    await page.locator('.dialog input[type=password]').fill(PASSWORD);
    await page.confirm(label);
  };
  return page;
};

const noOverflow = async (page, name) => {
  const wide = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth - width <= 1) return '';
    return (
      [...document.querySelectorAll('body *')]
        .filter((e) => e.getBoundingClientRect().right > width + 1)
        .slice(0, 3)
        .map((e) => `${e.tagName}.${e.className}`)
        .join(' ') || 'yes'
    );
  });
  ok(!wide, `sideways scroll on ${name}`, wide);
};
const screenshot = (page, name, fullPage = true) => page.screenshot({ path: path.join(RESULTS, `${name}.png`), fullPage });
/** A small generated picture; nothing is taken from outside */
const picture = async (name) => {
  const file = path.join(RESULTS, name);
  const color = () => Math.floor(Math.random() * 255);
  await require(path.join(ROOT, 'backend/node_modules/sharp'))({ create: { width: 300, height: 200, channels: 3, background: { r: color(), g: color(), b: color() } } })
    .png()
    .toFile(file);
  return file;
};
const fakePicture = () => {
  const file = path.join(RESULTS, 'fake.png');
  fs.writeFileSync(file, '<svg xmlns="http://www.w3.org/2000/svg"/>');
  return file;
};

module.exports = { S, A, API, URLS, PASSWORD, ok, open, run, customer, staff, noOverflow, screenshot, picture, fakePicture };
