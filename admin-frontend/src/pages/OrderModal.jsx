import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import Img from '../components/Img';
import { ExportButton, Pill, Row, Section } from '../components/list';
import Overlay from '../components/Overlay';
import StoreLink from '../components/StoreLink';
import { Alert, Field, Loader, formatPrice } from '../components/ui';
import {
  exceptionLabels, fulfillmentLabels, fulfillmentPill, paymentMethodLabels, paymentStatusLabels, paymentStatusPill, refundStatusLabels, refundStatusPill, returnStatusLabels, returnStatusPill,
  statusLabels, statusPill, transactionStatusLabels,
} from '../constants';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { useSubmit } from '../hooks/useSubmit';
import { longDateTime } from '../utils/date';
import { bilingual, localized, serverText, useTr } from '../utils/i18n';
import { DateTimeInput } from './fields';
import NotesSection from './NotesSection';
import RefundDialog from './RefundDialog';

const STOCK_STATE = bilingual({ reserved: ['დაჯავშნილი', 'Reserved'], deducted: ['ჩამოწერილი', 'Deducted'], released: ['რეზერვი გათავისუფლდა', 'Reservation released'], restocked: ['მარაგში დაბრუნდა', 'Returned to stock'], not_returned: ['საქონელი არ დაბრუნებულა', 'Goods were not returned'] });
const ACTORS = bilingual({ customer: ['კლიენტი', 'Customer'], system: ['სისტემა', 'System'], admin: ['ადმინისტრატორი', 'Administrator'] });
const shown = (n) => formatPrice(Math.round((n || 0) * 100) / 100);

export const orderLabel = (o) => o.orderNumber || `#${o._id.slice(-6).toUpperCase()}`;

const History = ({ order }) => {
  const history = order.statusHistory?.length ? order.statusHistory : [{ status: 'pending', at: order.createdAt }];
  return (
    <ol className="om-history">
      {history.map((h, i) => {
        // ძველ ჩანაწერებში წინა სტატუსი არ ინახებოდა — ის წინა ჩანაწერიდან ჩანს
        const from = h.from || history[i - 1]?.status;
        return (
          <li key={i} className={h.status}>
            <strong>{from && from !== h.status ? `${statusLabels[from]} → ${statusLabels[h.status]}` : statusLabels[h.status]}</strong>
            <span>{[longDateTime(h.at), h.adminName || ACTORS[h.actor], h.reason].filter(Boolean).join(' · ')}</span>
          </li>
        );
      })}
    </ol>
  );
};

