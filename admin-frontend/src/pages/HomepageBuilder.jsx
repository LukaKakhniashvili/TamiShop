import { useEffect, useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import Img from '../components/Img';
import LoadError from '../components/LoadError';
import { PageHead } from '../components/list';
import Overlay from '../components/Overlay';
import { Alert, Field, Loader, formatPrice } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirm, useConfirmAction, useToast } from '../context/UIContext';
import { useRequest } from '../hooks/useRequest';
import { useUnsaved } from '../hooks/useUnsaved';
import { categoryOptions, moveItem } from '../utils/categoryNavigation';
import { longDateTime, shortDate } from '../utils/date';
import { bilingual, localized, useTr } from '../utils/i18n';
import { richHtml } from '../utils/image';
import { BilingualField, BilingualRichText, DateTimeInput, ImageField, ProductPicker, Toggle } from './fields';

const FROM_DATA = bilingual({
  hero: ['ბანერები იმართება გვერდიდან „ბანერები".', 'Banners are managed on the "Banners" page.'],
  categories: ['რომელი კატეგორია ჩანს, კატეგორიის პარამეტრებში ირჩევა.', 'Which categories appear is set in each category.'],
  benefits: ['ტექსტები მოქმედი მიწოდების, გადახდისა და დაბრუნების პარამეტრებიდან იქმნება.', 'The texts come from the current delivery, payment and return settings.'],
  recommended: ['პროდუქტები მომხმარებლის ნანახისა და პოპულარობის მიხედვით ირჩევა.', 'Products are chosen from what the visitor viewed and from popularity.'],
  recent: ['ჩანს მხოლოდ მაშინ, თუ მომხმარებელმა პროდუქტები უკვე ნახა.', 'Shown only when the visitor has already viewed products.'],
  campaigns: ['ჩანს მხოლოდ მიმდინარე კამპანია.', 'Only a running campaign is shown.'],
  brands: ['ჩანს „პოპულარულად" მონიშნული ბრენდები.', 'Shows brands marked as popular.'],
});
const name = (type) => localized({ name: type?.ka, nameEn: type?.en }, 'name');

