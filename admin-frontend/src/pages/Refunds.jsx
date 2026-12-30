import { useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import { DataTable, Filters, Pill, Row, Section } from '../components/list';
import Overlay from '../components/Overlay';
import { Alert, Field, Loader, formatPrice } from '../components/ui';
import { refundStatusLabels, refundStatusPill } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useList } from '../hooks/useList';
import { useOpen } from '../hooks/useOpen';
import { useRequest } from '../hooks/useRequest';
import { longDateTime, shortDateTime } from '../utils/date';
import { bilingual, useTr } from '../utils/i18n';

const CHANNELS = bilingual({ provider: ['ბანკის სისტემით', 'Through the bank system'], manual: ['ხელით', 'Manual'] });

const RefundModal = ({ id, onClose, onChanged }) => {
  const { tr, lang } = useTr();
  const { can } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [text, setText] = useState('');
  const { data: r, error, setData } = useRequest((signal) => api.get(`/refund-details/${id}`, { signal }).then((x) => x.data), id);
  const run = async (request, options, title) => {
    try {
      const response = await confirmAction(request, { lang, ...options });
      if (!response) return;
      setData(response.data);
      setText('');
      toast({ title });
      onChanged();
    } catch (err) {
      toast({ type: 'error', title: tr('ვერ შესრულდა', 'Action failed'), description: errorText(err) });
    }
  };
  const open = r && ['pending', 'processing'].includes(r.status);
  const canConfirm = open && can('refunds.confirm') && !(r.channel === 'provider' && r.status === 'pending');
  const canCancel = open && can('refunds.cancel');
  return (
    <Overlay open onClose={onClose} side="center" className="order-modal" title={`${tr('თანხის დაბრუნება', 'Refund')} ${r?.number || ''}`}>
      {error ? <Alert>{errorText(error)}</Alert> : !r ? <Loader /> : (
        <>
          {r.failure && <Alert type="warning">{r.failure}</Alert>}
          <dl className="summary-details">
            <Row label={tr('სტატუსი', 'Status')}><Pill value={r.status} labels={refundStatusLabels} pills={refundStatusPill} /></Row>
            <Row label={tr('თანხა', 'Amount')}><strong>{formatPrice(r.amount)}</strong></Row>
            <Row label={tr('შეკვეთა', 'Order')}>{can('orders.details.view') ? <Link className="link" to={`/orders?open=${r.order}`}>{r.orderNumber}</Link> : r.orderNumber}</Row>
            <Row label={tr('დაბრუნების მოთხოვნა', 'Return request')}>{r.returnNumber && (can('returns.view') ? <Link className="link" to={`/returns?open=${r.returnRequest}`}>{r.returnNumber}</Link> : r.returnNumber)}</Row>
            <Row label={tr('მიზეზი', 'Reason')}>{r.reason}</Row>
            <Row label={tr('გზა', 'Channel')}>{CHANNELS[r.channel]}{r.mode === 'sandbox' ? ' (sandbox)' : ''}</Row>
            <Row label={tr('ოპერაციის ნომერი', 'Operation number')}>{r.providerReference && <code>{r.providerReference}</code>}</Row>
            <Row label={tr('შექმნა', 'Created by')}>{r.createdBy?.name}, {longDateTime(r.createdAt)}</Row>
            <Row label={tr('დაასრულა', 'Closed by')}>{r.confirmedBy && `${r.confirmedBy.name}, ${longDateTime(r.confirmedBy.at)}`}</Row>
          </dl>
          <Section icon="box" title={tr('რისგან შედგება', 'Breakdown')}>
            <ul className="plain-list">
              {r.items.map((i) => <li key={i.line}><span>{i.name} × {i.quantity}</span><strong>{formatPrice(i.amount)}</strong></li>)}
              {r.delivery > 0 && <li><span>{tr('მიწოდება', 'Delivery')}</span><strong>{formatPrice(r.delivery)}</strong></li>}
              {r.other > 0 && <li><span>{tr('სხვა თანხა', 'Other amount')}</span><strong>{formatPrice(r.other)}</strong></li>}
            </ul>
          </Section>
          <Section icon="clock" title={tr('ისტორია', 'History')}>
            <ol className="om-history">{r.history.map((h, i) => <li key={i} className={['failed', 'cancelled'].includes(h.status) ? 'cancelled' : ''}><strong>{refundStatusLabels[h.status]}</strong><span>{longDateTime(h.at)}{h.staffName && ` · ${h.staffName}`}</span></li>)}</ol>
          </Section>
          {(canConfirm || canCancel) && (
            <Section icon="edit" title={tr('მოქმედება', 'Actions')}>
              <Field label={tr('ბანკის ოპერაციის ნომერი ან გაუქმების მიზეზი', 'Bank operation number, or the reason for cancelling')} required><input className="input" maxLength={100} value={text} onChange={(e) => setText(e.target.value)} /></Field>
              <div className="form-actions">
                {canConfirm && <button type="button" className="btn btn-primary" disabled={!text.trim()} onClick={() => run((stepUp) => api.post(`/refund-confirm/${id}`, { reference: text, stepUp }), { level: 'password', title: tr('დაბრუნების დადასტურება', 'Confirm the refund'), confirmText: tr('თანხა დაბრუნებულია', 'Money returned'), message: tr(`ადასტურებთ, რომ კლიენტს ${formatPrice(r.amount)} უკვე დაუბრუნდა? ოპერაცია: ${text}`, `Do you confirm that ${formatPrice(r.amount)} has already been returned to the customer? Operation: ${text}`) }, tr('დაბრუნება დასრულდა', 'Refund completed'))}>{tr('თანხა დაბრუნებულია', 'Money returned')}</button>}
                {canCancel && <button type="button" className="btn btn-danger" disabled={!text.trim()} onClick={() => run(() => api.post(`/refund-cancel/${id}`, { reason: text }), { level: 'confirmation', danger: true, title: r.status === 'pending' ? tr('დაბრუნების გაუქმება', 'Cancel the refund') : tr('ვერ შესრულდა', 'Mark as failed'), confirmText: tr('დადასტურება', 'Confirm'), message: tr('დაჯავშნილი თანხა ისევ დასაბრუნებელ ნაშთში გადავა.', 'The reserved amount becomes refundable again.') }, tr('ჩაწერილია', 'Recorded'))}>{r.status === 'pending' ? tr('დაბრუნების გაუქმება', 'Cancel the refund') : tr('ბანკმა ვერ შეასრულა', 'The bank could not complete it')}</button>}
              </div>
            </Section>
          )}
        </>
      )}
    </Overlay>
  );
};

