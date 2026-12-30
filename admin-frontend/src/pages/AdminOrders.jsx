import { useCallback, useEffect, useRef, useState } from 'react';
import { shortDate } from '../utils/date';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/UIContext';
import { Field, Loader, Pagination, formatPrice } from '../components/ui';
import {
  orderStatuses as statuses,
  paymentMethodLabels,
  paymentStatusLabels,
  paymentStatusPill,
  statusLabels,
  statusPill,
} from '../constants';
import { downloadFile } from '../utils/download';
import OrderModal, { orderLabel } from './OrderModal';

const PAGE_SIZE = 20;
const emptyFilters = { orderNumber: '', customer: '', phone: '', minPrice: '', maxPrice: '', status: '', paymentMethod: '', paymentStatus: '', from: '', to: '' };
// სია და ექსპორტი ერთსა და იმავე პარამეტრებს იყენებს (ცარიელი არ იგზავნება)
const toParams = (filters) => Object.fromEntries(Object.entries(filters).filter(([, v]) => v));

// API აბრუნებს { orders, total, pages, stats }; ძველი სერვერი — უბრალო მასივს. ორივე შემთხვევაში გვერდი არ უნდა დაიშალოს.
const normalizeOrdersResponse = (res) => {
  const orders = Array.isArray(res) ? res : Array.isArray(res?.orders) ? res.orders : [];
  const stats = res?.stats || {
    total: orders.length,
    pending: orders.filter((o) => o.status === 'pending').length,
    revenue: orders.filter((o) => o.status !== 'cancelled').reduce((sum, o) => sum + (o.totalPrice || 0), 0),
  };
  return { orders, total: res?.total ?? orders.length, pages: res?.pages || 1, stats };
};

