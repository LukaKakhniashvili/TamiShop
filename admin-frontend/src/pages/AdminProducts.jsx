import { useEffect, useState } from 'react';
import api, { errorText } from '../api/axios';
import { inheritedFilters } from '../utils/categoryFilters';
import Img from '../components/Img';
import RichTextEditor from '../components/RichTextEditor';
import Icon from '../components/Icon';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { Alert, Field, Loader, Pagination, Tabs, formatPrice } from '../components/ui';
import { conditionLabels } from '../constants';
import { ProductPicker, RowsEditor, Toggle, useUpload } from './fields';
import VariantsEditor, { fromVariantForm, toVariantForm } from './VariantsEditor';

const emptyForm = {
  name: '', description: '', price: '', oldPrice: '', onSale: false, specifications: [], attributes: [], image: '', images: [], category: '',
  brand: '', sku: '', condition: 'new', warranty: '', stockQuantity: '', inStock: true, isActive: true, isFeatured: false,
  variants: { keys: [], rows: [] }, relatedProducts: [], compatibleProducts: [],
};
const PAGE_SIZE = 30;
const emptyFilters = { search: '', category: '', inStock: '' };

const AdminProducts = () => {
  const { can, hasAnyPermission } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [brands, setBrands] = useState([]);
  const [uploading, upload] = useUpload();
  const [categories, setCategories] = useState([]);
  const [activeTab, setActiveTab] = useState('list'); // 'list' or 'form'

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [wasActive, setWasActive] = useState(false);
  // ველების თითო ჯგუფს თავისი უფლება აქვს: აკრძალული გათიშულია და არ იგზავნება (backend/services/productAccess.js)
  const access = {
    general: can(editingId ? 'products.update' : 'products.create'),
    price: can(editingId ? 'products.price.update' : 'products.create'), // ახალ პროდუქტს ფასი აუცილებლად სჭირდება
    stock: can('products.stock.update'),
    images: can('products.images.manage'),
    variants: can('products.variants.manage'),
    status: can(editingId && wasActive ? 'products.deactivate' : 'products.activate'),
  };
  const canOpen = hasAnyPermission(['products.update', 'products.price.update', 'products.stock.update', 'products.images.manage', 'products.variants.manage', 'products.activate', 'products.deactivate']);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);

  const [filters, setFilters] = useState(emptyFilters);
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(filters.search), 350);
    return () => clearTimeout(t);
  }, [filters.search]);

  const loadCategories = async () => {
    try {
      const [{ data }, brandList] = await Promise.all([api.get('/category-admin-list'), api.get('/brand-admin-list', { params: { limit: 200 } })]);
      const byId = new Map(data.map((c) => [c._id, c]));
      const path = (c) => (c.parentId && byId.has(c.parentId) ? `${path(byId.get(c.parentId))} › ${c.name}` : c.name);
      setCategories(data.map((c) => ({ ...c, path: path(c) })).sort((a, b) => a.path.localeCompare(b.path, 'ka')));
      setBrands(brandList.data.items);
    } catch (err) {
      toast({ type: 'error', title: 'კატეგორიების ჩატვირთვა ვერ მოხერხდა' });
    }
  };

  const loadProducts = async () => {
    setLoading(true);
    try {
      const params = {
        limit: PAGE_SIZE,
        page,
        search: debouncedSearch || undefined,
        category: filters.category || undefined,
        inStock: filters.inStock !== '' ? filters.inStock : undefined,
      };
      const { data } = await api.get('/product-admin-list', { params });
      setProducts(data.products);
      setTotal(data.total);
    } catch (err) {
      toast({ type: 'error', title: 'პროდუქტების ჩატვირთვა ვერ მოხერხდა' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCategories();
  }, []);

  // კატეგორიაში უკვე გამოყენებული მნიშვნელობები — მინიშნებად, რომ ერთი და იგივე სხვადასხვანაირად არ ჩაიწეროს
  const [knownValues, setKnownValues] = useState({});
  useEffect(() => {
    setKnownValues({});
    if (!form.category) return undefined;
    const controller = new AbortController();
    api.get('/product-facets', { params: { category: form.category }, signal: controller.signal }).then(
      ({ data }) => setKnownValues(Object.fromEntries(data.attributes.map((a) => [a.key, a.values.map((v) => v.value)]))),
      () => {}
    );
    return () => controller.abort();
  }, [form.category]);

  useEffect(() => {
    loadProducts();
  }, [debouncedSearch, filters.category, filters.inStock, page]);
  useEffect(() => setPage(1), [debouncedSearch, filters.category, filters.inStock]);

  const handleChange = (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm({ ...form, [e.target.name]: value });
  };

  const addImageFiles = async (fileList) => {
    const added = await upload(fileList);
    if (added.length) setForm((prev) => ({ ...prev, images: [...prev.images, ...added], image: prev.image || added[0] }));
  };

  const resetForm = () => {
    setForm({ ...emptyForm, isActive: can('products.activate') });
    setEditingId(null);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const { price, oldPrice, onSale, inStock, stockQuantity, stockQuantityBefore, image, images, variants, isActive, relatedProducts, compatibleProducts, ...general } = form;
      const payload = {
        ...(access.general ? { ...general, relatedProducts: relatedProducts.map((p) => p._id), compatibleProducts: compatibleProducts.map((p) => p._id) } : {}),
        ...(access.price ? { price: Number(price), oldPrice: onSale ? Number(oldPrice) : null, onSale } : {}),
        ...(access.stock ? { inStock, stockQuantity, stockQuantityBefore } : {}),
        ...(access.images ? { image, images } : {}),
        ...(access.status ? { isActive } : {}),
        ...(access.variants || (hasVariants && (access.price || access.stock || access.images)) ? { variants: fromVariantForm(variants, access) } : {}),
      };
      if (editingId) {
        await api.put(`/product-update/${editingId}`, payload);
        toast({ title: 'პროდუქტი განახლდა', description: form.name });
      } else {
        await api.post('/product-create', payload);
        toast({ title: 'პროდუქტი დაემატა', description: form.name });
      }
      resetForm();
      loadProducts();
      setActiveTab('list');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async (listed) => {
    try {
      const { data: product } = await api.get(`/product-admin-details/${listed._id}`);
      const linked = [...new Set([...(product.relatedProducts || []), ...(product.compatibleProducts || [])].map((p) => p._id || p))];
      const byId = new Map(linked.length ? (await api.get('/product-by-ids', { params: { ids: linked.join(',') } })).data.map((p) => [p._id, p]) : []);
      const pick = (list) => (list || []).map((p) => byId.get(p._id || p)).filter(Boolean).map(({ _id, name, image }) => ({ _id, name, image }));
      setEditingId(product._id);
      setWasActive(product.isActive !== false);
      setError('');
      setForm({
        ...emptyForm,
        ...Object.fromEntries(['name', 'description', 'price', 'onSale', 'image', 'sku', 'condition', 'warranty', 'inStock', 'isActive', 'isFeatured'].map((k) => [k, product[k] ?? emptyForm[k]])),
        oldPrice: product.oldPrice ?? '',
        specifications: (product.specifications || []).map(({ key, value }) => ({ key, value })),
        attributes: product.attributes || [],
        images: product.images?.length ? product.images : [product.image].filter(Boolean),
        category: product.category?._id || product.category,
        brand: product.brand?._id || '',
        stockQuantity: product.stockQuantity ?? '',
        stockQuantityBefore: product.stockQuantity ?? '',
        variants: toVariantForm(product.variants),
        relatedProducts: pick(product.relatedProducts),
        compatibleProducts: pick(product.compatibleProducts),
      });
      setActiveTab('form');
    } catch (err) {
      toast({ type: 'error', title: errorText(err) });
    }
  };

  const handleDelete = async (product) => {
    const done = await confirmAction(() => api.delete(`/product-delete/${product._id}`), {
      title: 'პროდუქტის წაშლა',
      message: `ნამდვილად გსურთ „${product.name}"-ის წაშლა? წაიშლება მისი შეფასებებიც. ეს მოქმედება შეუქცევადია.`,
      confirmText: 'წაშლა',
    });
    if (!done) return;
    toast({ title: 'პროდუქტი წაიშალა', description: product.name });
    loadProducts();
  };

  const set = (name) => (value) => setForm((prev) => ({ ...prev, [name]: value }));
  const hasVariants = form.variants.rows.length > 0;
  // კატეგორიის ფილტრები (მშობლებისაც): თითოეულისთვის ველი მზადაა, ცარიელი არ ინახება
  const filterKeys = inheritedFilters(categories, form.category);
  const attributeRows = [...form.attributes, ...filterKeys.filter((f) => !form.attributes.some((a) => a.key?.trim().toLowerCase() === f.key)).map((f) => ({ key: f.key, value: '' }))];

  const hasFilters = filters.search || filters.category || filters.inStock;

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>პროდუქტები</h1>
          <p>მართეთ კატალოგი, ფასები და მარაგი</p>
        </div>
        {activeTab === 'list' && can('products.create') && (
          <button className="btn btn-primary" onClick={() => { resetForm(); setActiveTab('form'); }}>
            <Icon name="plus" size={18} /> ახალი პროდუქტი
          </button>
        )}
      </div>

      <Tabs
        active={activeTab}
        onChange={(t) => {
          if (t === 'list') resetForm();
          setActiveTab(t);
        }}
        tabs={[
          { id: 'list', label: 'სია', icon: 'grid', count: total },
          ...(editingId || can('products.create') ? [{ id: 'form', label: editingId ? 'რედაქტირება' : 'დამატება', icon: editingId ? 'edit' : 'plus' }] : []),
        ]}
      />

      {activeTab === 'list' ? (
        <div>
          <div className="card filters">
            <div className="filters-grid">
              <Field label="ძებნა">
                <div className="input-group">
                  <span className="input-icon">
                    <Icon name="search" size={16} />
                  </span>
                  <input
                    className="input input-sm"
                    type="text"
                    placeholder="პროდუქტის სახელი..."
                    value={filters.search}
                    onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                  />
                </div>
              </Field>
              <Field label="კატეგორია">
                <select className="select input-sm" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
                  <option value="">ყველა კატეგორია</option>
                  {categories.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.path}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="მარაგი">
                <select className="select input-sm" value={filters.inStock} onChange={(e) => setFilters({ ...filters, inStock: e.target.value })}>
                  <option value="">ყველა სტატუსი</option>
                  <option value="true">მარაგშია</option>
                  <option value="false">არ არის მარაგში</option>
                </select>
              </Field>
              {hasFilters && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFilters(emptyFilters)} style={{ height: 38 }}>
                  <Icon name="x" size={16} /> გასუფთავება
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <Loader />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 60 }}><span className="sr-only">სურათი</span></th>
                    <th>სახელი</th>
                    <th>კატეგორია</th>
                    <th>ფასი</th>
                    <th>სტატუსი</th>
                    <th className="right">მოქმედება</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p, i) => (
                    <tr key={p._id} style={{ animationDelay: `${Math.min(i, 15) * 25}ms` }}>
                      <td>
                        <Img className="thumb-sm" src={p.image || p.images?.[0]} small />
                      </td>
                      <td>
                        <span className="strong">{p.name}</span>
                        <span className="sub">{[p.brand?.name, p.sku].filter(Boolean).join(' · ')}</span>
                      </td>
                      <td>{p.category?.name ? <span className="pill pill-neutral no-dot">{p.category.name}</span> : '—'}</td>
                      <td className="nowrap">
                        <span className="strong">{formatPrice(p.price)}</span>
                        {p.onSale && p.oldPrice && <span className="sub" style={{ textDecoration: 'line-through' }}>{formatPrice(p.oldPrice)}</span>}
                      </td>
                      <td>
                        <span className={`pill ${p.inStock ? 'pill-success' : 'pill-danger'}`}>{p.inStock ? `მარაგშია${p.stockQuantity != null ? `: ${p.stockQuantity}` : ''}` : 'ამოწურულია'}</span>
                        {p.isActive === false && <span className="pill pill-neutral">გამორთული</span>}
                      </td>
                      <td>
                        <div className="row-actions">
                          {canOpen && (
                            <button className="icon-btn" onClick={() => handleEdit(p)} title="რედაქტირება" aria-label="რედაქტირება">
                              <Icon name="edit" size={17} />
                            </button>
                          )}
                          {can('products.delete') && (
                            <button className="icon-btn" style={{ color: 'var(--danger)' }} onClick={() => handleDelete(p)} title="წაშლა" aria-label="წაშლა">
                              <Icon name="trash" size={17} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {products.length === 0 && (
                    <tr>
                      <td colSpan="6" className="empty">
                        პროდუქტები ვერ მოიძებნა
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          <Pagination page={page} totalPages={Math.ceil(total / PAGE_SIZE)} onChange={setPage} />
        </div>
      ) : (
        <form className="form-stack" onSubmit={handleSubmit}>
          <Alert>{error}</Alert>

          <section className="card card-pad">
            <h2 className="card-title">ძირითადი ინფორმაცია</h2>
            <fieldset disabled={!access.general} className="plain form-grid">
              <Field label="სახელი" required>
                <input className="input" name="name" value={form.name} onChange={handleChange} required />
              </Field>
              <Field label="კატეგორია" required>
                <select className="select" name="category" value={form.category} onChange={handleChange} required>
                  <option value="">აირჩიეთ...</option>
                  {categories.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.path}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="ბრენდი">
                <select className="select" name="brand" value={form.brand} onChange={handleChange}>
                  <option value="">—</option>
                  {brands.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="კოდი (SKU)">
                <input className="input" name="sku" value={form.sku} onChange={handleChange} maxLength={80} />
              </Field>
              <Field label="მდგომარეობა">
                <select className="select" name="condition" value={form.condition} onChange={handleChange}>
                  {Object.entries(conditionLabels).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="გარანტია">
                <input className="input" name="warranty" value={form.warranty} onChange={handleChange} placeholder="მაგ. 1 წელი" />
              </Field>
              <Toggle checked={form.isFeatured} onChange={set('isFeatured')}>რჩეული (მთავარ გვერდზე)</Toggle>
            </fieldset>
            <div className="status-toggle"><Toggle checked={form.isActive} onChange={set('isActive')} disabled={!access.status}>ჩანს საიტზე</Toggle></div>
          </section>

          <section className="card card-pad">
            <h2 className="card-title">ვარიანტები</h2>
            <VariantsEditor value={form.variants} onChange={set('variants')} basePrice={form.price} access={access} />
          </section>

          {!hasVariants && (
          <section className="card card-pad">
            <h2 className="card-title">ფასი და მარაგი</h2>
            <div className="form-grid">
              <Field label="მიმდინარე ფასი (₾)" required>
                <input className="input" name="price" type="number" step="0.01" min="0" value={form.price} onChange={handleChange} disabled={!access.price} required />
              </Field>
              <Field label="ძველი ფასი (₾)" required={form.onSale} hint={!form.onSale ? 'ჩართეთ ფასდაკლება ძველი ფასის მისათითებლად' : undefined}>
                <input
                  className="input"
                  name="oldPrice"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.oldPrice}
                  onChange={handleChange}
                  disabled={!form.onSale || !access.price}
                  required={form.onSale}
                />
              </Field>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={form.onSale}
                  disabled={!access.price}
                  onChange={(e) => setForm({ ...form, onSale: e.target.checked, oldPrice: e.target.checked ? form.oldPrice : '' })}
                />
                <span className="track" />
                ფასდაკლებაშია
              </label>
              <label className="switch">
                <input type="checkbox" checked={form.inStock} onChange={(e) => setForm({ ...form, inStock: e.target.checked })} disabled={form.stockQuantity !== '' || !access.stock} />
                <span className="track" />
                მარაგშია
              </label>
              <Field label="რაოდენობა მარაგში" hint="ცარიელი — რაოდენობა არ აღირიცხება, მოქმედებს გადამრთველი">
                <input className="input" name="stockQuantity" type="number" min="0" step="1" value={form.stockQuantity} onChange={handleChange} disabled={!access.stock} />
              </Field>
            </div>
          </section>
          )}

          <section className="card card-pad">
            <h2 className="card-title">სურათები</h2>
            <fieldset disabled={!access.images} className="plain">
            <input type="file" accept="image/*" multiple onChange={(e) => { addImageFiles(e.target.files); e.target.value = ''; }} className="sr-only" id="product-image-upload" />
            <label
              htmlFor="product-image-upload"
              className={`upload-zone ${dragOver ? 'over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (access.images) addImageFiles(e.dataTransfer.files);
              }}
            >
              <Icon name="upload" size={28} />
              <span>ჩააგდეთ სურათები აქ ან დააჭირეთ ასარჩევად</span>
              <small>{uploading ? 'იტვირთება...' : 'შეგიძლიათ აირჩიოთ რამდენიმე ფაილი'}</small>
            </label>

            {form.images?.length > 0 && (
              <div className="img-grid">
                {form.images.map((imgStr, idx) => {
                  const isMain = form.image === imgStr;
                  return (
                    <div key={idx} className={`img-tile ${isMain ? 'main' : ''}`}>
                      <Img src={imgStr} small alt={`სურათი ${idx + 1}`} />
                      {isMain && <span className="main-tag">მთავარი</span>}
                      <div className="tile-actions">
                        {!isMain && (
                          <button type="button" onClick={() => setForm({ ...form, image: imgStr })}>
                            მთავარად
                          </button>
                        )}
                        <button
                          type="button"
                          className="del"
                          aria-label="სურათის წაშლა"
                          onClick={() => {
                            const filteredImages = form.images.filter((_, i) => i !== idx);
                            setForm({ ...form, images: filteredImages, image: isMain ? filteredImages[0] || '' : form.image });
                          }}
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            </fieldset>
          </section>

          <fieldset disabled={!access.general} className="plain form-stack">
          <section className="card card-pad">
            <h2 className="card-title">მახასიათებლები</h2>
            <RowsEditor rows={form.specifications} onChange={set('specifications')} addLabel="მახასიათებლის დამატება" columns={[{ key: 'key', placeholder: 'მახასიათებელი (მაგ. ოპერატიული მეხსიერება)' }, { key: 'value', placeholder: 'მნიშვნელობა (მაგ. 12 GB)' }]} />
          </section>

          <section className="card card-pad">
            <h2 className="card-title">ფილტრები</h2>
            <p className="muted">{filterKeys.length ? `კატეგორიის ფილტრები: ${filterKeys.map((f) => `${f.key} (${f.label})`).join(', ')}` : 'ამ კატეგორიას ფილტრები არ აქვს — დაამატეთ კატეგორიის გვერდიდან.'}</p>
            <RowsEditor
              rows={attributeRows}
              onChange={set('attributes')}
              addLabel="ფილტრის მნიშვნელობა"
              columns={[
                { key: 'key', placeholder: 'გასაღები', list: filterKeys.map((f) => f.key) },
                { key: 'value', placeholder: 'მნიშვნელობა', list: (row) => knownValues[row.key?.trim().toLowerCase()] || [] },
              ]}
            />
          </section>

          <section className="card card-pad form-stack">
            <h2 className="card-title">დაკავშირებული პროდუქტები</h2>
            <ProductPicker label="მსგავსი" hint="ცარიელი — ივსება იმავე კატეგორიიდან" value={form.relatedProducts} onChange={set('relatedProducts')} exclude={editingId} />
            <ProductPicker label="თავსებადი აქსესუარები" value={form.compatibleProducts} onChange={set('compatibleProducts')} exclude={editingId} />
          </section>

          <section className="card card-pad">
            <h2 className="card-title">აღწერა</h2>
            {access.general ? <RichTextEditor key={editingId || 'new'} defaultValue={form.description} onChange={(val) => setForm((prev) => ({ ...prev, description: val }))} /> : <p className="muted">აღწერის შეცვლის უფლება არ გაქვთ.</p>}
          </section>
          </fieldset>

          <div className="form-actions">
            <button className="btn btn-primary btn-lg" type="submit" disabled={saving || uploading}>
              {saving ? <span className="spinner" /> : <Icon name="check" size={18} />}
              {editingId ? 'ცვლილებების შენახვა' : 'პროდუქტის დამატება'}
            </button>
            <button type="button" className="btn btn-lg" onClick={() => { resetForm(); setActiveTab('list'); }}>
              გაუქმება
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export default AdminProducts;
