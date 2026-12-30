import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import AddressFields, { addressLine, addressPayload, placeOf, validateAddress } from '../components/checkout/AddressFields';
import PaymentModal from '../components/checkout/PaymentModal';
import DeliveryOptions, { PickupPoints } from '../components/checkout/DeliveryOptions';
import PaymentOptions, { isMethodAvailable } from '../components/checkout/PaymentOptions';
import Icon from '../components/Icon';
import Img from '../components/Img';
import PhoneVerification from '../components/PhoneVerification';
import { quantityIssueText } from '../components/CartLines';
import { PromoForm, Totals } from '../components/OrderSummary';
import { Alert, EmptyState, Field, Loader, Submit, formatPrice } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useConfirm, useToast } from '../context/UIContext';
import useQuote, { lineKey, toLines, withQuote } from '../hooks/useQuote';
import { useRequest } from '../hooks/useRequest';
import useSeo from '../hooks/useSeo';
import { lang, t } from '../i18n';
import { clearBuyNow, readBuyNow } from '../utils/buyNow';
import { pagePath } from '../constants';
import { PHONE_RE, hasPhone } from '../utils/phone';
import LoadError from './LoadError';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STEPS = [
  { id: 'contact', label: t('მონაცემები'), fields: ['firstName', 'lastName', 'phone', 'email'] },
  { id: 'delivery', label: t('მიწოდება'), fields: ['city', 'street', 'recipientName', 'recipientPhone', 'deliveryMethod', 'pickupLocation'] },
  { id: 'payment', label: t('გადახდა'), fields: ['paymentMethod', 'bank'] },
  { id: 'review', label: t('დადასტურება'), fields: ['terms'] },
];

// ფორმა და შეკვეთის გასაღები გვერდის განახლებას უძლებს (მხოლოდ ამ ჩანართში) — განახლება მეორე შეკვეთას არ ქმნის
const session = (key) => ({
  read: () => {
    try {
      return JSON.parse(sessionStorage.getItem(key)) || {};
    } catch {
      return {};
    }
  },
  write: (value) => {
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* private mode */
    }
  },
  clear: () => sessionStorage.removeItem(key),
});
const formStore = session('checkoutForm');
const keyStore = session('checkoutKey');
const orderKey = (signature) => {
  const saved = keyStore.read();
  if (saved.signature === signature) return saved.key;
  const key = crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  keyStore.write({ signature, key });
  return key;
};

/** მიწოდების მეთოდთან თავსებადი გადახდის მეთოდები; საბოლოოდ სერვერი ამოწმებს */
const paymentMethodsFor = (options, deliveryId) => {
  const delivery = options.deliveryMethods.find((m) => m.id === deliveryId);
  return options.paymentMethods.filter((m) => (!m.deliveryMethods?.length || m.deliveryMethods.includes(deliveryId)) && (!delivery?.paymentMethods?.length || delivery.paymentMethods.includes(m.id)));
};
const isPickup = (options, id) => options.deliveryMethods.find((m) => m.id === id)?.type === 'pickup';

/**
 * ფორმა = პროფილის მიმდინარე მონაცემები + ის, რაც მომხმარებელმა ხელით შეცვალა (edits).
 * ამიტომ პროფილის განახლება შევსებულ ველებს არ აუქმებს, ხოლო შეუცვლელი ველი ყოველთვის პროფილიდან მოდის.
 */
