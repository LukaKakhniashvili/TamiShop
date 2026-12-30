import { useState } from 'react';
import api, { errorText } from '../api/axios';
import LoadError from '../components/LoadError';
import { PageHead } from '../components/list';
import Overlay from '../components/Overlay';
import { Alert, Field, Loader, Submit, formatPrice } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { useSubmit } from '../hooks/useSubmit';
import { bilingual, localized, useTr } from '../utils/i18n';
import { BilingualField, Toggle } from './fields';

const ISSUES = bilingual({
  CARD_DISABLED_BY_SERVER: ['ბარათით გადახდა სერვერის გარემოში გამორთულია. პანელიდან ვერ ჩაირთვება.', 'Card payments are switched off in the server environment. They cannot be enabled here.'],
  PROVIDER_NOT_CONFIGURED: ['ბანკის ინტეგრაცია გამართული არ არის. მონაცემები მხოლოდ სერვერის გარემოში იწერება.', 'The bank integration is not configured. Credentials are set only in the server environment.'],
  INSTRUCTIONS_REQUIRED: ['შეავსეთ ინსტრუქცია: სად და როგორ უნდა ჩარიცხოს კლიენტმა თანხა.', 'Fill in the instructions: where and how the customer should transfer the money.'],
});
const MODES = bilingual({ sandbox: ['სატესტო', 'Sandbox'], live: ['რეალური', 'Live'] });
const FIELDS = ['name', 'nameEn', 'description', 'descriptionEn', 'instructions', 'instructionsEn', 'banks', 'deliveryMethods', 'minAmount', 'maxAmount', 'order'];

const MethodForm = ({ method, deliveryMethods, onClose, onSaved }) => {
  const { tr } = useTr();
  const toast = useToast();
  const [form, setForm] = useState({ ...method, banks: method.banks || [], deliveryMethods: method.deliveryMethods || [] });
  const patch = (changes) => setForm((f) => ({ ...f, ...changes }));
  const { error, busy, submit } = useSubmit(async () => {
    await api.put(`/payment-method-update/${method.code}`, Object.fromEntries(FIELDS.map((f) => [f, form[f]])));
    toast({ title: tr('შენახულია', 'Saved') });
    onSaved();
  });
  const checks = (field, options) => (
    <div className="attribute-options">
      {options.map(([id, label]) => (
        <label className="check" key={id}><input type="checkbox" checked={form[field].includes(id)} onChange={(e) => patch({ [field]: e.target.checked ? [...form[field], id] : form[field].filter((x) => x !== id) })} /> {label}</label>
      ))}
    </div>
  );
  const number = (name, label, hint) => <Field label={label} hint={hint}><input className="input" type="number" min="0" step={name === 'order' ? 1 : '0.01'} value={form[name] ?? ''} onChange={(e) => patch({ [name]: e.target.value })} /></Field>;
  return (
    <Overlay
      open onClose={onClose} side="center" className="order-modal" title={localized(method, 'name')}
      footer={<div className="form-actions"><Submit form="payment-method" loading={busy} className="btn-primary">{tr('შენახვა', 'Save')}</Submit><button type="button" className="btn" onClick={onClose}>{tr('გაუქმება', 'Cancel')}</button></div>}
    >
      <form id="payment-method" className="form-stack" onSubmit={submit}>
        <Alert>{error}</Alert>
        <BilingualField label={tr('სახელი', 'Name')} name="name" form={form} onChange={patch} required />
        <BilingualField label={tr('აღწერა', 'Description')} name="description" form={form} onChange={patch} />
        <BilingualField label={tr('ინსტრუქცია კლიენტისთვის', 'Instructions for the customer')} name="instructions" form={form} onChange={patch} multiline hint={method.code === 'bank_transfer' ? tr('მაგ. ანგარიშის ნომერი და რა უნდა მიეთითოს დანიშნულებაში', 'For example the account number and the payment reference') : undefined} />
        {method.code === 'card' && (
          <fieldset className="plain">
            <legend className="field-label">{tr('ბანკები', 'Banks')}</legend>
            {checks('banks', (method.availableBanks || []).map((b) => [b.id, `${tr(b.name, b.latin)}${b.mode ? ` (${MODES[b.mode]})` : ` (${tr('გამართული არ არის', 'not configured')})`}`]))}
            <span className="field-hint">{tr('არცერთი არ არის მონიშნული - ყველა გამართული ბანკი', 'None selected means every configured bank')}</span>
          </fieldset>
        )}
        {deliveryMethods.length > 0 && (
          <fieldset className="plain">
            <legend className="field-label">{tr('რომელ მიწოდებაზე მოქმედებს', 'Available for these delivery methods')}</legend>
            {checks('deliveryMethods', deliveryMethods.map((m) => [m.code, localized(m, 'name')]))}
            <span className="field-hint">{tr('არცერთი არ არის მონიშნული - ყველა', 'None selected means all')}</span>
          </fieldset>
        )}
        <div className="form-grid">
          {number('minAmount', tr('მინიმალური თანხა (₾)', 'Minimum amount (₾)'))}
          {number('maxAmount', tr('მაქსიმალური თანხა (₾)', 'Maximum amount (₾)'))}
          {number('order', tr('რიგითობა', 'Display order'))}
        </div>
      </form>
    </Overlay>
  );
};

