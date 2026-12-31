import { useSearchParams } from 'react-router-dom';
import api from '../api/axios';
import AccessDenied from '../components/AccessDenied';
import LoadError from '../components/LoadError';
import { BarList, ChartCard, Donut, Kpi, TimeChart, money, number, percent } from '../components/charts';
import { DataTable, ExportButton, Filters, PageHead } from '../components/list';
import { RangePicker, useRange, withLabels } from '../components/RangePicker';
import { Alert, Loader, Tabs } from '../components/ui';
import { orderStatuses, paymentMethodLabels, paymentStatusLabels, refundStatusLabels, returnStatusLabels, statusLabels, transactionStatusLabels } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useBrandOptions, useCategoryOptions } from '../hooks/useCatalogOptions';
import { useList } from '../hooks/useList';
import { useRequest } from '../hooks/useRequest';
import { categoryOptions } from '../utils/categoryNavigation';
import { shortDate } from '../utils/date';
import { bilingual, localized, tr, useTr } from '../utils/i18n';

const LIMITATIONS = {
  PAID_WITHOUT_TRANSACTION: (n) => tr(`${n} გადახდილ შეკვეთას ტრანზაქცია არ აქვს (ძველი ჩანაწერი): გაყიდვებში ითვლება, მიღებულ თანხაში - არა.`, `${n} paid order(s) have no transaction (older records): they count in sales but not in received payments.`),
  COMPLETED_UNPAID: (n) => tr(`${n} დასრულებული შეკვეთის გადახდა დადასტურებული არ არის: გაყიდვებში არ ითვლება.`, `${n} completed order(s) have no confirmed payment: they are not counted as sales.`),
  ITEMS_WITHOUT_CATEGORY: (n) => tr(`${n} შეკვეთაში კატეგორია და ბრენდი შენახული არ არის: გამოყენებულია პროდუქტის დღევანდელი კატეგორია.`, `${n} order(s) did not store category and brand: the product's current category is used.`),
  SANDBOX_PAYMENTS: (n) => tr(`${n} გადახდა სატესტო რეჟიმშია შესრულებული.`, `${n} payment(s) were made in test mode.`),
};
const Limitations = ({ items }) => (items?.length ? <Alert type="info"><span>{items.map((i) => <span key={i.code} className="block">{LIMITATIONS[i.code]?.(i.count) || i.code}</span>)}</span></Alert> : null);

const useReport = (path, query) => useRequest((signal) => api.get(`/analytics-${path}?${query}`, { signal }).then((r) => r.data), query === null ? null : `${path}?${query}`, { keep: true });
/** ჩატვირთვა, შეცდომა, პერიოდი — ყველა განყოფილებას ერთნაირი აქვს */
const Report = ({ path, state, children, units }) => {
  const { data, error, reload, loading } = useReport(path, state.query);
  return (
    <>
      <RangePicker state={state} view={data?.range} units={units} />
      {error ? <LoadError error={error} reload={reload} /> : !data ? state.query && <Loader /> : <div aria-busy={loading} className="analytics">{children(data)}</div>}
    </>
  );
};
const Kpis = ({ children }) => <div className="kpis">{children}</div>;
const Export = ({ report, query, params }) => {
  const { can } = useAuth();
  const { lang } = useTr();
  if (!can('analytics.export') || !query) return null;
  return <div className="form-actions export-row">{['csv', 'xlsx'].map((format) => <ExportButton key={format} url={`/analytics-export?${query}`} params={{ report, format, lang, ...params }}>{format.toUpperCase()}</ExportButton>)}</div>;
};
const table = (rows, columns) => ({ head: columns.map((c) => c[0]), rows: rows.map((r) => columns.map((c) => c[1](r))) });
const when = (r) => r.full;
const period = () => tr('პერიოდი', 'Period');

