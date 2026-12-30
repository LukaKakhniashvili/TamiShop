import { useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import { DataTable, PageHead, Pill } from '../components/list';
import Overlay from '../components/Overlay';
import { Alert, Field, Loader, Submit } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirm, useConfirmAction, useToast } from '../context/UIContext';
import { useOpen } from '../hooks/useOpen';
import { useRequest } from '../hooks/useRequest';
import { useSubmit } from '../hooks/useSubmit';
import { useUnsaved } from '../hooks/useUnsaved';
import { longDateTime, shortDateTime } from '../utils/date';
import { bilingual, localized, useTr } from '../utils/i18n';
import { richHtml } from '../utils/image';
import { isMissing } from '../utils/translation';
import { BilingualField, BilingualRichText, Toggle } from './fields';

const STATUS = bilingual({ draft: ['მონახაზი', 'Draft'], published: ['გამოქვეყნებული', 'Published'], archived: ['არქივში', 'Archived'] });
const PILLS = { draft: 'pill-warning', published: 'pill-success', archived: 'pill-neutral' };
const CONTENT = ['title', 'titleEn', 'content', 'contentEn', 'metaTitle', 'metaTitleEn', 'metaDescription', 'metaDescriptionEn'];
const OPTIONS = ['slug', 'order', 'inFooter', 'inHeader', 'checkoutAcknowledgement'];
const emptyPage = { slug: '', order: 0, inFooter: true, inHeader: false, checkoutAcknowledgement: false, draft: {} };
const formOf = (page) => ({ ...Object.fromEntries(OPTIONS.map((k) => [k, page[k]])), ...Object.fromEntries(CONTENT.map((k) => [k, page.draft?.[k] || ''])) });

/** ორივე ენა ერთად ჩანს ისე, როგორც მყიდველი ნახავს */
const Preview = ({ content, title, onClose, children }) => {
  const { tr, lang } = useTr();
  const [language, setLanguage] = useState(lang);
  const value = (field) => (language === 'en' && content[`${field}En`]) || content[field];
  return (
    <Overlay open onClose={onClose} side="center" className="order-modal" title={title} footer={children}>
      <div className="language-tabs" role="group" aria-label={tr('ენა', 'Language')}>
        {[['ka', 'ქართული'], ['en', 'English']].map(([code, label]) => <button key={code} type="button" className={`btn btn-sm ${language === code ? 'btn-primary' : ''}`} aria-pressed={language === code} onClick={() => setLanguage(code)}>{label}</button>)}
        {language === 'en' && isMissing(content.content, content.contentEn) && <span className="field-hint">{tr('თარგმანი არ არის - მყიდველი ქართულს ნახავს', 'No translation - customers will see Georgian')}</span>}
      </div>
      <article lang={language}><h1 className="preview-title">{value('title')}</h1><div className="rich-text" dangerouslySetInnerHTML={{ __html: richHtml(value('content')) }} /></article>
    </Overlay>
  );
};

