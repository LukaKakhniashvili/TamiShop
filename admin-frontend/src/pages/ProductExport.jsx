import { useState } from 'react';
import Icon from '../components/Icon';
import Overlay from '../components/Overlay';
import { Alert } from '../components/ui';
import { useToast } from '../context/UIContext';
import { useSubmit } from '../hooks/useSubmit';
import { downloadFile } from '../utils/download';

const MAX_SELECTED = 300;
export const FORMATS = { xlsx: 'Excel (XLSX)', csv: 'CSV' };

/** პროდუქტების სიიდან ექსპორტი: ყველა, გაფილტრული ან მონიშნული. დამატებითი ფილტრები - იმპორტისა და ექსპორტის გვერდზე */
const ProductExport = ({ filters, hasFilters, selected, onClose }) => {
  const toast = useToast();
  const [scope, setScope] = useState(selected.length ? 'selected' : hasFilters ? 'filtered' : 'all');
  const [format, setFormat] = useState('xlsx');
  const { error, busy, submit } = useSubmit(async () => {
    await downloadFile('/product-export', { format, ...(scope === 'selected' ? { ids: selected.join(',') } : scope === 'filtered' ? filters : {}) });
    toast({ title: 'ექსპორტი დასრულდა' });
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
      title="პროდუქტების ექსპორტი"
      footer={
        <button type="button" className="btn btn-primary" onClick={submit} disabled={busy || tooMany}>
          {busy ? <span className="spinner" /> : <Icon name="download" size={18} />} ჩამოტვირთვა
        </button>
      }
    >
      <div className="form-stack">
        <Alert>{error || (tooMany && `ერთ ჯერზე მაქსიმუმ ${MAX_SELECTED} მონიშნული პროდუქტი - გამოიყენეთ ფილტრი`)}</Alert>
        <fieldset className="plain form-stack">
          <legend className="field-label">რომელი პროდუქტები</legend>
          {radio('scope', 'all', scope, setScope, 'ყველა პროდუქტი')}
          {radio('scope', 'filtered', scope, setScope, 'მიმდინარე ფილტრის შედეგი', !hasFilters)}
          {radio('scope', 'selected', scope, setScope, `მონიშნული (${selected.length})`, !selected.length)}
        </fieldset>
        <fieldset className="plain form-stack">
          <legend className="field-label">ფორმატი</legend>
          {Object.entries(FORMATS).map(([value, label]) => radio('format', value, format, setFormat, label))}
        </fieldset>
      </div>
    </Overlay>
  );
};
export default ProductExport;
