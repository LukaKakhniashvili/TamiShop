/* The inventory table: rows that open the adjustment, columns that stay in place, permissions. Nothing is saved here. */
const { A, API, ok, run, staff, noOverflow } = require('./lib.cjs');

const row = (p, sku) => p.locator('.stock-table tbody tr', { has: p.locator('.copy-sku', { hasText: sku }) });
const dialog = (p) => p.getByRole('dialog');
const close = async (p) => {
  await p.keyboard.press('Escape');
  await dialog(p).waitFor({ state: 'detached' });
};
const skus = (p) => p.locator('.stock-table .copy-sku code').allInnerTexts();
/** The place of the columns inside the visible part of the table */
const layout = (p, left) =>
  p.locator('.table-wrap').evaluate((wrap, x) => {
    wrap.querySelector('tbody tr').scrollIntoView({ block: 'center' });
    wrap.scrollLeft = x;
    const box = wrap.getBoundingClientRect();
    const cells = wrap.querySelector('tbody tr').cells;
    const [first, last] = [cells[0], cells[cells.length - 1]].map((c) => c.getBoundingClientRect());
    return {
      scrollable: wrap.scrollWidth - wrap.clientWidth,
      nameStays: Math.abs(first.left - box.left) <= 2,
      actionsStay: Math.abs(last.right - box.right) <= 2,
      apart: last.left - first.right,
      onTop: Boolean(document.elementFromPoint(last.left + 20, last.top + last.height / 2)?.closest('td:last-child')),
      background: getComputedStyle(cells[cells.length - 1]).backgroundColor,
    };
  }, left);