const Editor = ({ page, onBack, onSaved, onReload }) => {
  const { tr, lang } = useTr();
  const { can } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const confirmAction = useConfirmAction();
  const [form, setForm] = useState(() => formOf(page));
  const [saved, setSaved] = useState(form);
  const [preview, setPreview] = useState(null);
  const patch = (changes) => setForm((f) => ({ ...f, ...changes }));
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  useUnsaved(dirty);
  const isNew = !page._id;
  const editable = can(isNew ? 'pages.create' : 'pages.update');
  const { error, busy, submit } = useSubmit(async () => {
    const { data } = await (isNew ? api.post('/page-create', form) : api.put(`/page-update/${page._id}`, { ...form, updatedAt: page.updatedAt }));
    toast({ title: tr('მონახაზი შენახულია', 'Draft saved'), description: page.status === 'published' ? tr('საიტი გამოქვეყნებამდე არ იცვლება', 'The store does not change until you publish') : undefined });
    setSaved(form);
    onSaved(data);
  });
  const back = async () => {
    if (dirty && !(await confirm({ lang, title: tr('შეუნახავი ცვლილებები', 'Unsaved changes'), message: tr('ცვლილებები დაიკარგება.', 'Your changes will be lost.'), confirmText: tr('დატოვება', 'Leave'), cancelText: tr('დარჩენა', 'Stay') }))) return;
    onBack();
  };
  const act = async (path, title, message, body = {}) => {
    try {
      const response = await confirmAction(() => api.post(`/${path}/${page._id}`, body), { lang, level: 'confirmation', title, message, confirmText: title, danger: path !== 'page-publish' });
      if (!response) return;
      toast({ title: tr('შესრულდა', 'Done') });
      onReload();
    } catch (err) {
      toast({ type: 'error', title: tr('ვერ შესრულდა', 'Action failed'), description: errorText(err) });
    }
  };
  const showRevision = async (version) => {
    try {
      const { data } = await api.get(`/page-revision-details/${page._id}`, { params: { version } });
      setPreview({ content: data.content, title: `${tr('ვერსია', 'Version')} ${version}`, version });
    } catch (err) {
      toast({ type: 'error', title: tr('ვერსია ვერ ჩაიტვირთა', 'Could not load the version'), description: errorText(err) });
    }
  };
  const published = page.status === 'published';
  return (
    <div>
      <PageHead title={isNew ? tr('ახალი გვერდი', 'New page') : localized(form, 'title') || page.slug} text={isNew ? tr('გვერდი მონახაზად შეინახება', 'The page is saved as a draft') : `/${page.slug} · ${STATUS[page.status]}${page.version ? ` · ${tr('ვერსია', 'version')} ${page.version}` : ''}`}>
        <button type="button" className="btn btn-sm" onClick={back}><Icon name="arrowLeft" size={16} /> {tr('ყველა გვერდი', 'All pages')}</button>
        <button type="button" className="btn btn-sm" onClick={() => setPreview({ content: form, title: tr('მონახაზის ნახვა', 'Draft preview') })}><Icon name="eye" size={16} /> {tr('წინასწარი ნახვა', 'Preview')}</button>
      </PageHead>
      {published && page.hasChanges && <Alert type="info">{tr('მონახაზი საიტზე გამოქვეყნებულისგან განსხვავდება.', 'The draft differs from the version on the store.')}</Alert>}
      <form className="form-stack" onSubmit={submit}>
        <Alert>{error}</Alert>
        <fieldset disabled={!editable} className="plain form-stack">
          <section className="card card-pad form-stack">
            <BilingualField label={tr('სათაური', 'Title')} name="title" form={form} onChange={patch} required maxLength={150} />
            {editable ? <BilingualRichText value={form.content} valueEn={form.contentEn} onChange={(content) => patch({ content })} onChangeEn={(contentEn) => patch({ contentEn })} /> : <div className="rich-text" dangerouslySetInnerHTML={{ __html: richHtml(localized(form, 'content')) }} />}
          </section>
          <section className="card card-pad form-stack">
            <h2 className="card-title">{tr('გამოჩენა საიტზე', 'Visibility')}</h2>
            <div className="form-grid">
              <Field label={tr('მისამართი', 'Address')} required hint={page.version || page.reserved ? tr('გამოქვეყნებული ან სტანდარტული გვერდის მისამართი აღარ იცვლება', 'The address of a published or standard page cannot be changed') : tr('ლათინური ასოები, ციფრები და დეფისი', 'Latin letters, digits and hyphens')}><input className="input" value={form.slug} disabled={Boolean(page.version || page.reserved)} pattern="[a-z0-9]+(-[a-z0-9]+)*" required onChange={(e) => patch({ slug: e.target.value.toLowerCase() })} placeholder="size-guide" /></Field>
              <Field label={tr('რიგითობა', 'Display order')}><input className="input" type="number" value={form.order} onChange={(e) => patch({ order: e.target.value })} /></Field>
            </div>
            <Toggle checked={form.inFooter} onChange={(inFooter) => patch({ inFooter })}>{tr('ბმული საიტის ქვედა ნაწილში', 'Link in the footer')}</Toggle>
            <Toggle checked={form.inHeader} onChange={(inHeader) => patch({ inHeader })}>{tr('ბმული საიტის ზედა მენიუში', 'Link in the header')}</Toggle>
            <Toggle checked={form.checkoutAcknowledgement} disabled={!can('pages.publish')} onChange={(checkoutAcknowledgement) => patch({ checkoutAcknowledgement })}>{tr('შეკვეთისას მყიდველი ამ გვერდს ეთანხმება (შეკვეთაში ვერსია ჩაიწერება)', 'Customers accept this page at checkout (the version is stored with the order)')}</Toggle>
          </section>
          <details className="card card-pad">
            <summary className="card-title">{tr('საძიებო სისტემებისთვის', 'Search engines')}</summary>
            <div className="form-stack">
              <BilingualField label={tr('SEO სათაური', 'SEO title')} name="metaTitle" form={form} onChange={patch} maxLength={150} hint={tr('ცარიელი - გვერდის სათაური', 'Empty - the page title is used')} />
              <BilingualField label={tr('SEO აღწერა', 'SEO description')} name="metaDescription" form={form} onChange={patch} maxLength={300} multiline />
            </div>
          </details>
        </fieldset>
        <div className="form-actions page-actions">
          {editable && <Submit loading={busy} className="btn-primary" disabled={busy || !dirty}>{tr('მონახაზის შენახვა', 'Save draft')}</Submit>}
          {!isNew && can('pages.publish') && (!published || page.hasChanges || dirty) && <button type="button" className="btn" disabled={dirty} title={dirty ? tr('ჯერ შეინახეთ მონახაზი', 'Save the draft first') : undefined} onClick={() => act('page-publish', tr('გამოქვეყნება', 'Publish'), tr('მონახაზი საიტზე ახალ ვერსიად გამოჩნდება. არსებული შეკვეთების თანხმობა ძველ ვერსიაზე რჩება.', 'The draft goes live as a new version. Existing orders keep the version they accepted.'), { updatedAt: page.updatedAt })}>{tr('გამოქვეყნება', 'Publish')}</button>}
          {published && can('pages.publish') && <button type="button" className="btn" onClick={() => act('page-unpublish', tr('საიტიდან მოხსნა', 'Unpublish'), tr('გვერდი საიტზე აღარ გამოჩნდება. ვერსიები შენარჩუნდება.', 'The page disappears from the store. Its versions are kept.'))}>{tr('საიტიდან მოხსნა', 'Unpublish')}</button>}
          {!isNew && page.status !== 'archived' && can('pages.archive') && <button type="button" className="btn btn-ghost" onClick={() => act('page-archive', tr('არქივში გადატანა', 'Archive'), tr('გვერდი საიტიდან მოიხსნება და არქივში გადავა. ტექსტი და ვერსიები არ იშლება.', 'The page is removed from the store and archived. The text and versions are kept.'))}>{tr('არქივში გადატანა', 'Archive')}</button>}
        </div>
      </form>
      {page.revisions?.length > 0 && (
        <section className="card card-pad version-list">
          <h2 className="card-title">{tr('ვერსიები', 'Versions')}</h2>
          <ul className="plain-list">
            {page.revisions.map((r) => <li key={r.version}><strong>{tr('ვერსია', 'Version')} {r.version}</strong><span className="muted">{longDateTime(r.at)} · {r.publishedBy?.name}</span><button type="button" className="link" onClick={() => showRevision(r.version)}>{tr('ნახვა', 'View')}</button></li>)}
          </ul>
        </section>
      )}
      {preview && (
        <Preview content={preview.content} title={preview.title} onClose={() => setPreview(null)}>
          {preview.version && can('pages.update') && <div className="form-actions"><button type="button" className="btn btn-primary" onClick={() => { setPreview(null); act('page-revision-restore', tr('მონახაზში აღდგენა', 'Restore as draft'), tr('მონახაზი ამ ვერსიით შეიცვლება. საიტი გამოქვეყნებამდე იგივე დარჩება.', 'The draft is replaced with this version. The store stays the same until you publish.'), { version: preview.version }); }}>{tr('მონახაზში აღდგენა', 'Restore as draft')}</button></div>}
        </Preview>
      )}
    </div>
  );
};

