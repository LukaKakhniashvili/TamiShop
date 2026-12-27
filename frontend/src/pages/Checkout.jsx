import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api, { errorText, saveOrderToken } from '../api/axios';
import AddressFields, { PHONE_RE, validateAddress } from '../components/checkout/AddressFields';
import PaymentModal from '../components/checkout/PaymentModal';
import PaymentOptions, { isMethodAvailable } from '../components/checkout/PaymentOptions';
import Icon from '../components/Icon';
import Img from '../components/Img';
import { PromoForm, Totals } from '../components/OrderSummary';
import { Alert, EmptyState, Field, Loader, Submit, formatPrice } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useStore } from '../context/StoreContext';
import { useConfirm, useToast } from '../context/UIContext';
import useQuote, { lineKey, toLines, withQuote } from '../hooks/useQuote';
import { useRequest } from '../hooks/useRequest';
import useSeo from '../hooks/useSeo';
import { t } from '../i18n';
import { clearBuyNow, readBuyNow } from '../utils/buyNow';
import LoadError from './LoadError';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STEPS = [
  { id: 'contact', label: t('მონაცემები'), fields: ['firstName', 'lastName', 'phone', 'email'] },
  { id: 'delivery', label: t('მიწოდება'), fields: ['city', 'street', 'recipientName', 'recipientPhone', 'deliveryMethod'] },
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

const validate = (form, guest) => {
  const required = (name, text) => (form[name].trim() ? {} : { [name]: text });
  return {
    ...required('firstName', t('შეიყვანეთ სახელი')),
    ...required('lastName', t('შეიყვანეთ გვარი')),
    ...(PHONE_RE.test(form.phone.trim()) ? {} : { phone: t('შეიყვანეთ სწორი ტელეფონის ნომერი') }),
    ...((guest || form.email.trim()) && !EMAIL_RE.test(form.email.trim()) ? { email: t('შეიყვანეთ სწორი ელ. ფოსტა') } : {}),
    ...validateAddress(form),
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
  const { settings } = useStore();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const headingRef = useRef(null);

  const buyMode = params.get('mode') === 'buy';
  const [buyLine] = useState(readBuyNow);
  const source = buyMode ? (buyLine ? [buyLine] : []) : cart.items;

  const [form, setForm] = useState(() => {
    const first = addresses.find((a) => a.isDefault) || addresses[0] || user?.address || {};
    const enabled = options.paymentMethods.filter(isMethodAvailable);
    const initial = {
      firstName: user?.firstName || '',
      lastName: user?.lastName || '',
      phone: user?.phone || first.phone || '',
      email: user?.email || '',
      city: first.city || '',
      street: first.street || '',
      details: first.details || '',
      postalCode: first.postalCode || '',
      otherRecipient: false,
      recipientName: '',
      recipientPhone: '',
      instructions: '',
      saveAddress: false,
      deliveryMethod: options.defaultDeliveryMethod || '',
      paymentMethod: enabled.length === 1 ? enabled[0].id : '',
      bank: '',
      ...formStore.read(),
      terms: false,
    };
    // შენახული არჩევანი, რომელიც აღარ არსებობს, იცლება
    if (!options.cities.some((c) => c.name === initial.city)) initial.city = '';
    if (!options.deliveryMethods.some((m) => m.id === initial.deliveryMethod)) initial.deliveryMethod = options.defaultDeliveryMethod || '';
    if (!enabled.some((m) => m.id === initial.paymentMethod)) initial.paymentMethod = '';
    if (!options.banks.some((b) => b.id === initial.bank && b.mode)) initial.bank = '';
    return initial;
  });
  useEffect(() => formStore.write(form), [form]);

  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  // ბარათით შექმნილი, ჯერ გადაუხდელი შეკვეთა — ხელახლა ცდისას იგივე გამოიყენება
  const [pending, setPending] = useState(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const cancelRequest = useRef(null);

  const quoteEmail = EMAIL_RE.test(form.email.trim()) ? form.email.trim() : undefined;
  const { quote, loading: quoting, error: quoteError, refresh } = useQuote({ items: source, promoCode: cart.promoCode, deliveryMethod: form.deliveryMethod, email: quoteEmail });
  const items = withQuote(source, quote);

  const all = validate(form, !user);
  const firstInvalid = STEPS.findIndex((s) => Object.keys(errorsOf(s, all)).length);
  const reachable = firstInvalid === -1 ? STEPS.length - 1 : firstInvalid;
  const wanted = Math.max(0, STEPS.findIndex((s) => s.id === params.get('step')));
  const step = Math.min(wanted, reachable);
  const bank = options.banks.find((b) => b.id === form.bank && b.mode);

  const setField = (name, value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
    setServerError('');
  };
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
      phone: form.phone,
      email: form.email,
      address: { city: form.city, street: form.street, details: form.details, postalCode: form.postalCode },
      recipient: form.otherRecipient ? { name: form.recipientName, phone: form.recipientPhone } : undefined,
      instructions: form.instructions,
    },
    deliveryMethod: form.deliveryMethod,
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
      if (form.saveAddress && user) {
        api.post('/address-create', { firstName: form.firstName, lastName: form.lastName, phone: form.phone, city: form.city, street: form.street, details: form.details, postalCode: form.postalCode }).catch(() => {});
      }
      navigate(`/order/${placed._id}`, { replace: true, state: { placed: true } });
      if (buyMode) {
        clearBuyNow();
        cart.setPromoCode('');
      } else cart.clearCart();
    },
    [form, user, buyMode, navigate, cart.clearCart, cart.setPromoCode]
  );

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
      const { data } = await api.post('/order-create', { ...payload, bank: form.paymentMethod === 'card' ? form.bank : undefined, termsAccepted: true, expectedTotal: quote.total, idempotencyKey: orderKey(signature) });
      saveOrderToken(data._id, data.accessToken);
      if (data.payment.status === 'pending' && data.status !== 'cancelled') {
        setPending({ order: data, signature });
        setPaymentOpen(true);
      } else if (data.status === 'cancelled') {
        keyStore.clear();
        setServerError(t('წინა შეკვეთის ვადა ამოიწურა. დაადასტურეთ თავიდან.'));
      } else complete(data);
    } catch (err) {
      const { fields, code } = err.response?.data || {};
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

  const delivery = options.deliveryMethods.find((m) => m.id === form.deliveryMethod);
  const payment = options.paymentMethods.find((m) => m.id === form.paymentMethod);
  const promoInvalid = Boolean(cart.promoCode && quote && !quote.promo?.valid);
  const blocked = !quote || quoting || quote.hasIssues || promoInvalid;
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
  const consentLinks = ['terms', 'privacy'].filter((p) => settings.availablePages.includes(p));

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
              {!user && (
                <p className="muted">
                  {t('შეკვეთა რეგისტრაციის გარეშეც შეგიძლიათ.')}{' '}
                  <Link to="/login" state={{ from: `/checkout${buyMode ? '?mode=buy' : ''}` }} className="link">{t('ანგარიშზე შესვლა')}</Link>
                </p>
              )}
              <div className="form-grid">
                <Field label={t('სახელი')} required error={errors.firstName}>
                  <input {...field('firstName')} autoComplete="given-name" maxLength={100} />
                </Field>
                <Field label={t('გვარი')} required error={errors.lastName}>
                  <input {...field('lastName')} autoComplete="family-name" maxLength={100} />
                </Field>
                <Field label={t('ტელეფონის ნომერი')} required error={errors.phone}>
                  <input {...field('phone')} type="tel" autoComplete="tel" placeholder="5XX XX XX XX" />
                </Field>
                <Field label={t('ელ. ფოსტა')} required={!user} error={errors.email} hint={t('აქ მიიღებთ შეკვეთის დადასტურებას')}>
                  <input {...field('email')} type="email" autoComplete="email" />
                </Field>
              </div>
              {buttons(nextButton)}
            </>
          )}

          {step === 1 && (
            <>
              {heading(t('მიწოდება'))}
              {addresses.length > 0 && (
                <Field label={t('შენახული მისამართები')}>
                  <select
                    className="select"
                    value={addresses.find((a) => a.city === form.city && a.street === form.street)?._id || ''}
                    onChange={(e) => {
                      const a = addresses.find((x) => x._id === e.target.value);
                      setForm((f) => ({ ...f, city: a?.city || '', street: a?.street || '', details: a?.details || '', postalCode: a?.postalCode || '' }));
                      setErrors({});
                    }}
                  >
                    <option value="">{t('ახალი მისამართი')}</option>
                    {addresses.map((a) => (
                      <option key={a._id} value={a._id}>
                        {[a.label, a.city, a.street].filter(Boolean).join(', ')}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <div className="form-grid">
                <AddressFields cities={options.cities} form={form} errors={errors} field={field} setField={setField} />
              </div>
              {user && !addresses.some((a) => a.city === form.city && a.street === form.street) && (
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
              <Field label={t('კომენტარი კურიერისთვის')}>
                <textarea {...field('instructions')} className="textarea" rows={2} maxLength={500} />
              </Field>
              <div className="pay-methods" role="radiogroup" aria-label={t('მიწოდების მეთოდი')}>
                {options.deliveryMethods.map((m) => (
                  <label key={m.id} className={`pay-method ${form.deliveryMethod === m.id ? 'selected' : ''}`}>
                    <input type="radio" name="deliveryMethod" value={m.id} checked={form.deliveryMethod === m.id} onChange={() => setField('deliveryMethod', m.id)} />
                    <span className="pay-radio" />
                    <span className="pay-method-text">
                      <strong>{t(m.label)}</strong>
                      <small>
                        {[m.estimate && t(m.estimate), m.coverage && t(m.coverage), m.cost > 0 && m.freeFrom > 0 && t('უფასოა {sum}-დან', { sum: formatPrice(m.freeFrom) })].filter(Boolean).join(' · ')}
                      </small>
                    </span>
                    <strong>{m.cost > 0 ? formatPrice(m.cost) : t('უფასო')}</strong>
                  </label>
                ))}
              </div>
              {buttons(nextButton)}
            </>
          )}

          {step === 2 && (
            <>
              {heading(t('გადახდის მეთოდი'))}
              <PaymentOptions
                options={options}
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
                <ReviewRow icon="user" title={`${form.firstName} ${form.lastName}`} text={[form.phone, form.email].filter(Boolean).join(' · ')} onEdit={() => go(0)} disabled={submitting} />
                <ReviewRow
                  icon="pin"
                  title={[form.city, form.street, form.details, form.postalCode].filter(Boolean).join(', ')}
                  text={[form.otherRecipient && `${t('მიმღები')}: ${form.recipientName}, ${form.recipientPhone}`, form.instructions].filter(Boolean).join(' · ')}
                  onEdit={() => go(1)}
                  disabled={submitting}
                />
                <ReviewRow icon="truck" title={delivery && t(delivery.label)} text={delivery?.estimate && t(delivery.estimate)} onEdit={() => go(1)} disabled={submitting} />
                <ReviewRow icon="card" title={payment && t(payment.label)} text={form.paymentMethod === 'card' ? bank && t(bank.name) : ''} onEdit={() => go(2)} disabled={submitting} />
              </div>
              <label className="check">
                <input id="f-terms" type="checkbox" checked={form.terms} onChange={(e) => setField('terms', e.target.checked)} aria-invalid={errors.terms ? true : undefined} />
                <span>
                  {consentLinks.length ? t('ვადასტურებ შეკვეთას და ვეთანხმები:') : t('ვადასტურებ შეკვეთას და მითითებულ მონაცემებს')}
                  {consentLinks.map((p) => (
                    <span key={p}>
                      {' '}
                      <Link to={`/${p}`} target="_blank" className="link">{p === 'terms' ? t('წესები და პირობები') : t('კონფიდენციალურობის პოლიტიკა')}</Link>
                    </span>
                  ))}
                </span>
              </label>
              {errors.terms && <p className="field-error" role="alert">{errors.terms}</p>}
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
                  {i.issue && <span className="field-error" role="alert">{i.issue.code === 'INSUFFICIENT_STOCK' ? t('მარაგშია მხოლოდ {n} ცალი', { n: i.available }) : t(i.issue.message)}</span>}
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

/** შეკვეთის გაფორმება: კალათა ან „ახლავე ყიდვა" (?mode=buy); ანგარიშით ან სტუმრად */
const Checkout = () => {
  const { user, loading } = useAuth();
  useSeo({ title: t('შეკვეთის გაფორმება'), noindex: true });
  const { data, error, reload } = useRequest(
    (signal) => Promise.all([api.get('/order-checkout-options', { signal }), user ? api.get('/address-list', { signal }).catch(() => ({ data: [] })) : { data: [] }]).then(([o, a]) => ({ options: o.data, addresses: a.data })),
    loading ? null : user?._id || 'guest'
  );
  if (error) return <LoadError error={error} reload={reload} />;
  return <div className="container page">{data ? <CheckoutForm {...data} /> : <Loader />}</div>;
};
export default Checkout;
