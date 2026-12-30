/* Existing roles must not receive the sections and permissions of the new modules automatically. */
const { run, ok, staff } = require('./lib.cjs');

const NEW_MODULES = ['Transactions', 'Payment methods', 'Homepage', 'Returns and refunds', 'Media library'];
const check =
  (email, own, closed = NEW_MODULES) =>
  async () => {
    const p = await staff(email);
    await p.visit('/');
    const closedGroups = p.locator('.nav-group-toggle[aria-expanded=false]');
    while (await closedGroups.count()) await closedGroups.first().click();
    const nav = (await p.locator('.sidebar').innerText()).split('\n').map((l) => l.trim());
    ok(
      own.every((x) => nav.includes(x)),
      'sees own sections',
      nav,
    );
    ok(
      closed.every((x) => !nav.includes(x)),
      'does not see other sections',
      nav,
    );
    await p.visit('/transactions');
    ok(!(await p.locator('table').count()) && /Access denied/.test(await p.text()), 'a direct address is closed');
  };

run({
  'warehouse role': check('stock@arigato.test', ['Inventory'], [...NEW_MODULES, 'Orders', 'System settings']),
  'content role': check('content@arigato.test', ['Products']),
  'manager role': check('manager@arigato.test', ['Orders']),
});
