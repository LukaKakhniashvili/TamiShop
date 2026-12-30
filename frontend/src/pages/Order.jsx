import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api, { errorText, saveOrderToken } from '../api/axios';
import PaymentModal from '../components/checkout/PaymentModal';
import { BankOptions } from '../components/checkout/PaymentOptions';
import Icon from '../components/Icon';
import Img from '../components/Img';
import { Alert, EmptyState, Loader, formatPrice } from '../components/ui';
import { addressLine } from '../components/checkout/AddressFields';
import ReorderButton from '../components/ReorderButton';
import { fulfillmentLabels, paymentMethodLabels, paymentStatusLabels, paymentStatusPill, statusLabels, statusPill } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useConfirm, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import useSeo from '../hooks/useSeo';
import { lang, t } from '../i18n';
import { longDate, longDateTime as dateTime } from '../utils/date';
import { downloadFile } from '../utils/download';
import LoadError from './LoadError';

export const orderNumber = (o) => o.orderNumber || `#${o._id.slice(-6).toUpperCase()}`;
const TRACK = { delivery: ['pending', 'processing', 'shipped', 'completed'], pickup: ['pending', 'processing', 'ready', 'completed'] };
const TRACK_LABELS = {
  delivery: { pending: t('მიღებულია'), processing: t('მუშავდება'), shipped: t('გაგზავნილია'), completed: t('ჩაბარებულია') },
  pickup: { pending: t('მიღებულია'), processing: t('მუშავდება'), ready: t('მზადაა გასატანად'), completed: t('გატანილია') },
};
const PAID = ['paid', 'partially_refunded', 'refunded'];

/** რა ეტაპზეა შეკვეთა მომხმარებლისთვის: ok | transfer | pending | failed | cancelled */
const outcome = (o) => {
  if (o.status === 'cancelled') return 'cancelled';
  if (PAID.includes(o.payment?.status)) return 'ok';
  if (o.payment?.method === 'bank_transfer') return 'transfer';
  if (o.payment?.method !== 'card') return 'ok';
  return ['failed', 'cancelled', 'expired'].includes(o.payment.status) ? 'failed' : 'pending';
};
const HERO = {
  ok: { icon: 'check', title: t('შეკვეთა მიღებულია') },
  transfer: { icon: 'clock', title: t('შეკვეთა მიღებულია'), text: t('შეკვეთის დამუშავებას თანხის ჩარიცხვის დადასტურების შემდეგ დავიწყებთ.') },
  pending: { icon: 'clock', title: t('შეკვეთა გადახდას ელოდება'), text: t('შეკვეთა დადასტურდება, როცა ბანკი გადახდას დაადასტურებს.') },
  failed: { icon: 'alert', title: t('გადახდა ვერ შესრულდა'), text: t('შეკვეთა შენახულია - შეგიძლიათ გადახდა თავიდან სცადოთ.') },
  cancelled: { icon: 'x', title: t('შეკვეთა გაუქმებულია') },
};

const CancelOrder = ({ order, onChanged, disabled, className = 'btn btn-ghost' }) => {
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const cancel = async () => {
    if (!(await confirm({ title: t('შეკვეთის გაუქმება?'), confirmText: t('დიახ, გაუქმება'), cancelText: t('არა') }))) return;
    setBusy(true);
    try {
      await api.post(`/order-cancel/${order._id}`, { reason: 'customer_cancelled' });
    } catch (err) {
      toast({ type: 'error', title: errorText(err) });
    }
    setBusy(false);
    onChanged();
  };
  return (
    <button type="button" className={className} onClick={cancel} disabled={busy || disabled}>
      {t('შეკვეთის გაუქმება')}
    </button>
  );
};

