import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import { DataTable, Filters, PageHead, Pill, Row, Section } from '../components/list';
import Img from '../components/Img';
import Overlay from '../components/Overlay';
import { Alert, Field, Loader, Tabs, formatPrice } from '../components/ui';
import { dispositionLabels, refundStatusLabels, refundStatusPill, returnStatusLabels, returnStatusPill, returnTypeLabels } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useList } from '../hooks/useList';
import { useOpen } from '../hooks/useOpen';
import { useRequest } from '../hooks/useRequest';
import { longDateTime, shortDateTime } from '../utils/date';
import { bilingual, localized, useTr } from '../utils/i18n';
import ExchangeDialog from './ExchangeDialog';
import NotesSection from './NotesSection';
import RefundDialog from './RefundDialog';
import Refunds from './Refunds';
import { AdminReturnReasons } from './resources';

const ACTORS = bilingual({ customer: ['კლიენტი', 'Customer'], admin: ['თანამშრომელი', 'Staff'], system: ['სისტემა', 'System'] });
const ACTIONS = bilingual({ under_review: ['განხილვის დაწყება', 'Start the review'], approved: ['დამტკიცება', 'Approve'], rejected: ['უარყოფა', 'Reject'], awaiting_goods: ['ველოდებით საქონელს', 'Wait for the goods'], received: ['საქონელი მიღებულია', 'Goods received'], cancelled: ['გაუქმება', 'Cancel'], completed: ['დასრულება', 'Complete'] });

/** კლიენტის ფოტო პირადია: იტვირთება სესიით და მისამართი საჯაროდ არ არსებობს */
const PrivateImage = ({ id, label }) => {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let url;
    const controller = new AbortController();
    api.get(`/return-admin-image/${id}`, { responseType: 'blob', signal: controller.signal }).then(({ data }) => {
      url = URL.createObjectURL(data);
      setSrc(url);
    }, () => {});
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);
  return src ? <a href={src} target="_blank" rel="noreferrer"><img src={src} alt={label} /></a> : <span className="spinner" />;
};

const Inspection = ({ request, canRestock, onSubmit }) => {
  const { tr } = useTr();
  const [items, setItems] = useState(() => request.items.map((i) => ({ line: i.line, disposition: '', note: '' })));
  const set = (line, patch) => setItems((prev) => prev.map((i) => (i.line === line ? { ...i, ...patch } : i)));
  return (
    <Section icon="check" title={tr('საქონლის შემოწმება', 'Inspection')}>
      <div className="form-stack">
        {request.items.map((i, n) => (
          <div key={i.line} className="form-grid">
            <Field label={`${localized(i, 'name')} × ${i.quantity}`}>
              <select className="select" value={items[n].disposition} onChange={(e) => set(i.line, { disposition: e.target.value })}>
                <option value="" disabled>{tr('აირჩიეთ მდგომარეობა', 'Choose the condition')}</option>
                {Object.entries(dispositionLabels).map(([value, label]) => <option key={value} value={value} disabled={value === 'sellable' && !canRestock}>{label}</option>)}
              </select>
            </Field>
            <Field label={tr('შენიშვნა', 'Note')}><input className="input" maxLength={300} value={items[n].note} onChange={(e) => set(i.line, { note: e.target.value })} /></Field>
          </div>
        ))}
        <div className="form-actions"><button type="button" className="btn btn-primary" disabled={items.some((i) => !i.disposition)} onClick={() => onSubmit(items)}>{tr('შემოწმების დასრულება', 'Finish the inspection')}</button></div>
      </div>
    </Section>
  );
};