const SectionForm = ({ section: s, type, sources, categories, brands, products, onChange }) => {
  const { tr } = useTr();
  const source = s.source || {};
  return (
    <div className="form-stack section-form">
      {FROM_DATA[s.type] && <p className="muted">{FROM_DATA[s.type]}</p>}
      {!['hero', 'benefits', 'campaigns'].includes(s.type) && <BilingualField label={tr('სათაური', 'Title')} name="title" form={s} onChange={onChange} maxLength={120} />}
      {type.image && (
        <>
          <BilingualField label={tr('ტექსტი სურათზე', 'Text on the image')} name="text" form={s} onChange={onChange} maxLength={300} />
          <div className="form-grid">
            <ImageField label={`${tr('სურათი - კომპიუტერი', 'Image - desktop')} *`} value={s.image} onChange={(image) => onChange({ image })} />
            <ImageField label={tr('სურათი - ტელეფონი', 'Image - mobile')} hint={tr('ცარიელი - გამოიყენება კომპიუტერის სურათი', 'Empty - the desktop image is used')} value={s.imageMobile} onChange={(imageMobile) => onChange({ imageMobile })} />
          </div>
          <BilingualField label={tr('სურათის აღწერა (ALT)', 'Image description (ALT)')} name="imageAlt" form={s} onChange={onChange} maxLength={300} />
        </>
      )}
      {type.content && <BilingualRichText value={s.content} valueEn={s.contentEn} onChange={(content) => onChange({ content })} onChangeEn={(contentEn) => onChange({ contentEn })} />}
      {type.campaignType && (
        <Field label={tr('კამპანიის ტიპი', 'Campaign type')}>
          <select className="select" value={s.campaignType || ''} onChange={(e) => onChange({ campaignType: e.target.value })}>
            <option value="">{tr('ყველა', 'All')}</option>
            <option value="flash">{tr('ელვისებური', 'Flash')}</option>
            <option value="seasonal">{tr('სეზონური', 'Seasonal')}</option>
          </select>
        </Field>
      )}
      {type.source && (
        <div className="form-grid">
          <Field label={tr('პროდუქტების წყარო', 'Product source')}>
            <select className="select" value={source.kind || ''} onChange={(e) => onChange({ source: { kind: e.target.value } })}>
              {Object.entries(sources).map(([key, label]) => <option key={key} value={key}>{name(label)}</option>)}
            </select>
          </Field>
          {source.kind === 'category' && (
            <Field label={tr('კატეგორია', 'Category')} required>
              <select className="select" value={source.category || ''} onChange={(e) => onChange({ source: { ...source, category: e.target.value } })}>
                <option value="">{tr('აირჩიეთ', 'Choose')}</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </Field>
          )}
          {source.kind === 'brand' && (
            <Field label={tr('ბრენდი', 'Brand')} required>
              <select className="select" value={source.brand || ''} onChange={(e) => onChange({ source: { ...source, brand: e.target.value } })}>
                <option value="">{tr('აირჩიეთ', 'Choose')}</option>
                {brands.map((b) => <option key={b._id} value={b._id}>{localized(b, 'name')}</option>)}
              </select>
            </Field>
          )}
        </div>
      )}
      {source.kind === 'manual' && <ProductPicker label={tr('პროდუქტები', 'Products')} hint={tr('მაქსიმუმ 20. ფასი და მარაგი პროდუქტიდან მოდის', 'Up to 20. Price and stock come from the product')} value={(source.products || []).map((p) => (typeof p === 'string' ? products.get(p) || { _id: p, name: tr('დამალული ან წაშლილი პროდუქტი', 'Hidden or deleted product') } : p))} onChange={(products) => onChange({ source: { ...source, products } })} />}
      <div className="form-grid">
        {type.limit && <Field label={tr('პროდუქტების ან ბრენდების რაოდენობა', 'Number of items')}><input className="input" type="number" min="1" max="20" value={s.limit} onChange={(e) => onChange({ limit: e.target.value === '' ? '' : Number(e.target.value) })} /></Field>}
        {(type.source || type.image || type.content || s.type === 'brands') && <Field label={tr('ბმული', 'Link')} hint={tr('/offers ან https://...', '/offers or https://...')}><input className="input" value={s.link || ''} onChange={(e) => onChange({ link: e.target.value })} /></Field>}
        <Field label={tr('ჩანს თარიღიდან', 'Visible from')} hint={tr('თბილისის დრო. ცარიელი - მაშინვე', 'Tbilisi time. Empty - immediately')}><DateTimeInput value={s.startsAt} onChange={(startsAt) => onChange({ startsAt })} /></Field>
        <Field label={tr('ჩანს თარიღამდე', 'Visible until')} hint={tr('ცარიელი - უვადოდ', 'Empty - no end')}><DateTimeInput value={s.endsAt} onChange={(endsAt) => onChange({ endsAt })} /></Field>
      </div>
    </div>
  );
};