const Overview = ({ state }) => (
  <Report path="overview" state={state}>
    {({ sales, customers, products, limitations, range }) => {
      const t = sales.totals;
      const rows = withLabels(sales.points, range.unit).map((p, i) => ({ ...p, previous: sales.previousPoints[i]?.net || 0 }));
      return (
        <>
          <Limitations items={limitations} />
          <Kpis>
            <Kpi label={tr('წმინდა გაყიდვები', 'Net sales')} metric={t.net} format={money} hint={tr('გადახდილი ნივთები ფასდაკლებისა და დაბრუნების გარეშე', 'Paid items after discounts and refunds')} />
            <Kpi label={tr('მიღებული თანხა', 'Received payments')} metric={t.received} format={money} hint={tr('დადასტურებული ტრანზაქციები, მიწოდების ჩათვლით', 'Confirmed transactions, delivery included')} />
            <Kpi label={tr('მოლოდინში', 'Awaiting payment')} metric={t.awaitingValue} format={money} good="none" hint={tr('შემოსავალი ჯერ არ არის', 'Not revenue yet')} />
            <Kpi label={tr('დაბრუნებული თანხა', 'Refunded')} metric={t.refunded} format={money} good="down" />
            <Kpi label={tr('შეკვეთები', 'Orders')} metric={t.orders} />
            <Kpi label={tr('საშუალო შეკვეთა', 'Average order')} metric={t.averageOrder} format={money} hint={tr('გადახდილი შეკვეთები', 'Paid orders')} />
            <Kpi label={tr('შეკვეთების ჯამი', 'Total order value')} metric={t.orderValue} format={money} good="none" hint={tr('ყველა შეკვეთა, გადაუხდელი და გაუქმებულიც', 'Every order, unpaid and cancelled included')} />
            <Kpi label={tr('მთლიანი გაყიდვები', 'Gross sales')} metric={t.gross} format={money} />
          </Kpis>
          <ChartCard wide title={tr('წმინდა გაყიდვები დროში', 'Net sales over time')} table={table(rows, [[period(), when], [tr('ეს პერიოდი', 'This period'), (r) => money(r.net)], [tr('წინა პერიოდი', 'Previous period'), (r) => money(r.previous)]])}>
            <TimeChart label={tr('წმინდა გაყიდვები დროში', 'Net sales over time')} rows={rows} format={money} series={[{ key: 'previous', label: tr('წინა პერიოდი', 'Previous period'), muted: true }, { key: 'net', label: tr('ეს პერიოდი', 'This period') }]} />
          </ChartCard>
          <div className="chart-grid">
            <ChartCard title={tr('შეკვეთები', 'Orders')} table={table(rows, [[period(), when], [tr('შეკვეთები', 'Orders'), (r) => r.orders]])}><TimeChart kind="bar" label={tr('შეკვეთები დროში', 'Orders over time')} rows={rows} series={[{ key: 'orders', label: tr('შეკვეთა', 'Orders') }]} /></ChartCard>
            <ChartCard title={tr('შეკვეთების შედეგი', 'Order outcomes')}><Donut label={tr('შეკვეთების შედეგი', 'Order outcomes')} rows={[['completed', tr('დასრულებული', 'Completed'), 1], ['processing', tr('მუშავდება', 'In progress'), 3], ['pending', tr('მოლოდინში', 'Pending'), 4], ['cancelled', tr('გაუქმებული', 'Cancelled'), 2]].map(([key, label, color]) => ({ key, label, color, value: t[key].value }))} /></ChartCard>
          </div>
          <Kpis>
            <Kpi label={tr('დასრულებული', 'Completed')} metric={t.completed} />
            <Kpi label={tr('გაუქმებული', 'Cancelled')} metric={t.cancelled} good="down" />
            <Kpi label={tr('გაუქმებული თანხა', 'Cancelled value')} metric={t.cancelledValue} format={money} good="down" />
            <Kpi label={tr('დაბრუნებული შეკვეთა', 'Returned orders')} metric={t.returned} good="down" />
            <Kpi label={tr('კლიენტები სულ', 'All customers')} metric={customers.registered} />
            <Kpi label={tr('ახალი კლიენტები', 'New customers')} metric={customers.new} />
            <Kpi label={tr('დაბრუნებული მყიდველები', 'Returning buyers')} metric={customers.returning} />
            <Kpi label={tr('აქტიური პროდუქტი', 'Active products')} metric={products.active} hint={tr('ამ მომენტში', 'Right now')} />
            <Kpi label={tr('ამოწურული', 'Out of stock')} metric={products.outOfStock} hint={tr('ამ მომენტში', 'Right now')} />
            <Kpi label={tr('დაბალი მარაგი', 'Low stock')} metric={products.lowStock} hint={tr('ამ მომენტში', 'Right now')} />
          </Kpis>
        </>
      );
    }}
  </Report>
);

