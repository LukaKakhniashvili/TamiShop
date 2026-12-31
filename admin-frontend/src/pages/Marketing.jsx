import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import { BarList, Kpi, money, percent } from '../components/charts';
import { CustomerPicker, personName } from '../components/crm';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import { DataTable, ExportButton, Filters, PageHead, Pill, Row, Section } from '../components/list';
import Overlay from '../components/Overlay';
import { RangePicker, useRange } from '../components/RangePicker';
import { Alert, Field, Loader, Submit, Tabs, formatPrice } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useList } from '../hooks/useList';
import { useOpen } from '../hooks/useOpen';
import { useRequest } from '../hooks/useRequest';
import { useSubmit } from '../hooks/useSubmit';
import { longDateTime, shortDate } from '../utils/date';
import { localized, tr, useTr } from '../utils/i18n';
import { BilingualField, BilingualRichText, DateTimeInput, FormField, Toggle } from './fields';
import { CAMPAIGN_PILL, CAMPAIGN_STATUS, CART_PILL, CART_STATUS, CHANNELS, CONSENT_LABELS, DELIVERY_PILL, DELIVERY_STATUS, REASONS } from './marketingText';
import { Segments, combineFields, discountTypes, scopeFields } from './ruleFields';

const useAct = () => {
  const toast = useToast();
  const confirmAction = useConfirmAction();
  /** options — დადასტურების ფანჯარა; შეცდომა შეტყობინებით */
  return async (request, options, done) => {
    try {
      const result = await confirmAction(request, { danger: false, level: 'none', ...options });
      if (!result) return null;
      if (done) toast({ title: done });
      return result;
    } catch (err) {
      toast({ type: 'error', title: tr('ვერ შესრულდა', 'Action failed'), description: errorText(err) });
      return null;
    }
  };
};

