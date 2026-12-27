import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api, { errorText, saveOrderToken } from '../api/axios';
import PaymentModal from '../components/checkout/PaymentModal';
import { BankOptions } from '../components/checkout/PaymentOptions';
import Icon from '../components/Icon';
import Img from '../components/Img';
import { Alert, EmptyState, Loader, formatPrice } from '../components/ui';
import { paymentMethodLabels, paymentStatusLabels, paymentStatusPill, statusLabels, statusPill } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useConfirm, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import useSeo from '../hooks/useSeo';
import { t } from '../i18n';
import { longDateTime as dateTime } from '../utils/date';
import LoadError from './LoadError';

export const orderNumber = (o) => o.orderNumber || `#${o._id.slice(-6).toUpperCase()}`;
const TRACK = ['pending', 'processing', 'shipped', 'completed'];
const TRACK_LABELS = { pending: t('მიღებულია'), processing: t('მუშავდება'), shipped: t('გაგზავნილია'), completed: t('ჩაბარებულია') };

/** რა ეტაპზეა შეკვეთა მომხმარებლისთვის: ok | pending | failed | cancelled */
const outcome = (o) => {
  if (o.status === 'cancelled') return 'cancelled';
  if (o.payment?.method !== 'card' || o.payment.status === 'paid' || o.payment.status === 'refunded') return 'ok';
  return o.payment.status === 'failed' || o.payment.status === 'cancelled' ? 'failed' : 'pending';
};
const HERO = {
  ok: { icon: 'check', title: t('შეკვეთა მიღებულია') },
  pending: { icon: 'clock', title: t('შეკვეთა გადახდას ელოდება'), text: t('შეკვეთა დადასტურდება, როცა ბანკი გადახდას დაადასტურებს.') },
  failed: { icon: 'alert', title: t('გადახდა ვერ შესრულდა'), text: t('შეკვეთა შენახულია — შეგიძლიათ გადახდა თავიდან სცადოთ.') },
  cancelled: { icon: 'x', title: t('შეკვეთა გაუქმებულია') },
};

const PayAgain = ({ order, onPaid, onChanged }) => {
  const { data: options } = useRequest((signal) => api.get('/order-checkout-options', { signal }).then((r) => r.data));
  const [bankId, setBankId] = useState(order.payment.provider || '');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const toast = useToast();
  const close = useCallback(() => {
    setOpen(false);
    onChanged();
  }, [onChanged]);
  const card = options?.paymentMethods.find((m) => m.id === 'card');
  const bank = options?.banks.find((b) => b.id === bankId && b.mode);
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
    <section className="card card-pad form-stack">
      <h2 className="card-title">{t('გადახდა')}</h2>
      {card && !card.enabled && <Alert type="warning">{t('ბარათით გადახდა დროებით მიუწვდომელია')}</Alert>}
      {card?.enabled && <BankOptions banks={options.banks} value={bankId} onChange={setBankId} />}
      <div className="form-actions">
        {card?.enabled && (
          <button type="button" className="btn btn-primary" disabled={!bank || busy} onClick={() => setOpen(true)}>
            <Icon name="lock" size={17} /> {t('გადახდა')} · {formatPrice(order.totalPrice)}
          </button>
        )}
        <button type="button" className="btn" onClick={onChanged} disabled={busy}>
          <Icon name="refresh" size={16} /> {t('სტატუსის განახლება')}
        </button>
        <button type="button" className="btn btn-ghost" onClick={cancel} disabled={busy}>
          {t('შეკვეთის გაუქმება')}
        </button>
      </div>
      {open && bank && <PaymentModal order={order} bank={bank} onClose={close} onPaid={onPaid} onExpired={close} />}
    </section>
  );
};

const Tracking = ({ order }) => {
  const at = Object.fromEntries((order.statusHistory || []).map((h) => [h.status, h.at]));
  const current = TRACK.indexOf(order.status);
  return (
    <ol className="tracking">
      {TRACK.map((s, i) => (
        <li key={s} className={i <= current ? 'done' : ''} aria-current={i === current ? 'step' : undefined}>
          <span className="dot">{i <= current && <Icon name="check" size={14} strokeWidth={3} />}</span>
          <strong>{TRACK_LABELS[s]}</strong>
          {i <= current && (at[s] || i === 0) && <time dateTime={at[s] || order.createdAt}>{dateTime(at[s] || order.createdAt)}</time>}
        </li>
      ))}
    </ol>
  );
};