const AdminOrders = () => {
  const { can } = useAuth();
  const details = can('orders.details.view');
  const toast = useToast();
  const [data, setData] = useState({ orders: [], total: 0, pages: 1, stats: { total: 0, pending: 0, revenue: 0 } });
  const orders = data.orders;
  const stats = data.stats;
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [exporting, setExporting] = useState(false);
  const request = useRef(0);

  // ფილტრაცია და გვერდები სერვერზე (GET /api/order-list) — ყველა ფილტრი ერთად მუშაობს
  const loadData = useCallback(async ({ silent = false } = {}) => {
    const current = ++request.current;
    if (!silent) setLoading(true);
    try {
      const { data: res } = await api.get('/order-list', {
        params: {
          page,
          limit: PAGE_SIZE,
          ...toParams(filters),
        },
      });
      if (current === request.current) setData(normalizeOrdersResponse(res));
    } catch (err) {
      if (current === request.current) toast({ type: 'error', title: 'შეკვეთების ჩატვირთვა ვერ მოხერხდა' });
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, [filters, page, toast]);

  // მცირე დაყოვნება აკრეფისას, რომ ყოველ სიმბოლოზე მოთხოვნა არ გაიგზავნოს
  useEffect(() => {
    const t = setTimeout(loadData, 300);
    return () => clearTimeout(t);
  }, [loadData]);

  // სტატუსის შეცვლის შემდეგ სია, ფილტრის შედეგი და სტატისტიკა ერთად ახლდება
  const refresh = useCallback(() => loadData({ silent: true }), [loadData]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadFile('/order-export', toParams(filters));
      toast({ title: 'ექსპორტი დასრულდა' });
    } catch (err) {
      const empty = err.response?.data?.code === 'EXPORT_EMPTY';
      toast({ type: empty ? 'info' : 'error', title: empty ? 'შეკვეთები ვერ მოიძებნა' : 'ექსპორტი ვერ მოხერხდა', description: errorText(err) });
    } finally {
      setExporting(false);
    }
  };

  const setFilter = (key) => (e) => {
    setFilters({ ...filters, [key]: e.target.value });
    setPage(1);
  };
  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>შეკვეთები</h1>
          <p>თვალი ადევნეთ და მართეთ შემოსული შეკვეთები</p>
        </div>
        <div className="form-actions">
          {can('orders.export') && (
            <button type="button" className="btn btn-sm" onClick={exportCsv} disabled={exporting}>
              {exporting ? <span className="spinner" /> : <Icon name="download" size={16} />} CSV ექსპორტი
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={() => loadData()} disabled={loading}>
            <Icon name="refresh" size={16} /> განახლება
          </button>
        </div>
      </div>

      <div className="stats">
        <div className="card stat reveal" style={{ '--i': 0 }}>
          <span className="stat-icon"><Icon name="receipt" size={20} /></span>
          <div>
            <span>სულ შეკვეთა</span>
            <strong>{stats.total}</strong>
          </div>
        </div>
        <div className="card stat reveal" style={{ '--i': 1 }}>
          <span className="stat-icon warn"><Icon name="alert" size={20} /></span>
          <div>
            <span>მოლოდინში</span>
            <strong>{stats.pending}</strong>
          </div>
        </div>
        <div className="card stat reveal" style={{ '--i': 2 }}>
          <span className="stat-icon ok"><Icon name="card" size={20} /></span>
          <div>
            <span>შემოსავალი</span>
            <strong>{formatPrice(stats.revenue)}</strong>
          </div>
        </div>
      </div>

      <div className="card filters">
        <div className="filters-grid">
          <Field label="შეკვეთის ნომერი">
            <div className="input-group">
              <span className="input-icon">
                <Icon name="search" size={16} />
              </span>
              <input
                className="input input-sm"
                type="search"
                placeholder="AR-261001-89A95"
                value={filters.orderNumber}
                onChange={setFilter('orderNumber')}
              />
            </div>
          </Field>
          <Field label="კლიენტი">
            <input className="input input-sm" type="search" placeholder="სახელი ან ელ. ფოსტა" value={filters.customer} onChange={setFilter('customer')} />
          </Field>
          <Field label="ტელეფონი">
            <input className="input input-sm" type="text" placeholder="ნომერი..." value={filters.phone} onChange={setFilter('phone')} />
          </Field>
          <Field label="მინ. ჯამი">
            <input className="input input-sm" type="number" placeholder="0" value={filters.minPrice} onChange={setFilter('minPrice')} />
          </Field>
          <Field label="მაქს. ჯამი">
            <input className="input input-sm" type="number" placeholder="∞" value={filters.maxPrice} onChange={setFilter('maxPrice')} />
          </Field>
          <Field label="სტატუსი">
            <select className="select input-sm" value={filters.status} onChange={setFilter('status')}>
              <option value="">ყველა</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {statusLabels[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="გადახდის მეთოდი">
            <select className="select input-sm" value={filters.paymentMethod} onChange={setFilter('paymentMethod')}>
              <option value="">ყველა</option>
              {Object.entries(paymentMethodLabels).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </Field>
          <Field label="გადახდის სტატუსი">
            <select className="select input-sm" value={filters.paymentStatus} onChange={setFilter('paymentStatus')}>
              <option value="">ყველა</option>
              {Object.entries(paymentStatusLabels).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </Field>
          <Field label="თარიღიდან">
            <input className="input input-sm" type="date" value={filters.from} onChange={setFilter('from')} />
          </Field>
          <Field label="თარიღამდე">
            <input className="input input-sm" type="date" value={filters.to} onChange={setFilter('to')} />
          </Field>
        </div>
        {hasFilters && (
          <div className="filters-actions">
            <span className="muted" style={{ marginRight: 'auto', fontSize: 13, alignSelf: 'center' }}>
              ნაპოვნია {data.total} შეკვეთა
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setFilters(emptyFilters);
                setPage(1);
              }}
            >
              <Icon name="x" size={16} /> გასუფთავება
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <Loader />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>შეკვეთა</th>
                <th>კლიენტი</th>
                <th>მისამართი</th>
                <th className="right">ჯამი</th>
                <th>გადახდა</th>
                <th>სტატუსი</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o, i) => (
                <tr
                  key={o._id}
                  className={details ? 'clickable' : ''}
                  style={{ animationDelay: `${Math.min(i, 15) * 25}ms` }}
                  onClick={(e) => details && !e.target.closest('a, button') && setSelected(o)}
                >
                  <td className="nowrap">
                    {details ? (
                      <button type="button" className="row-link strong" onClick={() => setSelected(o)} aria-haspopup="dialog">
                        {orderLabel(o)}
                      </button>
                    ) : (
                      <strong>{orderLabel(o)}</strong>
                    )}
                    <span className="sub">{shortDate(o.createdAt)}</span>
                  </td>
                  <td>
                    <span className="strong">
                      {o.customerInfo.firstName} {o.customerInfo.lastName}
                    </span>
                    <span className="sub">{o.customerInfo.phone}</span>
                  </td>
                  <td style={{ fontSize: 13 }}>
                    {o.customerInfo.address.city}, {o.customerInfo.address.street}
                  </td>
                  <td className="right strong nowrap">{formatPrice(o.totalPrice)}</td>
                  <td>
                    {o.payment?.status ? (
                      <span className={`pill ${paymentStatusPill[o.payment.status] || 'pill-neutral'}`}>
                        {paymentMethodLabels[o.payment.method]} · {paymentStatusLabels[o.payment.status]}
                      </span>
                    ) : (
                      <span className="muted">-</span>
                    )}
                    {o.payment?.refundRequired && (
                      <span className="pill pill-danger" style={{ marginTop: 4, display: 'flex', width: 'fit-content' }}>
                        საჭიროა დაბრუნება
                      </span>
                    )}
                  </td>
                  <td>
                    <span className={`pill ${statusPill[o.status]}`}>{statusLabels[o.status]}</span>
                  </td>
                </tr>
              ))}
              {orders.length === 0 && (
                <tr>
                  <td colSpan="6" className="empty">
                    {filters.orderNumber
                      ? `შეკვეთა ნომრით „${filters.orderNumber}" ვერ მოიძებნა`
                      : 'შეკვეთები ვერ მოიძებნა'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} totalPages={data.pages} onChange={setPage} />
      {selected && <OrderModal id={selected._id} title={orderLabel(selected)} onClose={() => setSelected(null)} onChanged={refresh} />}
    </div>
  );
};

export default AdminOrders;
