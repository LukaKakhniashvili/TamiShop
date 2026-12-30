import { useMemo, useState } from 'react';
import api, { errorText } from '../api/axios';
import Overlay from '../components/Overlay';
import { Alert, Field, Loader, formatPrice } from '../components/ui';
import { exceptionLabels, paymentMethodLabels } from '../constants';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { useTr } from '../utils/i18n';

const round = (n) => Math.round(n * 100) / 100;

/**
 * თანხის დაბრუნება შეკვეთაზე: ნივთები, მიწოდება ან სხვა თანხა. სერვერი ყველა თანხას თავიდან ითვლის და ნაშთს ამოწმებს.
 * suggestion — დაბრუნების მოთხოვნის ნივთები: [{ line, quantity }]
 */
const RefundDialog = ({ orderId, orderNumber, returnRequest, suggestion = [], transactionId, onClose, onDone }) => {
  const { tr, lang } = useTr();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const { data, error: loadError } = useRequest((signal) => api.get(`/refund-options/${orderId}`, { signal }).then((r) => r.data), orderId);
  const [form, setForm] = useState({ transaction: transactionId || '', items: Object.fromEntries(suggestion.map((s) => [s.line, s.quantity])), delivery: '', other: '', reason: returnRequest ? `${tr('დაბრუნება', 'Return')} ${returnRequest.number}` : '' });
  const [error, setError] = useState('');
  const key = useMemo(() => crypto.randomUUID(), []); // განმეორებითი გაგზავნა მეორე დაბრუნებას არ ქმნის
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const available = data?.transactions.filter((t) => t.refundable > 0) || [];
  const transaction = available.find((t) => t.id === form.transaction) || available[0];
  const itemsTotal = round((data?.items || []).reduce((sum, i) => sum + i.units.slice(0, form.items[i.line] || 0).reduce((s, u) => s + u, 0), 0));
  const total = round(itemsTotal + (Number(form.delivery) || 0) + (Number(form.other) || 0));
  const problem = !transaction ? tr('დასაბრუნებელი თანხა არ არის', 'There is nothing to refund') : total <= 0 ? tr('აირჩიეთ ნივთი ან მიუთითეთ თანხა', 'Choose an item or enter an amount') : total > transaction.refundable ? tr(`თანხა ნაშთს აღემატება (${formatPrice(transaction.refundable)})`, `The amount exceeds the remaining balance (${formatPrice(transaction.refundable)})`) : form.reason.trim().length < 3 ? tr('მიუთითეთ მიზეზი', 'Enter a reason') : '';
  const submit = async () => {
    setError('');
    const manual = transaction.method !== 'card' || transaction.mode === 'live';
    try {
      const response = await confirmAction(
        (stepUp) => api.post(`/refund-create/${orderId}`, {
          transactionId: transaction.id, returnId: returnRequest?._id, reason: form.reason, idempotencyKey: key, delivery: form.delivery || undefined, other: form.other || undefined,
          items: Object.entries(form.items).filter(([, quantity]) => quantity > 0).map(([line, quantity]) => ({ line: Number(line), quantity })), stepUp,
        }),
        { lang, level: 'password', title: tr('თანხის დაბრუნება', 'Refund'), confirmText: tr(`დაბრუნება: ${formatPrice(total)}`, `Refund ${formatPrice(total)}`), message: `${orderNumber}: ${formatPrice(total)}. ${manual ? tr('თანხა კლიენტს ხელით უნდა დაუბრუნოთ, შემდეგ კი დაბრუნება დაადასტუროთ.', 'Return the money to the customer yourself, then confirm the refund here.') : tr('მოთხოვნა ბანკის სისტემას გადაეცემა.', 'The request will be sent to the bank system.')} ${tr('მარაგი არ იცვლება.', 'Stock does not change.')}` }
      );
      if (!response) return;
      toast({ title: response.data.status === 'completed' ? tr('თანხა დაბრუნდა', 'Refund completed') : tr('დაბრუნება შეიქმნა', 'Refund created'), description: `${response.data.number}: ${formatPrice(response.data.amount)}` });
      onDone(response.data);
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <Overlay
      open onClose={onClose} side="center" className="order-modal" title={`${tr('თანხის დაბრუნება', 'Refund')}: ${orderNumber}`}
      footer={data && <div className="refund-foot"><span>{tr('სულ', 'Total')}: <strong>{formatPrice(total)}</strong>{problem && <small className="muted">{problem}</small>}</span><button type="button" className="btn btn-primary" disabled={Boolean(problem)} onClick={submit}>{tr('გაგრძელება', 'Continue')}</button></div>}
    >
      <Alert>{error || (loadError && errorText(loadError))}</Alert>
      {!data ? !loadError && <Loader /> : (
        <div className="form-stack">
          <Field label={tr('რომელი გადახდიდან', 'From which payment')}>
            <select className="select" value={transaction?.id || ''} onChange={(e) => set({ transaction: e.target.value })}>
              {available.map((t) => <option key={t.id} value={t.id}>{t.number} · {paymentMethodLabels[t.method]} · {tr('ნაშთი', 'balance')} {formatPrice(t.refundable)}{t.exception ? ` · ${exceptionLabels[t.exception]}` : ''}</option>)}
              {!available.length && <option value="">-</option>}
            </select>
          </Field>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>{tr('ნივთი', 'Item')}</th><th>{tr('რაოდენობა', 'Quantity')}</th><th className="right">{tr('თანხა', 'Amount')}</th></tr></thead>
              <tbody>
                {data.items.map((i) => (
                  <tr key={i.line}>
                    <td>{i.name}<span className="sub">{[i.variantLabel, i.sku].filter(Boolean).join(' · ')}</span></td>
                    <td>
                      {i.available ? (
                        <select className="select input-sm" aria-label={`${i.name}: ${tr('რაოდენობა', 'quantity')}`} value={form.items[i.line] || 0} onChange={(e) => set({ items: { ...form.items, [i.line]: Number(e.target.value) } })}>
                          {Array.from({ length: i.available + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
                        </select>
                      ) : <span className="muted">{tr('უკვე დაბრუნებულია', 'Already refunded')}</span>}
                    </td>
                    <td className="right nowrap">{formatPrice(round(i.units.slice(0, form.items[i.line] || 0).reduce((s, u) => s + u, 0)))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="form-grid">
            {data.delivery > 0 && <Field label={tr('მიწოდება (₾)', 'Delivery (₾)')} hint={`${tr('მაქსიმუმ', 'Maximum')} ${formatPrice(data.delivery)}`}><input className="input" type="number" min="0" step="0.01" max={data.delivery} value={form.delivery} onChange={(e) => set({ delivery: e.target.value })} /></Field>}
            <Field label={tr('სხვა თანხა (₾)', 'Other amount (₾)')} hint={tr('მაგ. კომპენსაცია ან დუბლირებული გადახდა', 'For example compensation or a duplicate payment')}><input className="input" type="number" min="0" step="0.01" value={form.other} onChange={(e) => set({ other: e.target.value })} /></Field>
          </div>
          <Field label={tr('მიზეზი', 'Reason')} required><input className="input" maxLength={300} value={form.reason} onChange={(e) => set({ reason: e.target.value })} /></Field>
        </div>
      )}
    </Overlay>
  );
};
export default RefundDialog;
