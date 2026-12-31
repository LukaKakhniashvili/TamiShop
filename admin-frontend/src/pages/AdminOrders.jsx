import { useEffect, useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import { DataTable, ExportButton, Filters, PageHead, Pill } from '../components/list';
import Overlay from '../components/Overlay';
import { formatPrice } from '../components/ui';
import { fulfillmentLabels, fulfillmentPill, paymentMethodLabels, paymentStatusLabels, paymentStatusPill, returnSummaryLabels, statusLabels, statusPill } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useList } from '../hooks/useList';
import { useOpen } from '../hooks/useOpen';
import { useRequest } from '../hooks/useRequest';
import { shortDateTime } from '../utils/date';
import { serverText, useTr } from '../utils/i18n';
import OrderModal, { AssigneeSelect, orderLabel } from './OrderModal';

const EMPTY = { orderNumber: '', customer: '', phone: '', status: '', paymentMethod: '', paymentStatus: '', fulfillment: '', deliveryType: '', returnStatus: '', assignee: '', attention: '', stale: '', minPrice: '', maxPrice: '', from: '', to: '' };
/** გაუქმება მასობრივად არ ხდება: თითო შეკვეთას საკუთარი დადასტურება სჭირდება */
const BULK_STATUSES = ['processing', 'ready', 'shipped', 'completed'];
// API აბრუნებს { orders, … }; ცხრილს ერთიანი სახელი სჭირდება
const toItems = ({ orders, ...rest }) => ({ ...rest, items: orders });

const BulkReport = ({ report, onClose }) => {
  const { tr } = useTr();
  return (
    <Overlay open onClose={onClose} side="center" title={tr('ჯგუფური მოქმედების შედეგი', 'Bulk action result')}>
      <p>{tr(`შესრულდა ${report.succeeded} / ${report.total}`, `Completed ${report.succeeded} of ${report.total}`)}</p>
      <ul className="plain-list">{report.results.map((r) => <li key={r.id}><strong>{r.orderNumber}</strong><span className={`pill ${r.ok ? 'pill-success' : 'pill-danger'}`}>{r.ok ? tr('შესრულდა', 'Done') : tr('არ შესრულდა', 'Not done')}</span>{r.message && <span>{serverText(r.message)}</span>}</li>)}</ul>
    </Overlay>
  );
};

const BulkBar = ({ ids, onClear, onDone }) => {
  const { tr, lang } = useTr();
  const { can } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [status, setStatus] = useState('');
  const [assignee, setAssignee] = useState('');
  const run = async (request, options) => {
    try {
      const response = await confirmAction(request, { lang, ...options });
      if (response) onDone(response.data);
    } catch (err) {
      toast({ type: 'error', title: tr('ვერ შესრულდა', 'Action failed'), description: errorText(err) });
    }
  };
  const statuses = BULK_STATUSES.filter((s) => can(`orders.status.${s}`));
  return (
    <div className="card bulk-bar" role="region" aria-label={tr('მონიშნული შეკვეთები', 'Selected orders')}>
      <strong>{tr(`მონიშნულია ${ids.length}`, `${ids.length} selected`)}</strong>
      {can('orders.bulk.update') && statuses.length > 0 && (
        <span>
          <select className="select input-sm" value={status} onChange={(e) => setStatus(e.target.value)} aria-label={tr('ახალი სტატუსი', 'New status')}>
            <option value="">{tr('სტატუსი', 'Status')}</option>
            {statuses.map((s) => <option key={s} value={s}>{statusLabels[s]}</option>)}
          </select>
          <button type="button" className="btn btn-sm" disabled={!status} onClick={() => run(() => api.post('/order-bulk-status', { ids, status }), { level: 'confirmation', title: tr('სტატუსის შეცვლა', 'Change the status'), confirmText: tr('შეცვლა', 'Change'), message: tr(`${ids.length} შეკვეთა → „${statusLabels[status]}". თითოეული ცალკე შემოწმდება; შეუსაბამო უცვლელი დარჩება.`, `${ids.length} order(s) → "${statusLabels[status]}". Each one is checked separately; ineligible orders stay unchanged.`) })}>{tr('შეცვლა', 'Change')}</button>
        </span>
      )}
      {can('orders.bulk.update') && can('orders.assign') && (
        <span>
          <AssigneeSelect value={assignee} onChange={setAssignee} />
          <button type="button" className="btn btn-sm" onClick={() => run(() => api.post('/order-bulk-assign', { ids, staffId: assignee || null }), { level: 'none' })}>{tr('დანიშვნა', 'Assign')}</button>
        </span>
      )}
      {can('orders.export') && <ExportButton url="/order-export" params={{ ids: ids.join(',') }}>{tr('მონიშნულის ექსპორტი', 'Export selected')}</ExportButton>}
      <button type="button" className="btn btn-ghost btn-sm" onClick={onClear}><Icon name="x" size={16} /> {tr('მონიშვნის მოხსნა', 'Clear selection')}</button>
    </div>
  );
};

