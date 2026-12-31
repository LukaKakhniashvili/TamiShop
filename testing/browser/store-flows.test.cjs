/* Customer scenarios: checkout, payment, returns, account. */
const { S, API, URLS, PASSWORD, ok, run, customer, noOverflow, picture, fakePicture } = require('./lib.cjs');

/** A signed-in customer with an empty cart */
const start = async (email, lang = 'ka') => {
  const p = await customer(email, { lang });
  await p.goto(S + '/favicon.svg');
  await p.evaluate(async (a) => {
    for (const k of Object.keys(localStorage)) if (!['token', 'lang'].includes(k)) localStorage.removeItem(k);
    await fetch(a + '/cart-save', {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('token') },
      body: JSON.stringify({ items: [] }),
    });
  }, API);
  await p.goto(S + '/');
  await p.waitForTimeout(500);
  return p;
};
const body = (p) => p.innerText('body');
const add = async (p, slug, n = 1) => {
  await p.goto(S + '/product/demo-' + slug);
  await p.locator('.pd-buy button.btn').first().waitFor();
  for (let i = 1; i < n; i++) await p.locator('.pd-buy .stepper button').last().click();
  await p
    .locator('.pd-buy button', { hasText: /კალათაში|cart/i })
    .first()
    .click();
  await p.waitForTimeout(500);
};
const next = (p) =>
  p
    .locator('form button[type=submit].btn-lg')
    .last()
    .click()
    .then(() => p.waitForTimeout(900));