/** კურიერი, თვალყური და ვადები. ხელით მართვა: გარე საკურიერო API არ გამოიყენება */
const ShippingForm = ({ order, onSaved, onCancel }) => {
  const { tr } = useTr();
  const f = order.fulfillment || {};
  const [form, setForm] = useState({ status: '', courier: f.courier || '', trackingNumber: f.trackingNumber || '', trackingUrl: f.trackingUrl || '', dispatchedAt: f.dispatchedAt || '', estimatedAt: f.estimatedAt || '', deliveredAt: f.deliveredAt || '', internalNote: f.internalNote || '', customerNote: f.customerNote || '' });
  const set = (key) => (value) => setForm((prev) => ({ ...prev, [key]: value?.target ? value.target.value : value }));
  const { error, busy, submit } = useSubmit(async () => {
    const { status, ...rest } = form;
    onSaved((await api.put(`/order-shipping-update/${order._id}`, { ...rest, ...(status ? { status } : {}) })).data);
  });
  const input = (name, label, props) => <Field label={label}><input className="input input-sm" value={form[name]} onChange={set(name)} {...props} /></Field>;
  const pickup = order.delivery?.type === 'pickup';
  return (
    <form className="form-stack" onSubmit={submit}>
      <Alert>{error}</Alert>
      <div className="form-grid">
        {order.allowedFulfillment?.length > 0 && (
          <Field label={tr('მიწოდების მდგომარეობა', 'Delivery state')}>
            <select className="select input-sm" value={form.status} onChange={set('status')}>
              <option value="">{fulfillmentLabels[f.status]}</option>
              {order.allowedFulfillment.map((s) => <option key={s} value={s}>{fulfillmentLabels[s]}</option>)}
            </select>
          </Field>
        )}
        {!pickup && input('courier', tr('კურიერი', 'Courier'), { maxLength: 100 })}
        {!pickup && input('trackingNumber', tr('თვალყურის ნომერი', 'Tracking number'), { maxLength: 100 })}
        {!pickup && input('trackingUrl', tr('თვალყურის ბმული', 'Tracking link'), { type: 'url', placeholder: 'https://' })}
        {!pickup && <Field label={tr('გადაეცა კურიერს', 'Handed to courier')}><DateTimeInput value={form.dispatchedAt} onChange={set('dispatchedAt')} /></Field>}
        <Field label={pickup ? tr('სავარაუდო მზადყოფნა', 'Expected ready time') : tr('სავარაუდო ჩაბარება', 'Estimated delivery')}><DateTimeInput value={form.estimatedAt} onChange={set('estimatedAt')} /></Field>
        <Field label={tr('ჩაბარდა', 'Delivered')}><DateTimeInput value={form.deliveredAt} onChange={set('deliveredAt')} /></Field>
      </div>
      <Field label={tr('შენიშვნა კლიენტისთვის', 'Note for the customer')} hint={tr('კლიენტი შეკვეთის გვერდზე დაინახავს', 'Shown on the customer order page')}><input className="input input-sm" maxLength={500} value={form.customerNote} onChange={set('customerNote')} /></Field>
      <Field label={tr('შიდა შენიშვნა', 'Internal note')}><input className="input input-sm" maxLength={500} value={form.internalNote} onChange={set('internalNote')} /></Field>
      <div className="form-actions"><button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{tr('შენახვა', 'Save')}</button><button type="button" className="btn btn-sm" onClick={onCancel}>{tr('გაუქმება', 'Cancel')}</button></div>
    </form>
  );
};

const Shipping = ({ order, onSaved }) => {
  const { tr } = useTr();
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);
  const f = order.fulfillment || {};
  const editable = can('orders.shipping.manage') && !['pending', 'cancelled'].includes(order.status);
  return (
    <Section icon="truck" title={tr('მიწოდების მიმდინარეობა', 'Delivery progress')} action={editable && !editing && <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>{tr('რედაქტირება', 'Edit')}</button>}>
      {editing ? <ShippingForm order={order} onCancel={() => setEditing(false)} onSaved={(next) => { setEditing(false); onSaved(next); }} /> : (
        <dl className="summary-details">
          <Row label={tr('მდგომარეობა', 'State')}><Pill value={f.status} labels={fulfillmentLabels} pills={fulfillmentPill} /></Row>
          <Row label={tr('კურიერი', 'Courier')}>{f.courier}</Row>
          <Row label={tr('თვალყურის ნომერი', 'Tracking number')}>{f.trackingNumber && (f.trackingUrl ? <a className="link" href={f.trackingUrl} target="_blank" rel="noopener noreferrer">{f.trackingNumber}</a> : f.trackingNumber)}</Row>
          <Row label={tr('გადაეცა კურიერს', 'Handed to courier')}>{f.dispatchedAt && longDateTime(f.dispatchedAt)}</Row>
          <Row label={tr('სავარაუდო ჩაბარება', 'Estimated delivery')}>{f.estimatedAt && longDateTime(f.estimatedAt)}</Row>
          <Row label={tr('ჩაბარდა', 'Delivered')}>{f.deliveredAt && longDateTime(f.deliveredAt)}</Row>
          <Row label={tr('შენიშვნა კლიენტისთვის', 'Note for the customer')}>{f.customerNote}</Row>
          <Row label={tr('შიდა შენიშვნა', 'Internal note')}>{f.internalNote}</Row>
        </dl>
      )}
    </Section>
  );
};