const Pages = () => {
  const { tr } = useTr();
  const { can } = useAuth();
  const [open, setOpen] = useOpen();
  const [status, setStatus] = useState('');
  const pages = useRequest((signal) => api.get('/page-admin-list', { signal }).then((r) => r.data));
  const page = useRequest((signal) => api.get(`/page-admin-details/${open}`, { signal }).then((r) => r.data), open && open !== 'new' ? open : null);
  if (open === 'new') return <Editor key="new" page={emptyPage} onBack={() => setOpen(null)} onSaved={(created) => { pages.reload(); setOpen(created._id); }} />;
  if (open) {
    if (page.error) return <LoadError error={page.error} reload={page.reload} />;
    if (page.data?._id !== open) return <Loader />;
    const refresh = () => { page.reload(); pages.reload(); };
    return <Editor key={`${open}:${page.data.updatedAt}`} page={page.data} onBack={() => setOpen(null)} onSaved={refresh} onReload={refresh} />;
  }
  const items = (pages.data || []).filter((p) => !status || p.status === status);
  return (
    <div>
      <PageHead title={tr('გვერდები', 'Pages')} text={tr('საინფორმაციო გვერდები და წესები. საიტზე მხოლოდ გამოქვეყნებული ვერსია ჩანს', 'Information pages and policies. Only the published version is visible on the store')}>
        {can('pages.create') && <button type="button" className="btn btn-primary" onClick={() => setOpen('new')}><Icon name="plus" size={18} /> {tr('დამატება', 'Add')}</button>}
      </PageHead>
      <div className="media-toolbar">
        <select className="select input-sm" value={status} onChange={(e) => setStatus(e.target.value)} aria-label={tr('სტატუსი', 'Status')}>
          <option value="">{tr('ყველა სტატუსი', 'All statuses')}</option>
          {Object.entries(STATUS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>
      <DataTable
        list={{ ...pages, data: pages.data && { items, pages: 1 }, active: Boolean(status), page: 1 }} onOpen={(p) => setOpen(p._id)} empty={tr('გვერდი ჯერ არ არის', 'No pages yet')}
        columns={[
          { label: tr('სათაური', 'Title'), render: (p) => localized(p.draft, 'title'), sub: (p) => `/${p.slug}` },
          { label: tr('სტატუსი', 'Status'), render: (p) => <><Pill value={p.status} labels={STATUS} pills={PILLS} />{p.status === 'published' && p.hasChanges && <span className="pill pill-info">{tr('გამოუქვეყნებელი ცვლილება', 'Unpublished changes')}</span>}</> },
          { label: tr('სად ჩანს', 'Shown in'), render: (p) => [p.inFooter && tr('ქვედა ნაწილი', 'Footer'), p.inHeader && tr('ზედა მენიუ', 'Header'), p.checkoutAcknowledgement && tr('შეკვეთის გაფორმება', 'Checkout')].filter(Boolean).join(', ') || '-' },
          { label: tr('ვერსია', 'Version'), render: (p) => p.version || '-' },
          { label: tr('ბოლო ცვლილება', 'Last change'), render: (p) => shortDateTime(p.updatedAt), sub: (p) => p.updatedBy?.name || p.createdBy?.name },
        ]}
      />
    </div>
  );
};
export default Pages;
