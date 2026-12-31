import { useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorText } from '../../api/axios';
import Icon from '../../components/Icon';
import { Alert, Loader, formatPrice } from '../../components/ui';
import { useToast } from '../../context/UIContext';
import { useRequest } from '../../hooks/useRequest';
import { lang, t } from '../../i18n';
import { longDate } from '../../utils/date';
import LoadError from '../LoadError';

export const CHANNELS = [['inApp', t('შეტყობინებები ანგარიშში')], ['email', t('ელ. ფოსტა')], ['sms', 'SMS']];
const TOPICS = [['promotional', t('აქციები, შეთავაზებები და კალათის შეხსენება')], ['availability', t('პროდუქტის მარაგში დაბრუნება')], ['priceDrop', t('ფასის შემცირება')]];

/** მარკეტინგული თანხმობა: წინასწარ არაფერია მონიშნული; თითო ცვლილება მაშინვე ინახება და ნებისმიერ დროს უქმდება */
const Consent = () => {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const { data, error, reload, setData } = useRequest((signal) => api.get('/marketing-consent-details', { signal }).then((r) => r.data.consent));
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loader />;
  const change = async (key, value) => {
    setSaving(true);
    try {
      setData((await api.put('/marketing-consent-update', { changes: { [key]: value }, language: lang })).data.consent);
      toast({ title: t('შენახულია') });
    } catch (err) {
      toast({ type: 'error', title: errorText(err) });
    }
    setSaving(false);
  };
  const any = (list) => list.some(([k]) => data[k].granted);
  const row = ([key, label]) => (
    <label className="switch" key={key}>
      <input type="checkbox" checked={data[key].granted} disabled={saving} onChange={(e) => change(key, e.target.checked)} />
      <span className="track" /> <span>{label}{data[key].granted && data[key].at && <small className="muted"> · {longDate(data[key].at)}</small>}</span>
    </label>
  );
  return (
    <section className="card card-pad form-stack">
      <h2 className="card-title">{t('სიახლეები და შეთავაზებები')}</h2>
      <p className="muted">{t('არასავალდებულოა. აირჩიეთ, რისი მიღება გსურთ და სად. ნებისმიერ დროს შეგიძლიათ გამორთოთ; შეკვეთის შეტყობინებებზე ეს არ მოქმედებს.')}</p>
      <fieldset className="form-stack"><legend className="field-label">{t('რა')}</legend>{TOPICS.map(row)}</fieldset>
      <fieldset className="form-stack"><legend className="field-label">{t('სად')}</legend>{CHANNELS.map(row)}</fieldset>
      {any(TOPICS) !== any(CHANNELS) && <Alert type="info">{t('შეტყობინების მისაღებად აირჩიეთ ერთი თემა მაინც და ერთი არხი მაინც.')}</Alert>}
    </section>
  );
};

const Alerts = () => {
  const toast = useToast();
  const { data, setData } = useRequest((signal) => api.get('/product-alert-list', { signal }).then((r) => r.data.items, () => []));
  if (!data?.length) return null;
  const remove = async (id) => {
    try {
      setData((await api.delete(`/product-alert-delete/${id}`)).data.items);
    } catch (err) {
      toast({ type: 'error', title: errorText(err) });
    }
  };
  return (
    <section className="card card-pad form-stack">
      <h2 className="card-title">{t('ჩემი შეხსენებები პროდუქტებზე')}</h2>
      <ul className="alert-list">
        {data.map((a) => (
          <li key={a._id}>
            <span><Link to={`/product/${a.product.slug}${a.variantId ? `?variant=${a.variantId}` : ''}`}>{a.product.name}</Link><small className="muted">{a.kind === 'price_drop' ? t('ფასის შემცირება, ახლა {sum}', { sum: formatPrice(a.product.price) }) : t('პროდუქტის მარაგში დაბრუნება')}</small></span>
            <button type="button" className="icon-btn" onClick={() => remove(a._id)} aria-label={`${a.product.name} - ${t('შეხსენების გაუქმება')}`}><Icon name="x" size={17} /></button>
          </li>
        ))}
      </ul>
    </section>
  );
};

const Marketing = () => <><Consent /><Alerts /></>;
export default Marketing;
