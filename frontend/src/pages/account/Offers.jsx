import { Link } from 'react-router-dom';
import api from '../../api/axios';
import { EmptyState, Loader, formatPrice } from '../../components/ui';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/UIContext';
import { useRequest } from '../../hooks/useRequest';
import { t } from '../../i18n';
import { longDate } from '../../utils/date';
import LoadError from '../LoadError';

const value = (o) => (o.type === 'free_delivery' ? t('უფასო მიწოდება') : o.type === 'percent' ? `-${o.value}%` : `-${formatPrice(o.value)}`);
/** პირადი შეთავაზებები. ფასდაკლებას კალათაში სერვერი ამოწმებს და ითვლის */
const Offers = () => {
  const { promoCode, setPromoCode } = useCart();
  const toast = useToast();
  const { data, error, reload } = useRequest((signal) => api.get('/offer-list', { signal }).then((r) => r.data.items));
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loader />;
  if (!data.length) return <EmptyState icon="gift" title={t('პირადი შეთავაზება ჯერ არ გაქვთ')} text={t('როცა გამოჩნდება, აქ ნახავთ.')}><Link to="/offers" className="btn btn-primary">{t('ყველა აქცია')}</Link></EmptyState>;
  const apply = (o) => { setPromoCode(o.code); toast({ title: t('შეთავაზება კალათას დაემატა'), action: { to: '/cart', label: t('კალათა') } }); };
  return (
    <ul className="offer-grid">
      {data.map((o) => {
        const scope = [...o.categories.map((c) => ({ ...c, to: `/category/${c.slug}` })), ...o.brands.map((b) => ({ ...b, to: `/brand/${b.slug}` })), ...o.products.map((p) => ({ ...p, to: `/product/${p.slug}` }))];
        return (
          <li key={o._id} className="card card-pad form-stack">
            <strong className="offer-value">{value(o)}</strong>
            <h2 className="card-title">{o.title}</h2>
            {o.description && <p>{o.description}</p>}
            <ul className="muted offer-terms">
              {o.minOrderTotal > 0 && <li>{t('შეკვეთა მინიმუმ {sum}', { sum: formatPrice(o.minOrderTotal) })}</li>}
              {o.maxDiscount > 0 && <li>{t('ფასდაკლება მაქსიმუმ {sum}', { sum: formatPrice(o.maxDiscount) })}</li>}
              {o.minQuantity > 1 && <li>{t('მინიმუმ {n} ნივთი', { n: o.minQuantity })}</li>}
              {o.firstOrderOnly && <li>{t('მხოლოდ პირველ შეკვეთაზე')}</li>}
              {o.endsAt && <li>{t('მოქმედებს {date}-მდე', { date: longDate(o.endsAt) })}</li>}
            </ul>
            {scope.length > 0 && <div className="chips">{scope.map((s) => <Link key={s.to} className="chip" to={s.to}>{s.name}</Link>)}</div>}
            {o.automatic ? <p className="save">{t('ავტომატურად მოქმედებს კალათაში')}</p> : promoCode === o.code ? <Link to="/cart" className="btn">{t('დამატებულია - კალათაში გადასვლა')}</Link> : <button type="button" className="btn btn-primary" onClick={() => apply(o)}>{t('შეთავაზების გამოყენება')}</button>}
          </li>
        );
      })}
    </ul>
  );
};
export default Offers;
