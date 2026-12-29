import Icon from '../components/Icon';
import Img from '../components/Img';
import { Field } from '../components/ui';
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
/** access: { variants, price, stock, images } — რისი უფლებაც არ არის, არ იგზავნება (სერვერზე უცვლელი რჩება) */
export const fromVariantForm = ({ keys, rows }, access) =>
  rows.map(({ _id, values, sku, isActive, price, oldPrice, stockQuantity, stockQuantityBefore, images }) => ({
    ...(_id ? { _id } : {}),
    ...(access.variants ? { sku, isActive, options: keys.map((key, i) => ({ key: key.trim(), value: (values[i] || '').trim() })).filter((o) => o.key && o.value) } : {}),
    ...(access.price ? { price, oldPrice } : {}),
    ...(access.stock ? { stockQuantity, stockQuantityBefore } : {}),
    ...(access.images ? { images } : {}),
  }));

const VariantImages = ({ images, onChange, disabled }) => {
  const [uploading, upload] = useUpload();
  return (
    <div className="image-field">
      {images.map((src) => (
        <button type="button" key={src} className="variant-img" disabled={disabled} onClick={() => onChange(images.filter((s) => s !== src))} aria-label="სურათის წაშლა" title="წაშლა">
          <Img src={src} small />
        </button>
      ))}
      {!disabled && (
        <label className="btn btn-sm">
          {uploading ? <span className="spinner" /> : <Icon name="upload" size={15} />} სურათი
          <input type="file" accept="image/*" multiple className="sr-only" onChange={async (e) => onChange([...images, ...(await upload(e.target.files))])} />
        </label>
      )}
    </div>
  );
};

const VariantsEditor = ({ value, onChange, basePrice, access }) => {
  const { keys, rows } = value;
  const setRow = (index, patch) => onChange({ keys, rows: rows.map((r, i) => (i === index ? { ...r, ...patch } : r)) });
  const number = (row, i, name, label, props = {}) => (
    <Field label={label}>
      <input className="input input-sm" type="number" min="0" step="0.01" value={row[name]} onChange={(e) => setRow(i, { [name]: e.target.value })} {...props} />
    </Field>
  );
  if (!keys.length) {
    if (!access.variants) return <p className="muted">ვარიანტები არ არის.</p>;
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
          <input key={i} className="input input-sm" value={k} aria-label={`მახასიათებელი ${i + 1}`} onChange={(e) => onChange({ keys: keys.map((x, n) => (n === i ? e.target.value : x)), rows })} disabled={!access.variants} required />
        ))}
        {keys.length < 3 && access.variants && (
          <button type="button" className="btn btn-sm" onClick={() => onChange({ keys: [...keys, ''], rows })}>
            <Icon name="plus" size={15} /> მახასიათებელი
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={!access.variants}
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
                <input className="input input-sm" disabled={!access.variants} value={row.values[n] || ''} onChange={(e) => setRow(i, { values: keys.map((_, x) => (x === n ? e.target.value : row.values[x] || '')) })} required />
              </Field>
            ))}
            {number(row, i, 'price', 'ფასი (₾)', { required: true, disabled: !access.price })}
            {number(row, i, 'oldPrice', 'ძველი ფასი', { disabled: !access.price })}
            {number(row, i, 'stockQuantity', 'მარაგი', { required: true, step: '1', disabled: !access.stock })}
            <Field label="კოდი (SKU)">
              <input className="input input-sm" disabled={!access.variants} value={row.sku} onChange={(e) => setRow(i, { sku: e.target.value })} />
            </Field>
          </div>
          <div className="variant-foot">
            <VariantImages disabled={!access.images} images={row.images} onChange={(images) => setRow(i, { images })} />
            <Toggle checked={row.isActive} onChange={(isActive) => setRow(i, { isActive })} disabled={!access.variants}>აქტიური</Toggle>
            <button type="button" className="icon-btn danger" disabled={!access.variants} aria-label="ვარიანტის წაშლა" onClick={() => onChange({ keys, rows: rows.filter((_, n) => n !== i) })}>
              <Icon name="trash" size={16} />
            </button>
          </div>
        </fieldset>
      ))}
      <button
        type="button"
        className="btn btn-sm"
        disabled={!access.variants || !access.price}
        onClick={() => onChange({ keys, rows: [...rows, { values: keys.map(() => ''), sku: '', price: rows.at(-1)?.price ?? basePrice ?? '', oldPrice: '', stockQuantity: 0, images: [], isActive: true }] })}
      >
        <Icon name="plus" size={16} /> ვარიანტის დამატება
      </button>
    </div>
  );
};
export default VariantsEditor;
