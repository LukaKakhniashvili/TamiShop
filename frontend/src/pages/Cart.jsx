import { Link } from 'react-router-dom';
import api from '../api/axios';
import CartLines from '../components/CartLines';
import Icon from '../components/Icon';
import { PromoForm, Totals } from '../components/OrderSummary';
import { LazyRail } from '../components/home/HomeSections';
import { Alert, EmptyState } from '../components/ui';
import { useCart } from '../context/CartContext';
import { useConfirm } from '../context/UIContext';
import useSeo from '../hooks/useSeo';
import { t } from '../i18n';

const Cart = () => {
  const { items, totalItems, quote, quoteError, refreshQuote, clearCart, loginRequired } = useCart();
  const confirm = useConfirm();
  useSeo({ title: t('კალათა'), noindex: true });

  if (!items.length) {
    return (
      <div className="container page">
        <h1 className="sr-only">{t('კალათა')}</h1>
        <EmptyState icon="cart" title={t('კალათა ცარიელია')} text={t('დაამატეთ პროდუქტი და ის აქ გამოჩნდება.')}>
          <Link to="/products" className="btn btn-primary">{t('კატალოგის ნახვა')}</Link>
        </EmptyState>
      </div>
    );
  }
  const clear = async () => {
    if (await confirm({ title: t('კალათის გასუფთავება?'), message: t('ყველა პროდუქტი წაიშლება კალათიდან.'), confirmText: t('გასუფთავება') })) clearCart();
  };
  // თავსებადი აქსესუარები კალათის პირველი პროდუქტებისთვის
  const ids = [...new Set(items.map((i) => i.productId))].slice(0, 3);

  return (
    <div className="container page">
      <div className="page-header">
        <h1 className="page-title">{t('კალათა')}</h1>
        <div className="form-actions">
          <Link to="/products" className="btn btn-ghost btn-sm">
            <Icon name="arrowLeft" size={16} /> {t('ყიდვის გაგრძელება')}
          </Link>
          <button type="button" className="btn btn-ghost btn-sm" onClick={clear}>
            <Icon name="trash" size={16} /> {t('გასუფთავება')}
          </button>
        </div>
      </div>
      <div className="split">
        <div className="card card-pad">
          {quote?.hasIssues && <Alert type="warning">{t('ზოგიერთი პროდუქტის მარაგი ან ხელმისაწვდომობა შეიცვალა. შეამოწმეთ მონიშნული პროდუქტები.')}</Alert>}
          <CartLines />
        </div>
        <aside className="card card-pad summary">
          <h2 className="card-title">{t('შეკვეთა')} · {t('{n} ნივთი', { n: totalItems })}</h2>
          <PromoForm promo={quote?.promo} />
          {loginRequired && <Alert type="info">{t('კალათის გამოსაყენებლად შედით ანგარიშში.')}</Alert>}
          {quote ? <Totals quote={quote} /> : quoteError || loginRequired ? null : <div className="skeleton" style={{ height: 120 }} />}
          {quoteError && (
            <Alert>
              {t('ფასების გადამოწმება ვერ მოხერხდა.')}{' '}
              <button type="button" className="link" onClick={refreshQuote}>{t('თავიდან ცდა')}</button>
            </Alert>
          )}
          {quote?.hasIssues || quote?.orderIssue ? (
            <button type="button" className="btn btn-primary btn-lg btn-block" disabled>
              {t('შეკვეთის გაფორმება')}
            </button>
          ) : (
            <Link to="/checkout" className="btn btn-primary btn-lg btn-block">
              {t('შეკვეთის გაფორმება')} <Icon name="arrowRight" size={18} />
            </Link>
          )}
        </aside>
      </div>
      <div className="rails">
        <LazyRail
          title={t('შეიძლება დაგჭირდეთ')}
          cacheKey={ids.join(',')}
          load={(signal) =>
            Promise.all(ids.map((id) => api.get(`/product-related/${id}`, { signal }).then((r) => r.data.compatible, () => []))).then((lists) => [
              ...new Map(lists.flat().filter((p) => p.inStock && !items.some((i) => i.productId === p._id)).map((p) => [p._id, p])).values(),
            ])
          }
        />
      </div>
    </div>
  );
};
export default Cart;
