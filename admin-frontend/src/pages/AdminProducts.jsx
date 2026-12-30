import { useEffect, useState } from 'react';
import api, { errorText } from '../api/axios';
import { attributesProblem } from '../utils/attributes';
import Img from '../components/Img';
import Icon from '../components/Icon';
import { useAuth } from '../context/AuthContext';
import { useConfirm, useConfirmAction, useToast } from '../context/UIContext';
import { Alert, Field, Loader, Pagination, Tabs, formatPrice } from '../components/ui';
import { conditionLabels } from '../constants';
import { MediaButton } from '../components/MediaPicker';
import { BilingualField, BilingualRichText, ProductPicker, RowsEditor, Toggle, TranslationFilter, TranslationPill, useUpload } from './fields';
import ProductAttributes, { useCategoryAttributes } from './ProductAttributes';
import ProductExport from './ProductExport';
import SkuField, { CopySku, sameSku } from './SkuField';
import VariantsEditor, { fromVariantForm, toVariantForm } from './VariantsEditor';
import { tr } from '../utils/i18n';

const emptyForm = {
  name: '', nameEn: '', shortDescription: '', shortDescriptionEn: '', description: '', descriptionEn: '', features: [], price: '', oldPrice: '', onSale: false, specifications: [], attributes: [], image: '', images: [], category: '',
  brand: '', sku: '', condition: 'new', warranty: '', warrantyEn: '', stockQuantity: '', inStock: true, isActive: true, isFeatured: false,
  variants: { keys: [], keysEn: [], rows: [] }, relatedProducts: [], compatibleProducts: [],
};
const PAGE_SIZE = 30;
const emptyFilters = { search: '', category: '', inStock: '', translation: '' };
const PLAIN = ['name', 'nameEn', 'shortDescription', 'shortDescriptionEn', 'description', 'descriptionEn', 'price', 'onSale', 'image', 'sku', 'condition', 'warranty', 'warrantyEn', 'inStock', 'isActive', 'isFeatured'];
/** ხელმისაწვდომი = ფაქტობრივი - დაჯავშნილი */
const available = (p) => Math.max(0, p.stockQuantity - (p.reservedQuantity || 0));
/** შეცვლილი არსებული კოდები: [[ძველი, ახალი]] */
const changedSkus = (saved, form) => {
  const pairs = [[saved.sku, form.sku], ...form.variants.rows.map((r) => [saved.variants[r._id], r.sku])];
  return pairs.filter(([old, now]) => old && !sameSku(old, now));
};

