import Icon from '../../components/Icon';
import Img from '../../components/Img';
import { Field } from '../../components/ui';
import { Toggle, useUpload } from './fields';

/** API-ის ვარიანტები ↔ ფორმა: { keys: ['ფერი'], rows: [{ values: ['შავი'], price, … }] } */
export const toVariantForm = (variants = []) => {
  const keys = [...new Set(variants.flatMap((v) => v.options.map((o) => o.key)))];
  return {
    keys,
    rows: variants.map((v) => ({
      _id: v._id,
      values: keys.map((k) => v.options.find((o) => o.key === k)?.value || ''),
      sku: v.sku || '',
      price: v.price,
      oldPrice: v.oldPrice ?? '',
      stockQuantity: v.stockQuantity,
      stockQuantityBefore: v.stockQuantity,
      images: v.images || [],
      isActive: v.isActive !== false,
    })),
  };
};
export const fromVariantForm = ({ keys, rows }) => rows.map(({ values, ...v }) => ({ ...v, options: keys.map((key, i) => ({ key: key.trim(), value: (values[i] || '').trim() })).filter((o) => o.key && o.value) }));

const VariantImages = ({ images, onChange }) => {
  const [uploading, upload] = useUpload();
  return (
    <div className="image-field">
      {images.map((src) => (
        <button type="button" key={src} className="variant-img" onClick={() => onChange(images.filter((s) => s !== src))} aria-label="სურათის წაშლა" title="წაშლა">
          <Img src={src} small />
        </button>
      ))}
      <label className="btn btn-sm">
        {uploading ? <span className="spinner" /> : <Icon name="upload" size={15} />} სურათი
        <input type="file" accept="image/*" multiple className="sr-only" onChange={async (e) => onChange([...images, ...(await upload(e.target.files))])} />
      </label>
    </div>
  );
};

const VariantsEditor = ({ value, onChange, basePrice }) => {
  const { keys, rows } = value;
  const setRow = (index, patch) => onChange({ keys, rows: rows.map((r, i) => (i === index ? { ...r, ...patch } : r)) });
  const number = (row, i, name, label, props = {}) => (
    <Field label={label}>
      <input className="input input-sm" type="number" min="0" step="0.01" value={row[name]} onChange={(e) => setRow(i, { [name]: e.target.value })} {...props} />
    </Field>
  );
  if (!keys.length) {
    return (
      <button type="button" className="btn btn-sm" onClick={() => onChange({ keys: ['ფერი'], rows: [] })}>
        <Icon name="plus" size={16} /> ვარიანტების ჩართვა
      </button>
    );
  }
  return (
    <div className="form-stack">
      <p className="muted">პროდუქტის ფასი და მარაგი ვარიანტებიდან გამოითვლება.</p>
      <div className="image-field">
        {keys.map((k, i) => (
          <input key={i} className="input input-sm" value={k} aria-label={`მახასიათებელი ${i + 1}`} onChange={(e) => onChange({ keys: keys.map((x, n) => (n === i ? e.target.value : x)), rows })} required />
        ))}
        {keys.length < 3 && (
          <button type="button" className="btn btn-sm" onClick={() => onChange({ keys: [...keys, ''], rows })}>
            <Icon name="plus" size={15} /> მახასიათებელი
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => onChange(keys.length > 1 ? { keys: keys.slice(0, -1), rows: rows.map((r) => ({ ...r, values: r.values.slice(0, keys.length - 1) })) } : { keys: [], rows: [] })}
        >
          {keys.length > 1 ? 'ბოლოს მოხსნა' : 'ვარიანტების გამორთვა'}
        </button>
      </div>
      {rows.map((row, i) => (
        <fieldset key={row._id || i} className="variant-row">
          <div className="variant-fields">
            {keys.map((k, n) => (
              <Field key={n} label={k || '—'} required>
                <input className="input input-sm" value={row.values[n] || ''} onChange={(e) => setRow(i, { values: keys.map((_, x) => (x === n ? e.target.value : row.values[x] || '')) })} required />
              </Field>
            ))}
            {number(row, i, 'price', 'ფასი (₾)', { required: true })}
            {number(row, i, 'oldPrice', 'ძველი ფასი')}
            {number(row, i, 'stockQuantity', 'მარაგი', { required: true, step: '1' })}
            <Field label="კოდი (SKU)">
              <input className="input input-sm" value={row.sku} onChange={(e) => setRow(i, { sku: e.target.value })} />
            </Field>
          </div>
          <div className="variant-foot">
            <VariantImages images={row.images} onChange={(images) => setRow(i, { images })} />
            <Toggle checked={row.isActive} onChange={(isActive) => setRow(i, { isActive })}>აქტიური</Toggle>
            <button type="button" className="icon-btn danger" aria-label="ვარიანტის წაშლა" onClick={() => onChange({ keys, rows: rows.filter((_, n) => n !== i) })}>
              <Icon name="trash" size={16} />
            </button>
          </div>
        </fieldset>
      ))}
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => onChange({ keys, rows: [...rows, { values: keys.map(() => ''), sku: '', price: rows.at(-1)?.price ?? basePrice ?? '', oldPrice: '', stockQuantity: 0, images: [], isActive: true }] })}
      >
        <Icon name="plus" size={16} /> ვარიანტის დამატება
      </button>
    </div>
  );
};
export default VariantsEditor;
