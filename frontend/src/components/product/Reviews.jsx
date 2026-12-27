import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api, { errorText } from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/UIContext';
import { useRequest } from '../../hooks/useRequest';
import { t } from '../../i18n';
import { shortDate } from '../../utils/date';
import Icon from '../Icon';
import { Alert, Field, Pagination, Stars, Submit } from '../ui';

const STATUS_TEXT = { pending: t('თქვენი შეფასება ელოდება მოდერაციას.'), rejected: t('თქვენი შეფასება არ გამოქვეყნდა. შეგიძლიათ შეცვალოთ და თავიდან გაგზავნოთ.') };

const ReviewForm = ({ productId, mine, onSaved, onCancel }) => {
  const { user } = useAuth();
  const toast = useToast();
  const [rating, setRating] = useState(mine?.rating || 0);
  const [text, setText] = useState(mine?.text || '');
  const [displayName, setDisplayName] = useState(mine?.displayName || user.firstName || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!rating) return setError(t('აირჩიეთ შეფასება 1-დან 5-მდე'));
    setSaving(true);
    try {
      await api.post(`/review-create/${productId}`, { rating, text, displayName });
      toast({ title: t('გმადლობთ! შეფასება გამოქვეყნდება მოდერაციის შემდეგ') });
      onSaved();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
    return undefined;
  };
  return (
    <form className="form-stack review-form" onSubmit={submit}>
      <Alert>{error}</Alert>
      <fieldset className="rating-input">
        <legend className="field-label">{t('შეფასება')}</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= rating ? 'on' : ''}>
            <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only" />
            <Icon name="star" size={28} strokeWidth={1.5} />
            <span className="sr-only">{n}</span>
          </label>
        ))}
      </fieldset>
      <Field label={t('სახელი (გამოჩნდება საჯაროდ)')}>
        <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={60} />
      </Field>
      <Field label={t('თქვენი აზრი')}>
        <textarea className="textarea" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={4} />
      </Field>
      <div className="form-actions">
        <Submit loading={saving} className="btn-primary">{t('გაგზავნა')}</Submit>
        <button type="button" className="btn" onClick={onCancel}>{t('გაუქმება')}</button>
      </div>
    </form>
  );
};

const Reviews = ({ productId }) => {
  const { user } = useAuth();
  const location = useLocation();
  const [page, setPage] = useState(1);
  const [writing, setWriting] = useState(false);
  const { data, error, reload } = useRequest((signal) => api.get(`/review-list/${productId}`, { params: { page }, signal }).then((r) => r.data), `${productId}:${page}:${user?._id || ''}`, { keep: true });

  return (
    <section className="pd-section" id="reviews">
      <h2>{t('შეფასებები')}</h2>
      {error && <Alert>{t('შეფასებები ვერ ჩაიტვირთა')}</Alert>}
      {data && (
        <div className="reviews">
          <div className="review-summary">
            {data.total > 0 ? (
              <>
                <strong>{data.average.toFixed(1)}</strong>
                <Stars value={data.average} size={20} />
                <span className="muted">{t('{n} შეფასება', { n: data.total })}</span>
                <ul>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <li key={n}>
                      <span>{n}</span>
                      <meter min="0" max={data.total} value={data.distribution[n]} aria-label={t('{n} ვარსკვლავი', { n })} />
                      <small>{data.distribution[n]}</small>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="muted">{t('შეფასება ჯერ არ არის — იყავით პირველი.')}</p>
            )}
            {!writing &&
              (user ? (
                <button type="button" className="btn" onClick={() => setWriting(true)}>
                  {data.mine ? t('ჩემი შეფასების შეცვლა') : t('შეფასების დაწერა')}
                </button>
              ) : (
                <Link to="/login" state={{ from: `${location.pathname}#reviews` }} className="btn">
                  {t('შედით შეფასების დასაწერად')}
                </Link>
              ))}
          </div>
          <div>
            {writing && user && (
              <ReviewForm
                productId={productId}
                mine={data.mine}
                onCancel={() => setWriting(false)}
                onSaved={() => {
                  setWriting(false);
                  reload();
                }}
              />
            )}
            {!writing && STATUS_TEXT[data.mine?.status] && <Alert type="info">{STATUS_TEXT[data.mine.status]}</Alert>}
            <ul className="review-list">
              {data.reviews.map((r) => (
                <li key={r._id}>
                  <div>
                    <strong>{r.displayName}</strong>
                    {r.isVerifiedPurchase && (
                      <span className="verified">
                        <Icon name="check" size={14} strokeWidth={3} /> {t('დადასტურებული შესყიდვა')}
                      </span>
                    )}
                    <time dateTime={r.createdAt}>{shortDate(r.createdAt)}</time>
                  </div>
                  <Stars value={r.rating} />
                  {r.text && <p>{r.text}</p>}
                </li>
              ))}
            </ul>
            <Pagination page={page} totalPages={data.pages} onChange={setPage} />
          </div>
        </div>
      )}
    </section>
  );
};
export default Reviews;