const buildForm = ({ user, addresses, options }, edits) => {
  const first = addresses.find((a) => a.isDefault) || addresses[0] || user.address || {};
  const form = {
    firstName: user.firstName || '',
    lastName: user.lastName || '',
    email: user.email || '',
    addressId: first._id || '',
    ...placeOf(first, options),
    otherRecipient: Boolean(first.firstName && first.phone && first.phone !== user.phone),
    recipientName: [first.firstName, first.lastName].filter(Boolean).join(' '),
    recipientPhone: first.phone || '',
    instructions: first.instructions || '',
    saveAddress: false,
    deliveryMethod: options.defaultDeliveryMethod || '',
    pickupLocation: options.pickupLocations.length === 1 ? options.pickupLocations[0].id : '',
    paymentMethod: '',
    bank: '',
    terms: false,
    ...edits,
  };
  // შენახული არჩევანი, რომელიც აღარ არსებობს, იცლება
  const city = options.cities.find((c) => c.id === form.cityId);
  if (!city) Object.assign(form, { cityId: '', areaId: '' });
  else if (!city.areas?.some((a) => a.id === form.areaId)) form.areaId = '';
  if (form.addressId && !addresses.some((a) => a._id === form.addressId)) form.addressId = '';
  if (!options.deliveryMethods.some((m) => m.id === form.deliveryMethod)) form.deliveryMethod = options.defaultDeliveryMethod || '';
  if (!options.pickupLocations.some((p) => p.id === form.pickupLocation)) form.pickupLocation = '';
  const enabled = paymentMethodsFor(options, form.deliveryMethod).filter(isMethodAvailable);
  if (!enabled.some((m) => m.id === form.paymentMethod)) form.paymentMethod = enabled.length === 1 ? enabled[0].id : '';
  if (!options.banks.some((b) => b.id === form.bank && b.mode)) form.bank = '';
  return form;
};

const validate = (form, user, options) => {
  const pickup = isPickup(options, form.deliveryMethod);
  const required = (name, text) => (form[name].trim() ? {} : { [name]: text });
  return {
    ...required('firstName', t('შეიყვანეთ სახელი')),
    ...required('lastName', t('შეიყვანეთ გვარი')),
    ...(hasPhone(user) ? {} : { phone: t('გასაგრძელებლად დაადასტურეთ ტელეფონის ნომერი') }),
    ...(form.email.trim() && !EMAIL_RE.test(form.email.trim()) ? { email: t('შეიყვანეთ სწორი ელ. ფოსტა') } : {}),
    ...(pickup ? {} : validateAddress(form)),
    ...(pickup && !form.pickupLocation ? { pickupLocation: t('აირჩიეთ გატანის წერტილი') } : {}),
    ...(form.otherRecipient ? required('recipientName', t('შეიყვანეთ მიმღების სახელი')) : {}),
    ...(form.otherRecipient && !PHONE_RE.test(form.recipientPhone.trim()) ? { recipientPhone: t('შეიყვანეთ სწორი ტელეფონის ნომერი') } : {}),
    ...(form.deliveryMethod ? {} : { deliveryMethod: t('აირჩიეთ მიწოდების მეთოდი') }),
    ...(form.paymentMethod ? {} : { paymentMethod: t('აირჩიეთ გადახდის მეთოდი') }),
    ...(form.paymentMethod === 'card' && !form.bank ? { bank: t('აირჩიეთ ბანკი') } : {}),
    ...(form.terms ? {} : { terms: t('დაადასტურეთ თანხმობა') }),
  };
};
const errorsOf = (step, all) => Object.fromEntries(step.fields.filter((f) => all[f]).map((f) => [f, all[f]]));

const Steps = ({ current, reachable, onGo }) => (
  <ol className="steps checkout-steps" aria-label={t('შეკვეთის ეტაპები')}>
    {STEPS.map((s, i) => (
      <li key={s.id} className={`step ${i < current ? 'done' : i === current ? 'active' : ''}`} aria-current={i === current ? 'step' : undefined}>
        <button type="button" disabled={i > reachable || i === current} onClick={() => onGo(i)}>
          <span className="dot">{i < current ? <Icon name="check" size={14} strokeWidth={3} /> : i + 1}</span>
          <span className="step-label">{s.label}</span>
        </button>
      </li>
    ))}
  </ol>
);

