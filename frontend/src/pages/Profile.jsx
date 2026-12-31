import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import AddressFields, { addressPayload, placeOf, savedAddressLine, validateAddress } from '../components/checkout/AddressFields';
import Icon from '../components/Icon';
import Overlay from '../components/Overlay';
import PhoneVerification from '../components/PhoneVerification';
import ProductCard from '../components/ProductCard';
import { Alert, EmptyState, Field, Loader, PasswordInput, ProductGridSkeleton, Submit, Tabs, getInitials } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { useStore } from '../context/StoreContext';
import { useConfirm, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import useSeo from '../hooks/useSeo';
import { t } from '../i18n';
import { longDate } from '../utils/date';
import { PHONE_RE, hasPhone } from '../utils/phone';
import { clearViewed, getViewedIds } from '../utils/activity';
import LoadError from './LoadError';
import EmailChange from './account/EmailChange';
import Marketing from './account/Marketing';
import Notifications from './account/Notifications';
import Offers from './account/Offers';
import Orders from './account/Orders';
import Overview from './account/Overview';
import Returns from './account/Returns';
import { PASSWORD_HINT, PASSWORD_RE } from './Password';
import { WishlistGrid } from './Wishlist';

const useSave = () => {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const save = async (request, title) => {
    setSaving(true);
    try {
      await request();
      if (title) toast({ title });
      return true;
    } catch (err) {
      toast({ type: 'error', title: errorText(err) });
      return false;
    } finally {
      setSaving(false);
    }
  };
  return [saving, save];
};

/** ტელეფონი იცვლება მხოლოდ SMS კოდით — ცალკე ფანჯარაში; მანამდე ძველი ნომერი მოქმედებს */
const Phone = () => {
  const { user } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const registered = hasPhone(user);
  const title = registered ? t('ნომრის ცვლილება') : t('ნომრის დამატება');
  return (
    <section className="card card-pad phone-card">
      <Icon name="phone" size={20} />
      <div>
        <h2>{t('ტელეფონის ნომერი')}</h2>
        <p>
          {registered ? user.phone : <span className="muted">{t('ნომერი დამატებული არ არის. შეკვეთისთვის ის აუცილებელია.')}</span>}
          {registered && user.phoneVerified && <span className="pill pill-success">{t('დადასტურებულია')}</span>}
        </p>
        {user.phoneVerifiedAt && <small className="muted">{t('დადასტურდა')}: {longDate(user.phoneVerifiedAt)}</small>}
      </div>
      <button type="button" className="btn" onClick={() => setOpen(true)}>{title}</button>
      <Overlay open={open} onClose={() => setOpen(false)} side="center" title={title} className="phone-modal">
        {registered && <p className="muted phone-current">{t('მიმდინარე ნომერი: {phone}. ის უცვლელი დარჩება, სანამ ახალს არ დაადასტურებთ.', { phone: user.phone })}</p>}
        <PhoneVerification
          autoFocus
          label={registered ? t('ახალი ტელეფონის ნომერი') : undefined}
          onVerified={(updated) => {
            setOpen(false);
            toast({ title: t('ტელეფონის ნომერი დადასტურდა'), description: updated.phone });
          }}
        />
      </Overlay>
    </section>
  );
};

const Info = () => {
  const { user, updateProfile } = useAuth();
  const [saving, save] = useSave();
  const [form, setForm] = useState({ firstName: user.firstName || '', lastName: user.lastName || '' });
  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  return (
    <>
    <form
      className="card card-pad form-stack"
      onSubmit={(e) => {
        e.preventDefault();
        save(() => updateProfile(form), t('პროფილი შენახულია'));
      }}
    >
      <div className="form-grid">
        <Field label={t('სახელი')} required>
          <input className="input" name="firstName" value={form.firstName} onChange={onChange} autoComplete="given-name" required />
        </Field>
        <Field label={t('გვარი')}>
          <input className="input" name="lastName" value={form.lastName} onChange={onChange} autoComplete="family-name" />
        </Field>
      </div>
      <div className="form-actions">
        <Submit loading={saving}>{t('ცვლილებების შენახვა')}</Submit>
      </div>
    </form>
    <section className="card card-pad form-stack">
      <h2 className="card-title">{t('ელ. ფოსტა')}</h2>
      <EmailChange />
    </section>
    <Phone />
    </>
  );
};

const EMPTY_ADDRESS = { label: '', firstName: '', lastName: '', phone: '', instructions: '', isDefault: false };

const AddressForm = ({ address, places, onSaved }) => {
  const [form, setForm] = useState(() => ({ ...EMPTY_ADDRESS, ...Object.fromEntries(Object.keys(EMPTY_ADDRESS).map((k) => [k, address[k] ?? EMPTY_ADDRESS[k]])), ...placeOf(address, places) }));
  const [errors, setErrors] = useState({});
  const [saving, save] = useSave();
  const setFields = (values) => {
    setForm((f) => ({ ...f, ...values }));
    setErrors({});
  };
  const setField = (name, value) => setFields({ [name]: value });
  const field = (name) => ({ name, value: form[name] || '', onChange: (e) => setField(name, e.target.value), className: `input ${errors[name] ? 'is-invalid' : ''}` });
  const submit = async (e) => {
    e.preventDefault();
    const found = { ...validateAddress(form), ...(form.phone && !PHONE_RE.test(form.phone.trim()) ? { phone: t('შეიყვანეთ სწორი ტელეფონის ნომერი') } : {}) };
    setErrors(found);
    if (Object.keys(found).length) return;
    await save(async () => {
      const body = { ...Object.fromEntries(Object.keys(EMPTY_ADDRESS).map((k) => [k, form[k]])), ...addressPayload(form) };
      const { data } = await (address._id ? api.put(`/address-update/${address._id}`, body) : api.post('/address-create', body));
      onSaved(data);
    }, t('მისამართი შენახულია'));
  };
  return (
    <form className="form-stack" onSubmit={submit} noValidate>
      <div className="form-grid">
        <Field label={t('დასახელება')}>
          <input {...field('label')} placeholder={t('მაგ. სახლი')} maxLength={40} />
        </Field>
        <Field label={t('ტელეფონის ნომერი')} error={errors.phone}>
          <input {...field('phone')} type="tel" autoComplete="tel" />
        </Field>
        <Field label={t('მიმღების სახელი')}>
          <input {...field('firstName')} maxLength={100} />
        </Field>
        <Field label={t('მიმღების გვარი')}>
          <input {...field('lastName')} maxLength={100} />
        </Field>
        <AddressFields places={places} form={form} errors={errors} field={field} setFields={setFields} />
        <Field label={t('კომენტარი კურიერისთვის')} className="span-2">
          <textarea {...field('instructions')} className="textarea" rows={2} maxLength={500} />
        </Field>
      </div>
      <label className="check">
        <input type="checkbox" checked={form.isDefault} onChange={(e) => setField('isDefault', e.target.checked)} />
        <span>{t('ძირითადი მისამართი')}</span>
      </label>
      <Submit loading={saving}>{t('შენახვა')}</Submit>
    </form>
  );
};

const Addresses = () => {
  const confirm = useConfirm();
  const [, save] = useSave();
  const [editing, setEditing] = useState(null);
  const { data, error, reload, setData } = useRequest((signal) => Promise.all([api.get('/address-list', { signal }), api.get('/order-checkout-options', { signal })]).then(([a, o]) => ({ addresses: a.data, places: { cities: o.data.cities, regions: o.data.regions } })));
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loader />;
  const update = (addresses) => setData({ ...data, addresses });
  const remove = async (a) => {
    if (await confirm({ title: t('მისამართის წაშლა?'), message: savedAddressLine(a, data.places) })) save(async () => update((await api.delete(`/address-delete/${a._id}`)).data));
  };
  return (
    <>
      <div className="address-grid">
        {data.addresses.map((a) => (
          <article className="card card-pad" key={a._id}>
            <h2 className="card-title">
              {a.label || a.city} {a.isDefault && <span className="pill pill-neutral no-dot">{t('ძირითადი')}</span>}
            </h2>
            <p>{savedAddressLine(a, data.places)}</p>
            {(a.firstName || a.phone) && <p className="muted">{[[a.firstName, a.lastName].filter(Boolean).join(' '), a.phone].filter(Boolean).join(' · ')}</p>}
            <div className="form-actions">
              <button type="button" className="btn btn-sm" onClick={() => setEditing(a)}>{t('შეცვლა')}</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(a)}>{t('წაშლა')}</button>
            </div>
          </article>
        ))}
        <button type="button" className="address-add" onClick={() => setEditing({})}>
          <Icon name="plus" size={22} /> {t('მისამართის დამატება')}
        </button>
      </div>
      <Overlay open={Boolean(editing)} onClose={() => setEditing(null)} side="center" title={editing?._id ? t('მისამართის შეცვლა') : t('ახალი მისამართი')}>
        {editing && (
          <AddressForm
            address={editing}
            places={data.places}
            onSaved={(list) => {
              update(list);
              setEditing(null);
            }}
          />
        )}
      </Overlay>
    </>
  );
};

