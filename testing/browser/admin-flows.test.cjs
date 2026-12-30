/* Administration scenarios that change data. They run in this order against a fresh environment. */
const { S, API, PASSWORD, ok, open, run, customer, staff, noOverflow, picture, fakePicture } = require('./lib.cjs');

run({
  'orders: bulk status, notes, PDF, CSV': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/orders?status=pending&paymentMethod=cod');
    const n = await p.locator('.row-link').count();
    ok(n > 0, 'pending COD orders', n);
    await p.locator('tbody .row-check').nth(0).check();
    await p.locator('tbody .row-check').nth(1).check();
    const bar = p.locator('.bulk-bar');
    await bar.locator('select').first().selectOption('processing');
    await bar.locator('button').first().click();
    await p.waitForTimeout(500);
    if (await p.locator('.dialog').count()) await p.confirm(/./);
    await p.waitForTimeout(700);
    ok(/Done/.test(await p.text()), 'bulk report');
    await p.visit('/orders?status=processing');
    await p.locator('.row-link').first().click();
    await p.waitForTimeout(900);
    await p
      .locator('.om-section', { hasText: 'Delivery progress' })
      .getByRole('button', { name: /Edit|Add/ })
      .click();
    await p.waitForTimeout(400);
    await p.locator('.notes + *, .om-section textarea').last().fill('Test note');
    await p.locator('.om-section', { hasText: 'Notes' }).getByRole('button', { name: 'Add' }).click();
    await p.waitForTimeout(900);
    ok(/Test note/.test(await p.text()), 'note added');
    const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /PDF \(EN\)/ }).click()]);
    ok(/pdf$/.test(d.suggestedFilename()), 'PDF');
    const [c] = await Promise.all([
      p.waitForEvent('download'),
      (async () => {
        await p.visit('/orders');
        await p.getByRole('button', { name: /Export CSV/ }).click();
        await p.waitForTimeout(700);
        if (await p.locator('.dialog input[type=password]').count()) await p.confirmPassword(/./);
      })(),
    ]);
    ok(/csv$/.test(c.suggestedFilename()), 'CSV', c.suggestedFilename());
  },
  'refund: wrong password, partial refund': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/orders?status=completed&paymentStatus=paid');
    const all = await p.locator('.row-link').count();
    await p.locator('.row-link').first().click();
    await p.waitForTimeout(900);
    await p.button('Refund').click();
    await p.waitForTimeout(900);
    ok(await p.button('Continue').isDisabled(), 'refund needs item and reason');
    await p.locator('.overlay-panel').last().locator('table select').first().selectOption('1');
    await p.locator('.overlay-panel').last().locator('input[maxlength="300"]').fill('UI test refund');
    await p.button('Continue').click();
    await p.waitForTimeout(400);
    p.expect = [400];
    await p.locator('.dialog input[type=password]').fill('Wrong-Pass1');
    await p
      .locator('.dialog button', { hasText: /Refund/ })
      .last()
      .click();
    await p.waitForTimeout(1000);
    ok(await p.locator('.dialog').count(), 'wrong password refused, dialog stays', await p.text());
    p.expect = [];
    await p.confirmPassword(/Refund/);
    const t = await p.text();
    ok(/Refund (created|completed)/.test(t), 'refund created', t.slice(0, 600));
    await p.visit('/returns?tab=refunds');
    const row = p.locator('tr', { hasText: /Awaiting|Pending|Requested|Processing/ }).first();
    if (await row.count()) {
      await row.locator('button').first().click();
      await p.waitForTimeout(800);
    }
  },
  'return: approve, inspect, refund': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/returns?status=requested');
    await p.locator('.row-link').first().click();
    await p.waitForTimeout(900);
    for (const s of ['Approve', 'Goods received']) {
      await p.button(s).click();
      await p.waitForTimeout(1000);
    }
    const sel = p.locator('.overlay-panel .form-grid select');
    ok(await sel.count(), 'inspection form', (await p.text()).slice(-900));
    for (let i = 0; i < (await sel.count()); i++) await sel.nth(i).selectOption('damaged');
    await p.button('Finish the inspection').click();
    await p.waitForTimeout(500);
    await p.confirm(/./);
    let t = await p.text();
    ok(/Refund/.test(t), 'refund offered after inspection');
    await p.locator('.overlay-foot button', { hasText: /^Refund$/ }).click();
    await p.waitForTimeout(900);
    await p.button('Continue').click();
    await p.waitForTimeout(400);
    await p.confirmPassword(/Refund/);
    await p.waitForTimeout(600);
    t = await p.locator('.overlay-panel').last().innerText();
    ok(/RF-/.test(t), 'refund linked to the return', t.slice(0, 800));
  },
  'bank transfer is confirmed manually': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/transactions?method=bank_transfer');
    await p.locator('tr', { hasText: 'Pending' }).locator('.row-link').first().click();
    await p.waitForTimeout(900);
    const btn = p.locator('.overlay-panel button', { hasText: /Confirm|received/i }).first();
    ok(await btn.count(), 'manual confirmation offered');
    await p
      .locator('.overlay-panel input:not([type=password])')
      .first()
      .fill('Statement 1')
      .catch(() => {});
    if (await btn.isDisabled()) {
      for (const i of await p.locator('.overlay-panel input, .overlay-panel textarea').all()) if (!(await i.inputValue())) await i.fill('Bank statement checked');
    }
    await btn.click();
    await p.waitForTimeout(500);
    await p.confirmPassword(/./);
    ok(/Paid/.test(await p.locator('.overlay-panel').last().innerText()), 'transfer confirmed');
  },
  'manual refund is confirmed': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/transactions?method=bank_transfer');
    ok(/Paid/.test(await p.locator('table').innerText()), 'transfer is paid');
    await p.visit('/returns?tab=refunds');
    await p.locator('tr', { hasText: 'UI test refund' }).locator('.row-link').first().click();
    await p.waitForTimeout(900);
    await p.locator('.overlay-panel input').last().fill('OP-1001');
    await p.getByRole('button', { name: 'Money returned' }).click();
    await p.waitForTimeout(400);
    await p.locator('.dialog input[type=password]').fill(PASSWORD);
    await p.locator('.dialog .btn').last().click();
    await p.locator('.dialog').waitFor({ state: 'detached' });
    await p.waitForTimeout(800);
    ok(/Completed/.test(await p.locator('.overlay-panel').last().innerText()), 'manual refund confirmed');
  },
  'homepage: reorder, draft, publish, restore': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/homepage', 1500);
    const first = await p.locator('.builder-title strong').allInnerTexts();
    await p.locator('.builder-row').nth(3).locator('.move-up').click();
    const after = await p.locator('.builder-title strong').allInnerTexts();
    ok(after[2] === first[3], 'keyboard/button reorder', after.join());
    await p.locator('.builder-row').nth(5).locator('.drag-handle').dragTo(p.locator('.builder-row').nth(4).locator('.builder-head'));
    await p.waitForTimeout(300);
    ok((await p.locator('.builder-title strong').allInnerTexts())[4] === first[5], 'drag reorder', (await p.locator('.builder-title strong').allInnerTexts()).join());
    await p.locator('.media-toolbar select').selectOption('info');
    await p.getByRole('button', { name: 'Add section' }).click();
    const row = p.locator('.builder-row').last();
    await row.locator('input[name],input.input').first().fill('ტესტის ბლოკი');
    await row.locator('input.input').nth(1).fill('UI test block');
    await row.locator('.rte-content').first().click();
    await p.keyboard.type('ტესტის ტექსტი');
    await p.button('Save draft').click();
    await p.waitForTimeout(1200);
    ok(/differs from the version/.test(await p.text()), 'draft saved', (await p.text()).slice(0, 500));
    const st = await open();
    await st.goto(S + '/');
    await st.waitForTimeout(1500);
    ok(!/ტესტის ბლოკი/.test(await st.innerText('body')), 'draft not public');
    await p.button('Preview').click();
    await p.waitForTimeout(1200);
    ok(/UI test block/.test(await p.text()), 'in preview');
    await p.keyboard.press('Escape');
    await p.button('Publish').click();
    await p.waitForTimeout(400);
    await p.confirm(/Publish/);
    ok(/Published version 2/.test(await p.text()), 'published', (await p.text()).slice(0, 400));
    await st.goto(S + '/');
    await st.waitForTimeout(1500);
    ok(/ტესტის ბლოკი/.test(await st.innerText('body')), 'section is on the store');
    await st.close();
    await p.locator('.plain-list .link', { hasText: 'Restore as draft' }).last().click();
    await p.waitForTimeout(400);
    await p.confirm(/Restore/);
    ok(!/UI test block/.test(await p.locator('.builder').innerText()), 'version 1 restored to the draft');
    await p.button('Publish').click();
    await p.waitForTimeout(400);
    await p.confirm(/Publish/);
  },
  'pages: draft, publish, unpublish, archive': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/pages');
    await p.getByRole('button', { name: 'Add' }).click();
    await p.waitForTimeout(700);
    const slug = 'ui-' + Date.now().toString(36);
    await p.locator('input.input').first().fill('ტესტის გვერდი');
    await p.locator('input.input').nth(1).fill('UI test page');
    await p.locator('.rte-content').first().click();
    await p.keyboard.type('შინაარსი');
    await p.locator('.rte-toolbar').first().getByRole('button', { name: 'Table' }).click();
    await p.locator('.rte-toolbar').first().getByRole('button', { name: 'From library' }).click();
    await p.waitForTimeout(900);
    await p.locator('.media-picker .media-tile').first().click();
    await p.waitForTimeout(500);
    ok((await p.locator('.rte-content img').count()) && (await p.locator('.rte-content table').count()), 'table and library image inserted');
    await p.locator('input[pattern]').fill(slug);
    await p.button('Save draft').click();
    await p.waitForTimeout(1200);
    ok(/Draft/.test(await p.text()), 'draft created', (await p.text()).slice(200, 700));
    const st = await open();
    await st.goto(S + '/');
    st.expect = [404];
    await st.goto(S + '/' + slug);
    await st.waitForTimeout(900);
    ok(/404/.test(await st.innerText('body')), 'draft is not public');
    st.expect = [];
    await p.button('Publish').click();
    await p.waitForTimeout(400);
    await p.confirm(/Publish/);
    ok(/version 1/i.test(await p.text()), 'published');
    await st.goto(S + '/' + slug);
    await st.waitForTimeout(1200);
    ok(/შინაარსი/.test(await st.innerText('body')), 'page public');
    const im = await st.evaluate(() => {
      const i = document.querySelector('.rich-text img, main img');
      return i && i.naturalWidth;
    });
    ok(im > 0, 'image loads in the page', im);
    await noOverflow(st, 'custom page');
    await p.button('Unpublish').click();
    await p.waitForTimeout(400);
    await p.confirm(/Unpublish/);
    st.expect = [404];
    await st.goto(S + '/' + slug);
    await st.waitForTimeout(900);
    ok(/404/.test(await st.innerText('body')), 'unpublished page is gone');
    st.expect = [];
    await st.close();
    await p.button('Archive').click();
    await p.waitForTimeout(400);
    await p.confirm(/Archive/);
    ok(/Archived/.test(await p.text()), 'archived');
  },
  'media library: upload, fake file, delete': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/media');
    const f = await picture('library.png');
    const n = await p.locator('.media-tile').count();
    await p.setInputFiles('.admin-head input[type=file]', f);
    await p.waitForTimeout(1500);
    ok((await p.locator('.media-tile').count()) === n + 1, 'uploaded');
    p.expect = [400, 415];
    await p.setInputFiles('.admin-head input[type=file]', fakePicture());
    await p.waitForTimeout(1000);
    ok((await p.locator('.media-tile').count()) === n + 1, 'fake image refused');
    p.expect = [];
    await p.locator('.media-tile').first().click();
    await p.waitForTimeout(800);
    await p.locator('.overlay-panel input.input').first().fill('აღწერა');
    await p.locator('.overlay-panel input.input').nth(1).fill('UI description');
    await p.button('Save').click();
    await p.waitForTimeout(900);
    await p.button('Archive').click();
    await p.waitForTimeout(800);
    ok(/Archived/.test(await p.locator('.overlay-panel').innerText()), 'archived');
    await p.button('Delete').click();
    await p.waitForTimeout(400);
    await p.confirm(/Delete/);
    ok((await p.locator('.media-tile').count()) === n, 'deleted after confirmation');
    await p.locator('.media-tile').nth(1).click();
    await p.waitForTimeout(800);
    ok(await p.button('Delete').isDisabled(), 'image in use cannot be deleted');
  },
  'notification template: placeholders, preview, default': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/notification-templates');
    await p
      .locator('tr', { hasText: 'Order confirmation' })
      .getByRole('button', { name: /In-app/ })
      .click();
    await p.waitForTimeout(900);
    const t = p.locator('.overlay-panel textarea').nth(1),
      old = await t.inputValue();
    await t.fill('Bad {{password}}');
    p.expect = [400];
    await p.button('Save').click();
    await p.waitForTimeout(800);
    ok(await p.locator('.overlay-panel .alert').count(), 'unknown placeholder refused');
    p.expect = [];
    await t.fill('UI test ');
    await t.focus();
    await p.keyboard.press('End');
    await p.locator('.template-variables button', { hasText: 'orderNumber' }).click();
    ok(/UI test \{\{orderNumber/.test(await t.inputValue()), 'placeholder inserted', await t.inputValue());
    await p.button('Preview in English').click();
    await p.waitForTimeout(700);
    ok(/UI test AR-/.test(await p.locator('.overlay-panel').innerText()), 'preview');
    await p.button('Save').click();
    await p.waitForTimeout(900);
    ok(/Changes/.test(await p.locator('.overlay-panel').innerText()), 'saved with history');
    await p.button('Default text').click();
    await p.waitForTimeout(400);
    await p.confirm(/Restore/);
    ok((await t.inputValue()) === old, 'default restored', await t.inputValue());
  },
  'settings: conflict, validation, history': async () => {
    const p = await staff('admin@arigato.test'),
      q = await staff('admin@arigato.test');
    await p.visit('/settings?tab=commerce');
    await q.visit('/settings?tab=commerce');
    const set = async (x, v) => {
      await x.locator('input[type=number]').nth(1).fill(v);
      await x.button('Save').click();
      await x.waitForTimeout(1100);
    };
    await set(p, '50');
    ok(/Settings saved/.test(await p.text()), 'saved');
    q.expect = [409];
    await set(q, '60');
    ok(/Load the latest/.test(await q.text()), 'conflict explained');
    q.expect = [];
    await q.button('Load the latest settings').click();
    await q.waitForTimeout(900);
    ok((await q.locator('input[type=number]').nth(1).inputValue()) === '60', 'own draft kept');
    await q.button('Save').click();
    await q.waitForTimeout(1000);
    ok(/Settings saved/.test(await q.text()), 'saved after reload');
    await set(q, '99');
    p.expect = [400];
    await p.visit('/settings?tab=general');
    await p.locator('input[type=email]').fill('a@b');
    await p.button('Save').click();
    await p.waitForTimeout(800);
    ok(
      /ელ. ფოსტა|email/i.test(
        await p
          .locator('.alert')
          .first()
          .innerText()
          .catch(() => ''),
      ),
      'bad email refused',
    );
    p.expect = [];
    await p.visit('/settings?tab=history');
    ok(/Maximum quantity/.test(await p.text()), 'history readable', (await p.text()).slice(300, 900));
  },
  'features and maintenance mode change the store': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/settings?tab=features');
    const sw = (n) => p.locator('.switch', { hasText: n });
    await sw('Wishlist').click();
    await sw('Reviews').click();
    await sw('Product comparison').click();
    await p.button('Save').click();
    await p.waitForTimeout(400);
    await p.confirm(/Save/);
    const st = await open();
    await st.goto(S + '/');
    await st.waitForTimeout(1500);
    ok(!(await st.locator('a[href*=wishlist]').count()), 'wishlist hidden');
    await st.goto(S + '/product/demo-lamp');
    await st.waitForTimeout(1200);
    let t = await st.innerText('body');
    ok(!/შეფასებები|შედარება/.test(t), 'reviews and comparison hidden', (t.match(/.*(შეფასებ|შედარებ).*/g) || []).join('|'));
    for (const n of ['Wishlist', 'Reviews', 'Product comparison']) await sw(n).click();
    await p.button('Save').click();
    await p.waitForTimeout(400);
    await p.confirm(/Save/);
    await p.visit('/settings?tab=maintenance');
    await sw('Maintenance mode').click();
    await p.locator('textarea').first().fill('სატესტო შეჩერება');
    await p.locator('textarea').nth(1).fill('Test break');
    await p.button('Save').click();
    await p.waitForTimeout(400);
    await p.confirm(/Save/);
    st.expect = [503];
    await st.goto(S + '/');
    await st.waitForTimeout(1500);
    ok(/სატესტო შეჩერება/.test(await st.innerText('body')), 'maintenance page', (await st.innerText('body')).slice(0, 300));
    await p.visit('/orders');
    ok(await p.locator('.row-link').count(), 'panel still works');
    await p.visit('/settings?tab=maintenance');
    await sw('Maintenance mode').click();
    await p.button('Save').click();
    await p.waitForTimeout(400);
    await p.confirm(/Save/);
    st.expect = [];
    await st.goto(S + '/');
    await st.waitForTimeout(1500);
    ok(!/სატესტო შეჩერება/.test(await st.innerText('body')), 'store reopened');
  },
  'promo code with free delivery': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/promo-codes');
    await p.getByRole('button', { name: 'Add' }).first().click();
    await p.waitForTimeout(400);
    await p.getByLabel('Code*').fill(`SHIPFREE${Date.now() % 1000}`);
    await p.locator('select:has(option[value=free_delivery])').selectOption('free_delivery');
    ok(!(await p.getByLabel('Value (% or ₾)*').count()), 'the value field is hidden');
    const created = p.waitForResponse((r) => /promo-code-create/.test(r.url()));
    await p.button('Save').click();
    ok((await created).status() < 300, 'created');
    await p.waitForTimeout(800);
    ok(/Free delivery/.test(await p.locator('table').innerText()), 'listed');
  },
  'store identity: name, logo and default language': async () => {
    const p = await staff('admin@arigato.test');
    const api = (route, method = 'GET', body) =>
      p.evaluate(
        async ([url, method, body, token]) => {
          const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
          return { status: r.status, data: await r.json() };
        },
        [API + route, method, body, p.token],
      );
    const save = async (values) =>
      (await api('/store-settings-section-update/general', 'PUT', { values, revision: (await api('/store-settings-full')).data.revision })).status;
    const { general } = (await api('/store-settings-full')).data;
    const logo = (await api('/media-list?limit=5')).data.items[0].url;
    ok((await save({ ...general, name: 'სატესტო მაღაზია', nameEn: 'Demo Shop', logo, favicon: logo, defaultLanguage: 'en' })) === 200, 'saved');
    const visitor = await open();
    await visitor.goto(S + '/');
    await visitor.waitForTimeout(1500);
    const text = await visitor.innerText('body');
    ok(/Popular|Categories/.test(text) && !/კალათა/.test(text), 'a new visitor sees English', text);
    ok(await visitor.locator('header img').count(), 'logo from the settings');
    ok(/Demo Shop/.test(await visitor.title()), 'title', await visitor.title());
    ok((await save(general)) === 200, 'restored');
  },
  'exchange: request, inspection, replacement order': async () => {
    const c = await customer('customer@arigato.test');
    const r = await c.evaluate(
      async ([a, t]) => {
        const h = { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' };
        const j = async (u, o) => (await fetch(a + u, { credentials: 'include', headers: h, ...o })).json();
        const l = await j('/order-my-list?page=1&status=completed&limit=20');
        for (const o of l.orders) {
          const x = await j('/return-options/' + o._id);
          const line = (x.items || []).find((i) => i.available > 0);
          if (line)
            return j('/return-create/' + o._id, {
              method: 'POST',
              body: JSON.stringify({
                type: 'exchange',
                reasonId: x.reasons[0]._id || x.reasons[0].id,
                comment: 'UI exchange',
                items: [{ line: line.line, quantity: 1 }],
              }),
            });
        }
        return { none: l.orders.length };
      },
      [API, c.token],
    );
    await c.close();
    ok(r._id || r.id, 'exchange request created', JSON.stringify(r));
    const p = await staff('admin@arigato.test');
    await p.visit('/returns?open=' + (r._id || r.id), 1300);
    for (const s of ['Approve', 'Goods received']) {
      await p.button(s).click();
      await p.waitForTimeout(1000);
    }
    await p.locator('.overlay-panel .form-grid select').first().selectOption('damaged');
    await p.button('Finish the inspection').click();
    await p.waitForTimeout(400);
    await p.confirm(/Finish/);
    await p.button('Create the exchange').click();
    await p.waitForTimeout(600);
    const o = p.locator('.overlay-panel').last();
    await o.locator('input[type=search]').fill('demo');
    await p.waitForTimeout(1000);
    if (!(await o.locator('.picker-options button').count())) {
      await o.locator('input[type=search]').fill('ყურსასმენი');
      await p.waitForTimeout(1000);
    }
    await o.locator('.picker-options button').first().click();
    await p.waitForTimeout(900);
    const v = o.locator('.exchange-item select');
    if (await v.count()) {
      await v.selectOption({ index: 1 });
      await p.waitForTimeout(900);
    }
    await p.button('Continue').click();
    await p.waitForTimeout(400);
    await p.confirmPassword(/./);
    await p.waitForTimeout(700);
    const x = await p.locator('.overlay-panel').last().innerText();
    ok(/AR-\d+-\w+[^]*AR-/.test(x), 'replacement order linked', x.slice(0, 900));
  },
});