const PayAgain = ({ order, onPaid, onChanged }) => {
  const { data: options } = useRequest((signal) => api.get('/order-checkout-options', { signal }).then((r) => r.data));
  const [bankId, setBankId] = useState(order.payment.provider || '');
  const [open, setOpen] = useState(false);
  const close = useCallback(() => {
    setOpen(false);
    onChanged();
  }, [onChanged]);
  const card = options?.paymentMethods.find((m) => m.id === 'card');
  const bank = options?.banks.find((b) => b.id === bankId && b.mode);
  return (
    <section className="card card-pad form-stack">
      <h2 className="card-title">{t('გადახდა')}</h2>
      {card && !card.enabled && <Alert type="warning">{t('ბარათით გადახდა დროებით მიუწვდომელია')}</Alert>}
      {card?.enabled && <BankOptions banks={options.banks} value={bankId} onChange={setBankId} />}
      <div className="form-actions">
        {card?.enabled && (
          <button type="button" className="btn btn-primary" disabled={!bank} onClick={() => setOpen(true)}>
            <Icon name="lock" size={17} /> {t('გადახდა')} · {formatPrice(order.totalPrice)}
          </button>
        )}
        <button type="button" className="btn" onClick={onChanged}>
          <Icon name="refresh" size={16} /> {t('სტატუსის განახლება')}
        </button>
        {order.actions?.cancel !== false && <CancelOrder order={order} onChanged={onChanged} />}
      </div>
      {open && bank && <PaymentModal order={order} bank={bank} onClose={close} onPaid={onPaid} onExpired={close} />}
    </section>
  );
};

const Tracking = ({ order }) => {
  const at = Object.fromEntries((order.statusHistory || []).map((h) => [h.status, h.at]));
  const type = order.delivery?.type === 'pickup' ? 'pickup' : 'delivery';
  const track = TRACK[type];
  // „მზადაა" მიწოდებისას შუალედური ეტაპია
  const current = track.includes(order.status) ? track.indexOf(order.status) : track.indexOf('processing');
  return (
    <ol className="tracking">
      {track.map((s, i) => (
        <li key={s} className={i <= current ? 'done' : ''} aria-current={i === current ? 'step' : undefined}>
          <span className="dot">{i <= current && <Icon name="check" size={14} strokeWidth={3} />}</span>
          <strong>{TRACK_LABELS[type][s]}</strong>
          {i <= current && (at[s] || i === 0) && <time dateTime={at[s] || order.createdAt}>{dateTime(at[s] || order.createdAt)}</time>}
        </li>
      ))}
    </ol>
  );
};

/** მიწოდების დეტალები: რასაც თანამშრომელი უთითებს */
const Shipment = ({ order }) => {
  const f = order.fulfillment || {};
  const detailed = ['in_transit', 'out_for_delivery', 'failed', 'returned'].includes(f.status);
  if (!detailed && !f.trackingNumber && !f.courier && !f.estimatedAt && !f.instructions) return null;
  return (
    <dl className="summary-details">
      <Row label={t('მდგომარეობა')}>{fulfillmentLabels[f.status]}</Row>
      <Row label={t('კურიერი')}>{f.courier}</Row>
      <Row label={t('თვალყურის ნომერი')}>{f.trackingNumber && (f.trackingUrl ? <a className="link" href={f.trackingUrl} target="_blank" rel="noopener noreferrer">{f.trackingNumber}</a> : f.trackingNumber)}</Row>
      <Row label={t('სავარაუდო თარიღი')}>{f.estimatedAt && !f.deliveredAt && longDate(f.estimatedAt)}</Row>
      <Row label={t('ინსტრუქცია')}>{f.instructions}</Row>
    </dl>
  );
};

const Row = ({ label, children }) =>
  children ? (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  ) : null;

