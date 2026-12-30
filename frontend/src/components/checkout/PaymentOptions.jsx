import { t } from '../../i18n';
import Icon from '../Icon';

const PAYMENT_ICONS = { card: 'card', cod: 'truck', bank_transfer: 'receipt' };
// ბარათი აქტიურია მხოლოდ სერვერის პირდაპირი თანხმობით (enabled: true)
export const isMethodAvailable = (m) => (m.id === 'card' ? m.enabled === true : m.enabled !== false);

export const BankOptions = ({ banks, value, onChange, error }) => (
  <div className="bank-select">
    <div className="bank-select-head">
      <strong>{t('აირჩიეთ ბანკი')}</strong>
      <span>{t('ბარათის მონაცემებს შეიყვანთ ბანკის დაცულ გვერდზე')}</span>
    </div>
    <div className="bank-options" role="radiogroup" aria-label={t('ბანკი')}>
      {banks.map((b) => (
        <label key={b.id} className={`bank-option ${value === b.id ? 'selected' : ''} ${b.mode ? '' : 'disabled'} ${error ? 'is-invalid' : ''}`}>
          <input type="radio" name="bank" value={b.id} checked={value === b.id} disabled={!b.mode} onChange={() => onChange(b.id)} />
          <span className="pay-radio" />
          <span className={`bank-mark bank-${b.id.toLowerCase()}`}>{b.short}</span>
          <span className="pay-method-text">
            <strong>{t(b.name)}</strong>
            <small>{b.mode ? b.latin : t('დროებით მიუწვდომელია')}</small>
          </span>
          {b.mode === 'sandbox' && <span className="pill pill-warning no-dot bank-test">{t('ტესტი')}</span>}
        </label>
      ))}
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
  </div>
);

const PaymentOptions = ({ options, method, bank, errors, onMethod, onBank }) => (
  <>
    <div className="pay-methods" role="radiogroup" aria-label={t('გადახდის მეთოდი')}>
      {options.paymentMethods.map((m) => {
        const available = isMethodAvailable(m);
        return (
          <label key={m.id} className={`pay-method ${method === m.id ? 'selected' : ''} ${errors.paymentMethod && available ? 'is-invalid' : ''} ${available ? '' : 'unavailable'}`}>
            <input type="radio" name="paymentMethod" value={m.id} checked={method === m.id} disabled={!available} onChange={() => onMethod(m.id)} />
            <span className="pay-radio" />
            <span className="pay-method-icon">
              <Icon name={PAYMENT_ICONS[m.id] || 'card'} size={22} />
            </span>
            <span className="pay-method-text">
              <strong>{t(m.label)}</strong>
              <small>{available ? t(m.description) : t('დროებით მიუწვდომელია')}</small>
            </span>
          </label>
        );
      })}
    </div>
    {errors.paymentMethod && <p className="field-error" role="alert">{errors.paymentMethod}</p>}
    {method === 'card' && <BankOptions banks={options.banks} value={bank} onChange={onBank} error={errors.bank} />}
  </>
);
export default PaymentOptions;