const Preview = ({ types, onClose }) => {
  const { tr } = useTr();
  const { data, error } = useRequest((signal) => api.get('/homepage-preview', { signal }).then((r) => r.data));
  const visible = (data || []).filter((s) => s.isActive && (!s.startsAt || new Date(s.startsAt) <= new Date()) && (!s.endsAt || new Date(s.endsAt) > new Date()));
  return (
    <Overlay open onClose={onClose} side="center" className="order-modal" title={tr('მონახაზის წინასწარი ნახვა', 'Draft preview')}>
      <p className="muted">{tr('შენახული მონახაზი ახლანდელი მონაცემებით. საიტი არ იცვლება.', 'The saved draft with current data. The store does not change.')}</p>
      {error ? <Alert>{errorText(error)}</Alert> : !data ? <Loader /> : visible.map((s) => (
        <section key={s.key} className="home-preview">
          <h3>{localized(s, 'title') || name(types[s.type])}</h3>
          {s.type === 'hero' && <div className="preview-rail">{s.banners.map((b) => <figure key={b._id}><Img src={b.imageDesktop} small alt="" /><figcaption>{localized(b, 'title')}</figcaption></figure>)}{!s.banners.length && <p className="muted">{tr('აქტიური ბანერი არ არის', 'No active banners')}</p>}</div>}
          {s.type === 'products' && <div className="preview-rail">{s.products.map((p) => <figure key={p._id}><Img src={p.image} small alt="" /><figcaption>{localized(p, 'name')}<strong>{formatPrice(p.price)}</strong></figcaption></figure>)}{!s.products.length && <p className="muted">{tr('პროდუქტი ვერ მოიძებნა - სექცია საიტზე არ გამოჩნდება', 'No products - this section stays hidden on the store')}</p>}</div>}
          {s.type === 'image' && <Img src={s.image} alt={localized(s, 'imageAlt')} className="preview-image" />}
          {s.type === 'info' && <div className="rich-text" dangerouslySetInnerHTML={{ __html: richHtml(localized(s, 'content')) }} />}
          {!['hero', 'products', 'image', 'info'].includes(s.type) && <p className="muted">{FROM_DATA[s.type]}</p>}
        </section>
      ))}
    </Overlay>
  );
};