const AdminOrders = () => {
  const { tr } = useTr();
  const { can } = useAuth();
  const details = can('orders.details.view');
  const [open, setOpen] = useOpen();
  const [selected, setSelected] = useState([]);
  const [report, setReport] = useState(null);
  const list = useList('/order-list', EMPTY, { map: toItems });
  const { data: staff } = useRequest((signal) => api.get('/order-assignee-list', { signal }).then((r) => r.data, () => []), can('orders.assign') ? 'staff' : null);
  const stats = list.data?.stats || { total: 0, pending: 0, revenue: 0 };
  const rows = list.data?.items || [];
  const bulk = ['orders.bulk.update', 'orders.export'].some(can);
  // მონიშვნა მხოლოდ ეკრანზე ჩანს: სხვა გვერდის ან ფილტრის შეკვეთა შეუმჩნევლად არ შეიცვლება
  useEffect(() => setSelected([]), [list.data]);
  const toggle = (id) => setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const all = rows.length > 0 && selected.length === rows.length;

  return (
    <div>
      <PageHead title={tr('შეკვეთები', 'Orders')} text={tr('თვალი ადევნეთ და მართეთ შემოსული შეკვეთები', 'Follow and manage incoming orders')}>
        {can('orders.export') && <ExportButton url="/order-export" params={list.params}>{tr('CSV ექსპორტი', 'Export CSV')}</ExportButton>}
        <button type="button" className="btn btn-sm" onClick={list.reload} disabled={list.loading}><Icon name="refresh" size={16} /> {tr('განახლება', 'Refresh')}</button>
      </PageHead>

      <div className="stats">
        {[['receipt', '', tr('სულ შეკვეთა', 'Total orders'), stats.total], ['alert', 'warn', tr('მოლოდინში', 'Pending'), stats.pending], ['card', 'ok', tr('შემოსავალი', 'Revenue'), formatPrice(stats.revenue)]].map(([icon, tone, label, value], i) => (
          <div className="card stat reveal" style={{ '--i': i }} key={icon}><span className={`stat-icon ${tone}`}><Icon name={icon} size={20} /></span><div><span>{label}</span><strong>{value}</strong></div></div>
        ))}
      </div>

      <Filters list={list} fields={[
        { name: 'orderNumber', label: tr('შეკვეთის ნომერი', 'Order number'), placeholder: 'AR-261001-89A95' },
        { name: 'customer', label: tr('კლიენტი', 'Customer'), placeholder: tr('სახელი ან ელ. ფოსტა', 'Name or email') },
        { name: 'phone', label: tr('ტელეფონი', 'Phone') },
        { name: 'status', label: tr('სტატუსი', 'Status'), type: 'select', options: statusLabels },
        { name: 'paymentStatus', label: tr('გადახდის სტატუსი', 'Payment status'), type: 'select', options: paymentStatusLabels },
        { name: 'paymentMethod', label: tr('გადახდის მეთოდი', 'Payment method'), type: 'select', options: paymentMethodLabels },
        { name: 'deliveryType', label: tr('მიღება', 'Fulfilment'), type: 'select', options: { delivery: tr('მიწოდება', 'Delivery'), pickup: tr('გატანა', 'Pickup') } },
        { name: 'fulfillment', label: tr('მიწოდების მდგომარეობა', 'Delivery state'), type: 'select', options: fulfillmentLabels },
        { name: 'returnStatus', label: tr('დაბრუნება', 'Returns'), type: 'select', options: { any: tr('ნებისმიერი', 'Any'), ...returnSummaryLabels } },
        { name: 'assignee', label: tr('პასუხისმგებელი', 'Assigned to'), type: 'select', options: { none: tr('არ არის დანიშნული', 'Not assigned'), ...Object.fromEntries((staff || []).map((s) => [s.id, s.name])) } },
        { name: 'attention', label: tr('ყურადღება', 'Attention'), type: 'select', options: { true: tr('საჭიროებს რეაგირებას', 'Needs attention') } },
        { name: 'stale', label: tr('გადახდის ვადა', 'Payment deadline'), type: 'select', options: { true: tr('ვადის გარეშე ან ვადაგასული', 'No deadline or overdue') } },
        { name: 'minPrice', label: tr('ჯამი, მინ.', 'Total, min.'), type: 'number', placeholder: '0' },
        { name: 'maxPrice', label: tr('ჯამი, მაქს.', 'Total, max.'), type: 'number' },
        { name: 'from', label: tr('თარიღიდან', 'From'), type: 'date' }, { name: 'to', label: tr('თარიღამდე', 'To'), type: 'date' },
      ]} />

      {selected.length > 0 && <BulkBar ids={selected} onClear={() => setSelected([])} onDone={(result) => { setReport(result); list.reload(); }} />}
      <DataTable
        list={list} onOpen={details ? (o) => setOpen(o._id) : undefined} empty={tr('შეკვეთა ჯერ არ არის', 'No orders yet')}
        select={bulk ? { all, toggleAll: () => setSelected(all ? [] : rows.map((o) => o._id)), has: (o) => selected.includes(o._id), toggle: (o) => toggle(o._id), label: orderLabel } : undefined}
        columns={[
          { label: tr('შეკვეთა', 'Order'), className: 'nowrap', render: orderLabel, sub: (o) => shortDateTime(o.createdAt) },
          { label: tr('კლიენტი', 'Customer'), render: (o) => <span className="strong">{o.customerInfo.firstName} {o.customerInfo.lastName}</span>, sub: (o) => o.customerInfo.phone },
          { label: tr('მიღება', 'Fulfilment'), render: (o) => (o.delivery?.type === 'pickup' ? tr('გატანა', 'Pickup') : [o.customerInfo.address?.city, o.customerInfo.address?.street].filter(Boolean).join(', ')), sub: (o) => ['in_transit', 'out_for_delivery', 'failed', 'returned'].includes(o.fulfillment?.status) && <Pill value={o.fulfillment.status} labels={fulfillmentLabels} pills={fulfillmentPill} /> },
          { label: tr('ჯამი', 'Total'), className: 'right strong nowrap', render: (o) => formatPrice(o.totalPrice) },
          { label: tr('გადახდა', 'Payment'), render: (o) => (o.payment?.status ? <Pill value={o.payment.status} labels={paymentStatusLabels} pills={paymentStatusPill} /> : <span className="muted">-</span>), sub: (o) => <>{paymentMethodLabels[o.payment?.method]}{o.payment?.refundRequired && <span className="pill pill-danger">{tr('საჭიროა დაბრუნება', 'Refund needed')}</span>}</> },
          { label: tr('სტატუსი', 'Status'), render: (o) => <Pill value={o.status} labels={statusLabels} pills={statusPill} />, sub: (o) => [o.assignee?.name, returnSummaryLabels[o.returnStatus]].filter(Boolean).join(' · ') },
        ]}
      />
      {open && details && <OrderModal key={open} id={open} onClose={() => setOpen(null)} onChanged={list.reload} />}
      {report && <BulkReport report={report} onClose={() => setReport(null)} />}
    </div>
  );
};
export default AdminOrders;