export const ReturnModal = ({ id, onClose, onChanged }) => {
  const { tr, lang } = useTr();
  const { can } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [reason, setReason] = useState('');
  const [dialog, setDialog] = useState('');
  const { data: r, error, reload, setData } = useRequest((signal) => api.get(`/return-admin-details/${id}`, { signal }).then((x) => x.data), id);
  const run = async (request, options, title) => {
    try {
      const response = await confirmAction(request, { lang, ...options });
      if (!response) return;
      setData(response.data);
      setReason('');
      toast({ title: title || tr('შენახულია', 'Saved'), description: response.data.untracked?.length ? tr('ნაწილს რაოდენობა არ აღირიცხება - მარაგი არ შეცვლილა', 'Some items are not stock-tracked - their stock did not change') : undefined });
      onChanged();
    } catch (err) {
      if (err.response?.status === 409) reload();
      toast({ type: 'error', title: tr('ვერ შესრულდა', 'Action failed'), description: errorText(err) });
    }
  };
  const settled = r && (r.exchange || r.refunds?.some((x) => x.status === 'completed'));
  const change = (status) => {
    if ((['rejected', 'cancelled'].includes(status) || (status === 'completed' && !settled)) && reason.trim().length < 3) return toast({ type: 'info', title: tr('ჯერ მიუთითეთ მიზეზი', 'Enter a reason first') });
    return run(() => api.put(`/return-status-update/${id}`, { status, currentStatus: r.status, reason }), {
      level: ['rejected', 'cancelled'].includes(status) ? 'confirmation' : 'none', danger: true, title: ACTIONS[status], confirmText: ACTIONS[status],
      message: tr(`მოთხოვნა ${r.number}: „${returnStatusLabels[status]}". კლიენტი მიზეზს დაინახავს.`, `Request ${r.number}: "${returnStatusLabels[status]}". The customer will see the reason.`),
    }, returnStatusLabels[status]);
  };
  const refresh = () => {
    setDialog('');
    reload();
    onChanged();
  };
  const allowed = r?.allowedTransitions || [];
  return (
    <>
      <Overlay
        open onClose={onClose} side="center" className="order-modal" title={`${tr('მოთხოვნა', 'Request')} ${r?.number || ''}`}
        footer={r && (allowed.length > 0 || r.canRefund || r.canExchange) && (
          <div className="om-actions">
            <div className="form-actions">{allowed.filter((s) => ['rejected', 'cancelled'].includes(s)).map((s) => <button key={s} type="button" className="btn btn-danger" onClick={() => change(s)}>{ACTIONS[s]}</button>)}</div>
            <div className="form-actions">
              {r.canRefund && <button type="button" className="btn btn-primary" onClick={() => setDialog('refund')}>{tr('თანხის დაბრუნება', 'Refund')}</button>}
              {r.canExchange && <button type="button" className="btn btn-primary" onClick={() => setDialog('exchange')}>{tr('გაცვლის შეკვეთა', 'Create the exchange')}</button>}
              {allowed.filter((s) => !['rejected', 'cancelled'].includes(s)).map((s) => <button key={s} type="button" className={`btn ${s === 'completed' && !settled ? '' : 'btn-primary'}`} onClick={() => change(s)}>{ACTIONS[s]}</button>)}
            </div>
          </div>
        )}
      >
        {error ? <Alert>{errorText(error)}</Alert> : !r ? <Loader /> : (
          <>
            <div className="om-grid">
              <Section icon="refresh" title={tr('მოთხოვნა', 'Request')}>
                <dl className="summary-details">
                  <Row label={tr('სტატუსი', 'Status')}><Pill value={r.status} labels={returnStatusLabels} pills={returnStatusPill} /></Row>
                  <Row label={tr('ტიპი', 'Type')}>{returnTypeLabels[r.type]}</Row>
                  <Row label={tr('შეკვეთა', 'Order')}>{can('orders.details.view') ? <Link className="link" to={`/orders?open=${r.order}`}>{r.orderNumber}</Link> : r.orderNumber}</Row>
                  <Row label={tr('თარიღი', 'Date')}>{longDateTime(r.createdAt)}</Row>
                  <Row label={tr('მიზეზი', 'Reason')}>{localized(r.reason, 'name')}</Row>
                  <Row label={tr('კომენტარი', 'Comment')}>{r.comment}</Row>
                </dl>
              </Section>
              <Section icon="user" title={tr('კლიენტი', 'Customer')}>
                <dl className="summary-details">
                  <Row label={tr('სახელი', 'Name')}>{r.user ? `${r.user.firstName} ${r.user.lastName}` : tr('წაშლილი ანგარიში', 'Deleted account')}</Row>
                  <Row label={tr('ტელეფონი', 'Phone')}>{r.user?.phone}</Row>
                  <Row label={tr('ელ. ფოსტა', 'Email')}>{r.user?.email}</Row>
                </dl>
              </Section>
            </div>
            <Section icon="box" title={tr('ნივთები', 'Items')}>
              <ul className="om-items">
                {r.items.map((i) => (
                  <li key={i.line}>
                    <Img src={i.image} small alt="" />
                    <div><strong>{localized(i, 'name')}</strong><span>{[localized(i, 'variantLabel'), i.sku].filter(Boolean).join(' · ')}</span>{i.disposition && <span>{dispositionLabels[i.disposition]}{i.inspectionNote && `: ${i.inspectionNote}`}</span>}</div>
                    <strong>× {i.quantity} · {formatPrice(i.value)}</strong>
                  </li>
                ))}
              </ul>
            </Section>
            {r.images?.length > 0 && <Section icon="image" title={tr('კლიენტის ფოტოები', 'Customer photos')}><div className="private-images">{r.images.map((image, n) => <PrivateImage key={image} id={image} label={tr(`ფოტო ${n + 1}`, `Photo ${n + 1}`)} />)}</div></Section>}
            {r.canInspect && <Inspection request={r} canRestock={can('returns.restock')} onSubmit={(items) => run(() => api.post(`/return-inspect/${id}`, { items }), { level: 'confirmation', title: tr('შემოწმების დასრულება', 'Finish the inspection'), confirmText: tr('დასრულება', 'Finish'), message: tr('ვარგისი ნივთები მარაგს ერთხელ დაემატება. ამ ეტაპის შეცვლა ვეღარ მოხერხდება.', 'Sellable items are added to stock once. This step cannot be changed later.') }, tr('შემოწმება დასრულდა', 'Inspection finished'))} />}
            {(r.exchange || r.refunds?.length > 0) && (
              <Section icon="card" title={tr('შედეგი', 'Outcome')}>
                <ul className="plain-list">
                  {r.exchange && <li><span>{tr('ჩანაცვლების შეკვეთა', 'Replacement order')}</span><Link className="link" to={`/orders?open=${r.exchange.order}`}>{r.exchange.orderNumber}</Link><strong>{tr('სხვაობა', 'Difference')}: {formatPrice(r.exchange.difference)}</strong></li>}
                  {r.refunds?.map((x) => <li key={x._id}><span>{tr('თანხის დაბრუნება', 'Refund')}</span><Link className="link" to={`/returns?tab=refunds&open=${x._id}`}>{x.number}</Link><Pill value={x.status} labels={refundStatusLabels} pills={refundStatusPill} /><strong>{formatPrice(x.amount)}</strong></li>)}
                </ul>
                {r.exchange?.difference < 0 && !r.refunds?.length && <Alert type="info">{tr(`კლიენტს დასაბრუნებელი აქვს ${formatPrice(-r.exchange.difference)}. დაბრუნება გვერდიდან „თანხის დაბრუნება" შეიქმნება.`, `The customer is owed ${formatPrice(-r.exchange.difference)}. Create it with "Refund".`)}</Alert>}
              </Section>
            )}
            {allowed.some((s) => ['rejected', 'cancelled', 'completed'].includes(s)) && <Field label={tr('მიზეზი კლიენტისთვის', 'Reason for the customer')} hint={tr('სავალდებულოა უარყოფისა და გაუქმებისას, ასევე თუ მოთხოვნა თანხის ან გაცვლის გარეშე სრულდება', 'Required when rejecting or cancelling, and when completing without a refund or an exchange')}><input className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
            <NotesSection notes={r.notes} canAdd={can('returns.notes.manage')} onAdd={async (note) => setData((await api.post(`/return-note-create/${id}`, note)).data)} />
            <Section icon="clock" title={tr('ისტორია', 'History')}>
              <ol className="om-history">{(r.statusHistory || []).map((h, i) => <li key={i} className={['rejected', 'cancelled'].includes(h.status) ? 'cancelled' : ''}><strong>{returnStatusLabels[h.status]}</strong><span>{[longDateTime(h.at), h.staffName || ACTORS[h.actor], h.reason].filter(Boolean).join(' · ')}</span></li>)}</ol>
            </Section>
          </>
        )}
      </Overlay>
      {dialog === 'refund' && <RefundDialog orderId={r.order} orderNumber={r.orderNumber} returnRequest={r} suggestion={r.exchange ? [] : r.items} onClose={() => setDialog('')} onDone={refresh} />}
      {dialog === 'exchange' && <ExchangeDialog request={r} onClose={() => setDialog('')} onDone={refresh} />}
    </>
  );
};

const Requests = () => {
  const { tr } = useTr();
  const [open, setOpen] = useOpen();
  const list = useList('/return-admin-list', { search: '', status: '', type: '', from: '', to: '' });
  return (
    <>
      <Filters list={list} fields={[
        { name: 'search', label: tr('ძიება', 'Search'), placeholder: tr('მოთხოვნის ან შეკვეთის ნომერი', 'Request or order number') },
        { name: 'status', label: tr('სტატუსი', 'Status'), type: 'select', options: returnStatusLabels },
        { name: 'type', label: tr('ტიპი', 'Type'), type: 'select', options: returnTypeLabels },
        { name: 'from', label: tr('თარიღიდან', 'From'), type: 'date' }, { name: 'to', label: tr('თარიღამდე', 'To'), type: 'date' },
      ]} />
      <DataTable list={list} onOpen={(r) => setOpen(r._id)} empty={tr('მოთხოვნა ჯერ არ არის', 'No requests yet')} columns={[
        { label: tr('მოთხოვნა', 'Request'), className: 'nowrap', render: (r) => r.number, sub: (r) => shortDateTime(r.createdAt) },
        { label: tr('შეკვეთა', 'Order'), className: 'nowrap', render: (r) => r.orderNumber, sub: (r) => r.user && `${r.user.firstName} ${r.user.lastName}` },
        { label: tr('ნივთები', 'Items'), render: (r) => r.items.map((i) => `${localized(i, 'name')} × ${i.quantity}`).join(', ') },
        { label: tr('ტიპი', 'Type'), render: (r) => returnTypeLabels[r.type], sub: (r) => localized(r.reason, 'name') },
        { label: tr('სტატუსი', 'Status'), render: (r) => <Pill value={r.status} labels={returnStatusLabels} pills={returnStatusPill} /> },
      ]} />
      {open && <ReturnModal key={open} id={open} onClose={() => setOpen(null)} onChanged={list.reload} />}
    </>
  );
};

const Returns = () => {
  const { tr } = useTr();
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const tabs = [
    { id: 'requests', label: tr('მოთხოვნები', 'Requests'), permission: 'returns.view', Page: Requests },
    { id: 'refunds', label: tr('თანხის დაბრუნება', 'Refunds'), permission: 'refunds.view', Page: Refunds },
    { id: 'reasons', label: tr('მიზეზები', 'Reasons'), permission: 'return-reasons.view', Page: AdminReturnReasons },
  ].filter((t) => can(t.permission));
  const active = tabs.find((t) => t.id === params.get('tab')) || tabs[0];
  if (!active) return null;
  return (
    <div>
      {active.id !== 'reasons' && <PageHead title={tr('დაბრუნება და გაცვლა', 'Returns and refunds')} text={tr('მოთხოვნები, საქონლის შემოწმება და თანხის დაბრუნება', 'Requests, inspection of goods and refunds')} />}
      <div className="page-tabs"><Tabs tabs={tabs} active={active.id} onChange={(id) => setParams(id === 'requests' ? {} : { tab: id })} /></div>
      <active.Page key={active.id} />
    </div>
  );
};
export default Returns;
