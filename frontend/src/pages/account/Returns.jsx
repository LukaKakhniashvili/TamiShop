import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { errorText } from '../../api/axios';
import Icon from '../../components/Icon';
import Img from '../../components/Img';
import { Alert, EmptyState, Field, Loader, Pagination, Submit, formatPrice } from '../../components/ui';
import { returnLabels, returnPill } from '../../constants';
import { useConfirm, useToast } from '../../context/UIContext';
import { useRequest } from '../../hooks/useRequest';
import { t } from '../../i18n';
import { longDate, longDateTime } from '../../utils/date';
import LoadError from '../LoadError';

const MAX_IMAGES = 5;
const TYPES = { refund: t('თანხის დაბრუნება'), exchange: t('გაცვლა') };

/** პირადი სურათი: ბრაუზერის <img> ტოკენს ვერ აგზავნის, ამიტომ blob-ით იტვირთება */
const PrivateImage = ({ id }) => {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let url = '';
    const controller = new AbortController();
    api.get(`/return-image/${id}`, { responseType: 'blob', signal: controller.signal }).then(({ data }) => setSrc((url = URL.createObjectURL(data))), () => {});
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);
  return src ? <a href={src} target="_blank" rel="noreferrer"><img src={src} alt={t('ატვირთული სურათი')} /></a> : <span className="skeleton" />;
};

