/* Every store page opens without errors and fits the screen. Read only. */
const { S, ok, run, customer, noOverflow } = require('./lib.cjs');

const ACCOUNT = ['', '?tab=orders', '?tab=returns', '?tab=notifications', '?tab=addresses', '?tab=info', '?tab=preferences', '?tab=security', '?tab=wishlist', '?tab=offers'].map(
  (t) => `/profile${t}`,
);
const PAGES = [
  '/',
  '/product/demo-lamp',
  '/cart',
  '/size-guide',
  '/faq',
  '/delivery',
  '/payment-methods',
  '/contact',
  '/terms',
  '/offers',
  '/brands',
  '/product/demo-smartwatch',
  '/unsubscribe?token=x',
  '/no-such-page',
  ...ACCOUNT,
];
const sweep = (options) => async () => {
  const p = await customer('customer@arigato.test', options);
  for (const route of PAGES) {
    p.expect = route === '/no-such-page' ? [404] : [];
    await p.goto(S + route);
    await p.waitForTimeout(700);
    await noOverflow(p, route);
    if (route === '/no-such-page') ok((await p.innerText('body')).includes('404'), '404 page');
  }
};

run({
  'desktop, Georgian': sweep({}),
  'desktop, English': sweep({ lang: 'en' }),
  'tablet, 768 px': sweep({ viewport: { width: 768, height: 1024 } }),
  'wide, 1920 px': sweep({ viewport: { width: 1920, height: 1080 } }),
  'phone, 320 px': sweep({ lang: 'en', viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }),
});