export const AssigneeSelect = ({ value, onChange, disabled, placeholder }) => {
  const { tr } = useTr();
  const { data } = useRequest((signal) => api.get('/order-assignee-list', { signal }).then((r) => r.data));
  const known = data?.some((s) => s.id === value);
  return (
    <select className="select input-sm" aria-label={tr('პასუხისმგებელი', 'Assigned to')} value={value || ''} disabled={disabled || !data} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder || tr('არ არის დანიშნული', 'Not assigned')}</option>
      {value && data && !known && <option value={value}>{tr('ყოფილი თანამშრომელი', 'Former employee')}</option>}
      {data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
};

const Details = ({ order, onChange }) => {
  const { tr, lang } = useTr();
  const { can } = useAuth();
  const { customerInfo: c, payment = {}, delivery = {}, discounts = {} } = order;
  const a = c.address || {};
  const { pickup } = delivery;
  const place = lang === 'en' ? [a.areaEn || a.area, a.cityEn || a.city, a.regionEn || a.region] : [a.area, a.city, a.region];
  const discount = (discounts.bundle || 0) + (discounts.promo || 0);
  return (
    <>
      <div className="om-grid">
        <Section icon="receipt" title={tr('შეკვეთა', 'Order')}>
          <dl className="summary-details">
            <Row label="ID"><code>{order._id}</code></Row>
            <Row label={tr('ნომერი', 'Number')}>{orderLabel(order)}</Row>
            <Row label={tr('შექმნილია', 'Created')}>{longDateTime(order.createdAt)}</Row>
            <Row label={tr('განახლებულია', 'Updated')}>{longDateTime(order.updatedAt)}</Row>
            <Row label={tr('სტატუსი', 'Status')}><Pill value={order.status} labels={statusLabels} pills={statusPill} /></Row>
            <Row label={tr('მარაგი', 'Stock')}>{STOCK_STATE[order.inventory?.state]}</Row>
            <Row label={tr('გაცვლა', 'Exchange')}>{order.exchangeOf && <>{tr('შეკვეთის', 'for order')} <Link className="link" to={`/orders?open=${order.exchangeOf.order}`}>{order.exchangeOf.orderNumber}</Link></>}</Row>
            <Row label={tr('პასუხისმგებელი', 'Assigned to')}>
              {can('orders.assign') ? <AssigneeSelect value={order.assignee?.staff} onChange={(staffId) => onChange(() => api.put(`/order-assign/${order._id}`, { staffId: staffId || null }), tr('პასუხისმგებელი შეიცვალა', 'Assignment changed'))} /> : order.assignee?.name}
            </Row>
          </dl>
        </Section>
        <Section icon="user" title={tr('კლიენტი', 'Customer')}>
          <dl className="summary-details">
            <Row label={tr('სახელი', 'First name')}>{c.firstName}</Row>
            <Row label={tr('გვარი', 'Last name')}>{c.lastName}</Row>
            <Row label={tr('ელ. ფოსტა', 'Email')}>{c.email || order.user?.email}</Row>
            <Row label={tr('ტელეფონი', 'Phone')}><a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}>{c.phone}</a></Row>
            <Row label={tr('ანგარიში', 'Account')}>{order.isGuest ? tr('სტუმარი', 'Guest') : order.user ? order.user.email : tr('წაშლილი ანგარიში', 'Deleted account')}</Row>
          </dl>
        </Section>
        <Section icon={pickup ? 'home' : 'truck'} title={pickup ? tr('გატანა', 'Pickup') : tr('მიწოდება', 'Delivery')}>
          <dl className="summary-details">
            <Row label={tr('მეთოდი', 'Method')}>{[localized(delivery, 'label'), localized(delivery, 'estimate')].filter(Boolean).join(' · ')}</Row>
            {pickup ? (
              <>
                <Row label={tr('წერტილი', 'Location')}>{localized(pickup, 'name')}</Row>
                <Row label={tr('მისამართი', 'Address')}>{[localized(pickup, 'city'), localized(pickup, 'address')].filter(Boolean).join(', ')}</Row>
              </>
            ) : (
              <>
                <Row label={tr('ქალაქი', 'City')}>{place.filter(Boolean).join(', ')}</Row>
                <Row label={tr('მისამართი', 'Address')}>{[a.street, a.building && `${tr('შენობა', 'building')} ${a.building}`, a.apartment && `${tr('ბინა', 'apt.')} ${a.apartment}`, a.floor && `${tr('სართული', 'floor')} ${a.floor}`, a.details, a.postalCode].filter(Boolean).join(', ')}</Row>
              </>
            )}
            <Row label={tr('მიმღები', 'Recipient')}>{c.recipient?.name && `${c.recipient.name} · ${c.recipient.phone}`}</Row>
            <Row label={tr('კომენტარი', 'Comment')}>{c.instructions}</Row>
          </dl>
        </Section>
        <Section icon="card" title={tr('გადახდა', 'Payment')}>
          <dl className="summary-details">
            <Row label={tr('მეთოდი', 'Method')}>{localized(payment, 'label') || paymentMethodLabels[payment.method]}</Row>
            <Row label={tr('სტატუსი', 'Status')}>{payment.status && <Pill value={payment.status} labels={paymentStatusLabels} pills={paymentStatusPill} />}</Row>
            <Row label={tr('გადახდილია', 'Paid at')}>{payment.paidAt && longDateTime(payment.paidAt)}</Row>
            <Row label={tr('ბანკი', 'Bank')}>{payment.provider && `${payment.provider}${payment.mode === 'sandbox' ? ` (${tr('სატესტო', 'sandbox')})` : ''}`}</Row>
            <Row label={tr('ბარათი', 'Card')}>{payment.cardLast4 && `•••• ${payment.cardLast4}`}</Row>
            <Row label={tr('ბანკის ნომერი', 'Bank reference')}>{payment.transactionId}</Row>
            <Row label={tr('შენიშვნა', 'Note')}>{serverText(payment.failureReason)}</Row>
            <Row label={tr('დაბრუნებული თანხა', 'Refunded')}>{order.refundedTotal > 0 && shown(order.refundedTotal)}</Row>
          </dl>
        </Section>
      </div>

      <Shipping order={order} onSaved={(next) => onChange(null, tr('შენახულია', 'Saved'), next)} />

      <Section icon="box" title={tr('პროდუქტები', 'Products')}>
        <ul className="om-items">
          {order.items.map((i, n) => {
            const saved = i.oldPrice > i.price ? i.oldPrice - i.price : 0;
            return (
              <li key={n}>
                <Img src={i.image} small alt="" />
                <div>
                  <StoreLink slug={i.slug} className="om-name">{localized(i, 'name')}</StoreLink>
                  <span>{[localized(i, 'variantLabel'), i.sku && `SKU: ${i.sku}`].filter(Boolean).join(' · ')}</span>
                  <span>
                    {i.quantity} × {formatPrice(i.price)}
                    {saved > 0 && <em className="save"> {tr('ფასდაკლება', 'discount')}: −{shown(saved * i.quantity)}</em>}
                  </span>
                </div>
                <strong>{shown(i.price * i.quantity)}</strong>
              </li>
            );
          })}
        </ul>
        <div className="om-totals">
          <div className="summary-row"><span>{tr('ქვეჯამი', 'Subtotal')}</span><strong>{shown(order.itemsTotal ?? order.items.reduce((s, i) => s + i.price * i.quantity, 0))}</strong></div>
          {discount > 0 && <div className="summary-row discount"><span>{tr('ფასდაკლება', 'Discount')}{discounts.promoCode ? ` (${discounts.promoCode})` : ''}</span><strong>−{shown(discount)}</strong></div>}
          {discounts.exchange > 0 && <div className="summary-row discount"><span>{tr('გაცვლის კრედიტი', 'Exchange credit')}</span><strong>−{shown(discounts.exchange)}</strong></div>}
          <div className="summary-row"><span>{tr('მიწოდება', 'Delivery')}</span><strong>{delivery.cost > 0 ? shown(delivery.cost) : tr('უფასო', 'Free')}</strong></div>
          <div className="summary-total"><span>{tr('სულ', 'Total')}</span><strong>{shown(order.totalPrice)}</strong></div>
        </div>
      </Section>

      {(order.transactions?.length > 0 || order.refunds?.length > 0 || order.returns?.length > 0) && (
        <Section icon="card" title={tr('დაკავშირებული ჩანაწერები', 'Related records')}>
          <ul className="plain-list">
            {order.transactions?.map((t) => <li key={t._id}><span>{tr('გადახდა', 'Payment')}</span><Link className="link" to={`/transactions?open=${t._id}`}>{t.number}</Link><Pill value={t.status} labels={transactionStatusLabels} pills={paymentStatusPill} />{t.exception?.at && !t.exception.resolvedAt && <span className="pill pill-danger">{exceptionLabels[t.exception.type]}</span>}<strong>{shown(t.expectedMinor / 100)}</strong></li>)}
            {order.refunds?.map((r) => <li key={r._id}><span>{tr('თანხის დაბრუნება', 'Refund')}</span><Link className="link" to={`/returns?tab=refunds&open=${r._id}`}>{r.number}</Link><Pill value={r.status} labels={refundStatusLabels} pills={refundStatusPill} /><strong>{shown(r.amountMinor / 100)}</strong></li>)}
            {order.returns?.map((r) => <li key={r._id}><span>{r.type === 'exchange' ? tr('გაცვლა', 'Exchange') : tr('დაბრუნება', 'Return')}</span><Link className="link" to={`/returns?open=${r._id}`}>{r.number}</Link><Pill value={r.status} labels={returnStatusLabels} pills={returnStatusPill} /></li>)}
          </ul>
        </Section>
      )}

      <NotesSection notes={order.notes} canAdd={can('orders.notes.manage')} onAdd={(note) => onChange(() => api.post(`/order-note-create/${order._id}`, note), tr('შენიშვნა დაემატა', 'Note added'), null, true)} />

      <Section icon="clock" title={tr('სტატუსის ისტორია', 'Status history')}>
        <History order={order} />
      </Section>
    </>
  );
};

