import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import Breadcrumbs from '../components/Breadcrumbs';
import Icon from '../components/Icon';
import Img from '../components/Img';
import { EmptyState, Loader, Price, Stars } from '../components/ui';
import { conditionLabels } from '../constants';
import { useCart } from '../context/CartContext';
import { COMPARE_MAX, useLists } from '../context/ListsContext';
import { useRequest } from '../hooks/useRequest';
import useSeo from '../hooks/useSeo';
import { t } from '../i18n';
import { original } from '../i18n/localize';
import { productImages } from '../utils/image';
import LoadError from './LoadError';

const specKey = (s) => original(s, 'key').trim();
const normalize = (v) => String(v ?? '').trim().toLowerCase();

const Compare = () => {
  const { compare, removeCompare, clearCompare } = useLists();
  const { addToCart } = useCart();
  const [onlyDifferent, setOnlyDifferent] = useState(false);
  useSeo({ title: t('შედარება'), noindex: true });
  const { data, error, reload } = useRequest((signal) => (compare.length ? api.get('/product-by-ids', { params: { ids: compare.join(',') }, signal }).then((r) => r.data) : Promise.resolve([])), compare.join(','), { keep: true });
  if (error) return <LoadError error={error} reload={reload} />;
  const products = (data || []).filter((p) => compare.includes(p._id));

  const rows = [
    { label: t('ბრენდი'), values: products.map((p) => p.brand?.name) },
    { label: t('მდგომარეობა'), values: products.map((p) => conditionLabels[p.condition]) },
    { label: t('გარანტია'), values: products.map((p) => p.warranty) },
    ...[...new Set(products.flatMap((p) => (p.attributeDetails || []).map((a) => a.key)))].map((key) => {
      const found = products.map((p) => p.attributeDetails?.find((a) => a.key === key));
      return { label: found.find(Boolean).label, values: found.map((a) => a?.value) };
    }),
    ...[...new Set(products.flatMap((p) => p.specifications.map(specKey)))].map((key) => {
      const found = products.map((p) => p.specifications.find((s) => specKey(s) === key));
      return { label: (found.find((s) => s?.keyKa) || found.find(Boolean)).key, values: found.map((s) => s?.value) };
    }),
  ]
    .filter((r) => r.values.some(Boolean))
    .map((r) => ({ ...r, different: products.length > 1 && new Set(r.values.map(normalize)).size > 1 }));
  const shown = onlyDifferent ? rows.filter((r) => r.different) : rows;

  return (
    <div className="container page">
      <Breadcrumbs items={[{ name: t('შედარება') }]} />
      <div className="page-header">
        <h1 className="page-title">{t('პროდუქტების შედარება')}</h1>
        {products.length > 0 && (
          <div className="form-actions">
            {products.length > 1 && (
              <label className="switch">
                <input type="checkbox" checked={onlyDifferent} onChange={(e) => setOnlyDifferent(e.target.checked)} />
                <span className="track" /> {t('მხოლოდ განსხვავებები')}
              </label>
            )}
            <button type="button" className="btn btn-sm" onClick={clearCompare}>
              <Icon name="trash" size={16} /> {t('გასუფთავება')}
            </button>
          </div>
        )}
      </div>
      {!compare.length ? (
        <EmptyState icon="compare" title={t('შესადარებელი პროდუქტები არ არის')} text={t('დაამატეთ ერთი კატეგორიის {n}-მდე პროდუქტი სასწორის ღილაკით.', { n: COMPARE_MAX })}>
          <Link to="/products" className="btn btn-primary">{t('კატალოგის ნახვა')}</Link>
        </EmptyState>
      ) : !data ? (
        <Loader />
      ) : (
        <div className="compare-wrap" tabIndex={0} role="region" aria-label={t('შედარების ცხრილი')}>
          <table className="compare">
            <thead>
              <tr>
                <td />
                {products.map((p) => (
                  <th key={p._id} scope="col">
                    <button type="button" className="round-btn" onClick={() => removeCompare(p._id)} aria-label={t('{name} - წაშლა', { name: p.name })}>
                      <Icon name="x" size={16} />
                    </button>
                    <Link to={`/product/${p.slug}`}>
                      <Img src={productImages(p)[0]} small />
                      <span>{p.name}</span>
                    </Link>
                    {p.reviewCount > 0 && <Stars value={p.rating} count={p.reviewCount} />}
                    <Price price={p.price} oldPrice={p.oldPrice} onSale={p.onSale} />
                    {p.unavailable || !p.inStock ? (
                      <span className="pc-stock out">{p.unavailable ? t('აღარ იყიდება') : t('ამოწურულია')}</span>
                    ) : p.variants?.some((v) => v.isActive) ? (
                      <Link to={`/product/${p.slug}`} className="btn btn-sm">{t('ვარიანტის არჩევა')}</Link>
                    ) : (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => addToCart(p)}>
                        <Icon name="cart" size={16} /> {t('კალათაში')}
                      </button>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.label} className={r.different ? 'different' : ''}>
                  <th scope="row">{r.label}</th>
                  {r.values.map((v, i) => (
                    <td key={products[i]._id}>{v || '-'}</td>
                  ))}
                </tr>
              ))}
              {!shown.length && (
                <tr>
                  <td colSpan={products.length + 1} className="muted">{t('განსხვავება არ არის')}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
export default Compare;
