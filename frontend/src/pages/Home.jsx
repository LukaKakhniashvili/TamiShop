import { Navigate, useSearchParams } from 'react-router-dom';
import { isFilterParam } from '../components/catalog/params';
import api from '../api/axios';
import Hero from '../components/home/Hero';
import HomeSections from '../components/home/HomeSections';
import { useStore } from '../context/StoreContext';
import { useRequest } from '../hooks/useRequest';
import { BRAND } from '../constants';
import { t } from '../i18n';
import useSeo from '../hooks/useSeo';

const Home = () => {
  const [params] = useSearchParams();
  const name = useStore().settings.general.name || BRAND.name;
  const { data, error } = useRequest((signal) => api.get('/homepage', { signal }).then((r) => r.data.sections));
  useSeo({ path: '/', jsonLd: { '@context': 'https://schema.org', '@type': 'Organization', name, url: window.location.origin } });
  // ძველი ბმულები (/?search=...&page=2) → კატალოგი
  if ([...params.keys()].some((k) => isFilterParam(k) || k === 'page' || k === 'sort')) return <Navigate to={`/products?${params}`} replace />;
  return (
    <div className="container page home">
      <h1 className="sr-only">
        {name} - {t('ელექტრონიკა, აქსესუარები და გაჯეტები')}
      </h1>
      {data ? <HomeSections sections={data} /> : error ? <Hero /> : <div className="hero skeleton" />}
    </div>
  );
};
export default Home;
