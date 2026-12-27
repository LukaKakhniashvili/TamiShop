import { useState } from 'react';
import { useCart } from '../context/CartContext';
import { t } from '../i18n';
import Icon from './Icon';
import { formatPrice } from './ui';

export const PromoForm = ({ promo }) => {
  const { promoCode, setPromoCode } = useCart();
  const [value, setValue] = useState('');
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

/** თანხების ჩაშლა სერვერის გათვლიდან (cart-quote) */
export const Totals = ({ quote, children }) => (
  <div aria-live="polite">
    <Row label={t('პროდუქტები')} value={formatPrice(quote.originalTotal)} />
    {quote.productDiscount > 0 && <Row className="discount" label={t('ფასდაკლება')} value={`−${formatPrice(quote.productDiscount)}`} />}
    {quote.bundles.map((b) => (
      <Row key={b.bundleId} className="discount" label={`${t('კომპლექტი')}: ${b.title}`} value={`−${formatPrice(b.amount)}`} />
    ))}
    {quote.promoDiscount > 0 && <Row className="discount" label={t('პრომოკოდი')} value={`−${formatPrice(quote.promoDiscount)}`} />}
    <Row label={t('მიწოდება')} value={!quote.delivery ? '—' : quote.delivery.cost > 0 ? formatPrice(quote.delivery.cost) : t('უფასო')} />
    {children}
    <div className="summary-total">
      <span>{t('ჯამი')}</span>
      <strong>{formatPrice(quote.total)}</strong>
    </div>
  </div>
);
