import { useRef, useState } from 'react';
import api from '../api/axios';
import Overlay from '../components/Overlay';
import { Alert, Field } from '../components/ui';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useSubmit } from '../hooks/useSubmit';
import { ADJUSTMENTS, localName } from '../utils/inventoryText';

const newKey = () => crypto.randomUUID?.() || [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
const signed = (n) => (n > 0 ? `+${n}` : String(n));
export const itemLabel = (item, lang) => [localName(item, lang), localName(item, lang, 'label')].filter(Boolean).join(' - ');

const Footer = ({ t, onClose, busy, disabled, label, form }) => (
  <div className="dialog-actions">
    <button type="button" className="btn" onClick={onClose}>{t.cancel}</button>
    <button type="submit" form={form} className="btn btn-primary" disabled={busy || disabled}>{busy && <span className="spinner" />} {label}</button>
  </div>
);

/** კორექტირება წინასწარი შედეგით. აღრიცხვის გარეშე პოზიციას მხოლოდ საწყისი მარაგი შეიძლება მიენიჭოს */
export const AdjustDialog = ({ item, t, lang, onClose, onDone }) => {
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const key = useRef(newKey()).current; // ფანჯრის ერთი გახსნა — ერთი მოქმედება, ორმაგი გაგზავნისასაც
  const [form, setForm] = useState({ type: item.tracked ? 'increase' : 'opening', quantity: '', reason: '', comment: '' });
  const set = (name) => (e) => setForm((f) => ({ ...f, [name]: e.target.value }));
  const types = Object.keys(ADJUSTMENTS).filter((type) => (type === 'opening') !== item.tracked);
  const direction = ADJUSTMENTS[form.type];
  const amount = form.quantity === '' ? NaN : Number(form.quantity);
  const known = Number.isInteger(amount) && amount >= 0;
  const current = item.onHand ?? 0;
  const result = !known ? null : direction ? current + direction * amount : amount;
  let problem = '';
  if (form.quantity !== '' && !known) problem = t.whole;
  else if (known && result < 0) problem = t.negative;
  else if (known && result < item.reserved) problem = t.belowReserved(item.reserved);
  else if (known && item.tracked && result === current) problem = t.noChange;
  const label = itemLabel(item, lang);

  const submit = async (e) => {
    e.preventDefault();
    const body = { ...form, variantId: item.variantId, quantity: amount, idempotencyKey: key, ...(item.tracked ? { expected: item.onHand } : {}) };
    const request = () =>
      // აღრიცხვის ჩართვას საკუთარი უფლება აქვს (inventory.tracking.manage)
      (item.tracked ? api.post(`/inventory-adjust/${item.product}`, body) : api.put(`/inventory-tracking-update/${item.product}`, { ...body, enabled: true })).catch((err) => {
        if (err.response?.status === 409) onDone(); // რაოდენობა ამასობაში შეიცვალა — ფანჯარა ახალს აჩვენებს
        throw err;
      });
    const response = await confirmAction(request, { lang, danger: false, title: t.adjustTitle, message: t.confirmAdjust(label, item.tracked ? current : '-', result), confirmText: t.confirm, cancelText: t.cancel });
    if (!response) return;
    toast({ title: response.data.repeated ? t.repeated : item.tracked ? t.adjusted : t.trackingOn, description: `${label}: ${response.data.item.onHand}` });
    onDone();
    onClose();
  };
  const row = (name, value) => <div><dt>{name}</dt><dd>{value}</dd></div>;
  return (
    <Overlay open onClose={onClose} side="center" title={item.tracked ? t.adjustTitle : t.startTracking} footer={<Footer t={t} onClose={onClose} form="adjust-form" disabled={!known || Boolean(problem) || form.reason.trim().length < 2} label={t.continue} />}>
      <form id="adjust-form" className="form-stack" onSubmit={submit}>
        <p><strong>{label}</strong><br /><code className="muted">{item.sku}</code></p>
        {!item.tracked && <Alert type="info">{t.openingText}</Alert>}
        <div className="form-grid">
          <Field label={t.type}>
            <select className="select" value={form.type} onChange={set('type')} disabled={types.length === 1}>
              {types.map((type) => <option key={type} value={type}>{t.types[type]}</option>)}
            </select>
          </Field>
          <Field label={direction ? t.quantity : t.newQuantity} required error={problem}>
            <input className="input" type="number" min="0" step="1" inputMode="numeric" value={form.quantity} onChange={set('quantity')} required data-autofocus />
          </Field>
        </div>
        <Field label={t.reason} required><input className="input" value={form.reason} onChange={set('reason')} placeholder={t.reasonHint} maxLength={200} required /></Field>
        {item.tracked && <Field label={t.comment} hint={t.optional}><textarea className="textarea" rows={2} value={form.comment} onChange={set('comment')} maxLength={500} /></Field>}
        <dl className="summary-details stock-preview">
          {row(t.current, item.tracked ? current : '-')}
          {row(t.change, known ? signed(result - current) : '-')}
          {row(t.result, known ? <strong>{result}</strong> : '-')}
          {row(t.reserved, item.reserved)}
          {row(t.resultAvailable, known ? <strong>{Math.max(0, result - item.reserved)}</strong> : '-')}
        </dl>
      </form>
    </Overlay>
  );
};

/** item — პოზიციის გამონაკლისი; item-ის გარეშე — მაღაზიის საერთო ზღვარი */
export const ThresholdDialog = ({ item, storeThreshold, t, lang, onClose, onDone }) => {
  const toast = useToast();
  const [value, setValue] = useState(String((item ? item.ownThreshold : storeThreshold) ?? ''));
  const { error, busy, submit } = useSubmit(async () => {
    const lowStockThreshold = value === '' ? null : Number(value);
    await (item ? api.put(`/inventory-threshold-update/${item.product}`, { variantId: item.variantId, lowStockThreshold }) : api.put('/inventory-settings-update', { lowStockThreshold }));
    toast({ title: t.thresholdSaved });
    onDone();
    onClose();
  });
  return (
    <Overlay open onClose={onClose} side="center" title={item ? t.thresholdTitle : t.storeThreshold} footer={<Footer t={t} onClose={onClose} form="threshold-form" busy={busy} label={t.save} />}>
      <form id="threshold-form" className="form-stack" onSubmit={submit}>
        {item && <p><strong>{itemLabel(item, lang)}</strong></p>}
        <Alert>{error}</Alert>
        <Field label={t.threshold} required={!item} hint={item ? t.thresholdHint(storeThreshold) : t.storeThresholdText}>
          <input className="input" type="number" min="0" step="1" value={value} onChange={(e) => setValue(e.target.value)} required={!item} data-autofocus />
        </Field>
      </form>
    </Overlay>
  );
};
