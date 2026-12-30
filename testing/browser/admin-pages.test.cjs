/* Every panel page opens without errors and fits the screen. Read only. */
const { ok, run, staff, noOverflow } = require('./lib.cjs');
const { ADMIN_PAGES } = require('./pages.cjs');

const sweep = (options) => async () => {
  const p = await staff('admin2@arigato.test', options);
  for (const route of ADMIN_PAGES) {
    await p.visit(route, 500);
    const text = await p.innerText('#content');
    ok(text.length > 40 && !/Something went wrong|დაფიქსირდა შეცდომა|Page not found|გვერდი ვერ მოიძებნა/.test(text), `${route} opens`, text);
    await noOverflow(p, route);
  }
};

run({
  'desktop, Georgian': sweep({ lang: 'ka' }),
  'desktop, English': sweep({}),
  'tablet, 768 px': sweep({ viewport: { width: 768, height: 1024 } }),
  'wide, 1920 px': sweep({ viewport: { width: 1920, height: 1080 } }),
  'phone, 320 px': sweep({ lang: 'ka', viewport: { width: 320, height: 700 }, isMobile: true, hasTouch: true }),
});