const Viewed = () => {
  const [ids, setIds] = useState(getViewedIds);
  const { data, error, reload } = useRequest((signal) => (ids.length ? api.get('/product-by-ids', { params: { ids: ids.join(',') }, signal }).then((r) => r.data) : Promise.resolve([])), ids.join(','));
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <ProductGridSkeleton count={4} />;
  const products = data.filter((p) => !p.unavailable);
  if (!products.length) return <EmptyState icon="eye" title={t('ნანახი პროდუქტები ჯერ არ არის')} />;
  return (
    <>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => {
          clearViewed();
          setIds([]);
        }}
      >
        <Icon name="trash" size={15} /> {t('ისტორიის გასუფთავება')}
      </button>
      <div className="product-grid">
        {products.map((p) => (
          <ProductCard key={p._id} product={p} />
        ))}
      </div>
    </>
  );
};

const PREFERENCES = [
  { key: 'orderUpdates', label: t('შეკვეთის სტატუსის ცვლილება') },
  { key: 'sms', label: t('SMS შეკვეთის სტატუსზე (როცა სერვისი ხელმისაწვდომია)') },
];
const Preferences = () => {
  const { user, updateProfile } = useAuth();
  const [saving, save] = useSave();
  const prefs = user.notificationPreferences || {};
  return (
    <>
    <div className="card card-pad form-stack">
      <h2 className="card-title">{t('შეკვეთის შეტყობინებები')}</h2>
      <p className="muted">{t('რას მიიღებთ. შეკვეთის დადასტურება, გადახდა, დაბრუნება და უსაფრთხოების შეტყობინება ყოველთვის იგზავნება.')}</p>
      {PREFERENCES.map((n) => (
        <label className="switch" key={n.key}>
          <input type="checkbox" checked={Boolean(prefs[n.key])} disabled={saving} onChange={(e) => save(() => updateProfile({ notificationPreferences: { [n.key]: e.target.checked } }), t('შენახულია'))} />
          <span className="track" /> {n.label}
        </label>
      ))}
    </div>
    <Marketing />
    </>
  );
};