const HomepageBuilder = () => {
  const { tr, lang } = useTr();
  const { can } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const confirmAction = useConfirmAction();
  const { data, error, reload, setData } = useRequest((signal) => api.get('/homepage-admin', { signal }).then((r) => r.data));
  const { data: lists } = useRequest((signal) => Promise.all([api.get('/category-admin-list', { signal }).then((r) => r.data, () => []), api.get('/brand-admin-list', { params: { limit: 200 }, signal }).then((r) => r.data.items, () => [])]));
  // ხელით არჩეული პროდუქტების სახელები: მონახაზში მხოლოდ ID ინახება
  const manual = data?.sections.some((s) => s.source?.kind === 'manual');
  const { data: named } = useRequest((signal) => api.get('/homepage-preview', { signal }).then((r) => new Map(r.data.flatMap((s) => s.products || []).map((p) => [p._id, p])), () => new Map()), manual ? `products:${data.revision}` : null, { keep: true });
  const [sections, setSections] = useState(null);
  const [opened, setOpened] = useState(null);
  const [dragged, setDragged] = useState(null);
  const [adding, setAdding] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    if (data) setSections(data.sections);
  }, [data]);
  const dirty = Boolean(data && sections && JSON.stringify(sections) !== JSON.stringify(data.sections));
  useUnsaved(dirty);
  if (error) return <LoadError error={error} reload={reload} />;
  if (!sections) return <Loader />;
  const editable = can('homepage.update');
  // ტიპებისა და წყაროების სია მხოლოდ პირველ პასუხშია
  const { types, sources } = data;
  const accept = (next) => setData({ ...next, types, sources });
  const update = (key, patch) => setSections((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const move = (from, to) => setSections((prev) => (to < 0 || to >= prev.length ? prev : moveItem(prev, from, to)));
  const add = () => {
    const key = `${adding}-${Math.random().toString(36).slice(2, 8)}`;
    setSections((prev) => [...prev, { key, type: adding, title: '', titleEn: '', text: '', textEn: '', content: '', contentEn: '', image: '', imageMobile: '', imageAlt: '', imageAltEn: '', link: '', limit: 10, campaignType: '', isActive: true, startsAt: null, endsAt: null, ...(types[adding].source ? { source: { kind: 'featured' } } : {}) }]);
    setOpened(key);
    setAdding('');
  };
  const remove = async (s) => {
    if (!(await confirm({ lang, title: tr('სექციის წაშლა', 'Remove the section'), message: tr(`„${localized(s, 'title') || name(types[s.type])}" მონახაზიდან წაიშლება. საიტი გამოქვეყნებამდე არ შეიცვლება.`, `"${localized(s, 'title') || name(types[s.type])}" will be removed from the draft. The store does not change until you publish.`), confirmText: tr('წაშლა', 'Remove'), danger: true }))) return;
    setSections((prev) => prev.filter((x) => x.key !== s.key));
  };
  const run = async (request, options, title) => {
    setBusy(true);
    setProblem('');
    try {
      const response = await confirmAction(request, { lang, ...options });
      if (response) {
        accept(response.data);
        toast({ title });
      }
    } catch (err) {
      setProblem(errorText(err));
      if (err.response?.data?.key) setOpened(err.response.data.key);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setBusy(false);
  };
  const save = () => run(() => api.put('/homepage-update', { sections, revision: data.revision }), { level: 'none' }, tr('მონახაზი შენახულია', 'Draft saved'));
  const publish = () => run(() => api.post('/homepage-publish', { revision: data.revision }), { level: 'confirmation', title: tr('გამოქვეყნება', 'Publish'), confirmText: tr('გამოქვეყნება', 'Publish'), message: tr('მონახაზი მაღაზიის მთავარ გვერდზე მაშინვე გამოჩნდება.', 'The draft appears on the store homepage immediately.') }, tr('მთავარი გვერდი გამოქვეყნდა', 'Homepage published'));
  const restore = (version) => run(() => api.post('/homepage-restore', { version, revision: data.revision }), { level: 'confirmation', danger: true, title: tr('მონახაზში აღდგენა', 'Restore as draft'), confirmText: tr('აღდგენა', 'Restore'), message: tr('ამჟამინდელი მონახაზი ჩანაცვლდება. საიტი გამოქვეყნებამდე არ შეიცვლება.', 'The current draft is replaced. The store does not change until you publish.') }, tr('აღდგა მონახაზში', 'Restored as draft'));
  const categories = lists ? categoryOptions(lists[0], (c) => localized(c, 'name')).map(([id, label]) => ({ id, label })) : [];
  const available = Object.entries(types).filter(([key, t]) => !t.single || !sections.some((s) => s.type === key));
  return (
    <div>
      <PageHead title={tr('მთავარი გვერდი', 'Homepage')} text={data.version ? tr(`გამოქვეყნებულია ვერსია ${data.version}: ${longDateTime(data.publishedAt)}, ${data.publishedBy}`, `Published version ${data.version}: ${longDateTime(data.publishedAt)}, ${data.publishedBy}`) : tr('ჯერ მოქმედებს საწყისი წყობა', 'The default layout is in effect')}>
        <button type="button" className="btn btn-sm" onClick={() => setPreview(true)} disabled={dirty} title={dirty ? tr('ჯერ შეინახეთ მონახაზი', 'Save the draft first') : undefined}><Icon name="eye" size={16} /> {tr('წინასწარი ნახვა', 'Preview')}</button>
      </PageHead>
      <Alert>{problem}</Alert>
      {!dirty && data.hasChanges && data.version > 0 && <Alert type="info">{tr('მონახაზი საიტზე გამოქვეყნებულისგან განსხვავდება.', 'The draft differs from the version on the store.')}</Alert>}
      <ol className="builder">
        {sections.map((s, i) => {
          const type = types[s.type];
          const label = localized(s, 'title') || name(type);
          const open = opened === s.key;
          return (
            <li
              key={s.key} className={`card builder-row ${dragged === i ? 'dragging' : ''} ${s.isActive ? '' : 'off'}`}
              onDragOver={(e) => {
                if (dragged === null) return;
                e.preventDefault();
                if (dragged !== i) { move(dragged, i); setDragged(i); }
              }}
              onDrop={(e) => e.preventDefault()}
            >
              <div className="builder-head">
                {editable && <span className="drag-handle" draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.key); setDragged(i); }} onDragEnd={() => setDragged(null)} aria-hidden="true"><Icon name="drag" size={18} /></span>}
                <button type="button" className="builder-title" aria-expanded={open} onClick={() => setOpened(open ? null : s.key)}>
                  <strong>{label}</strong>
                  <small>{name(type)}{s.source?.kind && ` · ${name(sources[s.source.kind])}`}{(s.startsAt || s.endsAt) && ` · ${s.startsAt ? shortDate(s.startsAt) : '...'} - ${s.endsAt ? shortDate(s.endsAt) : '...'}`}</small>
                </button>
                {editable && (
                  <>
                    <Toggle checked={s.isActive} onChange={(isActive) => update(s.key, { isActive })}><span className="sr-only">{`${label}: ${tr('ჩართული', 'enabled')}`}</span></Toggle>
                    <button type="button" className="icon-btn move-up" disabled={!i} aria-label={`${label}: ${tr('ზემოთ', 'move up')}`} onClick={() => move(i, i - 1)}><Icon name="chevronDown" size={17} /></button>
                    <button type="button" className="icon-btn" disabled={i === sections.length - 1} aria-label={`${label}: ${tr('ქვემოთ', 'move down')}`} onClick={() => move(i, i + 1)}><Icon name="chevronDown" size={17} /></button>
                    <button type="button" className="icon-btn danger" aria-label={`${label}: ${tr('წაშლა', 'remove')}`} onClick={() => remove(s)}><Icon name="trash" size={17} /></button>
                  </>
                )}
              </div>
              {open && <fieldset className="plain" disabled={!editable}><SectionForm section={s} type={type} sources={sources} categories={categories} brands={lists?.[1] || []} products={named || new Map()} onChange={(patch) => update(s.key, patch)} /></fieldset>}
            </li>
          );
        })}
      </ol>
      {editable && (
        <div className="media-toolbar">
          <select className="select input-sm" value={adding} onChange={(e) => setAdding(e.target.value)} aria-label={tr('სექციის ტიპი', 'Section type')}>
            <option value="">{tr('სექციის ტიპი', 'Section type')}</option>
            {available.map(([key, t]) => <option key={key} value={key}>{name(t)}</option>)}
          </select>
          <button type="button" className="btn btn-sm" disabled={!adding} onClick={add}><Icon name="plus" size={16} /> {tr('სექციის დამატება', 'Add section')}</button>
        </div>
      )}
      <div className={`role-save ${dirty ? 'dirty' : ''}`}>
        <span>{dirty ? tr('შეუნახავი ცვლილებები', 'Unsaved changes') : ''}</span>
        {editable && <button type="button" className="btn" disabled={!dirty || busy} onClick={() => setSections(data.sections)}>{tr('გაუქმება', 'Discard')}</button>}
        {editable && <button type="button" className="btn btn-primary" disabled={!dirty || busy} onClick={save}>{tr('მონახაზის შენახვა', 'Save draft')}</button>}
        {can('homepage.publish') && <button type="button" className="btn btn-primary" disabled={dirty || busy || !data.hasChanges} onClick={publish}>{tr('გამოქვეყნება', 'Publish')}</button>}
      </div>
      {editable && (
        <section className="card card-pad version-list">
          <h2 className="card-title">{tr('აღდგენა', 'Restore')}</h2>
          <ul className="plain-list">
            <li><strong>{tr('საწყისი წყობა', 'Default layout')}</strong><button type="button" className="link" onClick={() => restore('default')}>{tr('მონახაზში აღდგენა', 'Restore as draft')}</button></li>
            {data.version > 0 && data.hasChanges && <li><strong>{tr('გამოქვეყნებული ვერსია', 'Published version')} {data.version}</strong><button type="button" className="link" onClick={() => restore(data.version)}>{tr('მონახაზში აღდგენა', 'Restore as draft')}</button></li>}
            {[...(data.history || [])].reverse().map((h) => <li key={h.version}><strong>{tr('ვერსია', 'Version')} {h.version}</strong><span className="muted">{longDateTime(h.at)} · {h.name}</span><button type="button" className="link" onClick={() => restore(h.version)}>{tr('მონახაზში აღდგენა', 'Restore as draft')}</button></li>)}
          </ul>
        </section>
      )}
      {preview && <Preview types={types} onClose={() => setPreview(false)} />}
    </div>
  );
};
export default HomepageBuilder;
