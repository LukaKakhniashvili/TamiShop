import { useCallback, useEffect, useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import Img from '../components/Img';
import Overlay from '../components/Overlay';
import StoreLink from '../components/StoreLink';
import { Alert, Loader, formatPrice } from '../components/ui';
import { paymentMethodLabels, paymentStatusLabels, paymentStatusPill, statusLabels, statusPill } from '../constants';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { longDateTime } from '../utils/date';

// გაგზავნის შემდეგ საქონელი საწყობში აღარ არის: მარაგს მხოლოდ დადასტურებული დაბრუნება აბრუნებს
const AFTER_DISPATCH = ['shipped', 'completed'];
const STOCK_STATE = { reserved: 'დაჯავშნილი', deducted: 'ჩამოწერილი', released: 'რეზერვი გათავისუფლდა', restocked: 'მარაგში დაბრუნდა', not_returned: 'საქონელი არ დაბრუნებულა' };

export const orderLabel = (o) => o.orderNumber || `#${o._id.slice(-6).toUpperCase()}`;

const Row = ({ label, children }) =>
  children || children === 0 ? (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  ) : null;

const Section = ({ icon, title, children }) => (
  <section className="om-section">
    <h3>
      <Icon name={icon} size={17} /> {title}
    </h3>
    {children}
  </section>
);

const actorName = (h) => h.adminName || { customer: 'მომხმარებელი', system: 'სისტემა', admin: 'ადმინისტრატორი' }[h.actor];

const History = ({ order }) => {
  const history = order.statusHistory?.length ? order.statusHistory : [{ status: 'pending', at: order.createdAt }];
  return (
    <ol className="om-history">
      {history.map((h, i) => {
        // ძველ ჩანაწერებში წინა სტატუსი არ ინახებოდა — ის წინა ჩანაწერიდან ჩანს
        const from = h.from || history[i - 1]?.status;
        return (
          <li key={i} className={h.status}>
            <strong>{from ? `${statusLabels[from]} → ${statusLabels[h.status]}` : statusLabels[h.status]}</strong>
            <span>{[longDateTime(h.at), actorName(h)].filter(Boolean).join(' · ')}</span>
          </li>
        );
      })}
    </ol>
  );
};

const Details = ({ order }) => {
  const { customerInfo: c, payment = {}, delivery = {}, discounts = {} } = order;
  const discount = (discounts.bundle || 0) + (discounts.promo || 0);
  return (
    <>
      <div className="om-grid">
        <Section icon="receipt" title="შეკვეთა">
          <dl className="summary-details">
            <Row label="ID"><code>{order._id}</code></Row>
            <Row label="ნომერი">{orderLabel(order)}</Row>
            <Row label="შექმნილია">{longDateTime(order.createdAt)}</Row>
            <Row label="განახლებულია">{longDateTime(order.updatedAt)}</Row>
            <Row label="სტატუსი"><span className={`pill ${statusPill[order.status]}`}>{statusLabels[order.status]}</span></Row>
            <Row label="მარაგი">{STOCK_STATE[order.inventory?.state]}</Row>
          </dl>
        </Section>
        <Section icon="user" title="კლიენტი">
          <dl className="summary-details">
            <Row label="სახელი">{c.firstName}</Row>
            <Row label="გვარი">{c.lastName}</Row>
            <Row label="ელ. ფოსტა">{c.email || order.user?.email}</Row>
            <Row label="ტელეფონი"><a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}>{c.phone}</a></Row>
            <Row label="ანგარიში">{order.isGuest ? 'სტუმარი' : order.user ? order.user.email : 'წაშლილი ანგარიში'}</Row>
          </dl>
        </Section>
        <Section icon="truck" title="მიწოდება">
          <dl className="summary-details">
            <Row label="ქალაქი">{c.address?.city}</Row>
            <Row label="მისამართი">{[c.address?.street, c.address?.details, c.address?.postalCode].filter(Boolean).join(', ')}</Row>
            <Row label="მეთოდი">{[delivery.label, delivery.estimate].filter(Boolean).join(' · ')}</Row>
            <Row label="მიმღები">{c.recipient?.name && `${c.recipient.name} · ${c.recipient.phone}`}</Row>
            <Row label="კომენტარი">{c.instructions}</Row>
          </dl>
        </Section>
        <Section icon="card" title="გადახდა">
          <dl className="summary-details">
            <Row label="მეთოდი">{paymentMethodLabels[payment.method]}</Row>
            <Row label="სტატუსი">{payment.status && <span className={`pill ${paymentStatusPill[payment.status]}`}>{paymentStatusLabels[payment.status]}</span>}</Row>
            <Row label="გადახდილია">{payment.paidAt && longDateTime(payment.paidAt)}</Row>
            <Row label="ბანკი">{payment.provider && `${payment.provider}${payment.mode === 'sandbox' ? ' (სატესტო)' : ''}`}</Row>
            <Row label="ბარათი">{payment.cardLast4 && `•••• ${payment.cardLast4}`}</Row>
            <Row label="ტრანზაქცია">{payment.transactionId}</Row>
            <Row label="შენიშვნა">{payment.failureReason}</Row>
          </dl>
        </Section>
      </div>

      <Section icon="box" title="პროდუქტები">
        <ul className="om-items">
          {order.items.map((i, n) => {
            const saved = i.oldPrice > i.price ? i.oldPrice - i.price : 0;
            return (
              <li key={n}>
                <Img src={i.image} small alt="" />
                <div>
                  <StoreLink slug={i.slug} className="om-name">{i.name}</StoreLink>
                  <span>{[i.variantLabel, i.sku && `SKU: ${i.sku}`].filter(Boolean).join(' · ')}</span>
                  <span>
                    {i.quantity} × {formatPrice(i.price)}
                    {saved > 0 && <em className="save"> ფასდაკლება: −{formatPrice(saved * i.quantity)}</em>}
                  </span>
                </div>
                <strong>{formatPrice(i.price * i.quantity)}</strong>
              </li>
            );
          })}
        </ul>
        <div className="om-totals">
          <div className="summary-row"><span>ქვეჯამი</span><strong>{formatPrice(order.itemsTotal ?? order.items.reduce((s, i) => s + i.price * i.quantity, 0))}</strong></div>
          {discount > 0 && (
            <div className="summary-row discount">
              <span>ფასდაკლება{discounts.promoCode ? ` (პრომოკოდი ${discounts.promoCode})` : ''}</span>
              <strong>−{formatPrice(discount)}</strong>
            </div>
          )}
          <div className="summary-row"><span>მიწოდება</span><strong>{delivery.cost > 0 ? formatPrice(delivery.cost) : 'უფასო'}</strong></div>
          <div className="summary-total"><span>სულ</span><strong>{formatPrice(order.totalPrice)}</strong></div>
        </div>
      </Section>

      <Section icon="clock" title="სტატუსის ისტორია">
        <History order={order} />
      </Section>
    </>
  );
};

