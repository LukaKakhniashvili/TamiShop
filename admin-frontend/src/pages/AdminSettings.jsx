import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import LoadError from '../components/LoadError';
import { PageHead } from '../components/list';
import { Alert, Field, Loader, Tabs } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { useUnsaved } from '../hooks/useUnsaved';
import { categoryOptions } from '../utils/categoryNavigation';
import { longDateTime } from '../utils/date';
import { bilingual, localized, serverText, tr as text, useTr } from '../utils/i18n';
import { BilingualField, DateTimeInput, ImageField, ProductPicker, Toggle } from './fields';

const SOCIAL = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn' };
const SECTIONS = bilingual({ contact: ['კონტაქტი', 'Contact'], general: ['მაღაზია', 'Store'], commerce: ['შეკვეთა', 'Ordering'], returns: ['დაბრუნება', 'Returns'], features: ['ფუნქციები', 'Features'], maintenance: ['ტექნიკური რეჟიმი', 'Maintenance'], communications: ['შეტყობინებები', 'Messages'], crm: ['კლიენტები', 'Customers'], marketing: ['CRM და მარკეტინგი', 'CRM and marketing'], history: ['ცვლილებები', 'Changes'] });
const PERMISSIONS = { contact: 'settings.update', general: 'settings.general.update', commerce: 'settings.commerce.update', returns: 'settings.returns.update', features: 'settings.features.manage', maintenance: 'settings.maintenance.manage', communications: 'settings.communications.manage', crm: 'settings.marketing.manage', marketing: 'settings.marketing.manage' };
const FEATURES = bilingual({
  wishlist: ['რჩეულები', 'Wishlist'], reviews: ['შეფასებები', 'Reviews'], promotions: ['პრომოკოდი, კამპანია და კომპლექტი', 'Promo codes, campaigns and bundles'], comparison: ['პროდუქტების შედარება', 'Product comparison'],
  pickup: ['მაღაზიიდან გატანა', 'Store pickup'], returns: ['დაბრუნების მოთხოვნა ანგარიშიდან', 'Return requests from the account'], notifications: ['შეტყობინებები აპლიკაციაში', 'In-app notifications'],
});
const FEATURE_HINTS = bilingual({
  wishlist: ['გამორთვისას მომხმარებლების შენახული სია არ იშლება', 'Saved lists are kept when this is off'],
  reviews: ['გამორთვისას შეფასებები საიტზე იმალება', 'Existing reviews are hidden when this is off'],
  promotions: ['გამორთვისას ფასდაკლების ეს სახეები ახალ შეკვეთაზე არ მოქმედებს', 'When off, these discounts do not apply to new orders'],
  pickup: ['გამორთვისას გატანის მეთოდი შეკვეთისას არ ჩანს', 'When off, pickup is not offered at checkout'],
  returns: ['ჩართვამდე დაამტკიცეთ დაბრუნების პირობები', 'Approve the return terms before turning this on'],
  notifications: ['წერილები ამისგან დამოუკიდებლად იგზავნება', 'Emails are sent regardless of this setting'],
});
const FIELDS = bilingual({
  name: ['სახელი', 'Name'], description: ['აღწერა', 'Description'], logo: ['ლოგო', 'Logo'], favicon: ['ხატულა', 'Favicon'], supportPhone: ['დახმარების ტელეფონი', 'Support phone'], supportEmail: ['დახმარების ელ. ფოსტა', 'Support email'], defaultLanguage: ['საწყისი ენა', 'Default language'],
  minOrderAmount: ['მინიმალური თანხა', 'Minimum amount'], maxItemQuantity: ['მაქს. რაოდენობა', 'Maximum quantity'], checkoutNotes: ['კომენტარი შეკვეთაზე', 'Order comment'], guestCart: ['კალათა ანგარიშის გარეშე', 'Guest cart'], cashOnDelivery: ['გადახდა მიღებისას', 'Cash on delivery'],
  defaultDeliveryMethod: ['საწყისი მიწოდება', 'Default delivery'], confirmationNote: ['ტექსტი შეკვეთის შემდეგ', 'Text after ordering'], reservationMinutes: ['რეზერვის ვადა', 'Reservation time'], transferExpiryHours: ['გადარიცხვის ვადა', 'Transfer deadline'], customerCancellation: ['კლიენტის გაუქმება', 'Customer cancellation'],
  periodDays: ['ვადა დღეებში', 'Period in days'], statuses: ['ეტაპები', 'Stages'], exchanges: ['გაცვლა', 'Exchanges'], excludedProducts: ['გამონაკლისი პროდუქტები', 'Excluded products'], excludedCategories: ['გამონაკლისი კატეგორიები', 'Excluded categories'], instructions: ['ინსტრუქცია', 'Instructions'],
  enabled: ['ჩართული', 'Enabled'], message: ['შეტყობინება', 'Message'], startsAt: ['დაწყება', 'Start'], endsAt: ['დასრულება', 'End'], contact: ['კონტაქტი', 'Contact'], social: ['სოციალური ქსელები', 'Social networks'], topBarText: ['ზედა ზოლის ტექსტი', 'Top bar text'],
  maxAttempts: ['მცდელობების რაოდენობა', 'Delivery attempts'],
  backoffMinutes: ['პირველი განმეორების შუალედი, წუთი', 'First retry delay, minutes'],
  perMinute: ['მაქსიმუმ წუთში', 'Maximum per minute'],
  notificationRetentionDays: ['შეტყობინების შენახვა, დღე', 'Notification retention, days'],
  inactivityDays: ['არააქტიური კლიენტი, დღე', 'Inactive customer, days'],
  externalDelivery: ['გარე გაგზავნა (ელ. ფოსტა და SMS)', 'External delivery (email and SMS)'],
  inAppEnabled: ['შეტყობინება ანგარიშში', 'In-account notifications'],
  emailEnabled: ['ელ. ფოსტა', 'Email'],
  smsEnabled: ['SMS', 'SMS'],
  abandonedCart: ['მიტოვებული კალათის შეხსენება', 'Abandoned cart reminders'],
  backInStock: ['მარაგში დაბრუნების შეხსენება', 'Back-in-stock alerts'],
  priceDrop: ['ფასის შემცირების შეხსენება', 'Price-drop alerts'],
  abandonedAfterMinutes: ['კალათა მიტოვებულია, წუთი', 'Cart is abandoned after, minutes'],
  reminderIntervalHours: ['შეხსენებებს შორის, საათი', 'Between reminders, hours'],
  maxReminders: ['შეხსენება ერთ კალათაზე', 'Reminders per cart'],
  priceDropPercent: ['ფასის მინიმალური კლება, %', 'Minimum price drop, %'],
  maxPerWeek: ['მარკეტინგი კლიენტზე კვირაში', 'Marketing messages per customer per week'],
  attributionDays: ['შესყიდვის დაკავშირება კამპანიასთან, დღე', 'Purchase attribution window, days'],
  batchSize: ['კამპანიის ერთი ნაწილი', 'Campaign batch size'],
  consentVersion: ['თანხმობის ტექსტის ვერსია', 'Consent text version'],
});
/** რიცხვითი პარამეტრის საზღვრები - backend/models/StoreSettings.js */
const LIMITS = { maxAttempts: [1, 10], backoffMinutes: [1, 60], perMinute: [1, 600], notificationRetentionDays: [30, 1825], inactivityDays: [30, 1095], abandonedAfterMinutes: [30, 10080], reminderIntervalHours: [1, 336], maxReminders: [1, 5], priceDropPercent: [1, 90], maxPerWeek: [1, 20], attributionDays: [1, 60], batchSize: [10, 500] };
const fieldLabel = (key) => FIELDS[key] || FEATURES[key] || (/En$/.test(key) && FIELDS[key.slice(0, -2)] ? `${FIELDS[key.slice(0, -2)]} (EN)` : key);

