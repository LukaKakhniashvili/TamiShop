import { useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import { DataTable, ExportButton, Filters, PageHead, Pill, Row, Section } from '../components/list';
import Overlay from '../components/Overlay';
import { Alert, Field, Loader, formatPrice } from '../components/ui';
import { exceptionLabels, paymentMethodLabels, paymentStatusPill, refundStatusLabels, refundStatusPill, statusLabels, statusPill, transactionStatusLabels } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useList } from '../hooks/useList';
import { useOpen } from '../hooks/useOpen';
import { useRequest } from '../hooks/useRequest';
import { longDateTime, shortDateTime } from '../utils/date';
import { bilingual, useTr } from '../utils/i18n';

const SOURCES = bilingual({ checkout: ['შეკვეთის გაფორმება', 'Checkout'], provider: ['ბანკი', 'Bank'], staff: ['თანამშრომელი', 'Staff'], order: ['შეკვეთის გაუქმება ან ვადა', 'Order cancelled or expired'], delivery: ['ჩაბარება', 'Delivery'], legacy: ['ძველი ჩანაწერი', 'Earlier record'], refund: ['თანხის დაბრუნება', 'Refund'], exchange: ['გაცვლა', 'Exchange'], exchange_cancelled: ['გაცვლა გაუქმდა', 'Exchange cancelled'] });
const SYNC = bilingual({ processed: ['ბანკის პასუხი დაფიქსირდა', 'The bank status was recorded'], pending: ['ბანკის საბოლოო პასუხი ჯერ არ არის', 'The bank has no final answer yet'], ignored: ['ცვლილება არ არის', 'Nothing has changed'] });
const providerOf = (t) => (t.provider ? `${t.provider}${t.mode === 'sandbox' ? ' (sandbox)' : ''}` : '');

