/* Analytics, CRM and marketing from both sides. Runs after the page checks, because it changes data. */
const { S, URLS, ok, run, customer, staff } = require('./lib.cjs');

const body = (p) => p.innerText('body');
const text = (p) => p.locator('#content').innerText();
const settle = (p, ms = 900) => p.waitForTimeout(ms);

run({
  'consent: nothing is chosen in advance, every choice is saved, the email link needs a click': async () => {
    const p = await customer('customer@arigato.test', { lang: 'en' });
    const card = p.locator('.card', { hasText: 'News and offers' }).last();
    const boxes = card.locator('input[type=checkbox]');
    await p.goto(`${S}/profile?tab=preferences`);
    await boxes.first().waitFor({ state: 'attached' });
    ok((await boxes.count()) === 6 && !(await card.locator('input:checked').count()), 'six empty choices');
    await card.locator('label', { hasText: 'Promotions, offers' }).click();
    await settle(p);
    ok(/at least one topic and at least one channel/.test(await card.innerText()), 'explains that a channel is missing', await card.innerText());
    await card.locator('label', { hasText: 'in my account' }).click();
    await settle(p);
    await p.reload();
    await boxes.first().waitFor({ state: 'attached' });
    await settle(p);
    ok((await card.locator('input:checked').count()) === 2, 'two choices are kept');
    p.expect = [400];
    await p.goto(`${S}/unsubscribe?token=forged`);
    await p.getByRole('button', { name: 'Unsubscribe' }).click();
    await settle(p);
    ok(/link is invalid|invalid/i.test(await body(p)), 'a forged link does nothing', (await body(p)).slice(0, 500));
  },

  'product alert: no channel is chosen in advance; it is listed in the profile and can be cancelled': async () => {
    const p = await customer('customer@arigato.test', { lang: 'en' });
    await p.goto(`${S}/product/demo-smartwatch`);
    await p.getByRole('button', { name: 'Notify me when it is back' }).click();
    const form = p.locator('.alert-form');
    await settle(p);
    ok(!(await form.locator('input:checked').count()), 'nothing is ticked');
    if (await form.locator('input[type=checkbox]').count()) await form.locator('label', { hasText: 'Email' }).click();
    await form.getByRole('button', { name: 'Turn on the alert' }).click();
    await p.locator('.alert-open[role=status]').waitFor();
    await p.goto(`${S}/profile?tab=preferences`);
    const row = p.locator('.alert-list li', { hasText: 'Smartwatch' });
    await row.waitFor();
    await row.getByRole('button').click();
    await row.waitFor({ state: 'detached' });
  },

  'a personal offer works for its customer only': async () => {
    const p = await customer('customer@arigato.test', { lang: 'en' });
    await p.goto(`${S}/product/demo-lamp`);
    for (let i = 0; i < 2; i++) {
      await p.getByRole('button', { name: /add to cart/i }).first().click();
      await settle(p);
    }
    await p.goto(`${S}/profile?tab=offers`);
    const card = p.locator('.offer-grid li', { hasText: 'Sample gift' });
    await card.getByRole('button', { name: 'Use this offer' }).click();
    await p.goto(`${S}/cart`);
    await settle(p, 1500);
    const cart = await body(p);
    ok(/Sample gift/.test(cart) && /[−-]20/.test(cart), 'the discount has its own line', cart.slice(0, 1200));
    const other = await customer('giorgi@arigato.test', { lang: 'en' });
    await other.goto(`${S}/profile?tab=offers`);
    await settle(other);
    ok(/no personal offers yet/.test(await body(other)), 'another customer does not see it', (await body(other)).slice(0, 600));
  },

  'analytics: comparison, table view, sorting, period in the address, export': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/analytics?tab=sales');
    ok(/Gross sales/.test(await text(p)) && /Compared with/.test(await text(p)) && (await p.locator('.kpi').count()) >= 6, 'KPI cards with a comparison');
    await p.getByRole('button', { name: 'Table' }).first().click();
    ok(await p.locator('#content table').count(), 'a chart is available as a table');
    await p.locator('.range-picker select').first().selectOption('year');
    await settle(p, 1500);
    ok(p.url().includes('range=year'), 'period is in the address', p.url());
    const [file] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'CSV' }).click()]);
    ok(/\.csv$/.test(file.suggestedFilename()), 'CSV', file.suggestedFilename());
    await p.visit('/analytics?tab=products');
    const first = () => p.locator('#content tbody tr').first().innerText();
    const before = await first();
    await p.locator('th button', { hasText: 'Quantity' }).or(p.locator('th button').nth(1)).first().click();
    await settle(p);
    ok(before && (await first()), 'sorting keeps the table');
  },

  'customer card: profile, tag, internal note without a password; the customer does not see them': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/customers');
    await p.locator('input[type=search], input[placeholder]').first().fill('sample2@arigato.test');
    await settle(p, 1500);
    await p.locator('tbody tr', { hasText: 'sample2@arigato.test' }).first().click();
    const card = p.locator('.overlay-panel').last();
    await card.getByText('Internal notes').waitFor();
    const profile = await card.innerText();
    ok(/VIP/.test(profile) && /Purchases/.test(profile) && /Marketing consent/.test(profile), 'one profile', profile.slice(0, 900));
    await card.locator('textarea[placeholder="New note"]').fill('Browser test note');
    await card.locator('form', { has: p.locator('textarea[placeholder="New note"]') }).locator('button[type=submit]').click();
    await card.getByText('Browser test note').waitFor();
    ok(!(await p.locator('.dialog input[type=password]').count()), 'no password for routine work');
    const c = await customer('sample2@arigato.test', { lang: 'en' });
    await c.goto(`${S}/profile`);
    await settle(c);
    ok(!/Browser test note|VIP/.test(await body(c)), 'hidden from the customer');
  },

  'segment: preview before saving': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/crm');
    await p.getByRole('button', { name: 'Add segment' }).click();
    await p.locator('form input.input').first().fill('Browser segment');
    if (!(await p.getByRole('button', { name: 'Remove condition' }).count())) await p.getByRole('button', { name: 'Add condition' }).click();
    await p.getByRole('button', { name: 'Preview' }).click();
    await settle(p, 1500);
    ok(/\d+ matching customer/i.test(await p.locator('form .alert').last().innerText()), 'the number of customers is shown', await p.locator('form').innerText());
    await p.locator('form').getByRole('button', { name: 'Save' }).click();
    await p.locator('tbody tr', { hasText: 'Browser segment' }).waitFor();
  },

  'campaign: draft, recipient count, confirmation, result; the message reaches only those who agreed': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/marketing?tab=campaigns');
    await p.getByRole('button', { name: 'New campaign' }).click();
    const form = p.locator('form.card');
    await form.locator('input.input').first().fill('Browser campaign');
    await form.getByLabel(/Subject \(KA\)/).fill('ბრაუზერის სიახლე');
    await form.locator('textarea').first().fill('ტესტის ტექსტი');
    await form.getByRole('button', { name: 'Save draft' }).click();
    const card = p.locator('.overlay-panel').last();
    await card.getByText('Who will receive it').waitFor();
    ok(/\d+ recipient/.test(await card.innerText()) && /without consent/.test(await card.innerText()), 'recipients are counted first', await card.innerText());
    await card.getByRole('button', { name: 'Send now', exact: true }).click();
    const dialog = p.locator('.dialog').last();
    ok(/cannot be recalled/.test(await dialog.innerText()) && !(await dialog.locator('input[type=password]').count()), 'clear confirmation', await dialog.innerText());
    await p.confirm('Send');
    await fetch(`${URLS.mail}/jobs`, { method: 'POST', headers: { Origin: URLS.mail }, redirect: 'manual' });
    await fetch(`${URLS.mail}/jobs`, { method: 'POST', headers: { Origin: URLS.mail }, redirect: 'manual' });
    await p.visit('/marketing?tab=campaigns');
    ok(/Completed/.test(await p.locator('tbody tr', { hasText: 'Browser campaign' }).innerText()), 'completed', await p.locator('tbody tr', { hasText: 'Browser campaign' }).innerText());
    const c = await customer('sample1@arigato.test');
    await c.goto(`${S}/profile?tab=notifications`);
    await settle(c);
    ok(/ბრაუზერის სიახლე/.test(await body(c)), 'received');
    const g = await customer('sample4@arigato.test');
    await g.goto(`${S}/profile?tab=notifications`);
    await settle(g);
    ok(!/ბრაუზერის სიახლე/.test(await body(g)), 'not sent without consent');
  },

  'new roles see only their own sections': async () => {
    const nav = async (p) => {
      await p.visit('/');
      const closed = p.locator('.nav-group-toggle[aria-expanded=false]');
      while (await closed.count()) await closed.first().click();
      return (await p.locator('.sidebar').innerText()).split('\n').map((l) => l.trim());
    };
    const analyst = await staff('analyst@arigato.test');
    const a = await nav(analyst);
    ok(a.includes('Analytics') && !a.includes('Marketing') && !a.includes('Customers and tags') && !a.includes('System health'), 'analyst', a);
    await analyst.visit('/analytics?tab=customers');
    ok(!/@arigato\.test/.test(await text(analyst)), 'no personal data without the customer permission');
    await analyst.visit('/marketing');
    ok(/Access denied/.test(await analyst.text()), 'a direct address is closed');
    const marketer = await staff('marketing@arigato.test');
    const m = await nav(marketer);
    ok(m.includes('Marketing') && !m.includes('Analytics'), 'marketing', m);
    await marketer.visit('/marketing?tab=campaigns');
    await marketer.locator('tbody tr', { hasText: 'მონახაზი' }).first().click();
    await marketer.locator('.overlay-panel').getByText('Who will receive it').waitFor();
    ok(!(await marketer.locator('.overlay-panel').getByRole('button', { name: 'Send now', exact: true }).count()), 'prepares a campaign, cannot send it');
    const manager = await nav(await staff('manager@arigato.test'));
    ok(['Analytics', 'Marketing', 'Segments and tags', 'System health'].every((x) => !manager.includes(x)), 'nothing was added to the manager', manager);
  },
});
