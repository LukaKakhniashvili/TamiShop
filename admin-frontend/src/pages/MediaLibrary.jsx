import { useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import Img from '../components/Img';
import LoadError from '../components/LoadError';
import { Filters, PageHead, Row, Section } from '../components/list';
import { MediaGrid, mediaName } from '../components/MediaPicker';
import Overlay from '../components/Overlay';
import { Alert, EmptyState, Field, Loader, Pagination, Submit } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { useList } from '../hooks/useList';
import { useOpen } from '../hooks/useOpen';
import { useRequest } from '../hooks/useRequest';
import { useSubmit } from '../hooks/useSubmit';
import { longDateTime } from '../utils/date';
import { bilingual, useTr } from '../utils/i18n';
import { useUpload } from '../utils/upload';
import { BilingualField } from './fields';

const USED_IN = bilingual({
  product: ['პროდუქტი', 'Product'], category: ['კატეგორია', 'Category'], brand: ['ბრენდი', 'Brand'], banner: ['ბანერი', 'Banner'], campaign: ['კამპანია', 'Campaign'], page: ['გვერდი', 'Page'], page_revision: ['გვერდის ვერსია', 'Page version'],
  homepage: ['მთავარი გვერდი', 'Homepage'], settings: ['მაღაზიის პარამეტრები', 'Store settings'], order: ['შეკვეთა', 'Order'], return: ['დაბრუნების მოთხოვნა', 'Return request'],
});
const TYPES = { 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/webp': 'WebP', 'image/gif': 'GIF', 'image/avif': 'AVIF' };
const size = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((bytes || 0) / 1024))} KB`);

const MediaModal = ({ id, folders, onClose, onChanged }) => {
  const { tr, lang } = useTr();
  const { can } = useAuth();
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const { data: m, error, setData } = useRequest((signal) => api.get(`/media-details/${id}`, { signal }).then((r) => r.data), id);
  const [form, setForm] = useState(null);
  const values = form || m || {};
  const patch = (changes) => setForm({ ...values, ...changes });
  const { error: saveError, busy, submit } = useSubmit(async () => {
    const { alt, altEn, folder, originalName } = values;
    const { data } = await api.put(`/media-update/${id}`, { alt, altEn, folder, originalName });
    setData({ ...m, ...data });
    setForm(null);
    toast({ title: tr('შენახულია', 'Saved') });
    onChanged();
  });
  const archive = async (archived) => {
    try {
      const { data } = await api.put(`/media-status-update/${id}`, { archived });
      setData({ ...m, ...data });
      toast({ title: archived ? tr('გადავიდა არქივში', 'Archived') : tr('აღდგა', 'Restored') });
      onChanged();
    } catch (err) {
      toast({ type: 'error', title: tr('ვერ შესრულდა', 'Action failed'), description: errorText(err) });
    }
  };
  const remove = async () => {
    try {
      if (!(await confirmAction(() => api.delete(`/media-delete/${id}`), { lang, level: 'confirmation', danger: true, title: tr('სურათის წაშლა', 'Delete the image'), confirmText: tr('სამუდამოდ წაშლა', 'Delete permanently'), message: tr(`„${mediaName(m)}" სამუდამოდ წაიშლება.`, `"${mediaName(m)}" will be deleted permanently.`) }))) return;
      toast({ title: tr('წაიშალა', 'Deleted') });
      onClose();
      onChanged();
    } catch (err) {
      toast({ type: 'error', title: tr('ვერ წაიშალა', 'Could not delete'), description: errorText(err) });
    }
  };
  const editable = can('media.update');
  return (
    <Overlay
      open onClose={onClose} side="center" className="order-modal" title={m ? m.originalName || m._id : tr('სურათი', 'Image')}
      footer={m && (
        <div className="om-actions">
          <div className="form-actions">
            {can('media.archive') && <button type="button" className="btn" onClick={() => archive(m.status !== 'archived')}>{m.status === 'archived' ? tr('არქივიდან აღდგენა', 'Restore from archive') : tr('არქივში გადატანა', 'Archive')}</button>}
            {can('media.delete') && <button type="button" className="btn btn-danger" disabled={m.usage?.length > 0} onClick={remove}>{tr('წაშლა', 'Delete')}</button>}
          </div>
          {editable && <Submit form="media-form" loading={busy} disabled={!form || busy} className="btn-primary">{tr('შენახვა', 'Save')}</Submit>}
        </div>
      )}
    >
      {error ? <Alert>{errorText(error)}</Alert> : !m ? <Loader /> : (
        <>
          <div className="media-detail">
            <Img src={m.url} alt={mediaName(m)} sizes="400px" />
            <dl className="summary-details">
              <Row label="ID"><code>{m._id}</code></Row>
              <Row label={tr('ტიპი', 'Type')}>{TYPES[m.mimeType] || m.mimeType}</Row>
              <Row label={tr('ზომა', 'Size')}>{m.size ? size(m.size) : ''}</Row>
              <Row label={tr('განზომილება', 'Dimensions')}>{m.width && `${m.width} × ${m.height}`}</Row>
              <Row label={tr('ატვირთულია', 'Uploaded')}>{longDateTime(m.createdAt)}</Row>
              <Row label={tr('ატვირთა', 'Uploaded by')}>{m.uploadedBy?.name}</Row>
              <Row label={tr('საცავი', 'Storage')}>{m.provider === 'mongodb' ? tr('მონაცემთა ბაზა', 'Database') : m.provider}</Row>
              <Row label={tr('სტატუსი', 'Status')}>{m.status === 'archived' ? tr('არქივში', 'Archived') : tr('აქტიური', 'Active')}</Row>
            </dl>
          </div>
          <form id="media-form" className="form-stack" onSubmit={submit}>
            <Alert>{saveError}</Alert>
            <fieldset className="plain form-stack" disabled={!editable}>
              <BilingualField label={tr('აღწერა (ALT)', 'Description (ALT)')} name="alt" form={values} onChange={patch} maxLength={300} hint={tr('ეკრანის წამკითხველისა და საძიებო სისტემისთვის', 'For screen readers and search engines')} />
              <div className="form-grid">
                <Field label={tr('ფაილის სახელი', 'File name')}><input className="input" maxLength={200} value={values.originalName || ''} onChange={(e) => patch({ originalName: e.target.value })} /></Field>
                <Field label={tr('საქაღალდე', 'Folder')}><input className="input" maxLength={60} list="media-folders" value={values.folder || ''} onChange={(e) => patch({ folder: e.target.value })} /></Field>
              </div>
              <datalist id="media-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
            </fieldset>
          </form>
          <Section icon="list" title={tr('სად გამოიყენება', 'Where it is used')}>
            {m.usage?.length ? (
              <>
                <ul className="plain-list">{m.usage.map((u) => <li key={`${u.type}:${u.id}`}><span className="pill no-dot pill-info">{USED_IN[u.type] || u.type}</span><span>{u.name}</span></li>)}</ul>
                <p className="field-hint">{tr('გამოყენებული სურათი არ იშლება. არქივში გადატანისას არსებული გვერდები მუშაობს, ახალ არჩევანში კი აღარ ჩანს.', 'An image in use cannot be deleted. Archiving keeps existing pages working and hides the image from new selections.')}</p>
              </>
            ) : <p className="muted">{tr('არსად გამოიყენება', 'Not used anywhere')}</p>}
          </Section>
        </>
      )}
    </Overlay>
  );
};