const Sales = ({ state }) => (
  <Report path="sales" state={state}>
    {({ totals: t, points, limitations, range }) => {
      const rows = withLabels(points, range.unit);
      return (
        <>
          <Export report="sales" query={state.query} />
          <Limitations items={limitations} />
          <Kpis>
            <Kpi label={tr('მთლიანი გაყიდვები', 'Gross sales')} metric={t.gross} format={money} hint={tr('გადახდილი ნივთები ფასდაკლებამდე, მიწოდების გარეშე', 'Paid items before discounts, delivery excluded')} />
            <Kpi label={tr('ფასდაკლებები', 'Discounts')} metric={t.discounts} format={money} good="none" hint={tr('პრომოკოდი, შეთავაზება და კომპლექტი', 'Promo codes, offers and bundles')} />
            <Kpi label={tr('დაბრუნებული ნივთები', 'Refunded goods')} metric={t.refundedGoods} format={money} good="down" />
            <Kpi label={tr('წმინდა გაყიდვები', 'Net sales')} metric={t.net} format={money} hint={tr('მთლიანი - ფასდაკლება - გაცვლა - დაბრუნება', 'Gross - discounts - exchanges - refunds')} />
            <Kpi label={tr('მიღებული თანხა', 'Received payments')} metric={t.received} format={money} hint={tr('გადახდის თარიღით', 'By payment date')} />
            <Kpi label={tr('დაბრუნებული თანხა', 'Refunded')} metric={t.refunded} format={money} good="down" hint={tr('დაბრუნების თარიღით', 'By refund date')} />
            <Kpi label={tr('მიწოდების შემოსავალი', 'Delivery revenue')} metric={t.shipping} format={money} />
            <Kpi label={tr('საშუალო შეკვეთა', 'Average order')} metric={t.averageOrder} format={money} />
          </Kpis>
          <ChartCard wide title={tr('მთლიანი და წმინდა გაყიდვები', 'Gross and net sales')} table={table(rows, [[period(), when], [tr('შეკვეთები', 'Orders'), (r) => r.orders], [tr('მთლიანი', 'Gross'), (r) => money(r.gross)], [tr('ფასდაკლება', 'Discounts'), (r) => money(r.discounts)], [tr('წმინდა', 'Net'), (r) => money(r.net)]])}>
            <TimeChart label={tr('მთლიანი და წმინდა გაყიდვები', 'Gross and net sales')} rows={rows} format={money} series={[{ key: 'gross', label: tr('მთლიანი', 'Gross'), color: 2 }, { key: 'net', label: tr('წმინდა', 'Net') }]} />
          </ChartCard>
          <ChartCard wide title={tr('მიღებული და დაბრუნებული თანხა', 'Payments and refunds')} table={table(rows, [[period(), when], [tr('მიღებული', 'Received'), (r) => money(r.received)], [tr('დაბრუნებული', 'Refunded'), (r) => money(r.refunded)]])}>
            <TimeChart label={tr('მიღებული და დაბრუნებული თანხა', 'Payments and refunds')} rows={rows} format={money} series={[{ key: 'received', label: tr('მიღებული', 'Received') }, { key: 'refunded', label: tr('დაბრუნებული', 'Refunded'), color: 2 }]} />
          </ChartCard>
        </>
      );
    }}
  </Report>
);

const ACTORS = bilingual({ customer: ['კლიენტი', 'Customer'], admin: ['თანამშრომელი', 'Staff'], system: ['სისტემა (ვადა)', 'System (expired)'], unknown: ['უცნობია', 'Unknown'] });
const Orders = ({ state }) => (
  <Report path="orders" state={state}>
    {(d) => {
      const rows = withLabels(d.points, d.range.unit);
      const t = d.totals;
      return (
        <>
          <Export report="orders" query={state.query} />
          <Kpis>
            <Kpi label={tr('შეკვეთები', 'Orders')} metric={t.orders} />
            <Kpi label={tr('დასრულებული', 'Completed')} metric={t.completed} />
            <Kpi label={tr('მოლოდინში', 'Pending')} metric={t.pending} good="none" />
            <Kpi label={tr('გაუქმებული', 'Cancelled')} metric={t.cancelled} good="down" />
            <Kpi label={tr('დაბრუნებული', 'Returned')} metric={t.returned} good="down" />
            <Kpi label={tr('საშუალო შეკვეთა', 'Average order')} metric={t.averageOrder} format={money} />
            <Kpi label={tr('ერთეული შეკვეთაში', 'Units per order')} metric={d.averageUnits} />
          </Kpis>
          <div className="chart-grid">
            <ChartCard title={tr('შეკვეთები დროში', 'Orders over time')} table={table(rows, [[period(), when], [tr('შეკვეთები', 'Orders'), (r) => r.orders], [tr('დასრულებული', 'Completed'), (r) => r.completed], [tr('გაუქმებული', 'Cancelled'), (r) => r.cancelled]])}><TimeChart kind="bar" label={tr('შეკვეთები დროში', 'Orders over time')} rows={rows} series={[{ key: 'orders', label: tr('შეკვეთა', 'Orders') }]} /></ChartCard>
            <ChartCard title={tr('შეკვეთის საათი', 'Time of day')} hint={tr('თბილისის დროით', 'Tbilisi time')} table={table(d.byHour, [[tr('საათი', 'Hour'), (r) => `${r.hour}:00`], [tr('შეკვეთები', 'Orders'), (r) => r.count]])}><TimeChart kind="bar" label={tr('შეკვეთები საათების მიხედვით', 'Orders by hour')} rows={d.byHour.map((h) => ({ ...h, label: `${h.hour}`, full: `${h.hour}:00 - ${h.hour}:59` }))} series={[{ key: 'count', label: tr('შეკვეთა', 'Orders') }]} /></ChartCard>
            <ChartCard title={tr('სტატუსი', 'Status')}><Donut label={tr('შეკვეთის სტატუსი', 'Order status')} rows={d.byStatus.map((s) => ({ key: s.key, label: statusLabels[s.key] || s.key, value: s.count, color: orderStatuses.indexOf(s.key) + 1 }))} /></ChartCard>
            <ChartCard title={tr('გადახდის სტატუსი', 'Payment status')}><BarList rows={d.byPayment.map((s) => ({ key: s.key, label: paymentStatusLabels[s.key] || s.key, value: s.count, note: money(s.value) }))} /></ChartCard>
            <ChartCard title={tr('ვინ გააუქმა', 'Who cancelled')}><BarList rows={d.cancelledBy.map((s) => ({ key: s.key, label: ACTORS[s.key] || s.key, value: s.count }))} /></ChartCard>
          </div>
        </>
      );
    }}
  </Report>
);