const ReviewRow = ({ icon, title, text, onEdit, disabled }) => (
  <div className="review-row">
    <Icon name={icon} size={20} />
    <div>
      <strong>{title}</strong>
      {text && <span>{text}</span>}
    </div>
    <button type="button" className="link" onClick={onEdit} disabled={disabled} aria-label={`${t('შეცვლა')}: ${title}`}>
      {t('შეცვლა')}
    </button>
  </div>
);

const CheckoutForm = ({ options, addresses }) => {
  const cart = useCart();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const confirm = useConfirm();
  const toast = useToast();
  const headingRef = useRef(null);

  const buyMode = params.get('mode') === 'buy';
  const [buyLine] = useState(readBuyNow);
  const source = buyMode ? (buyLine ? [buyLine] : []) : cart.items;

  // შენახული ცვლილებები მხოლოდ იმავე ანგარიშისთვის აღდგება
  const [edits, setEdits] = useState(() => {
    const saved = formStore.read();
    return saved.owner === user._id ? saved.edits || {} : {};
  });
  const form = useMemo(() => buildForm({ user, addresses, options }, edits), [user, addresses, options, edits]);
  useEffect(() => formStore.write({ owner: user._id, edits: { ...edits, terms: undefined } }), [edits, user._id]);

  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  // ბარათით შექმნილი, ჯერ გადაუხდელი შეკვეთა — ხელახლა ცდისას იგივე გამოიყენება
  const [pending, setPending] = useState(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const cancelRequest = useRef(null);

  const quoteEmail = EMAIL_RE.test(form.email.trim()) ? form.email.trim() : undefined;
  const pickup = isPickup(options, form.deliveryMethod);
  const { quote, loading: quoting, error: quoteError, refresh } = useQuote({
    items: source, promoCode: cart.promoCode, deliveryMethod: form.deliveryMethod, locationId: form.areaId || form.cityId || undefined, pickupLocationId: pickup ? form.pickupLocation || undefined : undefined, email: quoteEmail,
  });
  const items = withQuote(source, quote);

  const all = validate(form, user, options);
  const firstInvalid = STEPS.findIndex((s) => Object.keys(errorsOf(s, all)).length);
  const reachable = firstInvalid === -1 ? STEPS.length - 1 : firstInvalid;
  const wanted = Math.max(0, STEPS.findIndex((s) => s.id === params.get('step')));
  const step = Math.min(wanted, reachable);
  const bank = options.banks.find((b) => b.id === form.bank && b.mode);

  const setFields = (values) => {
    setEdits((f) => ({ ...f, ...values }));
    setErrors((e) => ({ ...e, ...Object.fromEntries(Object.keys(values).map((k) => [k, undefined])), ...('cityId' in values ? { city: undefined } : {}) }));
    setServerError('');
  };
  const setField = (name, value) => setFields({ [name]: value });
  const field = (name) => ({
    id: `f-${name}`,
    name,
    value: form[name],
    onChange: (e) => setField(name, e.target.value),
    className: `input ${errors[name] ? 'is-invalid' : ''}`,
    'aria-invalid': errors[name] ? true : undefined,
  });

  const go = (index) => {
    const next = new URLSearchParams(params);
    next.set('step', STEPS[index].id);
    setParams(next);
  };
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  const showErrors = (index, found) => {
    setErrors(found);
    if (index !== step) go(index);
    setTimeout(() => document.getElementById(`f-${Object.keys(found)[0]}`)?.focus(), 50);
  };

  const payload = {
    items: toLines(source),
    customerInfo: {
      firstName: form.firstName,
      lastName: form.lastName,
      email: form.email,
      address: pickup ? undefined : addressPayload(form),
      recipient: form.otherRecipient ? { name: form.recipientName, phone: form.recipientPhone } : undefined,
      instructions: options.rules.checkoutNotes ? form.instructions : undefined,
    },
    deliveryMethod: form.deliveryMethod,
    pickupLocationId: pickup ? form.pickupLocation : undefined,
    paymentMethod: form.paymentMethod,
    promoCode: cart.promoCode || undefined,
  };
  // ბანკის ცვლილება ახალ შეკვეთას არ საჭიროებს — ბანკი სესიის შექმნისას გადაეცემა
  const signature = JSON.stringify(payload);
  const order = pending?.signature === signature ? pending.order : null;

  const complete = useCallback(
    (placed) => {
      setPaymentOpen(false);
      setPending(null);
      keyStore.clear();
      formStore.clear();
      if (form.saveAddress && !pickup) {
        const [firstName, ...lastName] = form.otherRecipient ? form.recipientName.trim().split(/\s+/) : [form.firstName, form.lastName];
        api.post('/address-create', { firstName, lastName: lastName.join(' '), phone: form.otherRecipient ? form.recipientPhone : user.phone, ...addressPayload(form) }).catch(() => {});
      }
      navigate(`/order/${placed._id}`, { replace: true, state: { placed: true } });
      if (buyMode) {
        clearBuyNow();
        cart.setPromoCode('');
      } else cart.clearCart();
    },
    [form, user, pickup, buyMode, navigate, cart.clearCart, cart.setPromoCode]
  );

  // სესიის ვადა გავიდა: კალათა და ფორმა რჩება, შესვლის შემდეგ მომხმარებელი აქვე ბრუნდება
  const expireSession = () => {
    localStorage.removeItem('token');
    navigate('/login', { state: { from: location.pathname + location.search } });
  };

  const cancelDraft = (draft, reason) => api.post(`/order-cancel/${draft._id}`, { reason });
  const paidOrder = (err) => (err.response?.status === 409 && err.response.data?.status === 'paid' ? err.response.data.order : null);

  // შეკვეთის მონაცემები შეიცვალა — ძველი გადაუხდელი შეკვეთა უქმდება, რომ მისი სესია ვეღარ გამოიყენონ
  useEffect(() => {
    if (!pending || pending.signature === signature) return;
    const stale = pending.order;
    setPending(null);
    setPaymentOpen(false);
    cancelRequest.current = cancelDraft(stale, 'cart_changed').catch((err) => {
      const paid = paidOrder(err);
      if (paid) complete(paid);
      return paid;
    });
  }, [signature]);

  const cancelOrder = async () => {
    const ok = await confirm({
      title: t('შეკვეთის გაუქმება?'),
      message: buyMode ? t('გაფორმება შეწყდება. კალათა უცვლელი დარჩება.') : t('გაფორმება შეწყდება და კალათიდან ყველა პროდუქტი წაიშლება.'),
      confirmText: t('დიახ, გაუქმება'),
      cancelText: t('გაგრძელება'),
    });
    if (!ok) return;
    setCancelling(true);
    try {
      if (pending) await cancelDraft(pending.order, 'customer_cancelled');
    } catch (err) {
      setCancelling(false);
      const paid = paidOrder(err);
      if (paid) {
        toast({ type: 'info', title: t('შეკვეთა უკვე გადახდილია'), description: t('გაუქმება შეუძლებელია') });
        complete(paid);
      } else toast({ type: 'error', title: t('გაუქმება ვერ მოხერხდა'), description: t('სცადეთ თავიდან') });
      return;
    }
    setPending(null);
    keyStore.clear();
    navigate('/products', { replace: true });
    if (buyMode) clearBuyNow();
    else cart.clearCart();
    toast({ type: 'info', title: t('შეკვეთა გაუქმდა') });
  };

  const next = (e) => {
    e.preventDefault();
    const found = errorsOf(STEPS[step], all);
    if (Object.keys(found).length) return showErrors(step, found);
    if (step === 1 && quote?.deliveryIssue) return setErrors({ deliveryMethod: t(quote.deliveryIssue.message) });
    return go(step + 1);
  };

  const placeOrder = async (e) => {
    e.preventDefault();
    setServerError('');
    if (all.terms) return setErrors({ terms: all.terms });
    if (order) return setPaymentOpen(true);
    setSubmitting(true);
    try {
      if (await cancelRequest.current) return undefined; // ძველი შეკვეთა ამასობაში გადახდილი აღმოჩნდა
      const { data } = await api.post('/order-create', { ...payload, bank: form.paymentMethod === 'card' ? form.bank : undefined, termsAccepted: true, language: lang, expectedTotal: quote.total, idempotencyKey: orderKey(signature) });
      if (data.payment.status === 'pending' && data.status !== 'cancelled') {
        setPending({ order: data, signature });
        setPaymentOpen(true);
      } else if (data.status === 'cancelled') {
        keyStore.clear();
        setServerError(t('წინა შეკვეთის ვადა ამოიწურა. დაადასტურეთ თავიდან.'));
      } else complete(data);
    } catch (err) {
      const { fields, code } = err.response?.data || {};
      if (err.response?.status === 401) return expireSession();
      const index = STEPS.findIndex((s) => s.fields.some((f) => fields?.[f]));
      if (index >= 0) showErrors(index, Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, t(v)])));
      else {
        setServerError(errorText(err, 'შეკვეთის გაფორმება ვერ მოხერხდა'));
        if (code) refresh();
      }
    } finally {
      setSubmitting(false);
    }
    return undefined;
  };

  // რეზერვის ვადა გავიდა, სანამ მომხმარებელი ბანკის გვერდს გახსნიდა
  const onExpired = useCallback(() => {
    setPaymentOpen(false);
    setPending(null);
    keyStore.clear();
    setServerError(t('წინა შეკვეთის ვადა ამოიწურა. დაადასტურეთ თავიდან.'));
  }, []);
  const closePayment = useCallback(() => setPaymentOpen(false), []);

  if (!source.length) {
    return (
      <EmptyState icon="cart" title={t('შეკვეთაში პროდუქტები აღარ არის')} text={t('შეკვეთის გასაფორმებლად დაამატეთ პროდუქტები კალათაში.')}>
        <Link to="/products" className="btn btn-primary">{t('კატალოგის ნახვა')}</Link>
      </EmptyState>
    );
  }

  const deliveryOptions = quote?.deliveryOptions || options.deliveryMethods;
  const delivery = deliveryOptions.find((m) => m.id === form.deliveryMethod);
  const point = options.pickupLocations.find((p) => p.id === form.pickupLocation);
  const city = options.cities.find((c) => c.id === form.cityId);
  const address = addressLine({ ...form, region: '', city: city?.name, area: city?.areas?.find((a) => a.id === form.areaId)?.name });
  const payment = options.paymentMethods.find((m) => m.id === form.paymentMethod);
  const promoInvalid = Boolean(cart.promoCode && quote && !quote.promo?.valid);
  const blocked = !quote || quoting || quote.hasIssues || promoInvalid || Boolean(quote.orderIssue) || !quote.delivery;
  const heading = (text) => (
    <h2 className="card-title" ref={headingRef} tabIndex={-1}>
      {text}
    </h2>
  );
  const buttons = (label) => (
    <div className="checkout-actions">
      {step > 0 && (
        <button type="button" className="btn btn-lg" onClick={() => go(step - 1)} disabled={submitting}>
          <Icon name="arrowLeft" size={18} /> {t('უკან')}
        </button>
      )}
      {label}
    </div>
  );
  const nextButton = (
    <button type="submit" className="btn btn-primary btn-lg">
      {t('გაგრძელება')} <Icon name="arrowRight" size={18} />
    </button>
  );

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">{t('შეკვეთის გაფორმება')}</h1>
        <Steps current={step} reachable={reachable} onGo={go} />
      </div>
      <div className="split">
        <form className="card card-pad form-stack" onSubmit={step === 3 ? placeOrder : next} noValidate>
          {step === 0 && (
            <>
              {heading(t('საკონტაქტო მონაცემები'))}
              <div className="form-grid">
                <Field label={t('სახელი')} required error={errors.firstName}>
                  <input {...field('firstName')} autoComplete="given-name" maxLength={100} />
                </Field>
                <Field label={t('გვარი')} required error={errors.lastName}>
                  <input {...field('lastName')} autoComplete="family-name" maxLength={100} />
                </Field>
                {hasPhone(user) && (
                  <Field
                    label={t('ტელეფონის ნომერი')}
                    hint={
                      <>
                        {t('გამოიყენება ანგარიშზე რეგისტრირებული ნომერი.')} <Link to="/profile" className="link">{t('შეცვლა პროფილში')}</Link>
                      </>
                    }
                  >
                    <input id="f-phone" className="input" type="tel" value={user.phone} readOnly />
                  </Field>
                )}
                <Field label={t('ელ. ფოსტა')} className={hasPhone(user) ? '' : 'span-2'} error={errors.email} hint={t('აქ მიიღებთ შეკვეთის დადასტურებას')}>
                  <input {...field('email')} type="email" autoComplete="email" />
                </Field>
              </div>
              {!hasPhone(user) && (
                <div className="phone-required">
                  <p>
                    <strong>{t('დაადასტურეთ ტელეფონის ნომერი')}</strong> {t('კურიერი ამ ნომერზე დაგიკავშირდებათ. დადასტურება მხოლოდ ერთხელ არის საჭირო.')}
                  </p>
                  <PhoneVerification
                    initialPhone={addresses.find((a) => a.phone)?.phone || ''}
                    error={errors.phone}
                    onVerified={(updated) => {
                      setErrors((e) => ({ ...e, phone: undefined }));
                      toast({ title: t('ტელეფონის ნომერი დადასტურდა'), description: updated.phone });
                    }}
                  />
                </div>
              )}
              {buttons(nextButton)}
            </>
          )}

          {step === 1 && (
            <>
              {heading(t('მიწოდება'))}
              {options.pickupLocations.length > 0 && deliveryOptions.some((m) => m.type === 'pickup') && (
                <div className="segmented" role="radiogroup" aria-label={t('როგორ მიიღებთ შეკვეთას')}>
                  {[['delivery', 'truck', t('მიწოდება მისამართზე')], ['pickup', 'pin', t('თავად გატანა')]].map(([type, icon, label]) => (
                    <button key={type} type="button" role="radio" aria-checked={(type === 'pickup') === pickup} className={(type === 'pickup') === pickup ? 'active' : ''} onClick={() => (type === 'pickup') !== pickup && setField('deliveryMethod', deliveryOptions.find((m) => (m.type === 'pickup') === (type === 'pickup') && m.available !== false)?.id || '')}>
                      <Icon name={icon} size={18} /> {label}
                    </button>
                  ))}
                </div>
              )}
              {pickup && <PickupPoints points={options.pickupLocations} value={form.pickupLocation} onChange={(id) => setField('pickupLocation', id)} error={errors.pickupLocation} />}
              {!pickup && addresses.length > 0 && (
                <Field label={t('შენახული მისამართები')}>
                  <select
                    className="select"
                    value={form.addressId}
                    onChange={(e) => {
                      const a = addresses.find((x) => x._id === e.target.value);
                      const other = Boolean(a?.firstName && a.phone && a.phone !== user.phone);
                      setEdits((f) => ({ ...f, addressId: a?._id || '', ...placeOf(a, options), saveAddress: false, otherRecipient: other, recipientName: other ? [a.firstName, a.lastName].filter(Boolean).join(' ') : '', recipientPhone: other ? a.phone : '', instructions: a?.instructions || '' }));
                      setErrors({});
                    }}
                  >
                    <option value="">{t('ახალი მისამართი')}</option>
                    {addresses.map((a) => (
                      <option key={a._id} value={a._id}>
                        {[a.label, a.city, [a.street, a.building].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {!pickup && (
                <div className="form-grid">
                  <AddressFields places={options} form={form} errors={errors} field={field} setFields={setFields} />
                </div>
              )}
              {!pickup && !form.addressId && (
                <label className="check">
                  <input type="checkbox" checked={form.saveAddress} onChange={(e) => setField('saveAddress', e.target.checked)} />
                  <span>{t('მისამართის შენახვა ანგარიშში')}</span>
                </label>
              )}
              <label className="check">
                <input type="checkbox" checked={form.otherRecipient} onChange={(e) => setField('otherRecipient', e.target.checked)} />
                <span>{t('შეკვეთას სხვა ადამიანი მიიღებს')}</span>
              </label>
              {form.otherRecipient && (
                <div className="form-grid">
                  <Field label={t('მიმღების სახელი და გვარი')} required error={errors.recipientName}>
                    <input {...field('recipientName')} maxLength={200} />
                  </Field>
                  <Field label={t('მიმღების ტელეფონი')} required error={errors.recipientPhone}>
                    <input {...field('recipientPhone')} type="tel" />
                  </Field>
                </div>
              )}
              {options.rules.checkoutNotes && (
                <Field label={pickup ? t('კომენტარი') : t('კომენტარი კურიერისთვის')}>
                  <textarea {...field('instructions')} className="textarea" rows={2} maxLength={500} />
                </Field>
              )}
              <DeliveryOptions options={deliveryOptions.filter((m) => (m.type === 'pickup') === pickup)} value={form.deliveryMethod} onChange={(id) => setField('deliveryMethod', id)} loading={quoting} error={errors.deliveryMethod} />
              {buttons(nextButton)}
            </>
          )}

          {step === 2 && (
            <>
              {heading(t('გადახდის მეთოდი'))}
              <PaymentOptions
                options={{ ...options, paymentMethods: paymentMethodsFor(options, form.deliveryMethod) }}
                method={form.paymentMethod}
                bank={form.bank}
                errors={errors}
                onMethod={(id) => setField('paymentMethod', id)}
                onBank={(id) => setField('bank', id)}
              />
              {buttons(nextButton)}
            </>
          )}

          {step === 3 && (
            <>
              {heading(t('შეამოწმეთ შეკვეთა'))}
              <div>
                <ReviewRow icon="user" title={`${form.firstName} ${form.lastName}`} text={[user.phone, form.email].filter(Boolean).join(' · ')} onEdit={() => go(0)} disabled={submitting} />
                <ReviewRow
                  icon="pin"
                  title={pickup ? point && `${point.name}, ${point.address}` : address}
                  text={[form.otherRecipient && `${t('მიმღები')}: ${form.recipientName}, ${form.recipientPhone}`, options.rules.checkoutNotes && form.instructions].filter(Boolean).join(' · ')}
                  onEdit={() => go(1)}
                  disabled={submitting}
                />
                <ReviewRow icon="truck" title={delivery && t(delivery.label)} text={[delivery?.estimate && t(delivery.estimate), quote?.delivery && (quote.delivery.cost > 0 ? formatPrice(quote.delivery.cost) : t('უფასო'))].filter(Boolean).join(' · ')} onEdit={() => go(1)} disabled={submitting} />
                <ReviewRow icon="card" title={payment && t(payment.label)} text={form.paymentMethod === 'card' ? bank && t(bank.name) : ''} onEdit={() => go(2)} disabled={submitting} />
              </div>
              <label className="check">
                <input id="f-terms" type="checkbox" checked={form.terms} onChange={(e) => setField('terms', e.target.checked)} aria-invalid={errors.terms ? true : undefined} />
                <span>
                  {options.acknowledgements.length ? t('ვადასტურებ შეკვეთას და ვეთანხმები:') : t('ვადასტურებ შეკვეთას და მითითებულ მონაცემებს')}
                  {options.acknowledgements.map((p, i) => (
                    <span key={p.slug}>
                      {i ? ', ' : ' '}
                      <Link to={pagePath(p.slug)} target="_blank" className="link">{t(p.title)}</Link>
                    </span>
                  ))}
                </span>
              </label>
              {errors.terms && <p className="field-error" role="alert">{errors.terms}</p>}
              {payment?.instructions && <Alert type="info"><span className="pre-line">{payment.instructions}</span></Alert>}
              {quote?.deliveryIssue && <Alert>{t(quote.deliveryIssue.message)} <button type="button" className="link" onClick={() => go(1)}>{t('შეცვლა')}</button></Alert>}
              <Alert>{serverError}</Alert>
              {buttons(
                <Submit loading={submitting} disabled={submitting || blocked}>
                  {!submitting && <Icon name={form.paymentMethod === 'card' ? 'lock' : 'check'} size={18} />}
                  {form.paymentMethod === 'card' ? t('გადახდა') : t('შეკვეთის დადასტურება')}
                  {(order || quote) && ` · ${formatPrice(order ? order.totalPrice : quote.total)}`}
                </Submit>
              )}
            </>
          )}
        </form>

        <aside className="card card-pad summary">
          <h2 className="card-title">{t('თქვენი შეკვეთა')}</h2>
          <ul className="mini-items">
            {items.map((i) => (
              <li className="mini-item" key={lineKey(i)}>
                <div className="img">
                  <Img src={i.image} small />
                  <span className="qty">{i.quantity}</span>
                </div>
                <div>
                  <span className="name">{i.name}</span>
                  {i.variantLabel && <span className="unit">{i.variantLabel}</span>}
                  {i.sku && <span className="unit">{t('კოდი: {sku}', { sku: i.sku })}</span>}
                  {i.issue && <span className="field-error" role="alert">{quantityIssueText(i.issue, i.available)}</span>}
                </div>
                <strong>{formatPrice(i.price * i.quantity)}</strong>
              </li>
            ))}
          </ul>
          {!buyMode && (
            <Link to="/cart" className="link">{t('კალათის შეცვლა')}</Link>
          )}
          <PromoForm promo={quote?.promo} />
          {quote ? <Totals quote={quote} /> : !quoteError && <div className="skeleton" style={{ height: 120 }} />}
          {quoteError && (
            <Alert>
              {t('ფასების გადამოწმება ვერ მოხერხდა.')} <button type="button" className="link" onClick={refresh}>{t('თავიდან ცდა')}</button>
            </Alert>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={cancelOrder} disabled={submitting || cancelling}>
            {cancelling ? <span className="spinner" /> : <Icon name="x" size={16} />} {t('შეკვეთის გაუქმება')}
          </button>
        </aside>
      </div>
      {paymentOpen && order && bank && <PaymentModal order={order} bank={bank} onClose={closePayment} onPaid={complete} onExpired={onExpired} />}
    </>
  );
};

/** შეკვეთის გაფორმება: კალათა ან „ახლავე ყიდვა" (?mode=buy). მხოლოდ ანგარიშით — App.jsx, PrivateRoute */
const Checkout = () => {
  const { user, refreshProfile } = useAuth();
  const location = useLocation();
  useSeo({ title: t('შეკვეთის გაფორმება'), noindex: true });
  const { data, error, reload } = useRequest(
    // ფორმა იხსნება მხოლოდ მას შემდეგ, რაც პროფილის მიმდინარე მონაცემები ჩაიტვირთა
    (signal) =>
      Promise.all([api.get('/order-checkout-options', { signal }), api.get('/address-list', { signal }).catch(() => ({ data: [] })), refreshProfile(signal)]).then(([o, a]) => ({ options: o.data, addresses: a.data })),
    user._id
  );
  if (error?.response?.status === 401) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (error) return <LoadError error={error} reload={reload} />;
  return <div className="container page">{data ? <CheckoutForm {...data} /> : <Loader />}</div>;
};
export default Checkout;