const MediaLibrary = () => {
  const { tr } = useTr();
  const { can } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useOpen();
  const [uploading, upload] = useUpload();
  const [over, setOver] = useState(false);
  const list = useList('/media-list', { search: '', type: '', folder: '', status: 'active', from: '', to: '', sort: 'newest' }, { limit: 36 });
  const folders = list.data?.folders || [];
  const add = async (files) => {
    const urls = await upload(files, { folder: list.filters.folder });
    if (!urls.length) return;
    toast({ title: tr(`აიტვირთა ${urls.length} სურათი`, `${urls.length} image(s) uploaded`) });
    list.reload();
  };
  const canUpload = can('media.upload');
  return (
    <div
      onDragOver={(e) => { if (canUpload && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setOver(false)}
      onDrop={(e) => { if (!canUpload || !e.dataTransfer.files.length) return; e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
      className={over ? 'media-drop' : ''}
    >
      <PageHead title={tr('მედიის ბიბლიოთეკა', 'Media library')} text={tr('საიტის სურათები ერთ ადგილას. JPG, PNG, WebP, GIF ან AVIF, მაქსიმუმ 12 MB', 'All store images in one place. JPG, PNG, WebP, GIF or AVIF, up to 12 MB')}>
        {canUpload && (
          <label className="btn btn-primary">
            {uploading ? <span className="spinner" /> : <Icon name="upload" size={18} />} {tr('ატვირთვა', 'Upload')}
            <input type="file" accept="image/*" multiple className="sr-only" disabled={uploading} onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
          </label>
        )}
      </PageHead>
      <Filters list={list} fields={[
        { name: 'search', label: tr('ძიება', 'Search'), placeholder: tr('სახელი ან აღწერა', 'Name or description') },
        { name: 'type', label: tr('ფაილის ტიპი', 'File type'), type: 'select', options: TYPES },
        { name: 'folder', label: tr('საქაღალდე', 'Folder'), type: 'select', options: Object.fromEntries(folders.map((f) => [f, f])) },
        { name: 'status', label: tr('სტატუსი', 'Status'), type: 'select', all: false, options: { active: tr('აქტიური', 'Active'), archived: tr('არქივში', 'Archived') } },
        { name: 'sort', label: tr('დალაგება', 'Sort'), type: 'select', all: false, options: { newest: tr('ჯერ ახალი', 'Newest first'), oldest: tr('ჯერ ძველი', 'Oldest first'), name: tr('სახელით', 'By name'), largest: tr('ჯერ დიდი', 'Largest first') } },
        { name: 'from', label: tr('თარიღიდან', 'From'), type: 'date' }, { name: 'to', label: tr('თარიღამდე', 'To'), type: 'date' },
      ]} />
      {list.error ? <LoadError error={list.error} reload={list.reload} /> : !list.data ? <Loader /> : list.data.items.length ? <MediaGrid items={list.data.items} onPick={(m) => setOpen(m._id)} /> : <EmptyState icon="image" title={list.active ? tr('სურათი ვერ მოიძებნა', 'No images found') : tr('ბიბლიოთეკა ცარიელია', 'The library is empty')} text={canUpload && !list.active ? tr('ატვირთეთ სურათი ღილაკით ან ჩააგდეთ ფაილი აქ', 'Use the upload button or drop files here') : undefined} />}
      {list.data && <Pagination page={list.page} totalPages={list.data.pages} onChange={list.setPage} />}
      {open && <MediaModal key={open} id={open} folders={folders} onClose={() => setOpen(null)} onChanged={list.reload} />}
    </div>
  );
};
export default MediaLibrary;