const DIMENSIONS = bilingual({ product: ['პროდუქტი', 'Product'], variant: ['ვარიანტი', 'Variant'] });
const STOCK = bilingual({ available: ['მარაგშია', 'In stock'], out_of_stock: ['ამოწურულია', 'Out of stock'], inactive: ['გამორთულია', 'Inactive'], deleted: ['წაშლილია', 'Deleted'] });
/** პროდუქტი, კატეგორია და ბრენდი ერთი ცხრილია სხვადასხვა დაჯგუფებით */
const Products = ({ state, dimension }) => {
  const fixed = dimension !== 'product';
  const list = useList(`/analytics-products?${state.query || 'range=30d'}`, { dimension, search: '', sku: '', category: '', brand: '', orderStatus: '', paymentStatus: '', sort: 'net', direction: 'desc' });
  const categories = useCategoryOptions();
  const brands = useBrandOptions();
  const name = (r) => localized(r, 'name') || tr('მითითებული არ არის', 'Not specified');
  const items = list.data?.items || [];
  return (
    <>
      <RangePicker state={state} view={list.data?.range} units={false} />
      <Export report="products" query={state.query} params={list.params} />
      <Filters list={list} fields={[
        ...(fixed ? [] : [{ name: 'dimension', label: tr('დაჯგუფება', 'Group by'), type: 'select', all: false, options: DIMENSIONS }, { name: 'search', label: tr('ძიება', 'Search'), placeholder: tr('დასახელება', 'Name') }, { name: 'sku', label: 'SKU' }]),
        ...(categories ? [{ name: 'category', label: tr('კატეგორია ქვეკატეგორიებით', 'Category with subcategories'), type: 'select', options: Object.fromEntries(categoryOptions(categories, (c) => localized(c, 'name'))) }] : []),
        ...(brands?.length ? [{ name: 'brand', label: tr('ბრენდი', 'Brand'), type: 'select', options: Object.fromEntries(brands.map((b) => [b._id, b.name])) }] : []),
        { name: 'orderStatus', label: tr('შეკვეთის სტატუსი', 'Order status'), type: 'select', options: statusLabels },
        { name: 'paymentStatus', label: tr('გადახდის სტატუსი', 'Payment status'), type: 'select', options: paymentStatusLabels },
      ]} />
      {items.length > 0 && list.page === 1 && list.filters.sort === 'net' && list.filters.direction === 'desc' && <ChartCard title={tr('საუკეთესო 10 წმინდა გაყიდვებით', 'Top 10 by net sales')}><BarList format={money} rows={items.slice(0, 10).filter((r) => r.net > 0).map((r) => ({ key: `${r.id}${r.variantId || ''}`, label: `${name(r)}${r.variantLabel ? ` · ${localized(r, 'variantLabel')}` : ''}`, value: r.net, note: r.share === null ? '' : percent(r.share) }))} /></ChartCard>}
      <DataTable list={list} empty={tr('ამ პერიოდში გაყიდვა არ არის', 'No sales in this period')} columns={[
        { label: tr('დასახელება', 'Name'), render: (r) => (dimension === 'category' && r.hasChildren ? <button type="button" className="row-link" onClick={() => list.set('category', r.id)}>{name(r)}</button> : <strong>{name(r)}</strong>), sub: (r) => [localized(r, 'variantLabel'), r.sku].filter(Boolean).join(' · ') },
        { label: tr('შეკვეთა', 'Orders'), sort: 'orders', className: 'right', render: (r) => number(r.orders) },
        { label: tr('გაყიდული', 'Units sold'), sort: 'quantity', className: 'right', render: (r) => number(r.quantity) },
        { label: tr('მთლიანი', 'Gross'), sort: 'gross', className: 'right nowrap', render: (r) => money(r.gross) },
        { label: tr('ფასდაკლება', 'Discount'), sort: 'discount', className: 'right nowrap', render: (r) => money(r.discount) },
        { label: tr('წმინდა', 'Net'), sort: 'net', className: 'right nowrap', render: (r) => <strong>{money(r.net)}</strong>, sub: (r) => (r.share === null ? '' : percent(r.share)) },
        { label: tr('დაბრუნებული', 'Refunded units'), sort: 'refundedQuantity', className: 'right', render: (r) => number(r.refundedQuantity) },
        { label: tr('გაუქმებული', 'Cancelled units'), sort: 'cancelledQuantity', className: 'right', render: (r) => number(r.cancelledQuantity) },
        ...(fixed ? [] : [{ label: tr('მარაგი ახლა', 'Stock now'), render: (r) => STOCK[r.stock?.status] || '-', sub: (r) => (typeof r.stock?.available === 'number' ? tr(`${r.stock.available} ცალი`, `${r.stock.available} pcs`) : '') }]),
      ]} />
      {dimension === 'category' && list.filters.category && <button type="button" className="btn btn-sm" onClick={() => list.set('category', '')}>{tr('ყველა კატეგორია', 'All categories')}</button>}
      <p className="field-hint">{tr('მოგება და მარჟა არ ითვლება: პროდუქტს თვითღირებულება არ აქვს მითითებული.', 'Profit and margin are not shown: products have no cost price.')}</p>
      {!fixed && <Unsold state={state} />}
    </>
  );
};
const Unsold = ({ state }) => {
  const list = useList(`/analytics-products?${state.query || 'range=30d'}&view=unsold`, {}, { limit: 10 });
  return (
    <section>
      <h2 className="card-title section-title">{tr('არ გაყიდულა ამ პერიოდში', 'Not sold in this period')}{list.data ? ` (${list.data.total})` : ''}</h2>
      <DataTable list={list} empty={tr('ყველა აქტიური პროდუქტი გაიყიდა', 'Every active product was sold')} columns={[
        { label: tr('დასახელება', 'Name'), render: (r) => localized(r, 'name'), sub: (r) => r.sku },
        { label: tr('ფასი', 'Price'), className: 'right nowrap', render: (r) => money(r.price) },
        { label: tr('მარაგი', 'Stock'), render: (r) => (r.inStock === false ? STOCK.out_of_stock : r.stockQuantity ?? STOCK.available) },
        { label: tr('დაემატა', 'Added'), render: (r) => shortDate(r.createdAt) },
      ]} />
    </section>
  );
};