/** შეკვეთის სრული დეტალები და მართვა. დაშვებულ მოქმედებებს სერვერი აბრუნებს (allowedTransitions, allowedFulfillment) */
const OrderModal = ({ id, onClose, onChanged }) => {
  const { tr, lang } = useTr();
  const { can } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [saving, setSaving] = useState('');
  const [refund, setRefund] = useState(false);
  const { data: order, error, reload, setData } = useRequest((signal) => api.get(`/order-admin-details/${id}`, { signal }).then((r) => r.data), id);

  const changeStatus = useCallback(
    async (status) => {
      // სხვა თანამშრომელმა უკვე შეცვალა — ვაჩვენებთ მიმდინარე მდგომარეობას
      const refreshOnConflict = (err) => {
        if (err.response?.status === 409) {
          reload();
          onChanged();
        }
        throw err;
      };
      setSaving(status);
      // გაგზავნის შემდეგ საქონელი საწყობში აღარ არის: მარაგს მხოლოდ დადასტურებული დაბრუნება აბრუნებს
      const dispatched = order.status === 'shipped';
      try {
        const response = await confirmAction((_, stockReturned) => api.put(`/order-status-update/${id}`, { status, currentStatus: order.status, ...(dispatched ? { stockReturned } : {}) }).catch(refreshOnConflict), {
          lang, level: status === 'cancelled' ? 'confirmation' : 'none',
          title: tr('შეკვეთის გაუქმება', 'Cancel the order'),
          message: tr(`ნამდვილად გსურთ ${orderLabel(order)}-ის გაუქმება? ${dispatched ? '' : 'მარაგი დაბრუნდება; '}გაუქმება შეუქცევადია და თანხას ავტომატურად არ აბრუნებს.`, `Cancel ${orderLabel(order)}? ${dispatched ? '' : 'Stock will be released. '}This cannot be undone and does not return the money automatically.`),
          choice: dispatched ? tr('საქონელი ფაქტობრივად დაბრუნდა საწყობში - დაემატოს მარაგს', 'The goods are physically back in the warehouse - add them to stock') : undefined,
          confirmText: tr('შეკვეთის გაუქმება', 'Cancel the order'),
          cancelText: tr('დახურვა', 'Close'),
        });
        if (!response) return;
        const { data } = response;
        setData(data);
        toast({ title: status === 'cancelled' ? tr('შეკვეთა გაუქმდა', 'Order cancelled') : tr('სტატუსი განახლდა', 'Status updated'), description: `${orderLabel(data)}: ${statusLabels[status]}` });
        onChanged();
      } catch (err) {
        toast({ type: 'error', title: tr('სტატუსის განახლება ვერ მოხერხდა', 'Could not update the status'), description: errorText(err) });
      } finally {
        setSaving('');
      }
    },
    [id, order, confirmAction, onChanged, reload, setData, toast, tr, lang]
  );
  /** request — ცვლილება სერვერზე; next — უკვე მიღებული პასუხი; rethrow — შეცდომას ფორმა აჩვენებს */
  const change = async (request, title, next, rethrow) => {
    try {
      setData(next || (await request()).data);
      toast({ title });
      onChanged();
    } catch (err) {
      if (rethrow) throw err;
      toast({ type: 'error', title: tr('ვერ შესრულდა', 'Action failed'), description: errorText(err) });
    }
  };

  // დაჭერილი ღილაკი შეიძლება გაქრეს — ფოკუსი ფანჯარაში რჩება, რომ Escape და Tab კვლავ მუშაობდეს
  useEffect(() => {
    if (!saving && document.activeElement === document.body) document.querySelector('.order-modal')?.focus();
  }, [saving, order]);

  const allowed = order?.allowedTransitions || [];
  const next = allowed.filter((s) => s !== 'cancelled');
  const refundable = order && can('refunds.create') && ['paid', 'partially_refunded'].includes(order.payment?.status);
  const footer = (allowed.length > 0 || refundable) && (
    <div className="om-actions">
      <div className="form-actions">
        {allowed.includes('cancelled') && (
          <button type="button" className="btn btn-danger" onClick={() => changeStatus('cancelled')} disabled={Boolean(saving)}>
            {saving === 'cancelled' ? <span className="spinner" /> : <Icon name="x" size={17} />} {tr('შეკვეთის გაუქმება', 'Cancel the order')}
          </button>
        )}
        {refundable && <button type="button" className="btn" onClick={() => setRefund(true)}>{tr('თანხის დაბრუნება', 'Refund')}</button>}
      </div>
      <div className="form-actions">
        {next.map((s) => (
          <button key={s} type="button" className="btn btn-primary" onClick={() => changeStatus(s)} disabled={Boolean(saving)}>
            {saving === s && <span className="spinner" />} {tr('სტატუსი', 'Status')}: {statusLabels[s]} <Icon name="arrowRight" size={17} />
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <>
      <Overlay open onClose={onClose} side="center" className="order-modal" title={`${tr('შეკვეთა', 'Order')} ${order ? orderLabel(order) : ''}`} footer={footer}>
        {error ? (
          <Alert>
            {errorText(error)}{' '}
            <button type="button" className="link" onClick={reload}>{tr('თავიდან ცდა', 'Try again')}</button>
          </Alert>
        ) : !order ? (
          <Loader />
        ) : (
          <>
            {(order.payment?.refundRequired || (order.status === 'cancelled' && order.payment?.status === 'paid')) && <Alert type="warning">{tr('კლიენტს თანხა უნდა დაუბრუნდეს. დაბრუნება ავტომატურად არ სრულდება.', 'The customer is owed a refund. It is not made automatically.')}</Alert>}
            {order.awaitsPayment && <Alert type="info">{tr('შეკვეთა გადაუხდელია და დამუშავება გადახდის შემდეგ დაიწყება.', 'The order is unpaid. Processing starts after payment.')}</Alert>}
            {order.inventory?.reviewReason && <Alert type="warning">{tr('შესამოწმებელია', 'Needs checking')}: {order.inventory.reviewReason}</Alert>}
            <div className="document-actions">
              <ExportButton url={`/order-admin-document/${id}`} params={{ lang: 'ka' }}>PDF (KA)</ExportButton>
              <ExportButton url={`/order-admin-document/${id}`} params={{ lang: 'en' }}>PDF (EN)</ExportButton>
            </div>
            <Details order={order} onChange={change} />
          </>
        )}
      </Overlay>
      {refund && <RefundDialog orderId={id} orderNumber={orderLabel(order)} onClose={() => setRefund(false)} onDone={() => { setRefund(false); reload(); onChanged(); }} />}
    </>
  );
};
export default OrderModal;
