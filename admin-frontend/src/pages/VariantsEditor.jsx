import Icon from '../components/Icon';
import Img from '../components/Img';
import { Field } from '../components/ui';
import { errorText } from '../api/axios';
import { useToast } from '../context/UIContext';
import { MediaButton } from '../components/MediaPicker';
import { Toggle, useUpload } from './fields';
import SkuField, { generateSkus } from './SkuField';
import { tr } from '../utils/i18n';

/** API-ის ვარიანტები ↔ ფორმა: { keys: ['ფერი'], keysEn: ['Color'], rows: [{ values: ['შავი'], valuesEn: ['Black'], price, … }] } */
export const toVariantForm = (variants = []) => {
  const options = variants.flatMap((v) => v.options);
  const keys = [...new Set(options.map((o) => o.key))];
  return {
    keys,
    keysEn: keys.map((k) => options.find((o) => o.key === k && o.keyEn)?.keyEn || ''),
    rows: variants.map((v) => ({
      _id: v._id,
      values: keys.map((k) => v.options.find((o) => o.key === k)?.value || ''),
      valuesEn: keys.map((k) => v.options.find((o) => o.key === k)?.valueEn || ''),
      sku: v.sku || '',
      price: v.price,
      oldPrice: v.oldPrice ?? '',
      stockQuantity: v.stockQuantity ?? '',
      stockQuantityBefore: v.stockQuantity ?? '',
      inStock: v.inStock !== false,
      images: v.images || [],
      isActive: v.isActive !== false,
    })),
  };
};
/** access: { variants, sku, price, stock, images } — რისი უფლებაც არ არის, არ იგზავნება (სერვერზე უცვლელი რჩება) */
export const fromVariantForm = ({ keys, keysEn, rows }, access) =>
  rows.map(({ _id, values, valuesEn, sku, isActive, price, oldPrice, stockQuantity, stockQuantityBefore, inStock, images }) => ({
    ...(_id ? { _id } : {}),
    ...(access.variants ? { isActive, options: keys.map((key, i) => ({ key: key.trim(), value: (values[i] || '').trim(), keyEn: keysEn[i] || '', valueEn: valuesEn[i] || '' })).filter((o) => o.key && o.value) } : {}),
    ...(access.sku ? { sku } : {}),
    ...(access.price ? { price, oldPrice } : {}),
    ...(access.stock ? { stockQuantity, stockQuantityBefore, inStock } : {}),
    ...(access.images ? { images } : {}),
  }));

const VariantImages = ({ images, onChange, disabled }) => {
  const [uploading, upload] = useUpload();
  return (
    <div className="image-field">
      {images.map((src) => (
        <button type="button" key={src} className="variant-img" disabled={disabled} onClick={() => onChange(images.filter((s) => s !== src))} aria-label={tr('სურათის წაშლა', 'Delete image')} title={tr('წაშლა', 'Delete')}>
          <Img src={src} small />
        </button>
      ))}
      {!disabled && (
        <label className="btn btn-sm">
          {uploading ? <span className="spinner" /> : <Icon name="upload" size={15} />}{tr(' სურათი', ' Image')}
          <input type="file" accept="image/*" multiple className="sr-only" onChange={async (e) => onChange([...images, ...(await upload(e.target.files))])} />
        </label>
      )}
      {!disabled && <MediaButton multiple onSelect={(urls) => onChange([...new Set([...images, ...urls])])} />}
    </div>
  );
};