const Images = ({ value, onChange }) => {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const upload = async (files) => {
    setBusy(true);
    setError('');
    let next = value;
    try {
      for (const file of [...files].slice(0, MAX_IMAGES - value.length)) {
        const { data } = await api.post('/return-image-upload', file, { headers: { 'Content-Type': file.type.startsWith('image/') ? file.type : 'image/unknown' } });
        next = [...next, data.id];
        onChange(next);
      }
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
    input.current.value = '';
  };
  return (
    <div className="field">
      <span className="field-label">{t('სურათები')}</span>
      <div className="upload-row">
        {value.map((id) => (
          <span key={id} className="upload-thumb">
            <PrivateImage id={id} />
            <button type="button" className="round-btn" aria-label={t('სურათის წაშლა')} onClick={() => onChange(value.filter((x) => x !== id))}><Icon name="x" size={14} /></button>
          </span>
        ))}
        {value.length < MAX_IMAGES && (
          <button type="button" className="btn" disabled={busy} onClick={() => input.current.click()}>
            {busy ? <span className="spinner" /> : <Icon name="camera" size={17} />} {t('სურათის დამატება')}
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple hidden onChange={(e) => upload(e.target.files)} />
      {error ? <span className="field-error" role="alert">{error}</span> : <span className="field-hint">{t('არასავალდებულო. მაქსიმუმ {n} სურათი; ხედავთ მხოლოდ თქვენ და მაღაზია.', { n: MAX_IMAGES })}</span>}
    </div>
  );
};

const NewReturn = ({ orderId, onCreated }) => {
  const toast = useToast();
  const { data, error, reload } = useRequest((signal) => api.get(`/return-options/${orderId}`, { signal }).then((r) => r.data), orderId);
  const [form, setForm] = useState({ type: 'refund', reasonId: '', comment: '', images: [], quantities: {} });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const key = useRef(crypto.randomUUID?.() || `return-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loader />;
  if (!data.eligible) {
    return (
      <EmptyState icon="refresh" title={t('დაბრუნება შეუძლებელია')} text={t(data.reason.message)}>
        <Link className="btn" to={`/order/${orderId}`}>{t('შეკვეთაზე დაბრუნება')}</Link>
      </EmptyState>
    );
  }
  const set = (values) => {
    setForm((f) => ({ ...f, ...values }));
    setErrors({});
  };
  const reason = data.reasons.find((r) => r._id === form.reasonId);
  const submit = async (e) => {
    e.preventDefault();
    const items = Object.entries(form.quantities).filter(([, q]) => q > 0).map(([line, quantity]) => ({ line: Number(line), quantity }));
    const found = {
      ...(items.length ? {} : { items: t('აირჩიეთ დასაბრუნებელი ნივთები') }),
      ...(form.reasonId ? {} : { reason: t('აირჩიეთ მიზეზი') }),
      ...(reason?.requiresComment && form.comment.trim().length < 5 ? { comment: t('აღწერეთ მიზეზი') } : {}),
    };
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      const { data: created } = await api.post(`/return-create/${orderId}`, { type: form.type, reasonId: form.reasonId, comment: form.comment, images: form.images, items, idempotencyKey: key.current });
      toast({ title: t('მოთხოვნა გაიგზავნა'), description: created.number });
      onCreated(created._id);
    } catch (err) {
      const { fields } = err.response?.data || {};
      if (fields) setErrors(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, t(v)])));
      else setErrors({ form: errorText(err) });
    }
    setSaving(false);
  };
  return (
    <form className="card card-pad form-stack" onSubmit={submit} noValidate>
      <div>
        <h2 className="card-title">{t('დაბრუნების მოთხოვნა')}: {data.orderNumber}</h2>
        <p className="muted">{t('მოთხოვნის გაგზავნა შესაძლებელია {date}-მდე.', { date: longDate(data.deadline) })}</p>
      </div>
      {data.instructions && <Alert type="info"><span className="pre-line">{data.instructions}</span></Alert>}
      <fieldset className="return-items">
        <legend className="field-label">{t('რას აბრუნებთ')}</legend>
        {data.items.map((i) => (
          <div key={i.line} className={`mini-item ${i.available ? '' : 'muted'}`}>
            <div className="img"><Img src={i.image} small /></div>
            <div>
              <span className="name">{i.name}</span>
              {i.variantLabel && <span className="unit">{i.variantLabel}</span>}
              {!i.available && <span className="unit">{i.excluded ? t('ეს პროდუქტი არ ბრუნდება') : t('უკვე მოთხოვნილია')}</span>}
            </div>
            <select className="select input-sm" aria-label={`${t('რაოდენობა')}: ${i.name}`} disabled={!i.available} value={form.quantities[i.line] || 0} onChange={(e) => set({ quantities: { ...form.quantities, [i.line]: Number(e.target.value) } })}>
              {Array.from({ length: i.available + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
        ))}
        {errors.items && <span className="field-error" role="alert">{errors.items}</span>}
      </fieldset>
      {data.exchanges && (
        <div className="segmented" role="radiogroup" aria-label={t('სასურველი შედეგი')}>
          {Object.entries(TYPES).map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={form.type === id} className={form.type === id ? 'active' : ''} onClick={() => set({ type: id })}>{label}</button>
          ))}
        </div>
      )}
      <Field label={t('მიზეზი')} required error={errors.reason}>
        <select className="select" value={form.reasonId} onChange={(e) => set({ reasonId: e.target.value })}>
          <option value="">{t('აირჩიეთ მიზეზი')}</option>
          {data.reasons.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
        </select>
      </Field>
      <Field label={t('კომენტარი')} required={reason?.requiresComment} error={errors.comment} hint={form.type === 'exchange' ? t('მიუთითეთ, რაზე გსურთ გაცვლა') : undefined}>
        <textarea className="textarea" rows={3} maxLength={1000} value={form.comment} onChange={(e) => set({ comment: e.target.value })} />
      </Field>
      <Images value={form.images} onChange={(images) => set({ images })} />
      <Alert>{errors.form || errors.images || errors.type}</Alert>
      <div className="form-actions">
        <Submit loading={saving}>{t('მოთხოვნის გაგზავნა')}</Submit>
        <Link className="btn btn-lg" to={`/order/${orderId}`}>{t('გაუქმება')}</Link>
      </div>
    </form>
  );
};

const Details = ({ id }) => {
  const confirm = useConfirm();
  const toast = useToast();
  const { data: r, error, reload } = useRequest((signal) => api.get(`/return-details/${id}`, { signal }).then((x) => x.data), id);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!r) return <Loader />;
  const cancel = async () => {
    if (!(await confirm({ title: t('მოთხოვნის გაუქმება?'), confirmText: t('დიახ, გაუქმება'), cancelText: t('არა') }))) return;
    try {
      await api.post(`/return-cancel/${id}`);
    } catch (err) {
      toast({ type: 'error', title: errorText(err) });
    }
    reload();
  };
  return (
    <article className="card card-pad form-stack">
      <div className="order-top">
        <div>
          <h2 className="card-title">{t('მოთხოვნა')} {r.number}</h2>
          <p className="muted">{TYPES[r.type]} · <Link className="link" to={`/order/${r.order}`}>{t('შეკვეთა')} {r.orderNumber}</Link></p>
        </div>
        <span className={`pill ${returnPill[r.status]}`}>{returnLabels[r.status]}</span>
      </div>
      <ul className="mini-items">
        {r.items.map((i) => (
          <li className="mini-item" key={i.line}>
            <div className="img"><Img src={i.image} small /><span className="qty">{i.quantity}</span></div>
            <div><span className="name">{i.name}</span>{i.variantLabel && <span className="unit">{i.variantLabel}</span>}</div>
            <strong>{formatPrice(i.value)}</strong>
          </li>
        ))}
      </ul>
      <p><strong>{t('მიზეზი')}:</strong> {r.reason.name}{r.comment && <span className="pre-line"> - {r.comment}</span>}</p>
      {r.images?.length > 0 && <div className="upload-row">{r.images.map((x) => <span key={x} className="upload-thumb"><PrivateImage id={x} /></span>)}</div>}
      {r.notes.map((n, i) => <Alert key={i} type="info"><span className="pre-line">{n.text}</span></Alert>)}
      {r.refunds.map((f, i) => <p key={i}>{f.status === 'completed' ? t('თანხა დაბრუნებულია') : t('თანხის დაბრუნება მიმდინარეობს')}: <strong>{formatPrice(f.amount)}</strong></p>)}
      {r.exchange && <p>{t('გაცვლის შეკვეთა')}: <Link className="link" to={`/order/${r.exchange.order}`}>{r.exchange.orderNumber}</Link></p>}
      <ol className="history">
        {r.statusHistory.map((h, i) => (
          <li key={i}><strong>{returnLabels[h.status]}</strong> <time dateTime={h.at}>{longDateTime(h.at)}</time>{h.reason && <span className="pre-line">{h.reason}</span>}</li>
        ))}
      </ol>
      <div className="form-actions">
        <Link className="btn" to="/profile?tab=returns"><Icon name="arrowLeft" size={16} /> {t('ყველა მოთხოვნა')}</Link>
        {r.canCancel && <button type="button" className="btn btn-ghost" onClick={cancel}>{t('მოთხოვნის გაუქმება')}</button>}
      </div>
    </article>
  );
};

const List = () => {
  const [page, setPage] = useState(1);
  const { data, error, reload } = useRequest((signal) => api.get('/return-list', { params: { page }, signal }).then((r) => r.data), String(page), { keep: true });
  if (error) return <LoadError error={error} reload={reload} />;
  if (!data) return <Loader />;
  if (!data.items.length) {
    return (
      <EmptyState icon="refresh" title={t('დაბრუნების მოთხოვნა არ გაქვთ')} text={t('მოთხოვნა იქმნება დასრულებული შეკვეთის გვერდიდან.')}>
        <Link to="/profile?tab=orders" className="btn btn-primary">{t('ჩემი შეკვეთები')}</Link>
      </EmptyState>
    );
  }
  return (
    <>
      {data.items.map((r) => (
        <article className="card order-card" key={r._id}>
          <div className="order-top">
            <div>
              <h2 className="id"><Link to={`/profile?tab=returns&id=${r._id}`}>{r.number}</Link></h2>
              <div className="date">{longDate(r.createdAt)} · {TYPES[r.type]} · {r.orderNumber}</div>
            </div>
            <span className={`pill ${returnPill[r.status]}`}>{returnLabels[r.status]}</span>
          </div>
          <div className="order-lines">{r.items.map((i) => <div key={i.line}><span>{i.name} <span className="muted">× {i.quantity}</span></span></div>)}</div>
        </article>
      ))}
      <Pagination page={data.page} totalPages={data.pages} onChange={setPage} />
    </>
  );
};

const Returns = () => {
  const [params, setParams] = useSearchParams();
  const [order, id] = [params.get('order'), params.get('id')];
  if (order) return <NewReturn key={order} orderId={order} onCreated={(created) => setParams({ tab: 'returns', id: created }, { replace: true })} />;
  return id ? <Details key={id} id={id} /> : <List />;
};
export default Returns;