const Customers = ({ state }) => {
  const list = useList(`/analytics-customers?${state.query || 'range=30d'}`, { sort: 'value' }, { map: (d) => ({ ...d.top, summary: d }) });
  const d = list.data?.summary;
  const rows = d ? withLabels(d.points, d.range.unit) : [];
  const t = d?.totals;
  return (
    <>
      <RangePicker state={state} view={d?.range} />
      <Export report="customers" query={state.query} params={{ sort: list.filters.sort }} />
      {d && (
        <>
          <Kpis>
            <Kpi label={tr('რეგისტრირებული', 'Registered')} metric={t.registered} />
            <Kpi label={tr('ახალი', 'New')} metric={t.new} />
            <Kpi label={tr('აქტიური მყიდველი', 'Active buyers')} metric={t.active} hint={tr('გადახდილი შეკვეთით ამ პერიოდში', 'With a paid order in this period')} />
            <Kpi label={tr('პირველი შესყიდვა', 'First-time buyers')} metric={t.firstTime} />
            <Kpi label={tr('დაბრუნებული', 'Returning buyers')} metric={t.returning} />
            <Kpi label={tr('განმეორებითი შესყიდვა', 'Repeat purchase rate')} metric={t.repeatRate} format={percent} hint={tr('2 ან მეტი შესყიდვა მთელ ისტორიაში', 'Two or more purchases, all time')} />
            <Kpi label={tr('თანხა კლიენტზე', 'Value per buyer')} metric={t.averageValue} format={money} />
            <Kpi label={tr('შესყიდვა კლიენტზე', 'Purchases per buyer')} metric={t.frequency} />
            <Kpi label={tr('დაბრუნებულების წილი', 'Share from returning')} metric={t.returningShare} format={percent} hint={tr('გაყიდვებში', 'Of sales')} />
            <Kpi label={tr('ისტორიული ღირებულება', 'Historical lifetime value')} metric={t.lifetimeValue} format={money} hint={tr('უკვე დახარჯული თანხა საშუალოდ, პროგნოზი არ არის', 'Average already spent, not a forecast')} />
            <Kpi label={tr('შესყიდვის გარეშე', 'No purchases')} metric={t.withoutPurchases} good="down" />
            <Kpi label={tr('არააქტიური', 'Inactive')} metric={t.inactive} good="down" hint={tr('ვადა პარამეტრებშია', 'The period is in the settings')} />
          </Kpis>
          <ChartCard wide title={tr('მყიდველები', 'Buyers')} table={table(rows, [[period(), when], [tr('პირველად', 'First-time'), (r) => r.firstTime], [tr('დაბრუნებული', 'Returning'), (r) => r.returning], [tr('ახალი რეგისტრაცია', 'New accounts'), (r) => r.new]])}>
            <TimeChart kind="bar" stacked label={tr('მყიდველები დროში', 'Buyers over time')} rows={rows} series={[{ key: 'firstTime', label: tr('პირველად', 'First-time') }, { key: 'returning', label: tr('დაბრუნებული', 'Returning'), color: 2 }]} />
          </ChartCard>
          {!d.named && <Alert type="info">{tr('სახელები არ ჩანს: საჭიროა კლიენტების ნახვის უფლება.', 'Names are hidden: the customers permission is needed.')}</Alert>}
        </>
      )}
      <Filters list={list} fields={[{ name: 'sort', label: tr('დალაგება', 'Sort by'), type: 'select', all: false, options: { value: tr('თანხა პერიოდში', 'Value in the period'), orders: tr('შესყიდვები პერიოდში', 'Purchases in the period'), lifetime: tr('სულ დახარჯული', 'Lifetime value'), last: tr('ბოლო შესყიდვა', 'Last purchase') } }]} />
      <DataTable list={{ ...list, data: list.data && { ...list.data, items: list.data.items.map((i) => ({ _id: i.id, ...i })) } }} empty={tr('ამ პერიოდში მყიდველი არ არის', 'No buyers in this period')} columns={[
        { label: tr('კლიენტი', 'Customer'), render: (r) => (d?.named ? r.name || '-' : `#${r.id.slice(-6)}`), sub: (r) => r.email },
        { label: tr('შესყიდვა', 'Purchases'), className: 'right', render: (r) => r.orders },
        { label: tr('თანხა', 'Value'), className: 'right nowrap', render: (r) => <strong>{money(r.value)}</strong> },
        { label: tr('სულ შესყიდვა', 'Lifetime purchases'), className: 'right', render: (r) => r.lifetimeOrders },
        { label: tr('სულ თანხა', 'Lifetime value'), className: 'right nowrap', render: (r) => money(r.lifetimeValue) },
        { label: tr('ბოლო შესყიდვა', 'Last purchase'), render: (r) => shortDate(r.last) },
      ]} />
    </>
  );
};

