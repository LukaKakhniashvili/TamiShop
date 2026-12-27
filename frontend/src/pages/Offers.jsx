import { useEffect } from 'react';
import api from '../api/axios';
import Breadcrumbs from '../components/Breadcrumbs';
import Countdown from '../components/Countdown';
import ProductListing from '../components/catalog/ProductListing';
import ProductRail from '../components/home/ProductRail';
import { useRequest } from '../hooks/useRequest';
import useSeo, { breadcrumbLd } from '../hooks/useSeo';
import { t } from '../i18n';

const Offers = () => {
  const campaigns = useRequest((signal) => api.get('/campaign-list', { signal }).then((r) => r.data));
  const crumbs = [{ name: t('შეთავაზებები') }];
  useSeo({ title: t('შეთავაზებები'), path: '/offers', jsonLd: breadcrumbLd(crumbs) });
  useEffect(() => {
    if (campaigns.data && window.location.hash) document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView();
  }, [campaigns.data]);
  return (
    <div className="container page">
      <Breadcrumbs items={crumbs} />
      <div className="rails">
        {(campaigns.data || []).map((c) => (
          <ProductRail key={c._id} id={c.slug} title={c.title} text={c.description} aside={c.endsAt && <Countdown to={c.endsAt} />} products={c.products} to={`/products?campaign=${encodeURIComponent(c.slug)}`} />
        ))}
      </div>
      <ProductListing fixed={{ discounted: 'true' }} title={t('ფასდაკლებული პროდუქტები')} emptyText={t('ამ ეტაპზე ფასდაკლებული პროდუქტები არ არის.')} />
    </div>
  );
};
export default Offers;
