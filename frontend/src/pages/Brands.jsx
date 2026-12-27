import { useParams } from 'react-router-dom';
import api from '../api/axios';
import BrandTile from '../components/BrandTile';
import Breadcrumbs from '../components/Breadcrumbs';
import ProductListing from '../components/catalog/ProductListing';
import { EmptyState, Loader } from '../components/ui';
import { useRequest } from '../hooks/useRequest';
import useSeo, { breadcrumbLd } from '../hooks/useSeo';
import { t } from '../i18n';
import LoadError from './LoadError';

export const Brands = () => {
  const { data, error, reload } = useRequest((signal) => api.get('/brand-list', { signal }).then((r) => r.data));
  const crumbs = [{ name: t('ბრენდები') }];
  useSeo({ title: t('ბრენდები'), path: '/brands', jsonLd: breadcrumbLd(crumbs) });
  if (error) return <LoadError error={error} reload={reload} />;
  return (
    <div className="container page">
      <Breadcrumbs items={crumbs} />
      <h1 className="page-title">{t('ბრენდები')}</h1>
      {!data ? (
        <Loader />
      ) : data.length ? (
        <div className="brand-grid">
          {data.map((b) => (
            <BrandTile key={b._id} brand={b} />
          ))}
        </div>
      ) : (
        <EmptyState icon="tag" title={t('ბრენდები ჯერ არ არის')} />
      )}
    </div>
  );
};

export const BrandPage = () => {
  const { slug } = useParams();
  const { data: brand, error, reload } = useRequest((signal) => api.get(`/brand-details/${encodeURIComponent(slug)}`, { signal }).then((r) => r.data), slug);
  const crumbs = [{ name: t('ბრენდები'), to: '/brands' }, { name: brand?.name || '…', to: `/brand/${slug}` }];
  useSeo({ title: brand?.name, description: brand?.description, path: `/brand/${slug}`, noindex: Boolean(error), jsonLd: brand && breadcrumbLd(crumbs) });
  if (error) return <LoadError error={error} reload={reload} title={t('ბრენდი ვერ მოიძებნა')} />;
  return (
    <div className="container page">
      <Breadcrumbs items={crumbs} />
      <ProductListing key={slug} fixed={{ brand: slug }} title={brand?.name || '…'}>
        {brand?.description && <p className="catalog-desc">{brand.description}</p>}
      </ProductListing>
    </div>
  );
};