const opaque = (color) => /^rgb\(/.test(color);

run({
  'a click anywhere on a row opens the adjustment of exactly that product or variant': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/inventory');
    const all = await skus(p);
    ok(all.length > 10 && new Set(all).size === all.length, 'every row has its own SKU', all);
    const variants = all.filter((s) => all.filter((x) => x.startsWith(s.replace(/-\d+$/, '-'))).length > 1).slice(0, 3);
    const plain = all.filter((s) => /^[A-Z]+-\d+$/.test(s)).slice(0, 2);
    ok(variants.length === 3 && plain.length === 2, 'variants and simple products are listed', all);
    for (const sku of [...variants, ...plain]) {
      const r = row(p, sku);
      const [name, label] = [await r.locator('.row-link').innerText(), await r.locator('.stock-name .sub').allInnerTexts()];
      await r.locator('td').nth(4).click(); // a plain number, not a button
      const text = await dialog(p).innerText();
      ok(text.includes(sku) && [name, ...label].every((x) => text.includes(x)), `the dialog belongs to ${sku}`, text.slice(0, 200));
      ok((await dialog(p).count()) === 1, 'one dialog');
      await close(p);
    }
  },

  'controls inside a row do only their own action; selected text opens nothing': async () => {
    const p = await staff('admin@arigato.test');
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: A });
    await p.visit('/inventory');
    const [sku] = await skus(p);
    const r = row(p, sku);
    await r.locator('.copy-sku').click();
    await p.waitForTimeout(400);
    ok(!(await dialog(p).count()), 'copying the SKU opens no dialog');
    ok((await p.evaluate(() => navigator.clipboard.readText())) === sku, 'the SKU is copied');
    await r.locator('td').nth(2).evaluate((td) => window.getSelection().selectAllChildren(td));
    await r.locator('td').nth(2).dispatchEvent('click');
    ok(!(await dialog(p).count()), 'selecting text opens no dialog');
    await p.evaluate(() => window.getSelection().removeAllRanges());
    await r.getByRole('button', { name: /Change threshold$/ }).click();
    ok(/threshold/i.test(await dialog(p).innerText()) && (await dialog(p).count()) === 1, 'the threshold button opens only the threshold');
    await close(p);
    await r.getByRole('button', { name: /Adjust stock$/ }).click();
    ok((await dialog(p).count()) === 1 && (await dialog(p).innerText()).includes(sku), 'the adjustment button opens one dialog');
    await close(p);
    await r.getByRole('button', { name: /History$/ }).click();
    await p.waitForURL(/tab=history/);
    await p.waitForTimeout(600);
    ok(/product=/.test(p.url()) && !(await dialog(p).count()), 'the history button opens only the history', p.url());
  },

  'keyboard: the row is reached with Tab and opened with Enter or Space, focus returns': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/inventory');
    const link = p.locator('.stock-table .row-link').first();
    const next = p.locator('.stock-table tbody tr').first().locator('.copy-sku');
    for (const key of ['Enter', 'Space']) {
      await next.focus();
      await p.keyboard.press('Shift+Tab');
      ok(await link.evaluate((e) => e === document.activeElement), 'Tab reaches the product name');
      await p.waitForTimeout(300); // the colour changes gradually
      ok((await link.evaluate((e) => getComputedStyle(e.closest('tr')).backgroundColor)) !== (await p.locator('.stock-table tbody tr').nth(3).evaluate((e) => getComputedStyle(e).backgroundColor)), 'the focused row is highlighted');
      await p.keyboard.press(key);
      await dialog(p).waitFor();
      await close(p);
      ok(await link.evaluate((e) => e === document.activeElement), `focus returns after ${key}`);
    }
  },

  'actions are visible at once and stay in place; nothing overlaps, both themes and languages': async () => {
    for (const lang of ['ka', 'en']) {
      const p = await staff('admin@arigato.test', { lang });
      await p.visit('/inventory');
      for (const dark of [false, true]) {
        await p.evaluate((d) => document.documentElement.classList.toggle('dark', d), dark);
        for (const [width, height] of [[1280, 720], [1366, 768], [1920, 1080], [768, 1024], [390, 844]]) {
          await p.setViewportSize({ width, height });
          await p.waitForTimeout(250);
          const name = `${width} ${lang} ${dark ? 'dark' : 'light'}`;
          const start = await layout(p, 0);
          const end = await layout(p, start.scrollable);
          const middle = await layout(p, Math.round(start.scrollable / 2));
          for (const at of [start, middle, end]) ok(at.actionsStay && at.onTop && opaque(at.background), `${name}: actions stay visible`, JSON.stringify(at));
          if (width > 720) for (const at of [middle, end]) ok(at.nameStays && at.apart > 150, `${name}: the product stays and the columns are apart`, JSON.stringify(at));
          else ok(start.nameStays && start.apart >= 0 && (await p.locator('.stock-table .row-link').first().isVisible()), `${name}: product and actions together`, JSON.stringify(start));
          await noOverflow(p, name);
        }
      }
      const label = await p.locator('.stock-table .row-actions button').first().evaluate((b) => [b.title, b.getAttribute('aria-label')]);
      ok(label.every((x) => /[ა-ჰ]/.test(x) === (lang === 'ka')) || lang === 'en', 'tooltip and label follow the language', label);
      ok(label[1].endsWith(label[0]) && label[1].length > label[0].length, 'the label also names the product', label);
    }
  },

  'without the right to change stock a row opens nothing': async () => {
    const viewer = await staff('viewer@arigato.test');
    await viewer.visit('/inventory');
    ok((await skus(viewer)).length > 10, 'the list is visible');
    ok(!(await viewer.locator('.stock-table .clickable, .stock-table .row-link, .stock-table .row-actions button').count()), 'no way to open the dialog');
    await viewer.locator('.stock-table tbody tr').first().locator('td').nth(4).click();
    await viewer.waitForTimeout(300);
    ok(!(await dialog(viewer).count()), 'a click opens nothing');
    // the server refuses as well
    viewer.expect.push(403);
    const status = await viewer.evaluate(async (api) => (await fetch(`${api}/inventory-adjust/000000000000000000000000`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('arigato_admin_token')}` }, body: '{}' })).status, API);
    ok(status === 403, 'the server refuses the change', status);

    // the warehouse may correct quantities but may not start tracking
    const stock = await staff('stock@arigato.test');
    await stock.visit('/inventory');
    await stock.locator('.filters select').filter({ hasText: 'Not Tracked' }).selectOption('not_tracked');
    await stock.waitForTimeout(1200);
    ok((await skus(stock)).length > 0 && !(await stock.locator('.stock-table .clickable').count()), 'untracked items are not clickable');
    await stock.locator('.filters select').filter({ hasText: 'Not Tracked' }).selectOption('low_stock');
    await stock.waitForTimeout(1200);
    await stock.locator('.stock-table .clickable').first().locator('td').nth(4).click();
    await dialog(stock).waitFor();
    await close(stock);
  },

  'search, status, sorting, pages and export still work': async () => {
    const p = await staff('admin@arigato.test');
    await p.visit('/inventory');
    const before = await skus(p);
    await p.locator('.filters select').filter({ hasText: 'Available: low to high' }).selectOption('available_desc');
    await p.waitForTimeout(1200);
    const numbers = (await p.locator('.stock-table tbody td.strong').allInnerTexts()).filter((x) => x !== '-').map(Number);
    ok(numbers.length > 3 && numbers.every((n, i) => !i || n <= numbers[i - 1]), 'sorted by available', numbers);
    await p.locator('.filters input[type=search]').fill(before[0]);
    await p.waitForTimeout(1200);
    ok((await skus(p)).join() === before[0], 'search by SKU', await skus(p));
    await p.getByRole('button', { name: 'Clear' }).click();
    await p.waitForTimeout(1200);
    ok((await skus(p)).length === before.length, 'the filters are cleared');
    const second = p.locator('.pagination button', { hasText: /^2$/ });
    if (await second.count()) {
      await second.click();
      await p.waitForTimeout(1200);
      ok((await skus(p)).every((s) => !before.includes(s)), 'the second page has other rows');
    }
    const [file] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /Export/ }).click()]);
    ok(/\.csv$/.test(file.suggestedFilename()), 'CSV export', file.suggestedFilename());
  },

  'other tables: action buttons are visible on a phone and in place at the end of the row': async () => {
    const p = await staff('admin@arigato.test', { viewport: { width: 390, height: 844 } });
    for (const route of ['/products', '/categories', '/roles', '/brands', '/promo-codes', '/marketing?tab=offers']) {
      await p.visit(route, 400);
      const at = await layout(p, 0);
      ok(at.actionsStay && at.onTop && opaque(at.background), `${route}: actions are visible`, JSON.stringify(at));
      await noOverflow(p, route);
    }
  },
});
