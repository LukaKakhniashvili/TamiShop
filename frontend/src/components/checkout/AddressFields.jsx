import { t } from '../../i18n';
import { Field } from '../ui';
import CitySelect from './CitySelect';

export const PHONE_RE = /^[+\d][\d\s-]{7,}$/;

/** იგივე წესები, რასაც სერვერი ამოწმებს (backend/controllers/orderController.js) */
export const validateAddress = (form) => ({
  ...(form.city ? {} : { city: t('აირჩიეთ ქალაქი') }),
  ...(form.street.trim().length < 5 ? { street: t('მიუთითეთ სრული მისამართი (ქუჩა, სახლი, ბინა)') } : {}),
});

/** მისამართის ველები — checkout და ანგარიშის მისამართები. field(name) → input-ის props */
const AddressFields = ({ cities, form, errors, field, setField }) => (
  <>
    <div className="field">
      <label className="field-label" htmlFor="f-city">
        {t('ქალაქი')}
        <span className="req">*</span>
      </label>
      <CitySelect id="f-city" cities={cities} value={form.city} onChange={(v) => setField('city', v)} invalid={Boolean(errors.city)} />
      {errors.city && <span className="field-error" role="alert">{errors.city}</span>}
    </div>
    <Field label={t('საფოსტო ინდექსი')}>
      <input {...field('postalCode')} autoComplete="postal-code" placeholder={t('არასავალდებულო')} maxLength={20} />
    </Field>
    <Field label={t('მისამართი')} required className="span-2" error={errors.street}>
      <input {...field('street')} autoComplete="address-line1" placeholder={t('ქუჩა, სახლის ნომერი, ბინა')} maxLength={300} />
    </Field>
    <Field label={t('დამატებითი დეტალები')} className="span-2">
      <input {...field('details')} autoComplete="address-line2" placeholder={t('სადარბაზო, სართული, კოდი')} maxLength={300} />
    </Field>
  </>
);
export default AddressFields;
