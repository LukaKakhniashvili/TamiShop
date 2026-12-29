import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import AddressFields, { validateAddress } from '../components/checkout/AddressFields';
import Icon from '../components/Icon';
import Overlay from '../components/Overlay';
import PhoneVerification from '../components/PhoneVerification';
import ProductCard from '../components/ProductCard';
import { Alert, EmptyState, Field, Loader, PasswordInput, ProductGridSkeleton, Submit, Tabs, formatPrice, getInitials } from '../components/ui';
import { paymentMethodLabels, paymentStatusLabels, paymentStatusPill, statusLabels, statusPill } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useConfirm, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import useSeo from '../hooks/useSeo';
import { t } from '../i18n';
import { longDate } from '../utils/date';
import { PHONE_RE, hasPhone } from '../utils/phone';
import { clearViewed, getViewedIds } from '../utils/activity';
import LoadError from './LoadError';
import { orderNumber } from './Order';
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
        <Field label={t('ელ. ფოსტა')} className="span-2">
          <input className="input" value={user.email} readOnly disabled />
        </Field>
      </div>
      <div className="form-actions">
        <Submit loading={saving}>{t('ცვლილებების შენახვა')}</Submit>
      </div>
    </form>
    <Phone />
    </>
  );
};

const Orders = () => {
  const { data: orders, error, reload } = useRequest((signal) => api.get('/order-my-list', { signal }).then((r) => r.data));
  if (error) return <LoadError error={error} reload={reload} />;
  if (!orders) return <Loader />;
  if (!orders.length) {
    return (
      <EmptyState icon="receipt" title={t('შეკვეთები ჯერ არ გაქვთ')} text={t('როცა პირველ შეკვეთას გააფორმებთ, ის აქ გამოჩნდება.')}>
        <Link to="/products" className="btn btn-primary">{t('კატალოგის ნახვა')}</Link>
      </EmptyState>
    );
  }
  return orders.map((o) => (
    <article key={o._id} className="card order-card">
      <div className="order-top">
        <div>
          <h2 className="id">
            <Link to={`/order/${o._id}`}>{t('შეკვეთა')} {orderNumber(o)}</Link>
          </h2>
          <div className="date">{longDate(o.createdAt)}</div>
        </div>
        <div className="pills">
          {o.payment?.status && (
            <span className={`pill ${paymentStatusPill[o.payment.status] || 'pill-neutral'}`}>
              {paymentMethodLabels[o.payment.method]} · {paymentStatusLabels[o.payment.status]}
            </span>
          )}
          {o.payment?.refundRequired && <span className="pill pill-warning">{t('თანხა დაგიბრუნდებათ')}</span>}
          <span className={`pill ${statusPill[o.status] || 'pill-neutral'}`}>{statusLabels[o.status] || o.status}</span>
        </div>
      </div>
      <div className="order-lines">
        {o.items.map((it, i) => (
          <div key={i}>
            <span>
              {it.name} {it.variantLabel && `(${it.variantLabel})`} <span className="muted">× {it.quantity}</span>
            </span>
            <span>{formatPrice(it.price * it.quantity)}</span>
          </div>
        ))}
      </div>
      <div className="order-total">
        <Link to={`/order/${o._id}`} className="btn btn-sm">{t('დეტალები')}</Link>
        <span>{formatPrice(o.totalPrice)}</span>
      </div>
    </article>
  ));
};

const EMPTY_ADDRESS = { label: '', firstName: '', lastName: '', phone: '', city: '', street: '', details: '', postalCode: '', isDefault: false };

const AddressForm = ({ address, cities, onSaved }) => {
  const [form, setForm] = useState({ ...EMPTY_ADDRESS, ...address });
  const [errors, setErrors] = useState({});
  const [saving, save] = useSave();
  const setField = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };
  const field = (name) => ({ name, value: form[name] || '', onChange: (e) => setField(name, e.target.value), className: `input ${errors[name] ? 'is-invalid' : ''}` });
  const submit = async (e) => {
    e.preventDefault();
    const found = { ...validateAddress(form), ...(form.phone && !PHONE_RE.test(form.phone.trim()) ? { phone: t('შეიყვანეთ სწორი ტელეფონის ნომერი') } : {}) };
    setErrors(found);
    if (Object.keys(found).length) return;
    await save(async () => {
      const { data } = await (address._id ? api.put(`/address-update/${address._id}`, form) : api.post('/address-create', form));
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
        <AddressFields cities={cities} form={form} errors={errors} field={field} setField={setField} />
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
  const { data, error, reload, setData } = useRequest((signal) => Promise.all([api.get('/address-list', { signal }), api.get('/order-checkout-options', { signal })]).then(([a, o]) => ({ addresses: a.data, cities: o.data.cities })));
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loader />;
  const update = (addresses) => setData({ ...data, addresses });
  const remove = async (a) => {
    if (await confirm({ title: t('მისამართის წაშლა?'), message: `${a.city}, ${a.street}` })) save(async () => update((await api.delete(`/address-delete/${a._id}`)).data));
  };
  return (
    <>
      <div className="address-grid">
        {data.addresses.map((a) => (
          <article className="card card-pad" key={a._id}>
            <h2 className="card-title">
              {a.label || a.city} {a.isDefault && <span className="pill pill-neutral no-dot">{t('ძირითადი')}</span>}
            </h2>
            <p>{[a.city, a.street, a.details, a.postalCode].filter(Boolean).join(', ')}</p>
            {a.phone && <p className="muted">{a.phone}</p>}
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
            cities={data.cities}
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

const NOTIFICATIONS = [
  { key: 'orderUpdates', label: t('შეკვეთის სტატუსის ცვლილება') },
  { key: 'promotions', label: t('აქციები და შეთავაზებები') },
];
const Notifications = () => {
  const { user, updateProfile } = useAuth();
  const [saving, save] = useSave();
  const prefs = user.notificationPreferences || {};
  return (
    <div className="card card-pad form-stack">
      <p className="muted">{t('რას მიიღებთ ელ. ფოსტაზე. შეკვეთის დადასტურება ყოველთვის იგზავნება.')}</p>
      {NOTIFICATIONS.map((n) => (
        <label className="switch" key={n.key}>
          <input type="checkbox" checked={Boolean(prefs[n.key])} disabled={saving} onChange={(e) => save(() => updateProfile({ notificationPreferences: { [n.key]: e.target.checked } }), t('შენახულია'))} />
          <span className="track" /> {n.label}
        </label>
      ))}
    </div>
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
  info: { label: t('პირადი ინფორმაცია'), icon: 'user', view: Info },
  orders: { label: t('ჩემი შეკვეთები'), icon: 'receipt', view: Orders },
  wishlist: { label: t('სურვილები'), icon: 'heart', view: WishlistGrid },
  addresses: { label: t('მისამართები'), icon: 'pin', view: Addresses },
  viewed: { label: t('ბოლოს ნანახი'), icon: 'eye', view: Viewed },
  notifications: { label: t('შეტყობინებები'), icon: 'mail', view: Notifications },
  security: { label: t('უსაფრთხოება'), icon: 'lock', view: Security },
};

const Profile = () => {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = Object.hasOwn(SECTIONS, params.get('tab') || '') ? params.get('tab') : 'info';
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
      <Tabs active={tab} onChange={(id) => setParams(id === 'info' ? {} : { tab: id })} tabs={Object.entries(SECTIONS).map(([id, s]) => ({ id, label: s.label, icon: s.icon }))} />
      <View />
    </div>
  );
};
export default Profile;