const Security = () => {
  const { user, changePassword } = useAuth();
  const [saving, save] = useSave();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    if (!PASSWORD_RE.test(next)) return setError(PASSWORD_HINT);
    setError('');
    if (await save(() => changePassword({ currentPassword: current || undefined, newPassword: next }), t('პაროლი შეიცვალა'))) {
      setCurrent('');
      setNext('');
    }
    return undefined;
  };
  return (
    <form className="card card-pad form-stack narrow" onSubmit={submit}>
      <h2 className="card-title">{user.hasPassword === false ? t('პაროლის დაყენება') : t('პაროლის შეცვლა')}</h2>
      <Alert>{error}</Alert>
      {user.hasPassword !== false && (
        <Field label={t('მიმდინარე პაროლი')}>
          <PasswordInput value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" />
        </Field>
      )}
      <Field label={t('ახალი პაროლი')} hint={PASSWORD_HINT}>
        <PasswordInput value={next} onChange={(e) => setNext(e.target.value)} required autoComplete="new-password" />
      </Field>
      <Submit loading={saving}>{t('შენახვა')}</Submit>
    </form>
  );
};

const SECTIONS = {
  overview: { label: t('მიმოხილვა'), icon: 'home', view: Overview },
  info: { label: t('პირადი ინფორმაცია'), icon: 'user', view: Info },
  orders: { label: t('ჩემი შეკვეთები'), icon: 'receipt', view: Orders },
  returns: { label: t('დაბრუნებები'), icon: 'refresh', view: Returns },
  notifications: { label: t('შეტყობინებები'), icon: 'bell', view: Notifications, feature: 'notifications' },
  offers: { label: t('ჩემი შეთავაზებები'), icon: 'gift', view: Offers, feature: 'promotions' },
  wishlist: { label: t('სურვილები'), icon: 'heart', view: WishlistGrid, feature: 'wishlist' },
  addresses: { label: t('მისამართები'), icon: 'pin', view: Addresses },
  viewed: { label: t('ბოლოს ნანახი'), icon: 'eye', view: Viewed },
  preferences: { label: t('გამოწერები'), icon: 'mail', view: Preferences },
  security: { label: t('უსაფრთხოება'), icon: 'lock', view: Security },
};

const Profile = () => {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const { features } = useStore().settings;
  const { unread } = useNotifications();
  const visible = Object.entries(SECTIONS).filter(([, s]) => !s.feature || features[s.feature]);
  const tab = visible.some(([id]) => id === params.get('tab')) ? params.get('tab') : 'overview';
  const { view: View, label } = SECTIONS[tab];
  useSeo({ title: label, noindex: true });
  return (
    <div className="container page">
      <div className="card profile-head">
        <span className="avatar avatar-lg">{getInitials(user)}</span>
        <div>
          <h1>
            {user.firstName} {user.lastName}
          </h1>
          <p>{user.email}</p>
        </div>
      </div>
      <Tabs active={tab} onChange={(id) => setParams(id === 'overview' ? {} : { tab: id })} tabs={visible.map(([id, s]) => ({ id, label: s.label, icon: s.icon, ...(id === 'notifications' && unread ? { count: unread } : {}) }))} />
      <View />
    </div>
  );
};
export default Profile;