const Rows = ({ rows, columns, empty }) => <div className="table-wrap"><table className="table"><thead><tr>{columns.map((c) => <th key={c[0]} className={c[2] || ''}>{c[0]}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={r.key ?? r.id ?? i}>{columns.map((c) => <td key={c[0]} className={c[2] || ''}>{c[1](r)}</td>)}</tr>)}{!rows.length && <tr><td colSpan={columns.length} className="empty">{empty || tr('ამ პერიოდში მონაცემი არ არის', 'No data for this period')}</td></tr>}</tbody></table></div>;

const Payments = ({ state }) => (
  <Report path="payments" state={state}>
    {(d) => {
      const rows = withLabels(d.points, d.range.unit);
      const t = d.totals;
      return (
        <>
          <Export report="payments" query={state.query} />
          {t.openExceptions > 0 && <Alert type="warning">{tr(`გადასაწყვეტია ${t.openExceptions} გადახდის გამონაკლისი.`, `${t.openExceptions} payment exception(s) need a decision.`)}</Alert>}
          <Kpis>
            <Kpi label={tr('გადახდის მცდელობა', 'Payment attempts')} metric={t.attempts} />
            <Kpi label={tr('წარმატებული', 'Successful')} metric={t.paid} />
            <Kpi label={tr('მიღებული თანხა', 'Amount received')} metric={t.paidAmount} format={money} hint={tr('ამ პერიოდში შექმნილი ტრანზაქციები', 'Transactions created in this period')} />
            <Kpi label={tr('წარმატების წილი', 'Success rate')} metric={t.successRate} format={percent} hint={tr('დასრულებული მცდელობებიდან', 'Of finished attempts')} />
            <Kpi label={tr('მოლოდინში', 'Pending')} metric={t.pending} hint={money(t.pendingAmount)} />
            <Kpi label={tr('წარუმატებელი', 'Failed')} metric={t.failed} />
            <Kpi label={tr('გაუქმებული', 'Cancelled')} metric={t.cancelled} />
            <Kpi label={tr('ვადაგასული', 'Expired')} metric={t.expired} />
          </Kpis>
          <ChartCard wide title={tr('მიღებული და დაბრუნებული თანხა', 'Payments and refunds')} table={table(rows, [[period(), when], [tr('მიღებული', 'Received'), (r) => money(r.received)], [tr('დაბრუნებული', 'Refunded'), (r) => money(r.refunded)]])}>
            <TimeChart label={tr('მიღებული და დაბრუნებული თანხა', 'Payments and refunds')} rows={rows} format={money} series={[{ key: 'received', label: tr('მიღებული', 'Received') }, { key: 'refunded', label: tr('დაბრუნებული', 'Refunded'), color: 2 }]} />
          </ChartCard>
          <Rows rows={d.methods.map((m) => ({ ...m, key: `${m.method}/${m.provider}` }))} columns={[[tr('მეთოდი', 'Method'), (m) => <><strong>{paymentMethodLabels[m.method] || m.label}</strong>{m.provider && <span className="sub">{m.provider.toUpperCase()}</span>}</>], [tr('მცდელობა', 'Attempts'), (m) => m.attempts, 'right'], [tr('წარმატებული', 'Successful'), (m) => m.paid, 'right'], [tr('წარუმატებელი', 'Failed'), (m) => m.failed + m.cancelled + m.expired, 'right'], [tr('წარმატების წილი', 'Success rate'), (m) => percent(m.successRate), 'right'], [tr('თანხა', 'Amount'), (m) => money(m.paidAmount), 'right nowrap']]} />
          <div className="chart-grid">
            <ChartCard title={tr('რატომ არ შედგა', 'Unsuccessful payments')}><BarList rows={d.failures.map((f) => ({ key: f.key, label: transactionStatusLabels[f.key] || f.key, value: f.count }))} /></ChartCard>
            <ChartCard title={tr('თანხის დაბრუნება', 'Refunds')}><BarList color={2} rows={d.refunds.map((r) => ({ key: `${r.status}${r.channel}`, label: `${refundStatusLabels[r.status] || r.status} · ${r.channel === 'provider' ? tr('ბანკით', 'through the bank') : tr('ხელით', 'manual')}`, value: r.count, note: money(r.amount) }))} /></ChartCard>
          </div>
        </>
      );
    }}
  </Report>
);