export const TransactionModal = ({ id, onClose, onChanged }) => {
  const { tr, lang } = useTr();
  const { can } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const { data: t, error, reload } = useRequest((signal) => api.get(`/transaction-details/${id}`, { signal }).then((r) => r.data), id, { keep: true });
  const openException = t?.exception?.at && !t.exception.resolvedAt;
  const act = async (request, options, done) => {
    setBusy(true);
    try {
      const response = await confirmAction(request, { lang, ...options });
      if (response) {
        toast({ title: done(response.data) });
        setNote('');
        reload();
        onChanged?.();
      }
    } catch (err) {
      toast({ type: 'error', title: tr('ვერ შესრულდა', 'Action failed'), description: errorText(err) });
    }
    setBusy(false);
  };
  const confirmPayment = () => act((stepUp) => api.post(`/transaction-confirm/${id}`, { reason: note, stepUp }), {
    level: 'password', title: tr('გადახდის დადასტურება', 'Confirm the payment'), confirmText: tr('თანხა მიღებულია', 'Money received'),
    message: tr(`ადასტურებთ, რომ ${formatPrice(t.expected)} ანგარიშზე ჩაირიცხა? შეკვეთა ${t.orderNumber} გადახდილად ჩაითვლება.`, `Do you confirm that ${formatPrice(t.expected)} has arrived in the account? Order ${t.orderNumber} will be marked as paid.`),
  }, () => tr('გადახდა დადასტურდა', 'Payment confirmed'));
  const sync = () => act(() => api.post(`/transaction-sync/${id}`), { level: 'none' }, (r) => SYNC[r.result] || tr('გადამოწმდა', 'Checked'));
  const resolve = () => act(() => api.post(`/transaction-exception-resolve/${id}`, { resolution: note }), { level: 'confirmation', title: tr('გამონაკლისის დახურვა', 'Close the exception'), confirmText: tr('დახურვა', 'Close'), message: tr('თანხა და შეკვეთა არ შეიცვლება - ჩაიწერება მხოლოდ თქვენი გადაწყვეტილება.', 'The amount and the order do not change - only your decision is recorded.') }, () => tr('გამონაკლისი დაიხურა', 'Exception closed'));
  const needsNote = t && ((t.canConfirm && can('transactions.confirm')) || (openException && can('transactions.exceptions.resolve')));
  return (
    <Overlay open onClose={onClose} side="center" className="order-modal" title={`${tr('ტრანზაქცია', 'Transaction')} ${t?.number || ''}`}>
      {error ? <Alert>{errorText(error)}</Alert> : !t ? <Loader /> : (
        <>
          {openException && <Alert type="warning">{exceptionLabels[t.exception.type]}: {tr('საჭიროა თანამშრომლის გადაწყვეტილება. თანხა ავტომატურად არ ბრუნდება.', 'A staff decision is needed. The money is not returned automatically.')}</Alert>}
          <div className="om-grid">
            <Section icon="card" title={tr('გადახდა', 'Payment')}>
              <dl className="summary-details">
                <Row label={tr('სტატუსი', 'Status')}><Pill value={t.status} labels={transactionStatusLabels} pills={paymentStatusPill} /></Row>
                <Row label={tr('მეთოდი', 'Method')}>{t.kind === 'exchange_credit' ? tr('გაცვლის კრედიტი', 'Exchange credit') : paymentMethodLabels[t.method]}</Row>
                <Row label={tr('პროვაიდერი', 'Provider')}>{providerOf(t)}</Row>
                <Row label={tr('პროვაიდერის ნომერი', 'Provider reference')}>{t.providerReference && <code>{t.providerReference}</code>}</Row>
                <Row label={tr('შექმნილია', 'Created')}>{longDateTime(t.createdAt)}</Row>
                <Row label={tr('გადახდილია', 'Paid at')}>{t.paidAt && longDateTime(t.paidAt)}</Row>
                <Row label={tr('შეცდომა', 'Failure')}>{t.failure}</Row>
                <Row label={tr('წარმოშობა', 'Origin')}>{t.origin === 'migration' && tr('აღდგენილია ძველი შეკვეთიდან', 'Created from an earlier order')}</Row>
              </dl>
            </Section>
            <Section icon="receipt" title={tr('თანხები', 'Amounts')}>
              <dl className="summary-details">
                <Row label={tr('მოსალოდნელი', 'Expected')}>{formatPrice(t.expected)}</Row>
                <Row label={tr('მიღებული', 'Received')}>{formatPrice(t.paid)}</Row>
                <Row label={tr('დაბრუნებული', 'Refunded')}>{t.refunded > 0 && formatPrice(t.refunded)}</Row>
                <Row label={tr('დაბრუნება მოლოდინში', 'Refund pending')}>{t.refundPending > 0 && formatPrice(t.refundPending)}</Row>
                <Row label={tr('გაცვლაზე გადატანილი', 'Used for exchange')}>{t.credited > 0 && formatPrice(t.credited)}</Row>
                <Row label={tr('შეიძლება დაბრუნდეს', 'Refundable')}>{t.refundable > 0 && formatPrice(t.refundable)}</Row>
              </dl>
            </Section>
          </div>
          <Section icon="box" title={tr('შეკვეთა', 'Order')}>
            <p className="inline-facts">
              {can('orders.details.view') ? <Link className="link" to={`/orders?open=${t.order}`}>{t.orderNumber}</Link> : <strong>{t.orderNumber}</strong>}
              {t.orderInfo && <><Pill value={t.orderInfo.status} labels={statusLabels} pills={statusPill} /><span>{t.orderInfo.customerInfo?.firstName} {t.orderInfo.customerInfo?.lastName}</span><span>{formatPrice(t.orderInfo.totalPrice)}</span></>}
            </p>
          </Section>
          {t.refunds?.length > 0 && (
            <Section icon="refresh" title={tr('თანხის დაბრუნება', 'Refunds')}>
              <ul className="plain-list">{t.refunds.map((r) => <li key={r._id}><Link className="link" to={`/returns?tab=refunds&open=${r._id}`}>{r.number}</Link><Pill value={r.status} labels={refundStatusLabels} pills={refundStatusPill} /><strong>{formatPrice(r.amount)}</strong><span className="muted">{r.reason}</span></li>)}</ul>
            </Section>
          )}
          <Section icon="clock" title={tr('ისტორია', 'History')}>
            <ol className="om-history">
              {t.history.map((h, i) => <li key={i} className={['failed', 'cancelled', 'expired'].includes(h.status) ? 'cancelled' : ''}><strong>{h.from && h.from !== h.status ? `${transactionStatusLabels[h.from]} → ` : ''}{transactionStatusLabels[h.status]}</strong><span>{longDateTime(h.at)}{h.source && ` · ${SOURCES[h.source] || h.source}`}</span></li>)}
              {t.manual && <li><strong>{tr('დაადასტურა', 'Confirmed by')}: {t.manual.staffName}</strong><span>{longDateTime(t.manual.at)} · {t.manual.reason}</span></li>}
              {t.exception?.resolvedAt && <li><strong>{tr('გამონაკლისი დახურა', 'Exception closed by')}: {t.exception.resolvedByName}</strong><span>{longDateTime(t.exception.resolvedAt)} · {t.exception.resolution}</span></li>}
            </ol>
          </Section>
          {t.callbacks?.length > 0 && (
            <Section icon="plug" title={tr('ბანკის შეტყობინებები', 'Bank callbacks')}>
              <ul className="plain-list">{t.callbacks.map((c, i) => <li key={i}><code>{c.result}</code>{c.count > 1 && <span>×{c.count}</span>}<span className="muted">{shortDateTime(c.lastAt || c.createdAt)}</span></li>)}</ul>
            </Section>
          )}
          {(needsNote || (t.canSync && can('transactions.sync'))) && (
            <Section icon="edit" title={tr('მოქმედება', 'Actions')}>
              {needsNote && <Field label={openException ? tr('გადაწყვეტილება', 'Decision') : tr('დადასტურების საფუძველი', 'Basis for the confirmation')} hint={openException ? tr('მაგ. თანხა დაბრუნდა, დაბრუნების ნომერი', 'For example the refund number') : tr('მაგ. საბანკო ამონაწერის ნომერი და თარიღი', 'For example the bank statement number and date')} required><input className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>}
              <div className="form-actions">
                {t.canConfirm && can('transactions.confirm') && <button type="button" className="btn btn-primary" disabled={busy || note.trim().length < 3} onClick={confirmPayment}>{tr('გადახდის დადასტურება', 'Confirm the payment')}</button>}
                {openException && can('transactions.exceptions.resolve') && <button type="button" className="btn btn-primary" disabled={busy || note.trim().length < 3} onClick={resolve}>{tr('გამონაკლისის დახურვა', 'Close the exception')}</button>}
                {t.canSync && can('transactions.sync') && <button type="button" className="btn" disabled={busy} onClick={sync}>{tr('ბანკთან გადამოწმება', 'Check with the bank')}</button>}
              </div>
            </Section>
          )}
        </>
      )}
    </Overlay>
  );
};

