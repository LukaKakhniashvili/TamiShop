import { t } from '../../i18n';
import Icon from '../Icon';
import { formatPrice } from '../ui';

const REASONS = {
  DESTINATION_UNAVAILABLE: () => t('ამ მისამართზე მიწოდება დროებით მიუწვდომელია'),
  DESTINATION_UNKNOWN: () => t('აირჩიეთ ქალაქი სიიდან'),
  METHOD_NOT_IN_AREA: () => t('ეს მეთოდი არჩეულ ადგილზე არ მოქმედებს'),
  ORDER_TOO_SMALL: (r) => t('მოქმედებს {sum}-დან', { sum: formatPrice(r.amount) }),
  ORDER_TOO_LARGE: (r) => t('მოქმედებს {sum}-მდე', { sum: formatPrice(r.amount) }),
};

/** მიწოდების მეთოდები სერვერის გათვლით: ფასი, ვადა და მიუწვდომლობის მიზეზი */
const DeliveryOptions = ({ options, value, onChange, loading, error }) => (
  <>
    <div className="pay-methods" role="radiogroup" aria-label={t('მიწოდების მეთოდი')} aria-busy={loading}>
      {options.map((m) => {
        const available = m.available !== false;
        const text = available
          ? [m.estimate && t(m.estimate), m.coverage && t(m.coverage), m.cost > 0 && m.freeFrom > 0 && t('უფასოა {sum}-დან', { sum: formatPrice(m.freeFrom) })].filter(Boolean).join(' · ')
          : REASONS[m.reason?.code]?.(m.reason) || t('დროებით მიუწვდომელია');
        return (
          <label key={m.id} className={`pay-method ${value === m.id ? 'selected' : ''} ${available ? '' : 'unavailable'}`}>
            <input type="radio" name="deliveryMethod" value={m.id} checked={value === m.id} disabled={!available} onChange={() => onChange(m.id)} />
            <span className="pay-radio" />
            <span className="pay-method-text">
              <strong>{t(m.label)}</strong>
              <small>{text}</small>
              {available && value === m.id && m.instructions && <small>{m.instructions}</small>}
            </span>
            {available && (
              <strong className="delivery-price">
                {m.discount > 0 && <s>{formatPrice(m.baseCost)}</s>} {m.cost > 0 ? formatPrice(m.cost) : t('უფასო')}
              </strong>
            )}
          </label>
        );
      })}
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
  </>
);

export const PickupPoints = ({ points, value, onChange, error }) => (
  <>
    <div className="pay-methods" role="radiogroup" aria-label={t('გატანის წერტილი')}>
      {points.map((p) => (
        <label key={p.id} className={`pay-method ${value === p.id ? 'selected' : ''}`}>
          <input id={p === points[0] ? 'f-pickupLocation' : undefined} type="radio" name="pickupLocation" value={p.id} checked={value === p.id} onChange={() => onChange(p.id)} />
          <span className="pay-radio" />
          <span className="pay-method-text">
            <strong>{p.name}</strong>
            <small>{[p.city, p.address].filter(Boolean).join(', ')}</small>
            {p.workingHours && <small><Icon name="clock" size={12} /> {p.workingHours}</small>}
            {p.phone && <small><Icon name="phone" size={12} /> {p.phone}</small>}
            {value === p.id && p.instructions && <small>{p.instructions}</small>}
          </span>
        </label>
      ))}
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
  </>
);
export default DeliveryOptions;