/** შეკვეთის გვერდი: დადასტურება გაფორმების შემდეგ, თვალყურის დევნება, გადახდის გაგრძელება. ძველ სტუმრის შეკვეთაზე შემოდიან წერილის ბმულით (?token=) */
const Order = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const toast = useToast();
  const token = params.get('token');
  useState(() => token && saveOrderToken(id, token));
  useEffect(() => {
    if (token) navigate(`/order/${id}`, { replace: true, state: location.state }); // ტოკენი მისამართის ზოლში და ისტორიაში არ რჩება
  }, [token]);
  useSeo({ title: t('შეკვეთა'), noindex: true });

  const { data: order, error, reload, setData } = useRequest(
    async (signal) => {
      const { data } = await api.get(`/order-details/${id}`, { signal });
      if (outcome(data) !== 'pending' || !data.payment.started) return data;
      const { order: checked } = (await api.get(`/payment-status/${id}`, { signal })).data; // სერვერი ამოწმებს ბანკთან
      return { ...checked, actions: PAID.includes(checked.payment?.status) ? (await api.get(`/order-details/${id}`, { signal })).data.actions : data.actions };
    },
    authLoading ? null : `${id}:${user?._id || ''}`,
    { keep: true }
  );

  if (error) {
    if ([401, 403, 404].includes(error.response?.status)) {
      return (
        <div className="container page">
          <EmptyState icon="receipt" title={t('შეკვეთა ვერ მოიძებნა')} text={t('გახსენით ბმული დადასტურების წერილიდან ან შედით ანგარიშზე, რომლითაც შეკვეთა გააფორმეთ.')}>
            {!user && <Link to="/login" state={{ from: `/order/${id}` }} className="btn btn-primary">{t('შესვლა')}</Link>}
          </EmptyState>
        </div>
      );
    }
    return <LoadError error={error} reload={reload} />;
  }
  if (!order) return <Loader />;

  const state = outcome(order);
  const { customerInfo: c, payment = {}, delivery = {}, discounts = {} } = order;
  const pickup = delivery.type === 'pickup' ? delivery.pickup || {} : null;
  const { actions = {} } = order;
  const toastError = (err) => toast({ type: 'error', title: errorText(err) });
  const showHero = location.state?.placed || state !== 'ok';
  const text = state === 'ok' ? (payment.method === 'cod' ? t('გადაიხდით შეკვეთის მიღებისას.') : payment.method === 'card' ? t('გადახდა წარმატებით შესრულდა.') : '') : HERO[state].text;

  return (
    <div className="container page order-page">
      {showHero ? (
        <div className={`confirmation-hero ${state}`}>
          <span className="success-check">
            <Icon name={HERO[state].icon} size={34} strokeWidth={2.5} />
          </span>
          <h1>{HERO[state].title}</h1>
          {text && <p>{text}</p>}
          {state === 'cancelled' && payment.failureReason && <p className="muted">{t(payment.failureReason)}</p>}
          <div className="order-number">
            <span>{t('შეკვეთის ნომერი')}</span>
            <strong>{orderNumber(order)}</strong>
          </div>
        </div>
      ) : (
        <div className="page-header">
          <h1 className="page-title">
            {t('შეკვეთა')} {orderNumber(order)}
          </h1>
          <span className={`pill ${statusPill[order.status]}`}>{statusLabels[order.status]}</span>
        </div>
      )}
      {payment.refundRequired && <Alert type="warning">{t('გადახდა შესრულდა უკვე გაუქმებულ შეკვეთაზე - თანხა დაგიბრუნდებათ.')}</Alert>}
      {state === 'transfer' && payment.instructions && (
        <section className="card card-pad form-stack">
          <h2 className="card-title">{t('გადარიცხვის ინსტრუქცია')}</h2>
          <p className="pre-line">{payment.instructions}</p>
          <p className="muted">{t('დანიშნულებაში მიუთითეთ შეკვეთის ნომერი: {number}', { number: orderNumber(order) })}</p>
        </section>
      )}
      {order.exchangeOf?.returnNumber && <Alert type="info">{t('ეს შეკვეთა შეიქმნა გაცვლის მოთხოვნით {number}', { number: order.exchangeOf.returnNumber })}</Alert>}
      {['pending', 'failed'].includes(state) && order.user && actions.pay !== false && <PayAgain order={order} onPaid={setData} onChanged={reload} />}
      {state === 'ok' && (
        <section className="card card-pad">
          <h2 className="card-title">{t('შეკვეთის მდგომარეობა')}</h2>
          <Tracking order={order} />
          <Shipment order={order} />
        </section>
      )}
      {order.notes?.length > 0 && (
        <section className="card card-pad form-stack">
          <h2 className="card-title">{t('შეტყობინება მაღაზიისგან')}</h2>
          {order.notes.map((n, i) => (
            <p key={i} className="pre-line">{n.text} <time className="muted" dateTime={n.at}>{dateTime(n.at)}</time></p>
          ))}
        </section>
      )}

      <div className="confirmation-grid">
        <section className="card card-pad">
          <h2 className="card-title">
            <Icon name={pickup ? 'pin' : 'truck'} size={18} /> {pickup ? t('გატანა') : t('მიწოდება')}
          </h2>
          <dl className="summary-details">
            <Row label={t('მიმღები')}>{c.recipient?.name ? `${c.recipient.name} · ${c.recipient.phone}` : `${c.firstName} ${c.lastName} · ${c.phone}`}</Row>
            {pickup ? (
              <>
                <Row label={t('გატანის წერტილი')}>{pickup.name}</Row>
                <Row label={t('მისამართი')}>{[pickup.city, pickup.address].filter(Boolean).join(', ')}</Row>
                <Row label={t('სამუშაო საათები')}>{pickup.workingHours}</Row>
                <Row label={t('ტელეფონი')}>{pickup.phone}</Row>
                <Row label={t('ინსტრუქცია')}>{pickup.instructions || delivery.instructions}</Row>
              </>
            ) : (
              <Row label={t('მისამართი')}>{addressLine(c.address || {})}</Row>
            )}
            <Row label={t('კომენტარი')}>{c.instructions}</Row>
            <Row label={t('მეთოდი')}>{delivery.label && t(delivery.label)}</Row>
            <Row label={t('სავარაუდო ვადა')}>{delivery.estimate && t(delivery.estimate)}</Row>
          </dl>
          <h2 className="card-title">
            <Icon name="card" size={18} /> {t('გადახდა')}
          </h2>
          <dl className="summary-details">
            <Row label={t('მეთოდი')}>{paymentMethodLabels[payment.method]}</Row>
            <Row label={t('ბარათი')}>{payment.cardLast4 && `•••• ${payment.cardLast4}`}</Row>
            <Row label={t('სტატუსი')}>{payment.status && <span className={`pill ${paymentStatusPill[payment.status]}`}>{paymentStatusLabels[payment.status]}</span>}</Row>
          </dl>
        </section>
        <section className="card card-pad">
          <h2 className="card-title">
            <Icon name="box" size={18} /> {t('პროდუქტები')}
          </h2>
          <ul className="mini-items">
            {order.items.map((i, n) => (
              <li className="mini-item" key={n}>
                <div className="img">
                  <Img src={i.image} small />
                  <span className="qty">{i.quantity}</span>
                </div>
                <div>
                  <Link className="name" to={`/product/${i.slug || i.product}`}>{i.name}</Link>
                  {i.variantLabel && <span className="unit">{i.variantLabel}</span>}
                  {i.sku && <span className="unit">{t('კოდი: {sku}', { sku: i.sku })}</span>}
                </div>
                <strong>{formatPrice(i.price * i.quantity)}</strong>
              </li>
            ))}
          </ul>
          {discounts.bundle > 0 && <div className="summary-row discount"><span>{t('კომპლექტი')}</span><strong>−{formatPrice(discounts.bundle)}</strong></div>}
          {discounts.exchange > 0 && <div className="summary-row discount"><span>{t('გაცვლის კრედიტი')}</span><strong>−{formatPrice(discounts.exchange)}</strong></div>}
          {discounts.promo > 0 && <div className="summary-row discount"><span>{t('პრომოკოდი')} {discounts.promoCode}</span><strong>−{formatPrice(discounts.promo)}</strong></div>}
          <div className="summary-row"><span>{pickup ? t('გატანა') : t('მიწოდება')}</span><strong>{(delivery.baseCost ?? delivery.cost) > 0 ? formatPrice(delivery.baseCost ?? delivery.cost) : t('უფასო')}</strong></div>
          {delivery.discount > 0 && <div className="summary-row discount"><span>{t('მიწოდების ფასდაკლება')}</span><strong>−{formatPrice(delivery.discount)}</strong></div>}
          <div className="summary-total"><span>{t('ჯამი')}</span><strong>{formatPrice(order.totalPrice)}</strong></div>
          {order.refundedTotal > 0 && <div className="summary-row"><span>{t('დაბრუნებული თანხა')}</span><strong>{formatPrice(order.refundedTotal)}</strong></div>}
        </section>
      </div>
      {order.returnStatus && order.user && <Alert type="info">{t('ამ შეკვეთაზე დაბრუნების მოთხოვნაა.')} <Link className="link" to="/profile?tab=returns">{t('ნახვა')}</Link></Alert>}
      <div className="confirmation-actions">
        <button type="button" className="btn" onClick={() => downloadFile(`/order-document/${order._id}`, `${orderNumber(order).replace('#', '')}.pdf`, { lang }).catch(toastError)}>
          <Icon name="download" size={16} /> {t('ამონაწერი (PDF)')}
        </button>
        {user && order.user && state !== 'pending' && <ReorderButton order={order} className="btn" />}
        {actions.return && <Link className="btn" to={`/profile?tab=returns&order=${order._id}`}>{t('დაბრუნება ან გაცვლა')}</Link>}
        {actions.cancel && !['pending', 'failed'].includes(state) && <CancelOrder order={order} onChanged={reload} />}
        {user && <Link to="/profile?tab=orders" className="btn">{t('ჩემი შეკვეთები')}</Link>}
        <Link to="/products" className="btn btn-primary">{t('ყიდვის გაგრძელება')}</Link>
      </div>
    </div>
  );
};
export default Order;
