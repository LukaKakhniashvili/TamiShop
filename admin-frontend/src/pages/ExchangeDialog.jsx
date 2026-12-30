import { useEffect, useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import Img from '../components/Img';
import Overlay from '../components/Overlay';
import { Alert, Field, formatPrice } from '../components/ui';
import { paymentMethodLabels } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { localized, serverText, useTr } from '../utils/i18n';

const variantName = (v) => (v.options || []).map((o) => localized(o, 'value')).join(' / ');

/** ჩანაცვლების შეკვეთა: პროდუქტს თანამშრომელი ირჩევს, თანხებს სერვერი ითვლის */
const ExchangeDialog = ({ request, onClose, onDone }) => {
  const { tr, lang } = useTr();
  const { can } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [search, setSearch] = useState('');
  const [found, setFound] = useState([]);
  const [items, setItems] = useState([]);
  const [method, setMethod] = useState('cod');
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (search.trim().length < 2) return setFound([]);
    const controller = new AbortController();
    const timer = setTimeout(() => api.get('/product-admin-list', { params: { search: search.trim(), limit: 8 }, signal: controller.signal }).then(({ data }) => setFound(data.products), () => {}), 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search]);
  const body = items.map(({ product, variantId, quantity }) => ({ productId: product._id, variantId: variantId || null, quantity }));
  const ready = items.length > 0 && items.every((i) => !i.product.variants?.length || i.variantId);
  const signature = JSON.stringify(body);
  useEffect(() => {
    setQuote(null);
    setError('');
    if (!ready) return undefined;
    let live = true;
    api.post(`/return-exchange-quote/${request._id}`, { items: JSON.parse(signature) }).then(({ data }) => live && setQuote(data), (err) => live && setError(errorText(err)));
    return () => { live = false; };
  }, [signature, ready, request._id]);
  const set = (index, patch) => setItems((prev) => prev.map((i, n) => (n === index ? { ...i, ...patch } : i)));
  const problem = quote?.lines.find((l) => l.issue);
  const create = async () => {
    setError('');
    try {
      const response = await confirmAction((stepUp) => api.post(`/return-exchange-create/${request._id}`, { items: body, paymentMethod: quote.difference > 0 ? method : undefined, expectedDifference: quote.difference, stepUp }), {
        lang, level: 'password', title: tr('გაცვლის შეკვეთა', 'Create the exchange'), confirmText: tr('შეკვეთის შექმნა', 'Create the order'),
        message: quote.difference > 0 ? tr(`კლიენტი დამატებით გადაიხდის ${formatPrice(quote.difference)}.`, `The customer pays an extra ${formatPrice(quote.difference)}.`) : quote.difference < 0 ? tr(`კლიენტს დაუბრუნდება ${formatPrice(-quote.difference)}. დაბრუნება ცალკე უნდა შექმნათ.`, `The customer is owed ${formatPrice(-quote.difference)}. Create that refund separately.`) : tr('დამატებითი გადახდა საჭირო არ არის.', 'No extra payment is needed.'),
      });
      if (!response) return;
      toast({ title: tr('გაცვლის შეკვეთა შეიქმნა', 'Exchange order created'), description: response.data.exchange?.orderNumber });
      onDone();
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <Overlay
      open onClose={onClose} side="center" className="order-modal" title={`${tr('გაცვლა', 'Exchange')}: ${request.number}`}
      footer={<div className="refund-foot"><span>{quote ? <>{tr('დასაბრუნებელი ნივთები', 'Returned items')}: {formatPrice(quote.credit)} · {tr('ახალი', 'new items')}: {formatPrice(quote.total)} · <strong>{tr('სხვაობა', 'difference')}: {formatPrice(quote.difference)}</strong></> : tr('აირჩიეთ ახალი პროდუქტი', 'Choose the new product')}</span><button type="button" className="btn btn-primary" disabled={!quote || Boolean(problem)} onClick={create}>{tr('გაგრძელება', 'Continue')}</button></div>}
    >
      <div className="form-stack">
        <Alert>{error || (problem && `${problem.name}: ${serverText(problem.issue.message)}`)}</Alert>
        {!can('products.view') ? <Alert type="info">{tr('პროდუქტის ასარჩევად საჭიროა პროდუქტების ნახვის უფლება.', 'Choosing a product requires permission to view products.')}</Alert> : (
          <div className="field product-picker">
            <span className="field-label">{tr('ახალი პროდუქტი', 'New product')}</span>
            <input className="input" type="search" data-autofocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr('მოძებნეთ სახელით ან კოდით', 'Search by name or code')} aria-label={tr('პროდუქტის ძებნა', 'Product search')} />
            {found.length > 0 && <ul className="picker-options">{found.map((p) => <li key={p._id}><button type="button" onClick={() => { setItems([...items, { product: p, variantId: '', quantity: 1 }]); setSearch(''); }}><Img src={p.image} small /><span>{localized(p, 'name')}</span><small>{formatPrice(p.price)}</small></button></li>)}</ul>}
          </div>
        )}
        {items.map((i, n) => (
          <div key={n} className="exchange-item">
            <Img src={i.product.image} small alt="" />
            <strong>{localized(i.product, 'name')}</strong>
            {i.product.variants?.length > 0 && (
              <select className="select input-sm" value={i.variantId} aria-label={tr('ვარიანტი', 'Variant')} onChange={(e) => set(n, { variantId: e.target.value })}>
                <option value="">{tr('აირჩიეთ ვარიანტი', 'Choose a variant')}</option>
                {i.product.variants.filter((v) => v.isActive !== false).map((v) => <option key={v._id} value={v._id}>{variantName(v)} · {formatPrice(v.price)}</option>)}
              </select>
            )}
            <input className="input input-sm" type="number" min="1" max="99" value={i.quantity} aria-label={tr('რაოდენობა', 'Quantity')} onChange={(e) => set(n, { quantity: Math.max(1, Number(e.target.value) || 1) })} />
            <button type="button" className="icon-btn danger" aria-label={`${localized(i.product, 'name')} - ${tr('ამოღება', 'remove')}`} onClick={() => setItems(items.filter((_, x) => x !== n))}><Icon name="trash" size={16} /></button>
          </div>
        ))}
        {quote?.difference > 0 && (
          <Field label={tr('სხვაობის გადახდა', 'How the difference is paid')}>
            <select className="select" value={method} onChange={(e) => setMethod(e.target.value)}>{['cod', 'bank_transfer'].map((m) => <option key={m} value={m}>{paymentMethodLabels[m]}</option>)}</select>
          </Field>
        )}
      </div>
    </Overlay>
  );
};
export default ExchangeDialog;