const AdminProducts = () => {
  const { can, hasAnyPermission } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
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
  const [saved, setSaved] = useState(null); // რედაქტირების დაწყებისას: კოდები და არის თუ არა შეკვეთები ან მარაგის ისტორია
  const [sort, setSort] = useState('');
  const [selected, setSelected] = useState([]);
  const [exporting, setExporting] = useState(false);
  const [wasActive, setWasActive] = useState(false);
  // ველების თითო ჯგუფს თავისი უფლება აქვს: აკრძალული გათიშულია და არ იგზავნება (backend/services/productAccess.js)
  const access = {
    general: can(editingId ? 'products.update' : 'products.create'),
    attributes: can('products.attributes.manage'),
    price: can(editingId ? 'products.price.update' : 'products.create'), // ახალ პროდუქტს ფასი აუცილებლად სჭირდება
    stock: can('products.stock.update'),
    images: can('products.images.manage'),
    sku: can('products.sku.manage'),
    variants: can('products.variants.manage'),
    status: can(editingId && wasActive ? 'products.deactivate' : 'products.activate'),
  };
  const canOpen = hasAnyPermission(['products.update', 'products.attributes.manage', 'products.price.update', 'products.stock.update', 'products.images.manage', 'products.variants.manage', 'products.sku.manage', 'products.activate', 'products.deactivate']);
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
      toast({ type: 'error', title: tr('კატეგორიების ჩატვირთვა ვერ მოხერხდა', 'Could not load the categories') });
    }
  };

  const query = { search: debouncedSearch || undefined, category: filters.category || undefined, inStock: filters.inStock || undefined, translation: filters.translation || undefined };
  const loadProducts = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/product-admin-list', { params: { ...query, limit: PAGE_SIZE, page, sort: sort || undefined } });
      setProducts(data.products);
      setTotal(data.total);
    } catch (err) {
      toast({ type: 'error', title: tr('პროდუქტების ჩატვირთვა ვერ მოხერხდა', 'Could not load the products') });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCategories();
  }, []);

  const categoryAttributes = useCategoryAttributes(activeTab === 'form' && (access.attributes || can('categories.attributes.view')) ? form.category : '');

  useEffect(() => {
    loadProducts();
  }, [debouncedSearch, filters.category, filters.inStock, filters.translation, sort, page]);
  useEffect(() => setPage(1), [debouncedSearch, filters.category, filters.inStock, filters.translation, sort]);

  const handleChange = (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm({ ...form, [e.target.name]: value });
  };

  const addImages = (added) => added.length && setForm((prev) => ({ ...prev, images: [...new Set([...prev.images, ...added])], image: prev.image || added[0] }));
  const addImageFiles = async (fileList) => addImages(await upload(fileList));

  const patch = (changes) => setForm((prev) => ({ ...prev, ...changes }));
  const resetForm = () => {
    setForm({ ...emptyForm, isActive: can('products.activate') });
    setEditingId(null);
    setSaved(null);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const changes = saved?.used ? changedSkus(saved, form) : [];
    if (changes.length) {
      const sure = await confirm({
        title: tr('SKU-ს შეცვლა', 'Change SKU'),
        message: tr(`პროდუქტს უკვე აქვს შეკვეთები ან მარაგის ისტორია. ${changes.map(([old, now]) => `${old} → ${now || '-'}`).join(', ')}. ძველ შეკვეთებსა და ისტორიაში ძველი კოდი დარჩება, ახალ ჩანაწერებში კი ახალი იქნება.`, `This product already has orders or stock history. ${changes.map(([old, now]) => `${old} → ${now || '-'}`).join(', ')}. Earlier orders and history keep the old code; new records use the new one.`),
        confirmText: tr('SKU-ს შეცვლა', 'Change SKU'),
      });
      if (!sure) return;
    }
    const problem = access.attributes && attributesProblem(categoryAttributes.attributes, form, saved?.attributes);
    if (problem) return setError(problem);
    setSaving(true);
    try {
      const { price, oldPrice, onSale, inStock, stockQuantity, stockQuantityBefore, image, images, variants, isActive, relatedProducts, compatibleProducts, sku, attributes, ...general } = form;
      const payload = {
        ...(access.general ? { ...general, relatedProducts: relatedProducts.map((p) => p._id), compatibleProducts: compatibleProducts.map((p) => p._id) } : {}),
        ...(access.attributes ? { attributes } : {}),
        ...(access.sku ? { sku } : {}),
        ...(access.price ? { price: Number(price), oldPrice: onSale ? Number(oldPrice) : null, onSale } : {}),
        ...(access.stock ? { inStock, stockQuantity, stockQuantityBefore } : {}),
        ...(access.images ? { image, images } : {}),
        ...(access.status ? { isActive } : {}),
        ...(access.variants || (hasVariants && (access.sku || access.price || access.stock || access.images)) ? { variants: fromVariantForm(variants, access) } : {}),
      };
      if (editingId) {
        await api.put(`/product-update/${editingId}`, payload);
        toast({ title: tr('პროდუქტი განახლდა', 'Product updated'), description: form.name });
      } else {
        await api.post('/product-create', payload);
        toast({ title: tr('პროდუქტი დაემატა', 'Product added'), description: form.name });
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
      setSaved({ sku: product.sku || '', variants: Object.fromEntries((product.variants || []).map((v) => [v._id, v.sku || ''])), used: product.skuInUse, attributes: product.attributes || [] });
      setWasActive(product.isActive !== false);
      setError('');
      setForm({
        ...emptyForm,
        ...Object.fromEntries(PLAIN.map((k) => [k, product[k] ?? emptyForm[k]])),
        oldPrice: product.oldPrice ?? '',
        specifications: (product.specifications || []).map(({ key, value, keyEn, valueEn }) => ({ key, value, keyEn, valueEn })),
        features: product.features || [],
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
      title: tr('პროდუქტის წაშლა', 'Delete product'),
      message: tr(`ნამდვილად გსურთ „${product.name}"-ის წაშლა? წაიშლება მისი შეფასებებიც. ეს მოქმედება შეუქცევადია.`, `Delete "${product.name}"? Its reviews will be deleted too. This cannot be undone.`),
      confirmText: tr('წაშლა', 'Delete'),
    });
    if (!done) return;
    toast({ title: tr('პროდუქტი წაიშალა', 'Product deleted'), description: product.name });
    loadProducts();
  };

  const set = (name) => (value) => setForm((prev) => ({ ...prev, [name]: value }));
  const hasVariants = form.variants.rows.length > 0;

  const hasFilters = Object.values(filters).some(Boolean);
  const canExport = can('products.export');
  const pageIds = products.map((p) => p._id);
  const allSelected = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
  const toggleSelected = (ids, on) => setSelected((prev) => (on ? [...new Set([...prev, ...ids])] : prev.filter((id) => !ids.includes(id))));
  const skus = [form.sku, ...form.variants.rows.map((r) => r.sku)];

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>{tr('პროდუქტები', 'Products')}</h1>
          <p>{tr('მართეთ კატალოგი, ფასები და მარაგი', 'Manage the catalogue, prices and stock')}</p>
        </div>
        {activeTab === 'list' && (
          <div className="head-actions">
            {canExport && (
              <button type="button" className="btn" onClick={() => setExporting(true)}>
                <Icon name="download" size={18} />{tr(' ექსპორტი', ' Export')}{selected.length > 0 && ` (${selected.length})`}
              </button>
            )}
            {can('products.create') && (
              <button className="btn btn-primary" onClick={() => { resetForm(); setActiveTab('form'); }}>
                <Icon name="plus" size={18} />{tr(' ახალი პროდუქტი', ' New product')}
              </button>
            )}
          </div>
        )}
      </div>

      <Tabs
        active={activeTab}
        onChange={(t) => {
          if (t === 'list') resetForm();
          setActiveTab(t);
        }}
        tabs={[
          { id: 'list', label: tr('სია', 'List'), icon: 'grid', count: total },
          ...(editingId || can('products.create') ? [{ id: 'form', label: editingId ? tr('რედაქტირება', 'Edit') : tr('დამატება', 'Add'), icon: editingId ? 'edit' : 'plus' }] : []),
        ]}
      />

      {activeTab === 'list' ? (
        <div>
          <div className="card filters">
            <div className="filters-grid">
              <Field label={tr('ძებნა', 'Search')}>
                <div className="input-group">
                  <span className="input-icon">
                    <Icon name="search" size={16} />
                  </span>
                  <input
                    className="input input-sm"
                    type="text"
                    placeholder={tr('სახელი (KA/EN) ან SKU...', 'Name (KA/EN) or SKU...')}
                    value={filters.search}
                    onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                  />
                </div>
              </Field>
              <Field label={tr('კატეგორია', 'Category')}>
                <select className="select input-sm" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
                  <option value="">{tr('ყველა კატეგორია', 'All categories')}</option>
                  {categories.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.path}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={tr('მარაგი', 'Stock')}>
                <select className="select input-sm" value={filters.inStock} onChange={(e) => setFilters({ ...filters, inStock: e.target.value })}>
                  <option value="">{tr('ყველა სტატუსი', 'All statuses')}</option>
                  <option value="true">{tr('მარაგშია', 'In stock')}</option>
                  <option value="false">{tr('არ არის მარაგში', 'Out of stock')}</option>
                </select>
              </Field>
              <TranslationFilter value={filters.translation} onChange={(translation) => setFilters({ ...filters, translation })} />
              {hasFilters && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFilters(emptyFilters)} style={{ height: 38 }}>
                  <Icon name="x" size={16} />{tr(' გასუფთავება', ' Clear')}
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
                    {canExport && <th style={{ width: 40 }}><input type="checkbox" className="row-check" aria-label={tr('გვერდის ყველა პროდუქტის მონიშვნა', 'Select all products on this page')} checked={allSelected} onChange={(e) => toggleSelected(pageIds, e.target.checked)} /></th>}
                    <th style={{ width: 60 }}><span className="sr-only">{tr('სურათი', 'Image')}</span></th>
                    <th>{tr('სახელი', 'Name')}</th>
                    <th aria-sort={{ sku_asc: 'ascending', sku_desc: 'descending' }[sort]}>
                      <button type="button" className="sort-button" onClick={() => setSort(sort === 'sku_asc' ? 'sku_desc' : sort ? '' : 'sku_asc')}>
                        SKU {{ sku_asc: '↑', sku_desc: '↓' }[sort] || <Icon name="sort" size={14} />}
                      </button>
                    </th>
                    <th>{tr('კატეგორია', 'Category')}</th>
                    <th>{tr('ფასი', 'Price')}</th>
                    <th>{tr('სტატუსი', 'Status')}</th>
                    <th className="right">{tr('მოქმედება', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p, i) => (
                    <tr key={p._id} style={{ animationDelay: `${Math.min(i, 15) * 25}ms` }}>
                      {canExport && <td><input type="checkbox" className="row-check" aria-label={tr(`${p.name} - მონიშვნა`, `Select ${p.name}`)} checked={selected.includes(p._id)} onChange={(e) => toggleSelected([p._id], e.target.checked)} /></td>}
                      <td>
                        <Img className="thumb-sm" src={p.image || p.images?.[0]} small />
                      </td>
                      <td>
                        <span className="strong">{p.name}</span>
                        <span className="sub">{[p.brand?.name, p.nameEn].filter(Boolean).join(' · ')}</span>
                        <TranslationPill item={p} />
                      </td>
                      <td className="nowrap">
                        <CopySku sku={p.sku} />
                        {p.variants?.length > 0 && <span className="sub">{p.variants.length}{tr(' ვარიანტი', ' Variant')}</span>}
                      </td>
                      <td>{p.category?.name ? <span className="pill pill-neutral no-dot">{p.category.name}</span> : '-'}</td>
                      <td className="nowrap">
                        <span className="strong">{formatPrice(p.price)}</span>
                        {p.onSale && p.oldPrice && <span className="sub" style={{ textDecoration: 'line-through' }}>{formatPrice(p.oldPrice)}</span>}
                      </td>
                      <td>
                        <span className={`pill ${p.inStock ? 'pill-success' : 'pill-danger'}`}>{p.inStock ? tr(`მარაგშია${p.stockQuantity != null ? `: ${available(p)}` : ''}`, `In stock${p.stockQuantity != null ? `: ${available(p)}` : ''}`) : tr('ამოწურულია', 'Sold out')}</span>
                        {p.isActive === false && <span className="pill pill-neutral">{tr('გამორთული', 'Inactive')}</span>}
                      </td>
                      <td>
                        <div className="row-actions">
                          {canOpen && (
                            <button className="icon-btn" onClick={() => handleEdit(p)} title={tr('რედაქტირება', 'Edit')} aria-label={tr('რედაქტირება', 'Edit')}>
                              <Icon name="edit" size={17} />
                            </button>
                          )}
                          {can('products.delete') && (
                            <button className="icon-btn" style={{ color: 'var(--danger)' }} onClick={() => handleDelete(p)} title={tr('წაშლა', 'Delete')} aria-label={tr('წაშლა', 'Delete')}>
                              <Icon name="trash" size={17} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {products.length === 0 && (
                    <tr>
                      <td colSpan="8" className="empty">
                        {tr('პროდუქტები ვერ მოიძებნა', 'No products found')}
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
            <h2 className="card-title">{tr('ძირითადი ინფორმაცია', 'Basic information')}</h2>
            <fieldset disabled={!access.general} className="plain form-stack">
            <BilingualField label={tr('სახელი', 'Name')} name="name" form={form} onChange={patch} required maxLength={300} />
            <BilingualField label={tr('მოკლე აღწერა', 'Short description')} name="shortDescription" form={form} onChange={patch} multiline maxLength={500} />
            <BilingualField label={tr('გარანტია', 'Warranty')} name="warranty" form={form} onChange={patch} maxLength={300} placeholder={tr('მაგ. 1 წელი', 'e.g. 1 year')} />
            <div className="form-grid">
              <Field label={tr('კატეგორია', 'Category')} required>
                <select className="select" name="category" value={form.category} onChange={handleChange} required>
                  <option value="">{tr('აირჩიეთ...', 'Select...')}</option>
                  {categories.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.path}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={tr('ბრენდი', 'Brand')}>
                <select className="select" name="brand" value={form.brand} onChange={handleChange}>
                  <option value="">-</option>
                  {brands.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={tr('მდგომარეობა', 'Condition')}>
                <select className="select" name="condition" value={form.condition} onChange={handleChange}>
                  {Object.entries(conditionLabels).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </Field>
              <Toggle checked={form.isFeatured} onChange={set('isFeatured')}>{tr('რჩეული (მთავარ გვერდზე)', 'Featured (on the homepage)')}</Toggle>
            </div>
            </fieldset>
            <div className="sku-main">
              <SkuField label="SKU" value={form.sku} original={saved?.sku} onChange={set('sku')} disabled={!access.sku} others={skus.slice(1)} productId={editingId} />
            </div>
            <div className="status-toggle"><Toggle checked={form.isActive} onChange={set('isActive')} disabled={!access.status}>{tr('ჩანს საიტზე', 'Visible in the store')}</Toggle></div>
          </section>

          <section className="card card-pad">
            <h2 className="card-title">{tr('ვარიანტები', 'Variants')}</h2>
            <VariantsEditor value={form.variants} onChange={set('variants')} basePrice={form.price} access={access} parentSku={form.sku} saved={saved} productId={editingId} />
          </section>

          {!hasVariants && (
          <section className="card card-pad">
            <h2 className="card-title">{tr('ფასი და მარაგი', 'Price and stock')}</h2>
            <div className="form-grid">
              <Field label={tr('მიმდინარე ფასი (₾)', 'Current price (₾)')} required>
                <input className="input" name="price" type="number" step="0.01" min="0" value={form.price} onChange={handleChange} disabled={!access.price} required />
              </Field>
              <Field label={tr('ძველი ფასი (₾)', 'Old price (₾)')} required={form.onSale} hint={!form.onSale ? tr('ჩართეთ ფასდაკლება ძველი ფასის მისათითებლად', 'Turn on the sale to enter an old price') : undefined}>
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
                {tr('ფასდაკლებაშია', 'On sale')}
              </label>
              <label className="switch">
                <input type="checkbox" checked={form.inStock} onChange={(e) => setForm({ ...form, inStock: e.target.checked })} disabled={form.stockQuantity !== '' || !access.stock} />
                <span className="track" />
                {tr('მარაგშია', 'In stock')}
              </label>
              <Field label={tr('რაოდენობა მარაგში', 'Quantity in stock')} hint={tr('ცარიელი - რაოდენობა არ აღირიცხება, მოქმედებს გადამრთველი', 'Empty - the quantity is not tracked and the switch decides')}>
                <input className="input" name="stockQuantity" type="number" min="0" step="1" value={form.stockQuantity} onChange={handleChange} disabled={!access.stock} />
              </Field>
            </div>
          </section>
          )}

          <section className="card card-pad">
            <h2 className="card-title">{tr('სურათები', 'Images')}</h2>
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
              <span>{tr('ჩააგდეთ სურათები აქ ან დააჭირეთ ასარჩევად', 'Drop images here or click to choose')}</span>
              <small>{uploading ? tr('იტვირთება...', 'Loading...') : tr('შეგიძლიათ აირჩიოთ რამდენიმე ფაილი', 'You can choose several files')}</small>
            </label>
            {access.images && <div className="image-field media-choice"><MediaButton multiple onSelect={addImages} /></div>}

            {form.images?.length > 0 && (
              <div className="img-grid">
                {form.images.map((imgStr, idx) => {
                  const isMain = form.image === imgStr;
                  return (
                    <div key={idx} className={`img-tile ${isMain ? 'main' : ''}`}>
                      <Img src={imgStr} small alt={tr(`სურათი ${idx + 1}`, `Image ${idx + 1}`)} />
                      {isMain && <span className="main-tag">{tr('მთავარი', 'Main')}</span>}
                      <div className="tile-actions">
                        {!isMain && (
                          <button type="button" onClick={() => setForm({ ...form, image: imgStr })}>
                            {tr('მთავარად', 'Make main')}
                          </button>
                        )}
                        <button
                          type="button"
                          className="del"
                          aria-label={tr('სურათის წაშლა', 'Delete image')}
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

          <section className="card card-pad">
            <h2 className="card-title">{tr('კატეგორიის მახასიათებლები', 'Category attributes')}</h2>
            <ProductAttributes state={categoryAttributes} category={form.category} rows={form.attributes} stored={saved?.attributes} variants={form.variants} disabled={!access.attributes} onChange={set('attributes')} />
          </section>

          <fieldset disabled={!access.general} className="plain form-stack">
          <section className="card card-pad">
            <h2 className="card-title">{tr('დამატებითი მახასიათებლები', 'Additional attributes')}</h2>
            <p className="field-hint">{tr('თავისუფალი ტექსტი პროდუქტის გვერდისთვის. ფასი, SKU და მარაგი აქ არ იწერება.', 'Free text for the product page. Price, SKU and stock are not entered here.')}</p>
            <RowsEditor rows={form.specifications} onChange={set('specifications')} addLabel={tr('მახასიათებლის დამატება', 'Add attribute')} cols={2} columns={[{ key: 'key', placeholder: tr('მახასიათებელი (მაგ. ოპერატიული მეხსიერება)', 'Attribute (e.g. RAM)') }, { key: 'value', placeholder: tr('მნიშვნელობა (მაგ. 12 GB)', 'Value (e.g. 12 GB)') }, { key: 'keyEn', placeholder: tr('EN: მახასიათებელი', 'EN: attribute') }, { key: 'valueEn', placeholder: tr('EN: მნიშვნელობა', 'EN: value') }]} />
          </section>

          <section className="card card-pad">
            <h2 className="card-title">{tr('მთავარი უპირატესობები', 'Key benefits')}</h2>
            <RowsEditor rows={form.features} onChange={set('features')} addLabel={tr('პუნქტის დამატება', 'Add item')} columns={[{ key: 'text', placeholder: tr('ტექსტი (KA)', 'Text (KA)') }, { key: 'textEn', placeholder: tr('ტექსტი (EN)', 'Text (EN)') }]} />
          </section>

          <section className="card card-pad form-stack">
            <h2 className="card-title">{tr('დაკავშირებული პროდუქტები', 'Related products')}</h2>
            <ProductPicker label={tr('მსგავსი', 'Similar')} hint={tr('ცარიელი - ივსება იმავე კატეგორიიდან', 'Empty - filled from the same category')} value={form.relatedProducts} onChange={set('relatedProducts')} exclude={editingId} />
            <ProductPicker label={tr('თავსებადი აქსესუარები', 'Compatible accessories')} value={form.compatibleProducts} onChange={set('compatibleProducts')} exclude={editingId} />
          </section>

          <section className="card card-pad">
            <h2 className="card-title">{tr('აღწერა', 'Description')}</h2>
            {access.general ? <BilingualRichText key={editingId || 'new'} value={form.description} valueEn={form.descriptionEn} onChange={set('description')} onChangeEn={set('descriptionEn')} /> : <p className="muted">{tr('აღწერის შეცვლის უფლება არ გაქვთ.', 'You do not have permission to change the description.')}</p>}
          </section>
          </fieldset>

          <div className="form-actions">
            <button className="btn btn-primary btn-lg" type="submit" disabled={saving || uploading}>
              {saving ? <span className="spinner" /> : <Icon name="check" size={18} />}
              {editingId ? tr('ცვლილებების შენახვა', 'Save changes') : tr('პროდუქტის დამატება', 'Add product')}
            </button>
            <button type="button" className="btn btn-lg" onClick={() => { resetForm(); setActiveTab('list'); }}>
              {tr('გაუქმება', 'Cancel')}
            </button>
          </div>
        </form>
      )}
      {exporting && <ProductExport filters={query} hasFilters={Boolean(hasFilters)} selected={selected} onClose={() => setExporting(false)} />}
    </div>
  );
};

export default AdminProducts;
