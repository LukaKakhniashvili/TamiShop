import { Navigate, useSearchParams } from 'react-router-dom';
import { isFilterParam } from '../components/catalog/params';
import Hero from '../components/home/Hero';
import { PopularBrands, PopularCategories, ProductSections, ServiceBenefits } from '../components/home/HomeSections';
import { BRAND } from '../constants';
import { t } from '../i18n';
import useSeo from '../hooks/useSeo';

const Home = () => {
  const [params] = useSearchParams();
  useSeo({ path: '/', jsonLd: { '@context': 'https://schema.org', '@type': 'Organization', name: BRAND.name, url: window.location.origin } });
  // ძველი ბმულები (/?search=...&page=2) → კატალოგი
  if ([...params.keys()].some((k) => isFilterParam(k) || k === 'page' || k === 'sort')) return <Navigate to={`/products?${params}`} replace />;
  return (
    <div className="container page home">
      <h1 className="sr-only">
        {BRAND.name} - {t('ელექტრონიკა, აქსესუარები და გაჯეტები')}
      </h1>
      <Hero />
      <PopularCategories />
      <ServiceBenefits />
      <ProductSections />
      <PopularBrands />
    </div>
  );
};
export default Home;
