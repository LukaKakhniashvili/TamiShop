import { Link } from 'react-router-dom';
import api from '../api/axios';
import Breadcrumbs from '../components/Breadcrumbs';
import ProductCard from '../components/ProductCard';
import { EmptyState, ProductGridSkeleton } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useLists } from '../context/ListsContext';
import { useRequest } from '../hooks/useRequest';
import useSeo from '../hooks/useSeo';
import { t } from '../i18n';
import LoadError from './LoadError';

/** სურვილების პროდუქტები მიმდინარე ფასითა და მარაგით — გვერდისა და ანგარიშისთვის */
export const WishlistGrid = () => {
  const { wishlist, toggleWishlist } = useLists();
  const { data, error, reload } = useRequest((signal) => (wishlist.length ? api.get('/product-by-ids', { params: { ids: wishlist.join(',') }, signal }).then((r) => r.data) : Promise.resolve([])), wishlist.join(','), { keep: true });
  if (error) return <LoadError error={error} reload={reload} />;
  if (!wishlist.length) {
    return (
      <EmptyState icon="heart" title={t('სურვილების სია ცარიელია')} text={t('შეინახეთ მოწონებული პროდუქტები გულის ღილაკით.')}>
        <Link to="/products" className="btn btn-primary">{t('კატალოგის ნახვა')}</Link>
      </EmptyState>
    );
  }
  if (!data) return <ProductGridSkeleton count={4} />;
  return (
    <div className="product-grid">
      {data.filter((p) => wishlist.includes(p._id)).map((p) => (
        <ProductCard key={p._id} product={p} onRemove={toggleWishlist} />
      ))}
    </div>
  );
};

const Wishlist = () => {
  const { user, loading } = useAuth();
  const { wishlist } = useLists();
  useSeo({ title: t('სურვილები'), noindex: true });
  return (
    <div className="container page">
      <Breadcrumbs items={[{ name: t('სურვილები') }]} />
      <div className="page-header">
        <h1 className="page-title">{t('სურვილები')}</h1>
        {!user && !loading && wishlist.length > 0 && (
          <p className="page-subtitle">
            <Link to="/login" state={{ from: '/wishlist' }} className="link">{t('შედით ანგარიშზე')}</Link>, {t('რომ სია ყველა მოწყობილობაზე გქონდეთ.')}
          </p>
        )}
      </div>
      <WishlistGrid />
    </div>
  );
};
export default Wishlist;
