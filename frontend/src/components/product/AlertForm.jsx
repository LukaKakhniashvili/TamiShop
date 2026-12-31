import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api, { errorText } from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useStore } from '../../context/StoreContext';
import { useRequest } from '../../hooks/useRequest';
import { lang, t } from '../../i18n';
import { CHANNELS } from '../../pages/account/Marketing';
import Icon from '../Icon';
import { Alert } from '../ui';

const TEXT = {
  back_in_stock: { open: t('შემატყობინეთ, როცა დაბრუნდება'), done: t('შეგატყობინებთ, როცა პროდუქტი მარაგში დაბრუნდება') },
  price_drop: { open: t('შემატყობინეთ ფასის შემცირებაზე'), done: t('შეგატყობინებთ, როცა ფასი შემცირდება') },
};
/** მოთხოვნა ერთ პროდუქტზე. არხი წინასწარ მონიშნული არ არის; უკვე მიცემული თანხმობა კი ჩანს */
const AlertForm = ({ product, variant, kind }) => {
  const { user } = useAuth();
  const { alerts } = useStore().settings;
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState({});
  const [state, setState] = useState({ busy: false, error: '', done: false });
  const enabled = alerts?.[kind === 'price_drop' ? 'priceDrop' : 'backInStock'];
  const { data } = useRequest((signal) => Promise.all([api.get('/product-alert-list', { signal }), api.get('/marketing-consent-details', { signal })]).then(([a, c]) => ({ alerts: a.data.items, consent: c.data.consent })), user && enabled ? product._id : null);
  if (!enabled) return null;
  if (!user) return <Link className="btn btn-ghost btn-sm alert-open" to="/login" state={{ from: location.pathname + location.search }}><Icon name="bell" size={17} /> {TEXT[kind].open}</Link>;
  const exists = data?.alerts.some((a) => a.kind === kind && a.product._id === product._id && (a.variantId || null) === (variant?._id || null));
  if (state.done || exists) return <p className="save alert-open" role="status"><Icon name="check" size={17} /> {TEXT[kind].done}</p>;
  if (!open) return <button type="button" className="btn btn-ghost btn-sm alert-open" onClick={() => setOpen(true)}><Icon name="bell" size={17} /> {TEXT[kind].open}</button>;
  const agreed = CHANNELS.filter(([k]) => data?.consent[k].granted);
  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: '', done: false });
    try {
      await api.post('/product-alert-create', { productId: product._id, variantId: variant?._id, kind, consent: chosen, language: lang });
      setState({ busy: false, error: '', done: true });
    } catch (err) {
      setState({ busy: false, error: errorText(err), done: false });
    }
  };
  return (
    <form className="card card-pad form-stack alert-form" onSubmit={submit}>
      <strong>{TEXT[kind].open}</strong>
      <Alert>{state.error}</Alert>
      <fieldset className="form-stack">
        <legend className="field-label">{t('სად მოგწეროთ?')}</legend>
        {CHANNELS.map(([key, label]) => (agreed.some(([k]) => k === key) ? <span key={key} className="save"><Icon name="check" size={15} /> {label}</span> : <label key={key} className="check"><input type="checkbox" checked={Boolean(chosen[key])} onChange={(e) => setChosen({ ...chosen, [key]: e.target.checked })} /><span>{label}</span></label>))}
      </fieldset>
      <small className="muted">{t('მონიშვნით ეთანხმებით ამ არხით შეტყობინების მიღებას. გაუქმება: პროფილი, გამოწერები.')}</small>
      <div className="form-actions"><button type="submit" className="btn btn-primary btn-sm" disabled={state.busy || (!agreed.length && !Object.values(chosen).some(Boolean))}>{t('შეხსენების ჩართვა')}</button><button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>{t('გაუქმება')}</button></div>
    </form>
  );
};
export default AlertForm;