const VariantsEditor = ({ value, onChange, basePrice, access, parentSku, saved, productId }) => {
  const toast = useToast();
  const { keys, keysEn, rows } = value;
  const update = (patch) => onChange({ ...value, ...patch });
  const setRow = (index, patch) => update({ rows: rows.map((r, i) => (i === index ? { ...r, ...patch } : r)) });
  const at = (list, n, next) => keys.map((_, x) => (x === n ? next : list[x] || ''));
  // ერთნაირ მნიშვნელობას ერთი თარგმანი აქვს: „შავი" ყველა ვარიანტში Black-ია
  const setValue = (i, n, next) => {
    const known = rows.find((r, x) => x !== i && r.values[n] === next && r.valuesEn[n])?.valuesEn[n];
    setRow(i, { values: at(rows[i].values, n, next), ...(known && !rows[i].valuesEn[n] ? { valuesEn: at(rows[i].valuesEn, n, known) } : {}) });
  };
  const setValueEn = (i, n, next) => update({ rows: rows.map((r, x) => (x === i || (r.values[n] && r.values[n] === rows[i].values[n]) ? { ...r, valuesEn: at(r.valuesEn, n, next) } : r)) });
  const missingSkus = rows.filter((r) => !r.sku).length;
  const generateMissing = async () => {
    try {
      const skus = await generateSkus({ parent: parentSku, count: missingSkus, exclude: rows.map((r) => r.sku).filter(Boolean) });
      update({ rows: rows.map((r) => (r.sku ? r : { ...r, sku: skus.shift() || '' })) });
    } catch (err) {
      toast({ type: 'error', title: tr('SKU ვერ შეიქმნა', 'Could not create the SKU'), description: errorText(err) });
    }
  };
  const number = (row, i, name, label, props = {}) => (
    <Field label={label}>
      <input className="input input-sm" type="number" min="0" step="0.01" value={row[name]} onChange={(e) => setRow(i, { [name]: e.target.value })} {...props} />
    </Field>
  );
  if (!keys.length) {
    if (!access.variants) return <p className="muted">{tr('ვარიანტები არ არის.', 'No variants.')}</p>;
    return (
      <button type="button" className="btn btn-sm" onClick={() => onChange({ keys: ['ფერი'], keysEn: ['Color'], rows: [] })}>
        <Icon name="plus" size={16} />{tr(' ვარიანტების ჩართვა', ' Turn on variants')}
      </button>
    );
  }
  return (
    <div className="form-stack">
      <p className="muted">{tr('პროდუქტის ფასი და მარაგი ვარიანტებიდან გამოითვლება.', 'The product price and stock are calculated from its variants.')}</p>
      <div className="image-field">
        {keys.map((k, i) => (
          <span key={i} className="variant-key">
            <input className="input input-sm" value={k} aria-label={tr(`მახასიათებელი ${i + 1} (KA)`, `Attribute ${i + 1} (KA)`)} onChange={(e) => update({ keys: at(keys, i, e.target.value) })} disabled={!access.variants} required />
            <input className="input input-sm" value={keysEn[i] || ''} placeholder="EN" lang="en" aria-label={tr(`მახასიათებელი ${i + 1} (EN)`, `Attribute ${i + 1} (EN)`)} onChange={(e) => update({ keysEn: at(keysEn, i, e.target.value) })} disabled={!access.variants} />
          </span>
        ))}
        {keys.length < 3 && access.variants && (
          <button type="button" className="btn btn-sm" onClick={() => update({ keys: [...keys, ''], keysEn: [...keysEn, ''] })}>
            <Icon name="plus" size={15} />{tr(' მახასიათებელი', ' Attribute')}
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={!access.variants}
          onClick={() => onChange(keys.length > 1 ? { keys: keys.slice(0, -1), keysEn: keysEn.slice(0, keys.length - 1), rows: rows.map((r) => ({ ...r, values: r.values.slice(0, keys.length - 1), valuesEn: r.valuesEn.slice(0, keys.length - 1) })) } : { keys: [], keysEn: [], rows: [] })}
        >
          {keys.length > 1 ? tr('ბოლოს მოხსნა', 'Remove the last one') : tr('ვარიანტების გამორთვა', 'Turn off variants')}
        </button>
        {access.sku && missingSkus > 0 && (
          <button type="button" className="btn btn-sm" onClick={generateMissing}>
            <Icon name="sparkle" size={15} />{tr(' აკლია SKU: გენერაცია (', ' Missing SKU: generate (')}{missingSkus})
          </button>
        )}
      </div>
      {rows.map((row, i) => (
        <fieldset key={row._id || i} className="variant-row">
          <div className="variant-fields">
            {keys.map((k, n) => (
              <Field key={n} label={k || '-'} required>
                <input className="input input-sm" disabled={!access.variants} value={row.values[n] || ''} onChange={(e) => setValue(i, n, e.target.value)} required />
                <input className="input input-sm" disabled={!access.variants} value={row.valuesEn[n] || ''} placeholder="EN" lang="en" aria-label={`${k || '-'} (EN)`} onChange={(e) => setValueEn(i, n, e.target.value)} />
              </Field>
            ))}
            {number(row, i, 'price', tr('ფასი (₾)', 'Price (₾)'), { required: true, disabled: !access.price })}
            {number(row, i, 'oldPrice', tr('ძველი ფასი', 'Old price'), { disabled: !access.price })}
            {number(row, i, 'stockQuantity', tr('მარაგი', 'Stock'), { step: '1', disabled: !access.stock, placeholder: tr('არ აღირიცხება', 'Not tracked') })}
          </div>
          <SkuField small label="SKU" value={row.sku} original={saved?.variants[row._id]} onChange={(sku) => setRow(i, { sku })} disabled={!access.sku} others={[parentSku, ...rows.filter((_, n) => n !== i).map((r) => r.sku)]} parent={parentSku} productId={productId} />
          <div className="variant-foot">
            <VariantImages disabled={!access.images} images={row.images} onChange={(images) => setRow(i, { images })} />
            <Toggle checked={row.isActive} onChange={(isActive) => setRow(i, { isActive })} disabled={!access.variants}>{tr('აქტიური', 'Active')}</Toggle>
            {row.stockQuantity === '' && <Toggle checked={row.inStock} onChange={(inStock) => setRow(i, { inStock })} disabled={!access.stock}>{tr('მარაგშია', 'In stock')}</Toggle>}
            <button type="button" className="icon-btn danger" disabled={!access.variants} aria-label={tr('ვარიანტის წაშლა', 'Delete variant')} onClick={() => update({ rows: rows.filter((_, n) => n !== i) })}>
              <Icon name="trash" size={16} />
            </button>
          </div>
        </fieldset>
      ))}
      <button
        type="button"
        className="btn btn-sm"
        disabled={!access.variants || !access.price}
        onClick={() => update({ rows: [...rows, { values: keys.map(() => ''), valuesEn: keys.map(() => ''), sku: '', price: rows.at(-1)?.price ?? basePrice ?? '', oldPrice: '', stockQuantity: 0, inStock: true, images: [], isActive: true }] })}
      >
        <Icon name="plus" size={16} />{tr(' ვარიანტის დამატება', ' Add variant')}
      </button>
    </div>
  );
};
export default VariantsEditor;