const hours = (v) => (v === null ? '-' : v >= 48 ? tr(`${number(Math.round(v / 2.4) / 10)} დღე`, `${number(Math.round(v / 2.4) / 10)} days`) : tr(`${number(v)} სთ`, `${number(v)} h`));
const Delivery = ({ state }) => (
  <Report path="delivery" state={state} units={false}>
    {(d) => {
      const t = d.totals;
      const place = (rows) => rows.slice(0, 10).map((r) => ({ key: r.key || 'none', label: localized(r, 'name') || tr('მითითებული არ არის', 'Not specified'), value: r.orders, note: money(r.value) }));
      return (
        <>
          <Export report="delivery" query={state.query} />
          <Kpis>
            <Kpi label={tr('შეკვეთები', 'Orders')} metric={t.orders} hint={tr('გაუქმებულის გარეშე', 'Cancelled excluded')} />
            <Kpi label={tr('დასრულებული', 'Completed')} metric={t.delivered} />
            <Kpi label={tr('გატანა', 'Pickup')} metric={t.pickup} />
            <Kpi label={tr('მიწოდების შემოსავალი', 'Delivery revenue')} metric={t.fees} format={money} />
            <Kpi label={tr('უფასო მიწოდება', 'Free delivery')} metric={t.free} />
            <Kpi label={tr('გაგზავნამდე', 'Time to dispatch')} metric={t.fulfillmentHours} format={hours} hint={tr(`საშუალო ${t.fulfillmentSample} შეკვეთაზე`, `Average of ${t.fulfillmentSample} order(s)`)} />
            <Kpi label={tr('გზაში', 'Time in transit')} metric={t.deliveryHours} format={hours} hint={tr(`საშუალო ${t.deliverySample} შეკვეთაზე`, `Average of ${t.deliverySample} order(s)`)} />
          </Kpis>
          {t.orders > 0 && t.deliverySample < t.orders && <p className="field-hint">{tr('დრო ითვლება მხოლოდ იმ შეკვეთებზე, რომლებსაც გაგზავნისა და ჩაბარების დრო მონიშნული აქვს.', 'Times use only orders with recorded dispatch and delivery times.')}</p>}
          <Rows rows={d.methods} columns={[[tr('მეთოდი', 'Method'), (m) => <strong>{localized(m, 'name')}</strong>], [tr('შეკვეთები', 'Orders'), (m) => m.orders, 'right'], [tr('დასრულებული', 'Completed'), (m) => m.delivered, 'right'], [tr('შემოსავალი', 'Fees'), (m) => money(m.fees), 'right nowrap'], [tr('უფასო', 'Free'), (m) => m.free, 'right'], [tr('გაგზავნამდე', 'To dispatch'), (m) => hours(m.fulfillmentHours), 'right'], [tr('გზაში', 'In transit'), (m) => hours(m.deliveryHours), 'right']]} />
          <div className="chart-grid">
            <ChartCard title={tr('ქალაქები', 'Cities')}><BarList rows={place(d.cities)} /></ChartCard>
            <ChartCard title={tr('რეგიონები', 'Regions')}><BarList rows={place(d.regions)} /></ChartCard>
            <ChartCard title={tr('გატანის წერტილები', 'Pickup locations')}><BarList rows={place(d.pickups)} /></ChartCard>
          </div>
        </>
      );
    }}
  </Report>
);

const Returns = ({ state }) => (
  <Report path="returns" state={state}>
    {(d) => {
      const rows = withLabels(d.points, d.range.unit);
      const t = d.totals;
      return (
        <>
          <Export report="returns" query={state.query} />
          <Kpis>
            <Kpi label={tr('მოთხოვნები', 'Requests')} metric={t.requests} />
            <Kpi label={tr('გაცვლა', 'Exchanges')} metric={t.exchanges} />
            <Kpi label={tr('დასრულებული', 'Completed')} metric={t.completed} />
            <Kpi label={tr('უარყოფილი', 'Rejected')} metric={t.rejected} />
            <Kpi label={tr('დაბრუნების წილი', 'Return rate')} metric={t.rate} format={percent} hint={tr('დაბრუნებული ერთეული გაყიდულიდან', 'Returned units of units sold')} />
            <Kpi label={tr('დაბრუნებული თანხა', 'Refunded')} metric={t.refunded} format={money} hint={tr(`${t.refunds} დაბრუნება`, `${t.refunds} refund(s)`)} />
          </Kpis>
          <ChartCard wide title={tr('მოთხოვნები დროში', 'Requests over time')} table={table(rows, [[period(), when], [tr('მოთხოვნები', 'Requests'), (r) => r.requests]])}><TimeChart kind="bar" label={tr('მოთხოვნები დროში', 'Requests over time')} rows={rows} series={[{ key: 'requests', label: tr('მოთხოვნა', 'Requests') }]} /></ChartCard>
          <div className="chart-grid">
            <ChartCard title={tr('მიზეზები', 'Reasons')}><BarList rows={d.reasons.map((r) => ({ key: r.key, label: localized(r, 'name') || '-', value: r.count }))} /></ChartCard>
            <ChartCard title={tr('სტატუსი', 'Status')}><BarList rows={d.byStatus.map((r) => ({ key: r.key, label: returnStatusLabels[r.key] || r.key, value: r.count }))} /></ChartCard>
            <ChartCard title={tr('კატეგორიები', 'Categories')}><BarList rows={d.categories.map((r) => ({ key: r.id || 'none', label: localized(r, 'name') || tr('მითითებული არ არის', 'Not specified'), value: r.returned, note: percent(r.rate) }))} /></ChartCard>
          </div>
          <Rows rows={d.products} columns={[[tr('პროდუქტი', 'Product'), (r) => <><strong>{localized(r, 'name')}</strong>{r.sku && <span className="sub">{r.sku}</span>}</>], [tr('დაბრუნებული', 'Returned'), (r) => r.returned, 'right'], [tr('გაყიდული', 'Sold'), (r) => r.sold, 'right'], [tr('წილი', 'Rate'), (r) => percent(r.rate), 'right'], [tr('ღირებულება', 'Value'), (r) => money(r.value), 'right nowrap']]} />
        </>
      );
    }}
  </Report>
);