const Transactions = () => {
  const { tr } = useTr();
  const { can } = useAuth();
  const [open, setOpen] = useOpen();
  const list = useList('/transaction-list', { search: '', status: '', method: '', provider: '', exceptions: '', from: '', to: '' });
  const waiting = list.data?.openExceptions || 0;
  return (
    <div>
      <PageHead title={tr('ტრანზაქციები', 'Transactions')} text={tr('ყველა გადახდის მცდელობა და მისი მდგომარეობა', 'Every payment attempt and its state')}>
        {can('transactions.export') && <><ExportButton url="/transaction-export" params={{ ...list.params, format: 'csv' }}>CSV</ExportButton><ExportButton url="/transaction-export" params={{ ...list.params, format: 'xlsx' }}>XLSX</ExportButton></>}
      </PageHead>
      {waiting > 0 && list.filters.exceptions !== 'open' && (
        <Alert type="warning">{tr(`გადასაწყვეტია ${waiting} გამონაკლისი.`, `${waiting} exception(s) need a decision.`)} <button type="button" className="link-btn" onClick={() => list.set('exceptions', 'open')}>{tr('ნახვა', 'Show')}</button></Alert>
      )}
      <Filters list={list} fields={[
        { name: 'search', label: tr('ძიება', 'Search'), placeholder: tr('ტრანზაქცია, შეკვეთა ან ბანკის ნომერი', 'Transaction, order or bank reference') },
        { name: 'status', label: tr('სტატუსი', 'Status'), type: 'select', options: transactionStatusLabels },
        { name: 'method', label: tr('მეთოდი', 'Method'), type: 'select', options: paymentMethodLabels },
        { name: 'provider', label: tr('პროვაიდერი', 'Provider'), type: 'select', options: { BOG: tr('საქართველოს ბანკი', 'Bank of Georgia'), TBC: tr('თიბისი ბანკი', 'TBC Bank') } },
        { name: 'exceptions', label: tr('გამონაკლისი', 'Exceptions'), type: 'select', options: { open: tr('გადასაწყვეტი', 'Needs a decision') } },
        { name: 'from', label: tr('თარიღიდან', 'From'), type: 'date' }, { name: 'to', label: tr('თარიღამდე', 'To'), type: 'date' },
      ]} />
      <DataTable
        list={list} onOpen={(t) => setOpen(t._id)} empty={tr('ტრანზაქცია ჯერ არ არის', 'No transactions yet')}
        columns={[
          { label: tr('ტრანზაქცია', 'Transaction'), className: 'nowrap', render: (t) => t.number, sub: (t) => shortDateTime(t.createdAt) },
          { label: tr('შეკვეთა', 'Order'), className: 'nowrap', render: (t) => t.orderNumber },
          { label: tr('მეთოდი', 'Method'), render: (t) => paymentMethodLabels[t.method], sub: providerOf },
          { label: tr('თანხა', 'Amount'), className: 'right nowrap', render: (t) => <strong>{formatPrice(t.expected)}</strong>, sub: (t) => (t.refunded > 0 ? `${tr('დაბრუნდა', 'refunded')} ${formatPrice(t.refunded)}` : '') },
          { label: tr('სტატუსი', 'Status'), render: (t) => <><Pill value={t.status} labels={transactionStatusLabels} pills={paymentStatusPill} />{t.exception?.at && !t.exception.resolvedAt && <span className="pill pill-danger">{exceptionLabels[t.exception.type]}</span>}</> },
        ]}
      />
      {open && <TransactionModal id={open} onClose={() => setOpen(null)} onChanged={list.reload} />}
    </div>
  );
};
export default Transactions;