/** შეკვეთის სრული დეტალები და სტატუსის მართვა. დაშვებულ მოქმედებებს სერვერი აბრუნებს (allowedTransitions) */
const OrderModal = ({ id, title, onClose, onChanged }) => {
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [saving, setSaving] = useState('');
  const { data: order, error, reload, setData } = useRequest((signal) => api.get(`/order-admin-details/${id}`, { signal }).then((r) => r.data), id);

  const changeStatus = useCallback(
    async (status) => {
      // სხვა ადმინისტრატორმა უკვე შეცვალა — ვაჩვენებთ მიმდინარე მდგომარეობას
      const refreshOnConflict = (err) => {
        if (err.response?.status === 409) {
          reload();
          onChanged();
        }
        throw err;
      };
      setSaving(status);
      const dispatched = AFTER_DISPATCH.includes(order.status);
      try {
        const response = await confirmAction((_, stockReturned) => api.put(`/order-status-update/${id}`, { status, currentStatus: order.status, ...(dispatched ? { stockReturned } : {}) }).catch(refreshOnConflict), {
          level: status === 'cancelled' ? 'confirmation' : 'none',
          title: 'შეკვეთის გაუქმება',
          message: `ნამდვილად გსურთ ${orderLabel(order)}-ის გაუქმება? ${dispatched ? '' : 'მარაგი დაბრუნდება; '}გაუქმება შეუქცევადია და თანხას ავტომატურად არ აბრუნებს.`,
          choice: dispatched ? 'საქონელი ფაქტობრივად დაბრუნდა საწყობში - დაემატოს მარაგს' : undefined,
          confirmText: 'შეკვეთის გაუქმება',
          cancelText: 'დახურვა',
        });
        if (!response) return;
        const { data } = response;
        setData(data);
        toast({ title: status === 'cancelled' ? 'შეკვეთა გაუქმდა' : 'სტატუსი განახლდა', description: `${orderLabel(data)}: ${statusLabels[status]}` });
        onChanged();
      } catch (err) {
        toast({ type: 'error', title: 'სტატუსის განახლება ვერ მოხერხდა', description: errorText(err) });
      } finally {
        setSaving('');
      }
    },
    [id, order, confirmAction, onChanged, reload, setData, toast]
  );
  const cancel = () => changeStatus('cancelled');

  // დაჭერილი ღილაკი შეიძლება გაქრეს — ფოკუსი ფანჯარაში რჩება, რომ Escape და Tab კვლავ მუშაობდეს
  useEffect(() => {
    if (!saving && document.activeElement === document.body) document.querySelector('.order-modal')?.focus();
  }, [saving, order]);

  const allowed = order?.allowedTransitions || [];
  const next = allowed.filter((s) => s !== 'cancelled');
  const footer = allowed.length > 0 && (
    <div className="om-actions">
      {allowed.includes('cancelled') && (
        <button type="button" className="btn btn-danger" onClick={cancel} disabled={Boolean(saving)}>
          {saving === 'cancelled' ? <span className="spinner" /> : <Icon name="x" size={17} />} შეკვეთის გაუქმება
        </button>
      )}
      {next.map((s) => (
        <button key={s} type="button" className="btn btn-primary" onClick={() => changeStatus(s)} disabled={Boolean(saving)}>
          {saving === s && <span className="spinner" />} სტატუსი: {statusLabels[s]} <Icon name="arrowRight" size={17} />
        </button>
      ))}
    </div>
  );

  return (
    <Overlay open onClose={onClose} side="center" className="order-modal" title={`შეკვეთა ${title}`} footer={footer}>
      {error ? (
        <Alert>
          {errorText(error)}{' '}
          <button type="button" className="link" onClick={reload}>თავიდან ცდა</button>
        </Alert>
      ) : !order ? (
        <Loader />
      ) : (
        <>
          {(order.payment?.refundRequired || (order.status === 'cancelled' && order.payment?.status === 'paid')) && (
            <Alert type="warning">შეკვეთა გაუქმებულია, მაგრამ გადახდილია. თანხა ავტომატურად არ ბრუნდება.</Alert>
          )}
          {order.inventory?.reviewReason && <Alert type="warning">შესამოწმებელია: {order.inventory.reviewReason}</Alert>}
          <Details order={order} />
        </>
      )}
    </Overlay>
  );
};
export default OrderModal;
