import { useSearchParams } from 'react-router-dom';
import Breadcrumbs from '../components/Breadcrumbs';
import ProductListing from '../components/catalog/ProductListing';
import useSeo, { breadcrumbLd } from '../hooks/useSeo';
import { t } from '../i18n';

const Catalog = () => {
  const [params] = useSearchParams();
  const search = params.get('search');
  const title = search ? t('ძიების შედეგები') : params.get('new') ? t('ახალი პროდუქტები') : params.get('deals') ? t('განსაკუთრებული შეთავაზებები') : t('ყველა პროდუქტი');
  const crumbs = [{ name: t('კატალოგი') }];
  useSeo({ title: search ? `${search} - ${t('ძიება')}` : title, path: '/products', noindex: Boolean(search), jsonLd: breadcrumbLd(crumbs) });
  return (
    <div className="container page">
      <Breadcrumbs items={crumbs} />
      <ProductListing title={title} />
    </div>
  );
};
export default Catalog;
