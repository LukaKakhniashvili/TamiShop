import { useState } from 'react';
import Icon from '../components/Icon';
import Overlay from '../components/Overlay';
import { Alert } from '../components/ui';
import { useToast } from '../context/UIContext';
import { useSubmit } from '../hooks/useSubmit';
import { downloadFile } from '../utils/download';
import { tr } from '../utils/i18n';

const MAX_SELECTED = 300;
export const FORMATS = { xlsx: 'Excel (XLSX)', csv: 'CSV' };

/** პროდუქტების სიიდან ექსპორტი: ყველა, გაფილტრული ან მონიშნული. დამატებითი ფილტრები - იმპორტისა და ექსპორტის გვერდზე */
const ProductExport = ({ filters, hasFilters, selected, onClose }) => {
  const toast = useToast();
  const [scope, setScope] = useState(selected.length ? 'selected' : hasFilters ? 'filtered' : 'all');
  const [format, setFormat] = useState('xlsx');
  const { error, busy, submit } = useSubmit(async () => {
    await downloadFile('/product-export', { format, ...(scope === 'selected' ? { ids: selected.join(',') } : scope === 'filtered' ? filters : {}) });
    toast({ title: tr('ექსპორტი დასრულდა', 'Export complete') });
    onClose();
  });
  const tooMany = scope === 'selected' && selected.length > MAX_SELECTED;
  const radio = (name, value, current, set, label, disabled = false) => (
    <label className="check" key={value}>
      <input type="radio" name={name} checked={current === value} onChange={() => set(value)} disabled={disabled} /> {label}
    </label>
  );
  return (
    <Overlay
      open
      onClose={onClose}
      side="center"
      title={tr('პროდუქტების ექსპორტი', 'Export products')}
      footer={
        <button type="button" className="btn btn-primary" onClick={submit} disabled={busy || tooMany}>
          {busy ? <span className="spinner" /> : <Icon name="download" size={18} />}{tr(' ჩამოტვირთვა', ' Download')}
        </button>
      }
    >
      <div className="form-stack">
        <Alert>{error || (tooMany && tr(`ერთ ჯერზე მაქსიმუმ ${MAX_SELECTED} მონიშნული პროდუქტი - გამოიყენეთ ფილტრი`, `At most ${MAX_SELECTED} selected products at a time - use the filter`))}</Alert>
        <fieldset className="plain form-stack">
          <legend className="field-label">{tr('რომელი პროდუქტები', 'Which products')}</legend>
          {radio('scope', 'all', scope, setScope, tr('ყველა პროდუქტი', 'All products'))}
          {radio('scope', 'filtered', scope, setScope, tr('მიმდინარე ფილტრის შედეგი', 'Current filter result'), !hasFilters)}
          {radio('scope', 'selected', scope, setScope, tr(`მონიშნული (${selected.length})`, `Selected (${selected.length})`), !selected.length)}
        </fieldset>
        <fieldset className="plain form-stack">
          <legend className="field-label">{tr('ფორმატი', 'Format')}</legend>
          {Object.entries(FORMATS).map(([value, label]) => radio('format', value, format, setFormat, label))}
        </fieldset>
      </div>
    </Overlay>
  );
};
export default ProductExport;