const Refunds = () => {
  const { tr } = useTr();
  const [open, setOpen] = useOpen();
  const list = useList('/refund-list', { search: '', status: '', from: '', to: '' });
  return (
    <>
      <Filters list={list} fields={[
        { name: 'search', label: tr('ძიება', 'Search'), placeholder: tr('დაბრუნების, შეკვეთის ან ოპერაციის ნომერი', 'Refund, order or operation number') },
        { name: 'status', label: tr('სტატუსი', 'Status'), type: 'select', options: refundStatusLabels },
        { name: 'from', label: tr('თარიღიდან', 'From'), type: 'date' }, { name: 'to', label: tr('თარიღამდე', 'To'), type: 'date' },
      ]} />
      <DataTable list={list} onOpen={(r) => setOpen(r._id)} empty={tr('თანხის დაბრუნება ჯერ არ ყოფილა', 'No refunds yet')} columns={[
        { label: tr('ნომერი', 'Number'), className: 'nowrap', render: (r) => r.number, sub: (r) => shortDateTime(r.createdAt) },
        { label: tr('შეკვეთა', 'Order'), className: 'nowrap', render: (r) => r.orderNumber, sub: (r) => r.returnNumber },
        { label: tr('მიზეზი', 'Reason'), render: (r) => r.reason },
        { label: tr('თანხა', 'Amount'), className: 'right nowrap', render: (r) => <strong>{formatPrice(r.amount)}</strong> },
        { label: tr('სტატუსი', 'Status'), render: (r) => <Pill value={r.status} labels={refundStatusLabels} pills={refundStatusPill} /> },
      ]} />
      {open && <RefundModal id={open} onClose={() => setOpen(null)} onChanged={list.reload} />}
    </>
  );
};
export default Refunds;