const History = () => {
  const { tr } = useTr();
  const [section, setSection] = useState('');
  const { data, error, reload } = useRequest((signal) => api.get('/store-settings-history', { params: { section }, signal }).then((r) => r.data), section, { keep: true });
  if (error) return <LoadError error={error} reload={reload} />;
  const show = (value) => (value === true ? tr('კი', 'Yes') : value === false ? tr('არა', 'No') : value === null || value === undefined || value === '' ? '-' : typeof value === 'object' ? JSON.stringify(value) : String(value));
  return (
    <section className="card card-pad form-stack">
      <Field label={tr('სექცია', 'Section')}>
        <select className="select input-sm" value={section} onChange={(e) => setSection(e.target.value)}>
          <option value="">{tr('ყველა', 'All')}</option>
          {['general', 'commerce', 'returns', 'features', 'maintenance', 'communications', 'crm', 'marketing'].map((s) => <option key={s} value={s}>{SECTIONS[s]}</option>)}
          <option value="content">{SECTIONS.contact}</option>
        </select>
      </Field>
      {!data ? <Loader /> : !data.length ? <p className="muted">{tr('ცვლილება ჯერ არ არის', 'No changes yet')}</p> : (
        <ul className="settings-history">
          {data.map((h) => (
            <li key={h._id}>
              <div><strong>{SECTIONS[h.target] || SECTIONS.contact}</strong><span className="muted">{longDateTime(h.createdAt)} · {h.staffName}</span></div>
              {[...new Set([...Object.keys(h.previous || {}), ...Object.keys(h.next || {})])].map((key) => <p key={key}><span>{fieldLabel(key)}:</span> {show(h.previous?.[key])} → <strong>{show(h.next?.[key])}</strong></p>)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

/** თითო სექცია ცალკე ინახება: სხვისი ცვლილება სხვა სექციაშიც revision-ით მოწმდება */
const SettingsForm = ({ initial, onSaved }) => {
  const { tr, lang } = useTr();
  const { can } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [params, setParams] = useSearchParams();
  const tab = SECTIONS[params.get('tab')] ? params.get('tab') : 'contact';
  const [drafts, setDrafts] = useState({});
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const { data: delivery } = useRequest((signal) => api.get('/shipping-method-admin-list', { signal }).then((r) => r.data.items, () => []));
  const { data: categories } = useRequest((signal) => api.get('/category-admin-list', { signal }).then((r) => r.data, () => []));
  const excluded = (initial.returns?.excludedProducts || []).join(',');
  const { data: excludedProducts } = useRequest((signal) => api.get('/product-by-ids', { params: { ids: excluded }, signal }).then((r) => new Map(r.data.map((p) => [p._id, p])), () => new Map()), excluded || null);
  useUnsaved(Object.values(drafts).some(Boolean));
  const saved = tab === 'contact' ? { contact: initial.contact || {}, social: initial.social || {}, topBarText: initial.topBarText, topBarTextEn: initial.topBarTextEn } : initial[tab] || {};
  const form = drafts[tab] || saved;
  const patch = (changes) => { setDrafts((d) => ({ ...d, [tab]: { ...(d[tab] || saved), ...changes } })); setProblem(null); };
  const editable = can(PERMISSIONS[tab]);
  const fieldError = (name) => serverText(problem?.fields?.[name]);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    const values = tab === 'returns' ? { ...form, excludedProducts: form.excludedProducts.map((p) => p._id || p) } : form;
    const request = () => (tab === 'contact' ? api.put('/store-settings-update', { ...values, revision: initial.revision }) : api.put(`/store-settings-section-update/${tab}`, { values, revision: initial.revision }));
    const message = tab === 'maintenance'
      ? form.enabled ? tr('მითითებულ დროს მაღაზია მომხმარებლებისთვის დაიკეტება. პანელი მუშაობას გააგრძელებს.', 'The store closes to customers for the period you set. The admin panel keeps working.') : tr('მაღაზია მომხმარებლებისთვის გაიხსნება.', 'The store opens to customers.')
      : tab === 'marketing' ? tr('გაგზავნა დაიწყება მხოლოდ მაშინ, თუ სერვერზეც ნებადართულია (MARKETING_DELIVERY), და მხოლოდ თანხმობის მქონე კლიენტებთან.', 'Sending starts only if the server allows it too (MARKETING_DELIVERY), and only to customers who agreed.')
      : tr('ცვლილება საიტზე მაშინვე იმოქმედებს. მონაცემები არ იშლება.', 'The change takes effect on the store immediately. No data is deleted.');
    try {
      const response = await confirmAction(request, { lang, level: (['features', 'maintenance'].includes(tab) || (tab === 'marketing' && form.externalDelivery && !saved.externalDelivery)) ? 'confirmation' : 'none', title: tr('ცვლილების დადასტურება', 'Confirm the change'), message, confirmText: tr('შენახვა', 'Save') });
      if (response) {
        setDrafts((d) => ({ ...d, [tab]: null }));
        onSaved(response.data);
        toast({ title: tr('პარამეტრები შენახულია', 'Settings saved') });
      }
    } catch (err) {
      setProblem({ message: errorText(err), code: err.response?.data?.code, fields: err.response?.data?.fields });
    }
    setBusy(false);
  };
  const input = (name, label, props = {}) => <Field label={label} hint={props.hint} error={fieldError(name)}><input className="input" value={form[name] ?? ''} aria-invalid={fieldError(name) ? true : undefined} onChange={(e) => patch({ [name]: e.target.value })} {...props} hint={undefined} /></Field>;
  const whole = (name, hint) => <div key={name}>{input(name, FIELDS[name], { type: 'number', min: LIMITS[name][0], max: LIMITS[name][1], step: 1, required: true, hint: `${LIMITS[name].join('-')}${hint ? `. ${hint}` : ''}` })}</div>;
  const flag = (name, hint) => <div key={name} className="feature-row"><Toggle checked={form[name]} onChange={(value) => patch({ [name]: value })}>{FIELDS[name]}</Toggle>{hint && <span className="field-hint">{hint}</span>}</div>;
  const nested = (group, name, label, props) => <Field key={name} label={label}><input className="input" value={form[group][name] || ''} onChange={(e) => patch({ [group]: { ...form[group], [name]: e.target.value } })} {...props} /></Field>;
  const toggleIn = (name, value) => patch({ [name]: form[name].includes(value) ? form[name].filter((v) => v !== value) : [...form[name], value] });
  return (
    <>
      <div className="page-tabs"><Tabs active={tab} onChange={(id) => { setProblem(null); setParams(id === 'contact' ? {} : { tab: id }, { replace: true }); }} tabs={Object.keys(SECTIONS).map((id) => ({ id, label: `${SECTIONS[id]}${drafts[id] ? ' •' : ''}` }))} /></div>
      {tab === 'history' ? <History key={initial.revision} /> : (
        <form className="form-stack" onSubmit={save}>
          {!editable && <Alert type="info">{tr('ამ პარამეტრების შეცვლის უფლება არ გაქვთ.', 'You do not have permission to change these settings.')}</Alert>}
          {problem && <Alert>{problem.message}</Alert>}
          {problem?.code === 'EDIT_CONFLICT' && <div><button type="button" className="btn btn-sm" onClick={() => onSaved(null)}>{tr('ბოლო მონაცემების ჩატვირთვა', 'Load the latest settings')}</button> <span className="field-hint">{tr('თქვენი შეუნახავი ცვლილება ფორმაში დარჩება', 'Your unsaved changes stay in the form')}</span></div>}
          <fieldset className="plain" disabled={!editable}>
            <section className="card card-pad form-stack settings-form">
              {tab === 'contact' && (
                <>
                  <p className="muted">{tr('ცარიელი ველი საიტზე არ ჩანს.', 'Empty fields are not shown on the store.')}</p>
                  <BilingualField label={FIELDS.topBarText} name="topBarText" form={form} onChange={patch} maxLength={200} />
                  <div className="form-grid">{nested('contact', 'phone', tr('ტელეფონი', 'Phone'))}{nested('contact', 'email', tr('ელ. ფოსტა', 'Email'), { type: 'email' })}{nested('contact', 'mapUrl', tr('რუკის ბმული', 'Map link'))}</div>
                  <BilingualField label={tr('მისამართი', 'Address')} name="address" form={form.contact} onChange={(p) => patch({ contact: { ...form.contact, ...p } })} />
                  <BilingualField label={tr('სამუშაო საათები', 'Working hours')} name="workingHours" form={form.contact} onChange={(p) => patch({ contact: { ...form.contact, ...p } })} />
                  <div className="form-grid">{Object.entries(SOCIAL).map(([name, label]) => nested('social', name, label, { placeholder: 'https://...' }))}</div>
                  <p className="field-hint">{tr('აქედან გადავიდა:', 'Moved from here:')} <Link className="link" to="/pages">{tr('გვერდები', 'Pages')}</Link>, <Link className="link" to="/faq">{tr('ხშირი კითხვები', 'FAQ')}</Link>, <Link className="link" to="/delivery-methods">{tr('მიწოდება', 'Delivery')}</Link></p>
                </>
              )}
              {tab === 'general' && (
                <>
                  <BilingualField label={tr('მაღაზიის სახელი', 'Store name')} name="name" form={form} onChange={patch} maxLength={100} hint={tr('ცარიელი - Arigato', 'Empty - Arigato')} />
                  <BilingualField label={tr('მოკლე აღწერა', 'Short description')} name="description" form={form} onChange={patch} maxLength={500} multiline hint={tr('საძიებო სისტემებისა და სოციალური ქსელებისთვის', 'Used by search engines and social networks')} />
                  <div className="form-grid">
                    <ImageField label={tr('ლოგო', 'Logo')} hint={fieldError('logo') || tr('ცარიელი - ჩაშენებული ლოგო', 'Empty - the built-in logo')} value={form.logo} onChange={(logo) => patch({ logo })} />
                    <ImageField label={tr('ბრაუზერის ხატულა', 'Browser icon (favicon)')} hint={fieldError('favicon') || tr('კვადრატული PNG, მინიმუმ 96 × 96', 'Square PNG, at least 96 × 96')} value={form.favicon} onChange={(favicon) => patch({ favicon })} />
                    {input('supportPhone', FIELDS.supportPhone)}
                    {input('supportEmail', FIELDS.supportEmail, { type: 'email' })}
                    <Field label={tr('საიტის საწყისი ენა', 'Default store language')} hint={tr('ახალი ვიზიტორისთვის. ვინც ენა უკვე აირჩია, არჩევანს ინარჩუნებს', 'For new visitors. Anyone who already chose a language keeps it')}>
                      <select className="select" value={form.defaultLanguage} onChange={(e) => patch({ defaultLanguage: e.target.value })}><option value="ka">ქართული</option><option value="en">English</option></select>
                    </Field>
                  </div>
                  <p className="field-hint">{tr('ვალუტა: ლარი (GEL). დროის სარტყელი: თბილისი (UTC+4).', 'Currency: Georgian lari (GEL). Time zone: Tbilisi (UTC+4).')}</p>
                </>
              )}
              {tab === 'commerce' && (
                <>
                  <p className="muted">{tr('ცვლილება მოქმედებს ახალ შეკვეთებზე. უკვე გაფორმებული შეკვეთის ფასი, მიწოდება და ვადა არ იცვლება.', 'Changes apply to new orders. The price, delivery and deadline of existing orders do not change.')}</p>
                  <div className="form-grid">
                    {input('minOrderAmount', tr('შეკვეთის მინიმალური თანხა, ₾', 'Minimum order amount, GEL'), { type: 'number', min: 0, step: '0.01', required: true, hint: tr('0 - შეზღუდვა არ არის', '0 - no minimum') })}
                    {input('maxItemQuantity', tr('ერთი პროდუქტის მაქსიმალური რაოდენობა', 'Maximum quantity of one product'), { type: 'number', min: 1, step: 1, required: true })}
                    {input('reservationMinutes', tr('ბარათით გადახდის ვადა, წუთი', 'Card payment deadline, minutes'), { type: 'number', min: 15, max: 1440, step: 1, hint: tr('15-1440. ცარიელი - სერვერის მნიშვნელობა. ვადის გასვლისას მარაგი თავისუფლდება', '15-1440. Empty - the server value. Stock is released after the deadline') })}
                    {input('transferExpiryHours', tr('საბანკო გადარიცხვის ვადა, საათი', 'Bank transfer deadline, hours'), { type: 'number', min: 1, max: 720, step: 1, required: true, hint: tr('1-720. ვადის გასვლისას შეკვეთა უქმდება', '1-720. The order is cancelled after the deadline') })}
                    <Field label={tr('წინასწარ არჩეული მიწოდება', 'Preselected delivery')} error={fieldError('defaultDeliveryMethod')}>
                      <select className="select" value={form.defaultDeliveryMethod || ''} onChange={(e) => patch({ defaultDeliveryMethod: e.target.value })}>
                        <option value="">{tr('პირველი ხელმისაწვდომი', 'First available')}</option>
                        {(delivery || []).filter((m) => m.isActive).map((m) => <option key={m.code} value={m.code}>{localized(m, 'name')}</option>)}
                        {form.defaultDeliveryMethod && !(delivery || []).some((m) => m.isActive && m.code === form.defaultDeliveryMethod) && <option value={form.defaultDeliveryMethod}>{form.defaultDeliveryMethod}</option>}
                      </select>
                    </Field>
                    <Field label={tr('კლიენტს შეუძლია გააუქმოს', 'Customers can cancel')}>
                      <select className="select" value={form.customerCancellation} onChange={(e) => patch({ customerCancellation: e.target.value })}><option value="unpaid">{tr('მხოლოდ გადაუხდელი შეკვეთა', 'Unpaid orders only')}</option><option value="pending">{tr('ნებისმიერი დამუშავებამდე', 'Any order before processing')}</option></select>
                    </Field>
                  </div>
                  <Toggle checked={form.guestCart} onChange={(guestCart) => patch({ guestCart })}>{tr('კალათა მუშაობს ანგარიშის გარეშე', 'The cart works without an account')}</Toggle>
                  <Toggle checked={form.checkoutNotes} onChange={(checkoutNotes) => patch({ checkoutNotes })}>{tr('მყიდველს შეუძლია კომენტარის დამატება', 'Customers can add a comment')}</Toggle>
                  <Toggle checked={form.cashOnDelivery} onChange={(cashOnDelivery) => patch({ cashOnDelivery })}>{tr('გადახდა მიღებისას', 'Cash on delivery')}</Toggle>
                  <BilingualField label={tr('ტექსტი შეკვეთის დადასტურების გვერდზე', 'Text on the order confirmation page')} name="confirmationNote" form={form} onChange={patch} maxLength={500} multiline />
                </>
              )}
              {tab === 'returns' && (
                <>
                  <Alert type="info">{tr('საწყისი მნიშვნელობები ნიმუშია და არა დამტკიცებული პოლიტიკა. გადაამოწმეთ, სანამ ფუნქციას ჩართავთ.', 'The initial values are examples, not an approved policy. Review them before turning the feature on.')}</Alert>
                  <div className="form-grid">{input('periodDays', tr('დაბრუნების ვადა, დღე', 'Return period, days'), { type: 'number', min: 1, max: 365, step: 1, required: true, hint: tr('ითვლება შეკვეთის ჩაბარებიდან', 'Counted from delivery of the order') })}</div>
                  <fieldset className="plain form-stack">
                    <legend className="field-label">{tr('რომელ ეტაპზე შეიძლება მოთხოვნა', 'When a request is possible')}</legend>
                    {[['completed', tr('დასრულებული შეკვეთა', 'Completed order')], ['shipped', tr('გაგზავნილი შეკვეთა', 'Shipped order')]].map(([value, label]) => <label key={value} className="check"><input type="checkbox" checked={form.statuses.includes(value)} onChange={() => toggleIn('statuses', value)} /> {label}</label>)}
                    {fieldError('statuses') && <span className="field-error">{fieldError('statuses')}</span>}
                  </fieldset>
                  <Toggle checked={form.exchanges} onChange={(exchanges) => patch({ exchanges })}>{tr('კლიენტს შეუძლია გაცვლის მოთხოვნა', 'Customers can ask for an exchange')}</Toggle>
                  <ProductPicker label={tr('პროდუქტები, რომლებიც არ ბრუნდება', 'Products that cannot be returned')} value={form.excludedProducts.map((p) => p._id ? p : excludedProducts?.get(p) || { _id: p, name: tr('წაშლილი პროდუქტი', 'Deleted product') })} onChange={(products) => patch({ excludedProducts: products })} />
                  <div className="field">
                    <span className="field-label">{tr('კატეგორიები, რომლებიც არ ბრუნდება', 'Categories that cannot be returned')}</span>
                    <div className="attribute-options">{categoryOptions(categories || [], (c) => localized(c, 'name')).map(([id, label]) => <label key={id} className="check"><input type="checkbox" checked={form.excludedCategories.includes(id)} onChange={() => toggleIn('excludedCategories', id)} /> {label}</label>)}</div>
                  </div>
                  <BilingualField label={tr('ინსტრუქცია კლიენტისთვის', 'Instructions for customers')} name="instructions" form={form} onChange={patch} maxLength={2000} multiline />
                </>
              )}
              {tab === 'features' && Object.keys(FEATURES).map((key) => (
                <div key={key} className="feature-row"><Toggle checked={form[key]} onChange={(value) => patch({ [key]: value })}>{FEATURES[key]}</Toggle>{FEATURE_HINTS[key] && <span className="field-hint">{FEATURE_HINTS[key]}</span>}</div>
              ))}
              {tab === 'communications' && (
                <>
                  <p className="muted">{tr('დროებითი შეცდომისას შეტყობინება თავიდან იგზავნება, ყოველ ჯერზე უფრო დიდი შუალედით. მუდმივი შეცდომა და ვადაგასული კოდი არ მეორდება.', 'After a temporary error the message is sent again, each time after a longer delay. Permanent errors and expired codes are never repeated.')}</p>
                  <div className="form-grid">{whole('maxAttempts')}{whole('backoffMinutes', tr('შემდეგი შუალედი ოთხჯერ იზრდება, მაქსიმუმ 6 საათი', 'Each next delay is four times longer, up to 6 hours'))}{whole('perMinute', tr('შეკვეთის შეტყობინებები მარკეტინგზე ადრე იგზავნება', 'Order messages go before marketing'))}{whole('notificationRetentionDays', tr('ვადის შემდეგ შეტყობინება ანგარიშიდან იშლება. წინა ვერსიის შეტყობინებები არ იშლება', 'Older notifications are deleted from accounts. Notifications from the previous version are kept'))}</div>
                </>
              )}
              {tab === 'crm' && <div className="form-grid">{whole('inactivityDays', tr('ამდენი დღე შესყიდვის გარეშე: ანალიტიკასა და კლიენტის პროფილში', 'Days without a purchase, used in analytics and the customer profile'))}</div>}
              {tab === 'marketing' && (
                <>
                  <Alert type="info">{tr('ყველაფერი გამორთულია, სანამ თავად არ ჩართავთ. შეტყობინებას მხოლოდ ის კლიენტი იღებს, ვინც არხსაც და თემასაც დაეთანხმა.', 'Everything is off until you turn it on. Only customers who agreed to both the channel and the topic receive messages.')}</Alert>
                  <h3 className="card-title">{tr('არხები', 'Channels')}</h3>
                  {flag('inAppEnabled')}{flag('externalDelivery', tr('საჭიროა სერვერის MARKETING_DELIVERY=enabled მნიშვნელობაც', 'Also needs MARKETING_DELIVERY=enabled on the server'))}{flag('emailEnabled')}{flag('smsEnabled')}
                  <h3 className="card-title">{tr('ავტომატიზაცია', 'Automations')}</h3>
                  {flag('abandonedCart')}{flag('backInStock')}{flag('priceDrop')}
                  <div className="form-grid">{['abandonedAfterMinutes', 'reminderIntervalHours', 'maxReminders', 'priceDropPercent', 'maxPerWeek', 'attributionDays', 'batchSize'].map((k) => whole(k))}{input('consentVersion', FIELDS.consentVersion, { maxLength: 20, required: true, hint: tr('შეცვალეთ, როცა თანხმობის ტექსტი იცვლება', 'Change it when the consent text changes') })}</div>
                </>
              )}
              {tab === 'maintenance' && (
                <>
                  <p className="muted">{tr('მაღაზია დროებით იკეტება და ვიზიტორი ხედავს შეტყობინებას. პანელი, ბანკის პასუხები და მიმდინარე გადახდების დამუშავება მუშაობს.', 'The store closes temporarily and visitors see the message. The admin panel, bank callbacks and payments in progress keep working.')}</p>
                  <Toggle checked={form.enabled} onChange={(enabled) => patch({ enabled })}>{tr('ტექნიკური რეჟიმი ჩართულია', 'Maintenance mode is on')}</Toggle>
                  <BilingualField label={tr('შეტყობინება ვიზიტორისთვის', 'Message for visitors')} name="message" form={form} onChange={patch} maxLength={500} multiline required={form.enabled} />
                  <div className="form-grid">
                    <Field label={tr('დაწყება', 'Start')} hint={tr('თბილისის დრო. ცარიელი - შენახვისთანავე', 'Tbilisi time. Empty - as soon as you save')}><DateTimeInput value={form.startsAt} onChange={(startsAt) => patch({ startsAt })} /></Field>
                    <Field label={tr('დასრულება', 'End')} error={fieldError('endsAt')} hint={tr('ცარიელი - სანამ არ გამორთავთ', 'Empty - until you turn it off')}><DateTimeInput value={form.endsAt} onChange={(endsAt) => patch({ endsAt })} /></Field>
                  </div>
                </>
              )}
            </section>
          </fieldset>
          {editable && (
            <div className={`role-save ${drafts[tab] ? 'dirty' : ''}`}>
              <span>{drafts[tab] ? tr('შეუნახავი ცვლილებები', 'Unsaved changes') : ''}</span>
              <button type="button" className="btn" disabled={!drafts[tab] || busy} onClick={() => { setDrafts((d) => ({ ...d, [tab]: null })); setProblem(null); }}>{tr('გაუქმება', 'Discard')}</button>
              <button type="submit" className="btn btn-primary" disabled={!drafts[tab] || busy}>{tr('შენახვა', 'Save')}</button>
            </div>
          )}
        </form>
      )}
    </>
  );
};

const AdminSettings = () => {
  const { tr } = useTr();
  const { data, error, reload, setData } = useRequest((signal) => api.get('/store-settings-full', { signal }).then((r) => r.data), 'settings', { keep: true });
  if (error) return <LoadError error={error} reload={reload} />;
  return (
    <div>
      <PageHead title={tr('მაღაზიის პარამეტრები', 'Store settings')} text={text('კონტაქტი, შეკვეთის წესები, ფუნქციები და ტექნიკური რეჟიმი', 'Contact details, ordering rules, features and maintenance')} />
      {data ? <SettingsForm initial={data} onSaved={(next) => (next ? setData(next) : reload())} /> : <Loader />}
    </div>
  );
};
export default AdminSettings;