run({
  'checkout: delivery choices and a pickup order': async () => {
    const p = await start('customer@arigato.test');
    await add(p, 'lamp', 2);
    await p.goto(S + '/checkout');
    await p.waitForTimeout(1500);
    await next(p);
    let t = await body(p);
    ok(/თავად გატანა/.test(t) && /ექსპრეს მიწოდება/.test(t), 'delivery choices', t.slice(0, 600));
    ok(/143/.test(t), '138 + 5 GEL Tbilisi', t.match(/ჯამ[^]*?₾/g));
    await p.locator('.pay-method', { hasText: 'ექსპრეს' }).click();
    await p.waitForTimeout(900);
    ok(/148/.test(await body(p)), 'express 10');
    await p
      .locator('form select')
      .first()
      .evaluate((e) => {
        const o = [...e.options].find((x) => /სამსახური/.test(x.text));
        return o.value;
      })
      .then((v) => p.locator('form select').first().selectOption(v));
    await p.waitForTimeout(900);
    await p.locator('.pay-method', { hasText: 'სტანდარტული' }).click();
    await p.waitForTimeout(900);
    t = await body(p);
    ok(/150/.test(t) && /არ მოქმედებს/.test(t), 'Batumi: standard 12, express unavailable and explained', t.slice(0, 900));
    await p.getByRole('radio', { name: /თავად გატანა/ }).click();
    await p.waitForTimeout(900);
    t = await body(p);
    ok(/სატესტო ფილიალი/.test(t), 'pickup location shown');
    await p.locator('.pay-method', { hasText: 'სატესტო ფილიალი' }).click();
    await p.waitForTimeout(500);
    await next(p);
    await p
      .locator('.pay-method', { hasText: /მიღებისას|კურიერთან/ })
      .first()
      .click();
    await next(p);
    for (const c of await p.locator('.check input[type=checkbox]').all()) if (!(await c.isChecked())) await c.check();
    await p.locator('form button[type=submit].btn-lg').last().click();
    await p.waitForURL(/\/order\//, { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(1200);
    t = await body(p);
    ok(p.url().includes('/order/') && /სატესტო ფილიალი/.test(t), 'pickup order placed', p.url() + t.slice(0, 900));
    await noOverflow(p, 'order page');
  },
  'English checkout: card payment in the sandbox': async () => {
    const p = await start('giorgi@arigato.test', 'en');
    await add(p, 'headphones');
    await p.goto(S + '/checkout');
    await p.waitForTimeout(1500);
    let t = await body(p);
    ok(
      !/[ა-ჰ]{4,}/.test(t.replace(/გიორგი|სატესტო|ქართული/g, '')),
      'English checkout has no Georgian',
      (t.replace(/გიორგი|სატესტო|ქართული/g, '').match(/.*[ა-ჰ]{4,}.*/g) || []).slice(0, 8).join(' | '),
    );
    await next(p);
    await p.click('#f-city');
    const city = p.locator('.city-pop input');
    await city.fill('Mestia');
    await p.waitForTimeout(400);
    ok(/unavailable/i.test(await p.locator('.city-pop').innerText()), 'Mestia marked unavailable', await p.locator('.city-pop').innerText());
    await city.fill('Kutaisi');
    await p.waitForTimeout(300);
    await p
      .getByRole('option', { name: /Kutaisi/ })
      .first()
      .click();
    await p.getByLabel(/^Street/).fill('Demo street 7');
    await p.waitForTimeout(900);
    t = await body(p);
    ok(/211/.test(t), '199 + 12 regional', t.match(/Total[^]*?₾/g));
    await next(p);
    await p.locator('.pay-method', { hasText: /Card/ }).first().click();
    await p.waitForTimeout(300);
    await p.locator('label', { hasText: 'Bank of Georgia' }).last().click();
    await p.waitForTimeout(300);
    await next(p);
    for (const c of await p.locator('.check input[type=checkbox]').all()) if (!(await c.isChecked())) await c.check();
    await p.locator('form button[type=submit].btn-lg').last().click();
    await p.waitForTimeout(3500);
    const f = p.frames().find((x) => /sandbox/.test(x.url()));
    ok(f, 'sandbox payment opened', p.url());
    if (f) {
      await f.click('button[value=approve]');
      await p.waitForTimeout(3500);
    }
    t = await body(p);
    ok(/\/order\//.test(p.url()) && /Paid/.test(t), 'card payment approved', p.url() + t.slice(0, 500));
  },
  'return: required reason, private photo, cancellation': async () => {
    const p = await start('customer@arigato.test');
    const list = await p.evaluate(async (a) => {
      const h = { Authorization: 'Bearer ' + localStorage.getItem('token') };
      const o = await (await fetch(a + '/order-my-list?page=1&status=completed&limit=20', { headers: h, credentials: 'include' })).json();
      return o.orders.map((x) => ({ id: x._id, r: x.returnStatus, n: x.items.map((i) => i.name) }));
    }, API);
    const free = list.find((x) => !x.r && x.n.length === 2) || list.find((x) => !x.r);
    ok(free, 'a completed order to return', JSON.stringify(list));
    await p.goto(S + '/order/' + free.id);
    await p.waitForTimeout(1200);
    await p.getByRole('link', { name: /დაბრუნება ან გაცვლა/ }).click();
    await p.locator('.return-items select').first().selectOption('1');
    const btn = p.locator('form.card button[type=submit]');
    await btn.click();
    ok(/აირჩიეთ მიზეზი/.test(await body(p)), 'reason required');
    await p.locator('form.card select').last().selectOption({ index: 1 });
    p.expect = [400, 415];
    await p.setInputFiles('input[type=file]', fakePicture());
    await p.waitForTimeout(900);
    ok(
      /სურათი/.test(
        await p
          .locator('form.card .field-error')
          .first()
          .innerText()
          .catch(() => ''),
      ),
      'fake image refused',
    );
    p.expect = [];
    await p.setInputFiles('input[type=file]', await picture('return.png'));
    await p.locator('.upload-thumb img').waitFor();
    await btn.click();
    await p.waitForURL(/id=/);
    await p.waitForTimeout(900);
    ok(/მოთხოვნილია/.test(await body(p)), 'return created');
    await p.locator('.upload-thumb img').waitFor();
    await p.locator('button', { hasText: 'მოთხოვნის გაუქმება' }).click();
    await p.locator('button', { hasText: 'დიახ' }).click();
    await p.waitForTimeout(900);
    ok(/გაუქმებულია/.test(await body(p)), 'return cancelled');
  },
  'account: filters, reorder, PDF, notification, email change': async () => {
    const p = await start('giorgi@arigato.test');
    await p.goto(S + '/profile?tab=orders');
    await p.waitForTimeout(900);
    await p.locator('.chips button', { hasText: 'დასრულებული' }).click();
    await p.waitForTimeout(700);
    ok(!/მოლოდინში/.test(await body(p)) && /დასრულებულია/.test(await body(p)), 'completed filter');
    await p.locator('.chips button', { hasText: 'ყველა' }).click();
    await p.waitForTimeout(600);
    await p.locator('.order-card button', { hasText: 'თავიდან შეკვეთა' }).last().click();
    await p.waitForTimeout(1200);
    ok(/კალათა/.test(await body(p)), 'reorder');
    const [d] = await Promise.all([
      p.waitForEvent('download'),
      (async () => {
        await p.goto(S + '/profile?tab=orders');
        await p.locator('.order-card h2 a').first().click();
        await p.waitForTimeout(900);
        await p.locator('button', { hasText: 'PDF' }).click();
      })(),
    ]);
    ok(/\.pdf$/.test(d.suggestedFilename()), 'PDF downloaded', d.suggestedFilename());
    await p.goto(S + '/profile?tab=notifications');
    await p.locator('.notification-list button').first().click();
    await p.waitForTimeout(900);
    ok(/order|returns/.test(p.url()), 'notification opens its record', p.url());
    await p.goto(S + '/profile?tab=info');
    await p.locator('button', { hasText: 'შეცვლა' }).last().click();
    const o = p.locator('form').last();
    await o.locator('input[type=email]').fill('giorgi2@arigato.test');
    await o.locator('input[type=password]').fill(PASSWORD);
    await o.locator('button[type=submit]').click();
    await o.locator('input[inputmode=numeric]').waitFor();
    const mail = (await (await fetch(`${URLS.mail}/mails.json`)).json()).find((m) => m.to === 'giorgi2@arigato.test');
    const c = /\b\d{6}\b/.exec(mail.text)[0];
    await o.locator('input[inputmode=numeric]').fill(c);
    await o.locator('button[type=submit]').click();
    await p.waitForTimeout(1200);
    ok(/giorgi2@/.test(await body(p)) || (await p.locator('input[value="giorgi2@arigato.test"]').count()), 'email changed after the code');
    await p.goto(S + '/profile?tab=addresses');
    await p.locator('button', { hasText: 'მისამართის დამატება' }).click();
    await p.waitForTimeout(500);
  },
});
