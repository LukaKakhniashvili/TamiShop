import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../api/axios';
import Breadcrumbs from '../components/Breadcrumbs';
import ProductListing from '../components/catalog/ProductListing';
import { useStore } from '../context/StoreContext';
import { useRequest } from '../hooks/useRequest';
import useSeo, { breadcrumbLd } from '../hooks/useSeo';
import { t } from '../i18n';
import LoadError from './LoadError';

const CategoryPage = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { childrenOf } = useStore();
  const { data: category, error, reload } = useRequest((signal) => api.get(`/category-details/${encodeURIComponent(id)}`, { signal }).then((r) => r.data), id);
  const crumbs = [{ name: t('კატალოგი'), to: '/products' }, ...(category?.breadcrumbs || []).map((c) => ({ name: c.name, to: `/category/${c.slug}` }))];
  useSeo({
    title: category?.name,
    description: category?.description,
    path: category && `/category/${category.slug}`,
    noindex: Boolean(error),
    jsonLd: category && breadcrumbLd(crumbs),
  });

  if (error) return <LoadError error={error} reload={reload} title={t('კატეგორია ვერ მოიძებნა')} />;
  // ძველი ბმულები ID-ით → slug
  if (category && id === category._id) return <Navigate to={`/category/${category.slug}`} replace />;
  const children = category ? childrenOf(category._id) : [];
  // ქვეკატეგორიაზე გადასვლისას არჩეული ფილტრები რჩება; შეუთავსებელს ProductListing ხსნის
  const kept = new URLSearchParams([...params].filter(([k]) => k !== 'page' && k !== 'category')).toString();

  return (
    <div className="container page">
      <Breadcrumbs items={category ? crumbs : [{ name: '…' }]} />
      <ProductListing key={id} fixed={{ category: id }} title={category?.name || '…'} emptyText={t('ამ კატეგორიაში პროდუქტები ჯერ არ არის.')}>
        {category?.description && <p className="catalog-desc">{category.description}</p>}
        {children.length > 0 && (
          <nav className="subcats" aria-label={t('ქვეკატეგორიები')}>
            {children.map((c) => (
              <Link key={c._id} to={{ pathname: `/category/${c.slug}`, search: kept }}>
                {c.name} <small>{c.productCount}</small>
              </Link>
            ))}
          </nav>
        )}
      </ProductListing>
    </div>
  );
};
export default CategoryPage;