const PaymentMethods = () => {
  const { tr, lang } = useTr();
  const { can } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [editing, setEditing] = useState(null);
  const { data, error, reload } = useRequest((signal) => api.get('/payment-method-admin-list', { signal }).then((r) => r.data), 'methods', { keep: true });
  const { data: delivery } = useRequest((signal) => api.get('/shipping-method-admin-list', { signal }).then((r) => r.data.items, () => []));
  if (error) return <LoadError error={error} reload={reload} />;
  const toggle = async (m, isActive) => {
    try {
      const done = await confirmAction(() => api.put(`/payment-method-update/${m.code}`, { isActive }), {
        lang, level: isActive ? 'none' : 'confirmation', title: tr('მეთოდის გამორთვა', 'Turn off the method'), confirmText: tr('გამორთვა', 'Turn off'),
        message: tr(`„${m.name}" შეკვეთისას აღარ გამოჩნდება. არსებული შეკვეთები არ იცვლება.`, `"${localized(m, 'name')}" will no longer be offered at checkout. Existing orders do not change.`),
      });
      if (!done) return;
      toast({ title: isActive ? tr('მეთოდი ჩაირთო', 'Method enabled') : tr('მეთოდი გამოირთო', 'Method disabled') });
      reload();
    } catch (err) {
      toast({ type: 'error', title: tr('ვერ შეიცვალა', 'Could not change'), description: errorText(err) });
    }
  };
  return (
    <div>
      <PageHead title={tr('გადახდის მეთოდები', 'Payment methods')} text={tr('რა მეთოდით შეუძლია კლიენტს გადახდა. ბანკის გასაღებები მხოლოდ სერვერის გარემოში ინახება', 'How customers can pay. Bank credentials are stored only in the server environment')} />
      {!data ? <Loader /> : (
        <div className="form-stack">
          {data.items.map((m) => (
            <section className="card card-pad method-card" key={m.code}>
              <div>
                <h2 className="card-title">{localized(m, 'name')} <code>{m.code}</code></h2>
                <p className="muted">{localized(m, 'description')}</p>
                {m.issue && <Alert type={m.isActive ? 'warning' : 'info'}>{ISSUES[m.issue] || m.issue}</Alert>}
                <p className="method-facts">
                  {(m.minAmount || m.maxAmount) && <span>{tr('თანხა', 'Amount')}: {m.minAmount ? formatPrice(m.minAmount) : '0 ₾'} - {m.maxAmount ? formatPrice(m.maxAmount) : '∞'}</span>}
                  {m.availableBanks?.filter((b) => b.mode).map((b) => <span key={b.id} className={`pill no-dot ${b.mode === 'live' ? 'pill-warning' : 'pill-info'}`}>{tr(b.name, b.latin)}: {MODES[b.mode]}</span>)}
                </p>
              </div>
              <div className="method-actions">
                <Toggle checked={m.isActive} disabled={!can(m.isActive ? 'payment-methods.deactivate' : 'payment-methods.activate') || (!m.isActive && Boolean(m.issue))} onChange={(v) => toggle(m, v)}>{m.isActive ? tr('აქტიური', 'Active') : tr('გამორთული', 'Inactive')}</Toggle>
                {can('payment-methods.update') && <button type="button" className="btn btn-sm" onClick={() => setEditing(m)}>{tr('რედაქტირება', 'Edit')}</button>}
              </div>
            </section>
          ))}
        </div>
      )}
      {editing && <MethodForm method={editing} deliveryMethods={delivery || []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </div>
  );
};
export default PaymentMethods;
