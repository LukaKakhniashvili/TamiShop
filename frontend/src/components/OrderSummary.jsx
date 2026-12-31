import { useState } from 'react';
import { useCart } from '../context/CartContext';
import { useStore } from '../context/StoreContext';
import { t } from '../i18n';
import Icon from './Icon';
import { formatPrice } from './ui';

export const PromoForm = ({ promo }) => {
  const { promoCode, setPromoCode } = useCart();
  const { settings } = useStore();
  const [value, setValue] = useState('');
  if (!settings.features.promotions && !promoCode) return null;
  if (promoCode) {
    return (
      <div className="promo">
        <span className="chip">
          <Icon name="tag" size={14} /> {promoCode.toUpperCase()}
          <button type="button" onClick={() => setPromoCode('')} aria-label={t('პრომოკოდის მოხსნა')}>
            <Icon name="x" size={14} />
          </button>
        </span>
        {promo && !promo.valid && <p className="field-error" role="alert">{t(promo.message)}</p>}
        {promo?.valid && <p className="save" role="status">{t('პრომოკოდი გააქტიურდა')}</p>}
      </div>
    );
  }
  return (
    <form
      className="promo input-row"
      onSubmit={(e) => {
        e.preventDefault();
        setPromoCode(value.trim());
        setValue('');
      }}
    >
      <input className="input input-sm" value={value} onChange={(e) => setValue(e.target.value)} placeholder={t('პრომოკოდი')} aria-label={t('პრომოკოდი')} maxLength={30} autoCapitalize="characters" />
      <button type="submit" className="btn btn-sm" disabled={!value.trim()}>
        {t('გამოყენება')}
      </button>
    </form>
  );
};

const Row = ({ label, value, className = '' }) => (
  <div className={`summary-row ${className}`}>
    <span>{label}</span>
    <strong>{value}</strong>
  </div>
);

/** თითო ფასდაკლება ცალკე ხაზზე; ძველ შეკვეთას სია არ აქვს, მხოლოდ კოდი და ჯამი */
export const Promotions = ({ items, total, code = '' }) => {
  if (!items?.length) return total > 0 ? <Row className="discount" label={`${t('პრომოკოდი')} ${code}`} value={`−${formatPrice(total)}`} /> : null;
  return items.filter((p) => p.amount > 0).map((p) => <Row key={p.code} className="discount" label={p.title || `${t('პრომოკოდი')} ${p.code}`} value={`−${formatPrice(p.amount)}`} />);
};

/** თანხების ჩაშლა სერვერის გათვლიდან (cart-quote) */
export const Totals = ({ quote, children }) => (
  <div aria-live="polite">
    <Row label={t('პროდუქტები')} value={formatPrice(quote.originalTotal)} />
    {quote.productDiscount > 0 && <Row className="discount" label={t('ფასდაკლება')} value={`−${formatPrice(quote.productDiscount)}`} />}
    {quote.bundles.map((b) => (
      <Row key={b.bundleId} className="discount" label={`${t('კომპლექტი')}: ${b.title}`} value={`−${formatPrice(b.amount)}`} />
    ))}
    <Promotions items={quote.promotions} total={quote.promoDiscount} />
    <Row label={quote.delivery?.type === 'pickup' ? t('გატანა') : t('მიწოდება')} value={!quote.delivery ? '-' : quote.delivery.baseCost > 0 ? formatPrice(quote.delivery.baseCost) : t('უფასო')} />
    {quote.delivery?.discount > 0 && <Row className="discount" label={t('მიწოდების ფასდაკლება')} value={`−${formatPrice(quote.delivery.discount)}`} />}
    {children}
    <div className="summary-total">
      <span>{t('ჯამი')}</span>
      <strong>{formatPrice(quote.total)}</strong>
    </div>
    {quote.orderIssue && (
      <p className="field-error" role="alert">
        {t('შეკვეთის მინიმალური თანხაა {sum}', { sum: formatPrice(quote.orderIssue.amount) })}
      </p>
    )}
  </div>
);