const Row = ({ label, children }) =>
  children ? (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  ) : null;

/** შეკვეთის გვერდი: დადასტურება გაფორმების შემდეგ, თვალყურის დევნება, გადახდის გაგრძელება. სტუმარი შემოდის წერილის ბმულით (?token=) */
const Order = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const token = params.get('token');
  useState(() => token && saveOrderToken(id, token));
  useEffect(() => {
    if (token) navigate(`/order/${id}`, { replace: true, state: location.state }); // ტოკენი მისამართის ზოლში და ისტორიაში არ რჩება
  }, [token]);
  useSeo({ title: t('შეკვეთა'), noindex: true });

  const { data: order, error, reload, setData } = useRequest(
    async (signal) => {
      const { data } = await api.get(`/order-details/${id}`, { signal });
      if (outcome(data) !== 'pending' || !data.payment.sessionId) return data;
      return (await api.get(`/payment-status/${id}`, { signal })).data.order; // სერვერი ამოწმებს ბანკთან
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
  const isCod = payment.method === 'cod';
  const showHero = location.state?.placed || state !== 'ok';
  const text = state === 'ok' ? (isCod ? t('გადაიხდით კურიერთან, შეკვეთის მიღებისას.') : t('გადახდა წარმატებით შესრულდა.')) : HERO[state].text;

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
          {location.state?.placed && order.isGuest && c.email && <p className="muted">{t('შეკვეთის ბმულს მიიღებთ ელ. ფოსტაზე: {email}', { email: c.email })}</p>}
        </div>
      ) : (
        <div className="page-header">
          <h1 className="page-title">
            {t('შეკვეთა')} {orderNumber(order)}
          </h1>
          <span className={`pill ${statusPill[order.status]}`}>{statusLabels[order.status]}</span>
        </div>
      )}
      {payment.refundRequired && <Alert type="warning">{t('გადახდა შესრულდა უკვე გაუქმებულ შეკვეთაზე — თანხა დაგიბრუნდებათ.')}</Alert>}
      {['pending', 'failed'].includes(state) && <PayAgain order={order} onPaid={setData} onChanged={reload} />}
      {state === 'ok' && (
        <section className="card card-pad">
          <h2 className="card-title">{t('შეკვეთის მდგომარეობა')}</h2>
          <Tracking order={order} />
        </section>
      )}

      <div className="confirmation-grid">
        <section className="card card-pad">
          <h2 className="card-title">
            <Icon name="truck" size={18} /> {t('მიწოდება')}
          </h2>
          <dl className="summary-details">
            <Row label={t('მიმღები')}>{c.recipient?.name ? `${c.recipient.name} · ${c.recipient.phone}` : `${c.firstName} ${c.lastName} · ${c.phone}`}</Row>
            <Row label={t('მისამართი')}>{[c.address.city, c.address.street, c.address.details, c.address.postalCode].filter(Boolean).join(', ')}</Row>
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
            <Row label={t('ტრანზაქცია')}>{payment.transactionId}</Row>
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
                </div>
                <strong>{formatPrice(i.price * i.quantity)}</strong>
              </li>
            ))}
          </ul>
          {discounts.bundle > 0 && <div className="summary-row discount"><span>{t('კომპლექტი')}</span><strong>−{formatPrice(discounts.bundle)}</strong></div>}
          {discounts.promo > 0 && <div className="summary-row discount"><span>{t('პრომოკოდი')} {discounts.promoCode}</span><strong>−{formatPrice(discounts.promo)}</strong></div>}
          <div className="summary-row"><span>{t('მიწოდება')}</span><strong>{delivery.cost > 0 ? formatPrice(delivery.cost) : t('უფასო')}</strong></div>
          <div className="summary-total"><span>{t('ჯამი')}</span><strong>{formatPrice(order.totalPrice)}</strong></div>
        </section>
      </div>
      <div className="confirmation-actions">
        {user && <Link to="/profile?tab=orders" className="btn">{t('ჩემი შეკვეთები')}</Link>}
        <Link to="/products" className="btn btn-primary">{t('ყიდვის გაგრძელება')}</Link>
      </div>
    </div>
  );
};
export default Order;