const REPORTS = [['sales', 'გაყიდვები', 'Sales', 'analytics.sales.view'], ['orders', 'შეკვეთები', 'Orders', 'analytics.sales.view'], ['products', 'პროდუქტები', 'Products', 'analytics.products.view'], ['customers', 'კლიენტები', 'Customers', 'analytics.customers.view'], ['payments', 'გადახდები', 'Payments', 'analytics.payments.view'], ['delivery', 'მიწოდება', 'Delivery', 'analytics.delivery.view'], ['returns', 'დაბრუნებები', 'Returns and refunds', 'analytics.returns.view']];
const Reports = ({ state }) => {
  const { can } = useAuth();
  return (
    <>
      <RangePicker state={state} />
      <section className="card card-pad form-stack">
        <p className="muted">{tr('ფაილი მოიცავს არჩეულ პერიოდს, მაქსიმუმ 20 000 სტრიქონს. სახელი და ელ. ფოსტა ემატება მხოლოდ კლიენტების ექსპორტის უფლებით. ყოველი ექსპორტი აუდიტში ინახება.', 'Files cover the selected period, up to 20,000 rows. Names and emails are included only with the customer export permission. Every export is recorded in the audit log.')}</p>
        <ul className="report-list">{REPORTS.filter((r) => can(r[3])).map(([key, ka, en]) => <li key={key}><strong>{tr(ka, en)}</strong><Export report={key} query={state.query} /></li>)}</ul>
      </section>
    </>
  );
};

const TABS = [
  ['overview', 'მიმოხილვა', 'Overview', 'analytics.view', Overview], ['sales', 'გაყიდვები', 'Sales', 'analytics.sales.view', Sales], ['orders', 'შეკვეთები', 'Orders', 'analytics.sales.view', Orders],
  ['products', 'პროდუქტები', 'Products', 'analytics.products.view', (p) => <Products {...p} dimension="product" />], ['categories', 'კატეგორიები', 'Categories', 'analytics.products.view', (p) => <Products {...p} dimension="category" />], ['brands', 'ბრენდები', 'Brands', 'analytics.products.view', (p) => <Products {...p} dimension="brand" />],
  ['customers', 'კლიენტები', 'Customers', 'analytics.customers.view', Customers], ['payments', 'გადახდები', 'Payments', 'analytics.payments.view', Payments], ['delivery', 'მიწოდება', 'Delivery', 'analytics.delivery.view', Delivery], ['returns', 'დაბრუნებები', 'Returns', 'analytics.returns.view', Returns], ['reports', 'ანგარიშები', 'Reports', 'analytics.export', Reports],
];
const Analytics = () => {
  const { can } = useAuth();
  const [params] = useSearchParams();
  const state = useRange();
  const tabs = TABS.filter((t) => can(t[3]));
  // პირდაპირ გახსნილი განყოფილება, რომელზეც უფლება არ არის, ამას ამბობს და სხვას არ ხსნის
  const denied = TABS.some((t) => t[0] === params.get('tab') && !can(t[3]));
  const [id, , , , Page] = tabs.find((t) => t[0] === params.get('tab')) || tabs[0];
  return (
    <div>
      <PageHead title={tr('ანალიტიკა', 'Analytics')} text={tr('გაყიდვები, კლიენტები და მარაგი არჩეულ პერიოდში', 'Sales, customers and stock for the selected period')} />
      <div className="page-tabs"><Tabs active={denied ? '' : id} onChange={(tab) => state.set({ tab: tab === tabs[0][0] ? '' : tab })} tabs={tabs.map(([key, ka, en]) => ({ id: key, label: tr(ka, en) }))} /></div>
      {denied ? <AccessDenied /> : <Page key={id} state={state} />}
    </div>
  );
};
export default Analytics;
