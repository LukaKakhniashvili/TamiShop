import { t } from '../../i18n';
import { original } from '../../i18n/localize';
import { Field } from '../ui';
import CitySelect from './CitySelect';

export const EMPTY_PLACE = { regionId: '', cityId: '', areaId: '', street: '', building: '', apartment: '', floor: '', details: '', postalCode: '' };

/** იგივე წესები, რასაც სერვერი ამოწმებს (backend/services/checkout.js) */
export const validateAddress = (form) => ({
  ...(form.cityId ? {} : { city: t('აირჩიეთ ქალაქი') }),
  ...(form.street.trim().length < (form.building.trim() ? 2 : 5) ? { street: t('მიუთითეთ სრული მისამართი (ქუჩა, სახლი, ბინა)') } : {}),
});

/** შენახული მისამართი → ფორმის ველები. ძველ მისამართს მხოლოდ ქალაქის სახელი აქვს */
export const placeOf = (address, places) => {
  const areaCity = places.cities.find((c) => c.areas?.some((a) => a.id === address?.locationId));
  const city = areaCity || places.cities.find((c) => c.id === address?.locationId) || places.cities.find((c) => original(c, 'name') === original(address, 'city'));
  return {
    ...EMPTY_PLACE,
    ...Object.fromEntries(['street', 'building', 'apartment', 'floor', 'details', 'postalCode'].map((k) => [k, address?.[k] || ''])),
    regionId: city?.regionId || '',
    cityId: city?.id || '',
    areaId: areaCity ? address.locationId : '',
  };
};
/** ფორმა → სერვერის მისამართი: ადგილი მხოლოდ იდენტიფიკატორით იგზავნება */
export const addressPayload = (form) => ({ locationId: form.areaId || form.cityId, ...Object.fromEntries(['street', 'building', 'apartment', 'floor', 'details', 'postalCode'].map((k) => [k, form[k]])) });
/** ერთი სტრიქონი: შეკვეთაშიც და შენახულ მისამართშიც */
export const addressLine = (a) =>
  [a.region && a.region !== a.city ? a.region : '', a.city, a.area, [a.street, a.building].filter(Boolean).join(' '), a.apartment && t('ბინა {n}', { n: a.apartment }), a.floor && t('სართული {n}', { n: a.floor }), a.details, a.postalCode].filter(Boolean).join(', ');

/** შენახული მისამართი მიმდინარე ენაზე: ადგილის სახელი სიიდან მოდის */
export const savedAddressLine = (address, places) => {
  const place = placeOf(address, places);
  const city = places.cities.find((c) => c.id === place.cityId);
  return addressLine({ ...address, region: '', city: city?.name || address.city, area: city?.areas?.find((a) => a.id === place.areaId)?.name });
};

/** მისამართის ველები — checkout და ანგარიშის მისამართები. field(name) → input-ის props; setFields({ … }) — რამდენიმე ველი ერთად */
const AddressFields = ({ places, form, errors, field, setFields }) => {
  const cities = form.regionId ? places.cities.filter((c) => c.regionId === form.regionId) : places.cities;
  const city = places.cities.find((c) => c.id === form.cityId);
  return (
    <>
      {places.regions.length > 0 && (
        <Field label={t('რეგიონი')} className="span-2">
          <select className="select" value={form.regionId} onChange={(e) => setFields({ regionId: e.target.value, ...(e.target.value && city?.regionId !== e.target.value ? { cityId: '', areaId: '' } : {}) })}>
            <option value="">{t('ყველა რეგიონი')}</option>
            {places.regions.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </Field>
      )}
      <div className={`field ${city?.areas?.length ? '' : 'span-2'}`}>
        <label className="field-label" htmlFor="f-city">
          {t('ქალაქი')}
          <span className="req">*</span>
        </label>
        <CitySelect id="f-city" cities={cities} all={places.cities} value={form.cityId} onChange={(c) => setFields({ cityId: c.id, areaId: '', regionId: c.regionId || '' })} invalid={Boolean(errors.city)} />
        {errors.city && <span className="field-error" role="alert">{errors.city}</span>}
      </div>
      {city?.areas?.length > 0 && (
        <Field label={t('უბანი ან მუნიციპალიტეტი')}>
          <select className="select" value={form.areaId} onChange={(e) => setFields({ areaId: e.target.value })}>
            <option value="">{t('არ არის მითითებული')}</option>
            {city.areas.map((a) => (
              <option key={a.id} value={a.id}>{a.name}{a.available ? '' : ` - ${t('მიწოდება მიუწვდომელია')}`}</option>
            ))}
          </select>
        </Field>
      )}
      <Field label={t('ქუჩა')} required className="span-2" error={errors.street}>
        <input {...field('street')} autoComplete="address-line1" placeholder={t('ქუჩა, სახლის ნომერი')} maxLength={300} />
      </Field>
      <div className="address-row span-2">
        <Field label={t('კორპუსი')}>
          <input {...field('building')} maxLength={40} />
        </Field>
        <Field label={t('ბინა')}>
          <input {...field('apartment')} maxLength={40} />
        </Field>
        <Field label={t('სართული')}>
          <input {...field('floor')} maxLength={20} />
        </Field>
        <Field label={t('საფოსტო ინდექსი')}>
          <input {...field('postalCode')} autoComplete="postal-code" maxLength={20} />
        </Field>
      </div>
      <Field label={t('დამატებითი დეტალები')} className="span-2">
        <input {...field('details')} autoComplete="address-line2" placeholder={t('სადარბაზო, კოდი, ორიენტირი')} maxLength={300} />
      </Field>
    </>
  );
};
export default AddressFields;