// ---------------------------------------------------------------- მიმოხილვა
const OnOff = ({ on }) => <span className={`pill ${on ? 'pill-success' : 'pill-neutral'}`}>{on ? tr('ჩართულია', 'On') : tr('გამორთულია', 'Off')}</span>;
const Overview = () => {
  const { data: d, error, reload } = useRequest((signal) => api.get('/marketing-overview', { signal }).then((r) => r.data));
  if (error) return <LoadError error={error} reload={reload} />;
  if (!d) return <Loader />;
  return (
    <div className="analytics">
      {!d.delivery.external && <Alert type="info">{tr('ელ. ფოსტითა და SMS-ით მარკეტინგული გაგზავნა გამორთულია. საჭიროა პარამეტრის ჩართვაც და სერვერის MARKETING_DELIVERY=enabled მნიშვნელობაც.', 'Marketing by email and SMS is off. It needs both the setting and MARKETING_DELIVERY=enabled on the server.')}</Alert>}
      <div className="kpis">
        <Kpi label={tr('აქტიური კამპანია', 'Active campaigns')} metric={(d.campaigns.scheduled?.n || 0) + (d.campaigns.processing?.n || 0)} />
        <Kpi label={tr('მოქმედი შეთავაზება', 'Active offers')} metric={d.offers} />
        <Kpi label={tr('მიტოვებული კალათა', 'Abandoned carts')} metric={d.carts.open?.n || 0} hint={money(d.carts.open?.value)} />
        <Kpi label={tr('აღდგენილი კალათა', 'Recovered carts')} metric={d.carts.recovered?.n || 0} hint={money(d.carts.recovered?.recovered)} />
        <Kpi label={tr('ელოდება მარაგს', 'Waiting for stock')} metric={d.alerts.back_in_stock?.n || 0} />
        <Kpi label={tr('ელოდება ფასს', 'Waiting for a price drop')} metric={d.alerts.price_drop?.n || 0} />
      </div>
      <div className="chart-grid">
        <section className="card card-pad"><h2 className="card-title">{tr('თანხმობის მქონე კლიენტები', 'Customers who agreed')}</h2><BarList rows={Object.entries(CONSENT_LABELS).map(([key, label]) => ({ key, label, value: d.consents[key] || 0, note: d.consents.total ? percent(Math.round(((d.consents[key] || 0) / d.consents.total) * 1000) / 10) : '' }))} /></section>
        <section className="card card-pad"><h2 className="card-title">{tr('არხები და ავტომატიზაცია', 'Channels and automations')}</h2><dl className="summary-details">
          <Row label={CHANNELS.in_app}><OnOff on={d.delivery.inApp} /></Row><Row label={CHANNELS.email}><OnOff on={d.delivery.external && d.delivery.email} /></Row><Row label={CHANNELS.sms}><OnOff on={d.delivery.external && d.delivery.sms} /></Row>
          <Row label={tr('კალათის შეხსენება', 'Cart reminders')}><OnOff on={d.automations.abandonedCart} /></Row><Row label={tr('მარაგში დაბრუნება', 'Back in stock')}><OnOff on={d.automations.backInStock} /></Row><Row label={tr('ფასის შემცირება', 'Price drops')}><OnOff on={d.automations.priceDrop} /></Row>
        </dl></section>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- ტექსტი: კამპანიასა და შაბლონს საერთო აქვს
const ContentFields = ({ form, patch, version }) => (
  <>
    {form.channel !== 'sms' && <BilingualField label={tr('სათაური', 'Subject')} name="subject" form={form} onChange={patch} required maxLength={200} />}
    {form.channel === 'email' ? <BilingualRichText key={version} value={form.body} valueEn={form.bodyEn} onChange={(body) => patch({ body })} onChangeEn={(bodyEn) => patch({ bodyEn })} /> : <BilingualField label={tr('ტექსტი', 'Text')} name="body" form={form} onChange={patch} required multiline maxLength={form.channel === 'sms' ? 300 : 1000} />}
  </>
);
const MessagePreview = ({ form }) => {
  const [en, setEn] = useState(false);
  const text = (f) => (en && form[`${f}En`]) || form[f];
  return (
    <div className="form-stack">
      <div className="language-tabs" role="group" aria-label={tr('ნიმუშის ენა', 'Preview language')}>{[[false, 'ქართული'], [true, 'English']].map(([v, l]) => <button key={l} type="button" className={`btn btn-sm ${en === v ? 'btn-primary' : ''}`} aria-pressed={en === v} onClick={() => setEn(v)}>{l}</button>)}</div>
      <div className="message-preview" lang={en ? 'en' : 'ka'}>
        {form.channel !== 'sms' && <strong>{text('subject') || '-'}</strong>}
        {/* HTML სერვერზეა გასუფთავებული (cleanHtml) */}
        {form.channel === 'email' && form._id ? <div className="rich-text" dangerouslySetInnerHTML={{ __html: text('body') }} /> : <p>{form.channel === 'email' ? text('body').replace(/<[^>]+>/g, ' ') : text('body')}</p>}
        {form.link && <p className="muted">{form.link}</p>}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- კამპანიები
const CampaignForm = ({ initial, onClose, onSaved }) => {
  const [form, setForm] = useState({ name: '', description: '', channel: 'in_app', audience: 'consented', segment: '', subject: '', subjectEn: '', body: '', bodyEn: '', link: '', promoCode: '', ...initial });
  const [version, setVersion] = useState(0);
  const patch = (changes) => setForm((f) => ({ ...f, ...changes }));
  const { data: segments } = useRequest((signal) => api.get('/crm-segment-list', { signal }).then((r) => r.data.items, () => []));
  const { data: templates } = useRequest((signal) => api.get('/marketing-template-list', { signal }).then((r) => r.data.items, () => []));
  const { data: offers } = useRequest((signal) => api.get('/marketing-offer-list', { params: { limit: 100 }, signal }).then((r) => r.data.items, () => []));
  const { error, busy, submit } = useSubmit(async () => onSaved((await (form._id ? api.put(`/marketing-campaign-update/${form._id}`, form) : api.post('/marketing-campaign-create', form))).data));
  const apply = (id) => {
    const t = templates.find((x) => x._id === id);
    if (!t) return;
    patch({ subject: t.subject, subjectEn: t.subjectEn, body: t.body, bodyEn: t.bodyEn, template: t._id });
    setVersion((v) => v + 1);
  };
  const fitting = (templates || []).filter((t) => t.isActive && t.channel === form.channel);
  return (
    <form className="card card-pad form-stack" onSubmit={submit}>
      <h2 className="card-title">{form._id ? tr('კამპანიის რედაქტირება', 'Edit campaign') : tr('ახალი კამპანია', 'New campaign')}</h2>
      <Alert>{error}</Alert>
      <Field label={tr('დასახელება', 'Name')} required hint={tr('ჩანს მხოლოდ პანელში', 'Shown only in the panel')}><input className="input" required maxLength={120} value={form.name} onChange={(e) => patch({ name: e.target.value })} /></Field>
      <Field label={tr('აღწერა', 'Description')}><input className="input" maxLength={500} value={form.description} onChange={(e) => patch({ description: e.target.value })} /></Field>
      <div className="form-grid">
        <Field label={tr('არხი', 'Channel')}><select className="select" value={form.channel} onChange={(e) => patch({ channel: e.target.value })}>{Object.entries(CHANNELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={tr('აუდიტორია', 'Audience')} hint={tr('ყველა შემთხვევაში მხოლოდ თანხმობის მქონე კლიენტები', 'Only customers who agreed, in every case')}>
          <select className="select" value={form.audience === 'segment' ? form.segment || '' : 'consented'} onChange={(e) => patch(e.target.value === 'consented' ? { audience: 'consented', segment: '' } : { audience: 'segment', segment: e.target.value })}>
            <option value="consented">{tr('ყველა, ვინც დათანხმდა', 'Everyone who agreed')}</option>
            {(segments || []).filter((s) => s.isActive || s._id === form.segment).map((s) => <option key={s._id} value={s._id}>{localized(s, 'name')} ({s.count ?? '-'})</option>)}
          </select>
        </Field>
        {fitting.length > 0 && <Field label={tr('შაბლონიდან ჩასმა', 'Insert from template')}><select className="select" value="" onChange={(e) => apply(e.target.value)}><option value="">{tr('აირჩიეთ', 'Choose')}</option>{fitting.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</select></Field>}
        <Field label={tr('ბმული მაღაზიაში', 'Store link')} hint={tr('შიდა მისამართი, მაგ. /shop', 'An internal address, e.g. /shop')}><input className="input" maxLength={300} placeholder="/shop" value={form.link} onChange={(e) => patch({ link: e.target.value })} /></Field>
        <Field label={tr('დაკავშირებული შეთავაზება', 'Related offer')} hint={tr('გამოყენების დასათვლელად', 'Used to count redemptions')}><select className="select" value={form.promoCode || ''} onChange={(e) => patch({ promoCode: e.target.value })}><option value="">{tr('არ არის', 'None')}</option>{(offers || []).map((o) => <option key={o._id} value={o._id}>{localized(o, 'title')}</option>)}</select></Field>
      </div>
      <ContentFields form={form} patch={patch} version={`${form.channel}${version}`} />
      <div className="form-actions"><Submit loading={busy} className="btn-primary">{tr('მონახაზის შენახვა', 'Save draft')}</Submit><button type="button" className="btn" onClick={onClose}>{tr('გაუქმება', 'Cancel')}</button></div>
    </form>
  );
};

const Recipients = ({ id }) => {
  const list = useList(`/marketing-campaign-recipient-list/${id}`, {}, { limit: 10 });
  return <DataTable list={list} empty={tr('მიმღები ჯერ არ არის', 'No recipients yet')} columns={[
    { label: tr('კლიენტი', 'Customer'), render: (r) => personName(r.user), sub: (r) => r.user?.email },
    { label: tr('სტატუსი', 'Status'), render: (r) => <Pill value={r.status} labels={DELIVERY_STATUS} pills={DELIVERY_PILL} />, sub: (r) => REASONS[r.reason] || r.reason },
    { label: tr('დრო', 'Time'), render: (r) => (r.sentAt ? longDateTime(r.sentAt) : '-') },
  ]} />;
};

const CampaignDetails = ({ id, onClose, onEdit, onChanged }) => {
  const { can } = useAuth();
  const act = useAct();
  const [at, setAt] = useState('');
  const [people, setPeople] = useState(false);
  const { data: c, error, reload } = useRequest((signal) => api.get(`/marketing-campaign-details/${id}`, { signal }).then((r) => r.data), id, { keep: true });
  const { data: audience, reload: recount } = useRequest(() => api.post(`/marketing-campaign-preview/${id}`).then((r) => r.data), c?.status === 'draft' ? `${id}:${c.revision}` : null, { keep: true });
  const refresh = () => { reload(); onChanged(); };
  const step = async (action, options, done, body) => { if (await act((credentials) => api.post(`/marketing-campaign-${action}/${id}`, { ...body, ...credentials }), options, done)) refresh(); else if (['send', 'schedule'].includes(action)) recount(); };
  const summary = audience && tr(`მიმღები: ${audience.eligible}. არხი: ${CHANNELS[c.channel]}. სათაური: ${c.subject || '-'}`, `Recipients: ${audience.eligible}. Channel: ${CHANNELS[c.channel]}. Subject: ${c.subject || '-'}`);
  const ready = audience && !audience.issue && audience.eligible > 0;
  const s = c?.stats;
  const button = (action, label, options, done) => <button type="button" className="btn btn-sm" onClick={() => step(action, options, done)}>{label}</button>;
  return (
    <Overlay open side="center" onClose={onClose} title={c?.name || tr('კამპანია', 'Campaign')}>
      {error ? <LoadError error={error} reload={reload} /> : !c ? <Loader /> : (
        <div className="form-stack">
          <div className="form-actions"><Pill value={c.status} labels={CAMPAIGN_STATUS} pills={CAMPAIGN_PILL} />{c.archivedAt && <span className="pill pill-neutral">{tr('არქივშია', 'Archived')}</span>}</div>
          {c.error && <Alert>{c.error}</Alert>}
          <Section icon="mail" title={tr('შეტყობინება', 'Message')}><MessagePreview form={c} /></Section>
          <dl className="summary-details">
            <Row label={tr('არხი', 'Channel')}>{CHANNELS[c.channel]}</Row>
            <Row label={tr('აუდიტორია', 'Audience')}>{c.audience === 'segment' ? localized(c.segmentName, 'name') || '-' : tr('ყველა, ვინც დათანხმდა', 'Everyone who agreed')}</Row>
            {c.scheduledAt && <Row label={tr('დაგეგმილი დრო', 'Scheduled for')}>{longDateTime(c.scheduledAt)}</Row>}
            {c.startedAt && <Row label={tr('დაწყება', 'Started')}>{longDateTime(c.startedAt)}</Row>}
            {c.completedAt && <Row label={tr('დასრულება', 'Finished')}>{longDateTime(c.completedAt)}</Row>}
          </dl>
          {c.status === 'draft' && audience && (
            <Section icon="users" title={tr('ვინ მიიღებს', 'Who will receive it')}>
              <Alert type={ready ? 'info' : 'warning'}><span><strong>{tr(`${audience.eligible} მიმღები`, `${audience.eligible} recipient(s)`)}</strong><span className="block">{tr(`აუდიტორიაში ${audience.total}; თანხმობის ან მისამართის გარეშე ${audience.withoutConsent}.`, `${audience.total} in the audience; ${audience.withoutConsent} without consent or an address.`)}</span>{audience.issue && <span className="block">{REASONS[audience.issue] || audience.issue}</span>}</span></Alert>
              {ready && can('marketing.campaigns.schedule') && <div className="form-grid"><Field label={tr('გაგზავნის დრო (თბილისი)', 'Send at (Tbilisi)')}><DateTimeInput value={at} onChange={setAt} /></Field></div>}
              <div className="form-actions">
                {ready && can('marketing.campaigns.send') && <button type="button" className="btn btn-sm btn-primary" onClick={() => step('send', { level: 'confirmation', title: tr('კამპანიის გაგზავნა', 'Send the campaign'), message: `${summary}. ${tr('გაგზავნილი შეტყობინება უკან ვერ დაბრუნდება.', 'A sent message cannot be recalled.')}`, confirmText: tr('გაგზავნა', 'Send') }, tr('გაგზავნა დაიწყო', 'Sending started'), { expected: audience.eligible })}>{tr('ახლავე გაგზავნა', 'Send now')}</button>}
                {ready && can('marketing.campaigns.schedule') && <button type="button" className="btn btn-sm" disabled={!at} onClick={() => step('schedule', { level: 'confirmation', title: tr('კამპანიის დაგეგმვა', 'Schedule the campaign'), message: `${summary}. ${longDateTime(at)}`, confirmText: tr('დაგეგმვა', 'Schedule') }, tr('დაიგეგმა', 'Scheduled'), { expected: audience.eligible, scheduledAt: at })}>{tr('დაგეგმვა', 'Schedule')}</button>}
                {can('marketing.campaigns.update') && <button type="button" className="btn btn-sm" onClick={() => onEdit(c)}>{tr('რედაქტირება', 'Edit')}</button>}
                {can('marketing.campaigns.delete') && <button type="button" className="btn btn-sm" onClick={async () => { if (await act(() => api.delete(`/marketing-campaign-delete/${id}`), { level: 'confirmation', danger: true, title: tr('მონახაზის წაშლა', 'Delete the draft'), message: c.name, confirmText: tr('წაშლა', 'Delete') }, tr('წაიშალა', 'Deleted'))) { onChanged(); onClose(); } }}>{tr('წაშლა', 'Delete')}</button>}
              </div>
            </Section>
          )}
          {can('marketing.campaigns.cancel') && ['scheduled', 'processing', 'paused'].includes(c.status) && (
            <div className="form-actions">
              {c.status !== 'paused' && button('pause', tr('პაუზა', 'Pause'), {}, tr('შეჩერდა', 'Paused'))}
              {c.status === 'paused' && button('resume', tr('გაგრძელება', 'Resume'), { level: 'confirmation', title: tr('გაგრძელება', 'Resume'), message: tr('დარჩენილ მიმღებებთან გაგზავნა გაგრძელდება.', 'Sending continues to the remaining recipients.'), confirmText: tr('გაგრძელება', 'Resume') }, tr('გაგრძელდა', 'Resumed'))}
              {button('cancel', tr('გაუქმება', 'Cancel campaign'), { level: 'confirmation', danger: true, title: tr('კამპანიის გაუქმება', 'Cancel the campaign'), message: tr('რიგში მყოფი შეტყობინებები აღარ გაიგზავნება. უკვე გაგზავნილი უკან ვერ დაბრუნდება.', 'Queued messages will not be sent. Messages already sent cannot be recalled.'), confirmText: tr('კამპანიის გაუქმება', 'Cancel campaign'), cancelText: tr('უკან', 'Back') }, tr('გაუქმდა', 'Cancelled'))}
            </div>
          )}
          {s && c.status !== 'draft' && (
            <Section icon="list" title={tr('შედეგი', 'Result')}>
              <dl className="summary-details">
                <Row label={tr('აუდიტორია', 'Audience')}>{s.eligible}</Row><Row label={tr('გამოტოვებული', 'Skipped')}>{s.skipped}</Row>
                {Object.entries(s.reasons).map(([k, n]) => <Row key={k} label={`- ${REASONS[k] || k}`}>{n}</Row>)}
                <Row label={tr('რიგშია', 'Queued')}>{s.queued}</Row><Row label={tr('მიღებულია პროვაიდერის მიერ', 'Accepted by the provider')}>{s.accepted}</Row>{s.captured > 0 && <Row label={tr('აქედან სატესტო რეჟიმში', 'Of these in test mode')}>{s.captured}</Row>}
                <Row label={tr('ვერ გაიგზავნა', 'Failed')}>{s.failed}</Row>{s.redeemed !== null && <Row label={tr('შეთავაზება გამოიყენა', 'Redeemed the offer')}>{s.redeemed}</Row>}
                <Row label={tr(`შეიძინა ${s.conversions.days} დღეში`, `Bought within ${s.conversions.days} days`)}>{tr(`${s.conversions.customers} კლიენტი`, `${s.conversions.customers} customer(s)`)} · {formatPrice(s.conversions.value)}</Row>
              </dl>
              <p className="field-hint">{tr('„მიღებულია" ნიშნავს, რომ პროვაიდერმა ან ანგარიშმა მიიღო; წაკითხვა და გახსნა არ იზომება. შესყიდვა კავშირია დროში და არა მიზეზის მტკიცებულება.', '"Accepted" means the provider or the account took the message; opens and reads are not measured. A purchase is related in time, not proof of cause.')}</p>
              {can('customers.view') && <><button type="button" className="btn btn-sm" aria-expanded={people} onClick={() => setPeople((v) => !v)}>{tr('მიმღებები', 'Recipients')}</button>{people && <Recipients id={id} />}</>}
            </Section>
          )}
          <Section icon="clock" title={tr('ისტორია', 'History')}><ul className="plain-list">{c.history.map((h, i) => <li key={i}><strong>{CAMPAIGN_STATUS[h.status]}</strong><span>{h.name === 'system' ? tr('სისტემა', 'System') : h.name}</span><span className="muted">{longDateTime(h.at)}</span></li>)}</ul></Section>
          {can('marketing.campaigns.update') && ['draft', 'completed', 'cancelled', 'failed'].includes(c.status) && <div><button type="button" className="btn btn-sm" onClick={async () => { if (await act(() => api.post(`/marketing-campaign-archive/${id}`, { archived: !c.archivedAt }))) refresh(); }}>{c.archivedAt ? tr('არქივიდან დაბრუნება', 'Restore from the archive') : tr('არქივში გადატანა', 'Archive')}</button></div>}
        </div>
      )}
    </Overlay>
  );
};
const Campaigns = () => {
  const { can } = useAuth();
  const list = useList('/marketing-campaign-list', { status: '', archived: '' });
  const [open, setOpen] = useOpen();
  const [edit, setEdit] = useState(null);
  if (edit) return <CampaignForm initial={edit} onClose={() => setEdit(null)} onSaved={(c) => { setEdit(null); list.reload(); setOpen(c._id); }} />;
  return (
    <>
      <div className="form-actions export-row">{can('marketing.campaigns.create') && <button type="button" className="btn btn-primary" onClick={() => setEdit({})}><Icon name="plus" size={18} /> {tr('ახალი კამპანია', 'New campaign')}</button>}</div>
      <Filters list={list} fields={[{ name: 'status', label: tr('სტატუსი', 'Status'), type: 'select', options: CAMPAIGN_STATUS }, { name: 'archived', label: tr('არქივი', 'Archive'), type: 'select', all: false, options: { '': tr('მოქმედი', 'Current'), true: tr('არქივი', 'Archived') } }]} />
      <DataTable list={list} onOpen={(c) => setOpen(c._id)} empty={tr('კამპანია ჯერ არ არის', 'No campaigns yet')} columns={[
        { label: tr('კამპანია', 'Campaign'), render: (c) => c.name, sub: (c) => c.description },
        { label: tr('არხი', 'Channel'), render: (c) => CHANNELS[c.channel], sub: (c) => (c.segment ? localized(c.segment, 'name') : tr('ყველა, ვინც დათანხმდა', 'Everyone who agreed')) },
        { label: tr('სტატუსი', 'Status'), render: (c) => <Pill value={c.status} labels={CAMPAIGN_STATUS} pills={CAMPAIGN_PILL} />, sub: (c) => (c.status === 'scheduled' ? longDateTime(c.scheduledAt) : '') },
        { label: tr('მიღებული', 'Accepted'), className: 'right', render: (c) => (c.status === 'draft' ? '-' : `${c.accepted} / ${c.eligible}`) },
        { label: tr('შექმნა', 'Created'), render: (c) => shortDate(c.createdAt), sub: (c) => c.createdBy?.name },
      ]} />
      {open && <CampaignDetails id={open} onClose={() => setOpen(null)} onChanged={list.reload} onEdit={(c) => { setOpen(null); setEdit({ ...c, segment: c.segment || '', promoCode: c.promoCode || '' }); }} />}
    </>
  );
};

// ---------------------------------------------------------------- შაბლონები
const TemplateForm = ({ initial, onClose, onSaved }) => {
  const [form, setForm] = useState({ name: '', channel: 'in_app', subject: '', subjectEn: '', body: '', bodyEn: '', isActive: true, ...initial });
  const patch = (changes) => setForm((f) => ({ ...f, ...changes }));
  const { error, busy, submit } = useSubmit(async () => { await (form._id ? api.put(`/marketing-template-update/${form._id}`, form) : api.post('/marketing-template-create', form)); onSaved(); });
  return (
    <form className="card card-pad form-stack" onSubmit={submit}>
      <h2 className="card-title">{form._id ? tr('შაბლონის რედაქტირება', 'Edit template') : tr('ახალი შაბლონი', 'New template')}</h2>
      <Alert>{error}</Alert>
      <div className="form-grid"><Field label={tr('დასახელება', 'Name')} required><input className="input" required maxLength={100} value={form.name} onChange={(e) => patch({ name: e.target.value })} /></Field><Field label={tr('არხი', 'Channel')}><select className="select" value={form.channel} onChange={(e) => patch({ channel: e.target.value })}>{Object.entries(CHANNELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div>
      <ContentFields form={form} patch={patch} version={form.channel} />
      <Toggle checked={form.isActive} onChange={(isActive) => patch({ isActive })}>{tr('აქტიური', 'Active')}</Toggle>
      <div className="form-actions"><Submit loading={busy} className="btn-primary">{tr('შენახვა', 'Save')}</Submit><button type="button" className="btn" onClick={onClose}>{tr('გაუქმება', 'Cancel')}</button></div>
    </form>
  );
};
const Templates = () => {
  const { can } = useAuth();
  const act = useAct();
  const manage = can('marketing.templates.manage');
  const { data, error, reload } = useRequest((signal) => api.get('/marketing-template-list', { signal }).then((r) => r.data.items), 't', { keep: true });
  const [edit, setEdit] = useState(null);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loader />;
  if (edit) return <TemplateForm initial={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />;
  return (
    <>
      <div className="form-actions export-row">{manage && <button type="button" className="btn btn-primary" onClick={() => setEdit({})}><Icon name="plus" size={18} /> {tr('ახალი შაბლონი', 'New template')}</button>}</div>
      <div className="table-wrap"><table className="table"><thead><tr><th>{tr('შაბლონი', 'Template')}</th><th>{tr('არხი', 'Channel')}</th><th>{tr('სტატუსი', 'Status')}</th>{manage && <th className="right">{tr('მოქმედება', 'Actions')}</th>}</tr></thead><tbody>
        {data.map((t) => <tr key={t._id}><td><strong>{t.name}</strong><span className="sub">{localized(t, 'subject')}</span></td><td>{CHANNELS[t.channel]}</td><td><OnOff on={t.isActive} /></td>{manage && <td><div className="row-actions"><button type="button" className="icon-btn" onClick={() => setEdit(t)} aria-label={`${t.name} - ${tr('რედაქტირება', 'edit')}`}><Icon name="edit" size={17} /></button><button type="button" className="icon-btn danger" aria-label={`${t.name} - ${tr('წაშლა', 'delete')}`} onClick={async () => { if (await act(() => api.delete(`/marketing-template-delete/${t._id}`), { level: 'confirmation', danger: true, title: tr('შაბლონის წაშლა', 'Delete the template'), message: t.name, confirmText: tr('წაშლა', 'Delete') }, tr('წაიშალა', 'Deleted'))) reload(); }}><Icon name="trash" size={17} /></button></div></td>}</tr>)}
        {!data.length && <tr><td colSpan={manage ? 4 : 3} className="empty">{tr('შაბლონი ჯერ არ არის', 'No templates yet')}</td></tr>}
      </tbody></table></div>
    </>
  );
};

// ---------------------------------------------------------------- პერსონალური შეთავაზებები
const offerValue = (o) => (o.type === 'free_delivery' ? tr('უფასო მიწოდება', 'Free delivery') : o.type === 'percent' ? `${o.value}%` : formatPrice(o.value));
const OfferForm = ({ initial, onClose, onSaved }) => {
  const [form, setForm] = useState({ title: '', titleEn: '', description: '', descriptionEn: '', type: 'percent', value: '', minOrderTotal: 0, maxDiscount: '', usageLimit: '', usageLimitPerCustomer: 1, startsAt: null, endsAt: null, automatic: false, products: [], categories: [], brands: [], minQuantity: 0, firstOrderOnly: false, customers: [], segments: [], stackable: false, combineWithBundles: true, priority: 0, isActive: true, ...initial });
  const patch = (changes) => setForm((f) => ({ ...f, ...changes }));
  const { error, busy, submit } = useSubmit(async () => { await (form._id ? api.put(`/marketing-offer-update/${form._id}`, form) : api.post('/marketing-offer-create', form)); onSaved(); });
  const fields = [
    { name: 'title', label: tr('დასახელება', 'Title'), bilingual: true, required: true }, { name: 'description', label: tr('აღწერა', 'Description'), bilingual: true, type: 'textarea' },
    { name: 'customers', render: ({ value, onChange }) => <CustomerPicker label={tr('კლიენტები', 'Customers')} value={value} onChange={onChange} hint={tr('შეთავაზებას მხოლოდ არჩეული კლიენტები და სეგმენტები ხედავენ', 'Only the selected customers and segments see the offer')} /> },
    { name: 'segments', render: ({ value, onChange }) => <Segments value={value} onChange={onChange} /> },
    { name: 'type', label: tr('ტიპი', 'Type'), type: 'select', options: discountTypes() }, { name: 'value', label: tr('მნიშვნელობა (% ან ₾)', 'Value (% or ₾)'), type: 'number', required: true, when: (f) => f.type !== 'free_delivery' },
    { name: 'automatic', label: tr('ავტომატურად მოქმედებს კალათაში, კოდის გარეშე', 'Applies automatically in the cart, without a code'), type: 'toggle' },
    { name: 'startsAt', label: tr('დაწყება', 'Start'), type: 'datetime' }, { name: 'endsAt', label: tr('დასრულება', 'End'), type: 'datetime' },
    { name: 'usageLimitPerCustomer', label: tr('ლიმიტი ერთ კლიენტზე', 'Limit per customer'), type: 'number', step: '1' }, { name: 'usageLimit', label: tr('საერთო ლიმიტი', 'Total limit'), type: 'number', step: '1', hint: tr('ცარიელი - ულიმიტო', 'Empty - unlimited') },
    { name: 'minOrderTotal', label: tr('მინიმალური შეკვეთა (₾)', 'Minimum order (₾)'), type: 'number' }, { name: 'maxDiscount', label: tr('მაქსიმალური ფასდაკლება (₾)', 'Maximum discount (₾)'), type: 'number', when: (f) => f.type !== 'free_delivery' },
    ...scopeFields(), ...combineFields(), { name: 'isActive', label: tr('აქტიური', 'Active'), type: 'toggle' },
  ];
  return (
    <form className="card card-pad form-stack" onSubmit={submit}>
      <h2 className="card-title">{form._id ? tr('შეთავაზების რედაქტირება', 'Edit offer') : tr('ახალი შეთავაზება', 'New offer')}</h2>
      <Alert>{error}</Alert>
      {fields.filter((f) => !f.when || f.when(form)).map((f) => <FormField key={f.name} field={f} form={form} value={form[f.name]} onPatch={patch} onChange={(v) => patch({ [f.name]: v })} />)}
      <div className="form-actions"><Submit loading={busy} className="btn-primary">{tr('შენახვა', 'Save')}</Submit><button type="button" className="btn" onClick={onClose}>{tr('გაუქმება', 'Cancel')}</button></div>
    </form>
  );
};
const Offers = () => {
  const { can } = useAuth();
  const act = useAct();
  const manage = can('marketing.offers.manage');
  const [params, setParams] = useSearchParams();
  const customer = params.get('customer');
  const list = useList('/marketing-offer-list', {});
  const { data: person } = useRequest((signal) => api.get('/crm-customer-search', { params: { ids: customer }, signal }).then((r) => r.data.items), customer && manage ? customer : null);
  const [edit, setEdit] = useState(null);
  const form = edit || (person?.length ? { customers: person } : null);
  const close = () => { setEdit(null); if (customer) setParams({ tab: 'offers' }, { replace: true }); };
  if (form && (edit || customer)) return <OfferForm key={form._id || customer || 'new'} initial={form} onClose={close} onSaved={() => { close(); list.reload(); }} />;
  return (
    <>
      <div className="form-actions export-row">{manage && <button type="button" className="btn btn-primary" onClick={() => setEdit({})}><Icon name="plus" size={18} /> {tr('ახალი შეთავაზება', 'New offer')}</button>}</div>
      <DataTable list={list} empty={tr('შეთავაზება ჯერ არ არის', 'No offers yet')} columns={[
        { label: tr('შეთავაზება', 'Offer'), render: (o) => <strong>{localized(o, 'title')}</strong>, sub: (o) => o.code },
        { label: tr('ფასდაკლება', 'Discount'), render: offerValue, sub: (o) => (o.automatic ? tr('ავტომატური', 'Automatic') : '') },
        { label: tr('ვისთვის', 'For'), render: (o) => [o.customers.length ? tr(`${o.customers.length} კლიენტი`, `${o.customers.length} customer(s)`) : '', ...o.segments.map((s) => localized(s, 'name'))].filter(Boolean).join(', ') },
        { label: tr('ვადა', 'Valid until'), render: (o) => (o.endsAt ? shortDate(o.endsAt) : tr('უვადო', 'No end date')) },
        { label: tr('გამოყენება', 'Usage'), render: (o) => tr(`${o.usage.orders} შეკვეთა`, `${o.usage.orders} order(s)`), sub: (o) => (o.usage.orders ? `-${formatPrice(o.usage.discount)}` : '') },
        { label: tr('სტატუსი', 'Status'), render: (o) => <span className={`pill ${o.active ? 'pill-success' : 'pill-neutral'}`}>{o.active ? tr('მოქმედი', 'Active') : tr('არ მოქმედებს', 'Not active')}</span> },
        ...(manage ? [{ label: tr('მოქმედება', 'Actions'), className: 'right', render: (o) => <div className="row-actions"><button type="button" className="icon-btn" onClick={() => setEdit(o)} aria-label={`${o.title} - ${tr('რედაქტირება', 'edit')}`}><Icon name="edit" size={17} /></button><button type="button" className="icon-btn danger" aria-label={`${o.title} - ${tr('წაშლა', 'delete')}`} onClick={async () => { if (await act(() => api.delete(`/marketing-offer-delete/${o._id}`), { level: 'confirmation', danger: true, title: tr('შეთავაზების წაშლა', 'Delete the offer'), message: o.title, confirmText: tr('წაშლა', 'Delete') }, tr('წაიშალა', 'Deleted'))) list.reload(); }}><Icon name="trash" size={17} /></button></div> }] : []),
      ]} />
    </>
  );
};

// ---------------------------------------------------------------- კალათები, შეხსენებები, შედეგები
const Carts = () => {
  const list = useList('/marketing-cart-list', { status: '' });
  const s = list.data?.summary;
  return (
    <>
      {s && <div className="kpis"><Kpi label={tr('ახლა მიტოვებული', 'Abandoned now')} metric={s.open} hint={money(s.openValue)} /><Kpi label={tr('შეკვეთით დასრულდა', 'Recovered')} metric={s.recovered} hint={money(s.recoveredValue)} /><Kpi label={tr('აქედან შეხსენების შემდეგ', 'Of these after a reminder')} metric={s.recoveredAfterReminder} /><Kpi label={tr('აღდგენის წილი', 'Recovery rate')} metric={s.rate} format={percent} /></div>}
      <Filters list={list} fields={[{ name: 'status', label: tr('სტატუსი', 'Status'), type: 'select', options: CART_STATUS }]} />
      <DataTable list={list} empty={tr('მიტოვებული კალათა არ არის', 'No abandoned carts')} columns={[
        { label: tr('კლიენტი', 'Customer'), render: (c) => (c.customer ? personName(c.customer) : tr('წაშლილი ანგარიში', 'Deleted account')), sub: (c) => (c.customer?.consent ? tr('თანხმობა აქვს', 'Consent given') : tr('თანხმობა არ აქვს: შეხსენება არ იგზავნება', 'No consent: no reminder is sent')) },
        { label: tr('კალათა', 'Cart'), render: (c) => money(c.value), sub: (c) => tr(`${c.items?.length ?? c.lines ?? 0} პოზიცია`, `${c.items?.length ?? c.lines ?? 0} item(s)`) },
        { label: tr('სტატუსი', 'Status'), render: (c) => <Pill value={c.status} labels={CART_STATUS} pills={CART_PILL} /> },
        { label: tr('შეხსენება', 'Reminders'), className: 'right', render: (c) => c.reminders || 0 },
        { label: tr('დაფიქსირდა', 'Detected'), render: (c) => longDateTime(c.createdAt) },
      ]} />
    </>
  );
};
const Alerts = () => {
  const list = useList('/marketing-alert-list', {});
  return <DataTable list={{ ...list, data: list.data && { ...list.data, items: list.data.items.map((i) => ({ _id: `${i.product}${i.variantId || ''}${i.kind}`, ...i })) } }} empty={tr('კლიენტებს შეხსენება არ მოუთხოვიათ', 'No customer has asked for an alert')} columns={[
    { label: tr('პროდუქტი', 'Product'), render: (i) => <strong>{i.item ? localized(i.item, 'name') : tr('წაშლილი პროდუქტი', 'Deleted product')}</strong>, sub: (i) => i.item?.sku },
    { label: tr('მოლოდინი', 'Waiting for'), render: (i) => (i.kind === 'price_drop' ? tr('ფასის შემცირება', 'Price drop') : tr('მარაგში დაბრუნება', 'Back in stock')) },
    { label: tr('ელოდება', 'Waiting'), className: 'right', render: (i) => i.active }, { label: tr('უკვე ეცნობა', 'Notified'), className: 'right', render: (i) => i.triggered },
    { label: tr('ფასი', 'Price'), className: 'right nowrap', render: (i) => (i.item ? formatPrice(i.item.price) : '-') },
  ]} />;
};
const Results = () => {
  const { can } = useAuth();
  const { lang } = useTr();
  const state = useRange();
  const { data: d, error, reload } = useRequest((signal) => api.get(`/marketing-report?${state.query}`, { signal }).then((r) => r.data), state.query, { keep: true });
  return (
    <>
      <RangePicker state={state} view={d?.range} units={false} />
      {can('marketing.reports.export') && state.query && <div className="form-actions export-row">{['csv', 'xlsx'].map((format) => <ExportButton key={format} url={`/marketing-report-export?${state.query}`} params={{ format, lang }}>{format.toUpperCase()}</ExportButton>)}</div>}
      {error ? <LoadError error={error} reload={reload} /> : !d ? state.query && <Loader /> : (
        <div className="analytics">
          <div className="kpis"><Kpi label={tr('შეკვეთა ფასდაკლებით', 'Orders with a promotion')} metric={d.promotions.orders} /><Kpi label={tr('გაცემული ფასდაკლება', 'Discount given')} metric={d.promotions.discount} format={money} /><Kpi label={tr('ამ შეკვეთების თანხა', 'Value of these orders')} metric={d.promotions.value} format={money} /></div>
          <DataTable list={{ data: { items: d.items, pages: 1 }, page: 1 }} empty={tr('ამ პერიოდში კამპანია არ დაწყებულა', 'No campaign started in this period')} columns={[
            { label: tr('კამპანია', 'Campaign'), render: (r) => <strong>{r.name}</strong>, sub: (r) => `${CHANNELS[r.channel]} · ${shortDate(r.startedAt)}` }, { label: tr('სტატუსი', 'Status'), render: (r) => <Pill value={r.status} labels={CAMPAIGN_STATUS} pills={CAMPAIGN_PILL} /> },
            { label: tr('აუდიტორია', 'Audience'), className: 'right', render: (r) => r.eligible }, { label: tr('გამოტოვებული', 'Skipped'), className: 'right', render: (r) => r.skipped }, { label: tr('მიღებული', 'Accepted'), className: 'right', render: (r) => r.accepted }, { label: tr('ვერ გაიგზავნა', 'Failed'), className: 'right', render: (r) => r.failed },
            { label: tr('გამოყენება', 'Redeemed'), className: 'right', render: (r) => r.redeemed ?? '-' }, { label: tr('მყიდველი', 'Buyers'), className: 'right', render: (r) => r.conversions, sub: (r) => money(r.value) },
          ]} />
          <p className="field-hint">{tr(`მყიდველი: გადახდილი შეკვეთა შეტყობინებიდან ${d.attributionDays} დღეში. წაკითხვა და გახსნა არ იზომება.`, `Buyers: a paid order within ${d.attributionDays} days of the message. Opens and reads are not measured.`)}</p>
        </div>
      )}
    </>
  );
};

const TABS = [['overview', 'მიმოხილვა', 'Overview', 'marketing.view', Overview], ['campaigns', 'კამპანიები', 'Campaigns', 'marketing.view', Campaigns], ['offers', 'პირადი შეთავაზებები', 'Personal offers', 'marketing.view', Offers], ['templates', 'შაბლონები', 'Templates', 'marketing.view', Templates], ['carts', 'მიტოვებული კალათები', 'Abandoned carts', 'marketing.view', Carts], ['alerts', 'შეხსენებები', 'Product alerts', 'marketing.view', Alerts], ['report', 'შედეგები', 'Results', 'marketing.reports.view', Results]];
const Marketing = () => {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const tabs = TABS.filter((t) => can(t[3]));
  const [id, , , , Page] = tabs.find((t) => t[0] === params.get('tab')) || tabs[0];
  return (
    <div>
      <PageHead title={tr('მარკეტინგი', 'Marketing')} text={tr('მხოლოდ იმ კლიენტებისთვის, ვინც დათანხმდა', 'Only for customers who agreed')} />
      <div className="page-tabs"><Tabs active={id} onChange={(tab) => setParams({ tab })} tabs={tabs.map(([key, ka, en]) => ({ id: key, label: tr(ka, en) }))} /></div>
      <Page key={id} />
    </div>
  );
};
export default Marketing;
