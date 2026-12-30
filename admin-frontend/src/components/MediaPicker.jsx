import { useState } from 'react';
import { errorText } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useList } from '../hooks/useList';
import { localized, useTr } from '../utils/i18n';
import { useUpload } from '../utils/upload';
import Icon from './Icon';
import Img from './Img';
import Overlay from './Overlay';
import { Alert, Loader, Pagination } from './ui';

export const mediaName = (m) => localized(m, 'alt') || m.originalName || m._id;

/** სურათების ბადე: ბიბლიოთეკის გვერდსა და არჩევის ფანჯარას ერთი აქვს. selected — მისამართების Set */
export const MediaGrid = ({ items, selected, onPick, badge }) => (
  <ul className="media-grid">
    {items.map((m) => (
      <li key={m._id}>
        <button type="button" className="media-tile" aria-pressed={selected ? selected.has(m.url) : undefined} onClick={() => onPick(m)} title={mediaName(m)}>
          <Img src={m.url} small alt="" />
          <span>{mediaName(m)}</span>
          {badge?.(m)}
        </button>
      </li>
    ))}
  </ul>
);

/** არსებული სურათის არჩევა ან ახლის ატვირთვა. onSelect(მისამართები, ჩანაწერები) */
const MediaPicker = ({ multiple = false, onSelect, onClose }) => {
  const { tr } = useTr();
  const { can } = useAuth();
  const list = useList('/media-list', { search: '', folder: '' }, { limit: 24 });
  const [chosen, setChosen] = useState([]);
  const [uploading, upload] = useUpload();
  const pick = (m) => {
    if (!multiple) return onSelect([m.url], [m]);
    setChosen((prev) => (prev.some((c) => c.url === m.url) ? prev.filter((c) => c.url !== m.url) : [...prev, m]));
  };
  const add = async (e) => {
    const urls = await upload(e.target.files);
    if (urls.length) onSelect(urls, urls.map((url) => ({ url })));
  };
  return (
    <Overlay
      open onClose={onClose} side="center" className="media-picker" title={tr('სურათის არჩევა', 'Choose an image')}
      footer={multiple && (
        <div className="form-actions">
          <button type="button" className="btn btn-primary" disabled={!chosen.length} onClick={() => onSelect(chosen.map((c) => c.url), chosen)}>{tr(`დამატება (${chosen.length})`, `Add (${chosen.length})`)}</button>
        </div>
      )}
    >
      <div className="media-toolbar">
        <input className="input input-sm" type="search" data-autofocus value={list.filters.search} onChange={(e) => list.set('search', e.target.value)} placeholder={tr('სახელი ან აღწერა', 'Name or description')} aria-label={tr('ძიება', 'Search')} />
        {list.data?.folders.length > 0 && (
          <select className="select input-sm" aria-label={tr('საქაღალდე', 'Folder')} value={list.filters.folder} onChange={(e) => list.set('folder', e.target.value)}>
            <option value="">{tr('ყველა საქაღალდე', 'All folders')}</option>
            {list.data.folders.map((f) => <option key={f}>{f}</option>)}
          </select>
        )}
        {can('media.upload') && (
          <label className="btn btn-sm">
            {uploading ? <span className="spinner" /> : <Icon name="upload" size={16} />} {tr('ახლის ატვირთვა', 'Upload new')}
            <input type="file" accept="image/*" multiple={multiple} className="sr-only" disabled={uploading} onChange={add} />
          </label>
        )}
      </div>
      {list.error ? <Alert>{errorText(list.error)}</Alert> : !list.data ? <Loader /> : list.data.items.length ? <MediaGrid items={list.data.items} selected={new Set(chosen.map((c) => c.url))} onPick={pick} /> : <p className="empty">{tr('სურათი ვერ მოიძებნა', 'No images found')}</p>}
      {list.data && <Pagination page={list.page} totalPages={list.data.pages} onChange={list.setPage} />}
    </Overlay>
  );
};
export default MediaPicker;

/** ღილაკი „ბიბლიოთეკიდან" — მხოლოდ მედიის ნახვის უფლებით */
export const MediaButton = ({ multiple, onSelect, disabled }) => {
  const { tr } = useTr();
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  if (!can('media.view')) return null;
  return (
    <>
      <button type="button" className="btn btn-sm" disabled={disabled} onClick={() => setOpen(true)}><Icon name="image" size={16} /> {tr('ბიბლიოთეკიდან', 'From library')}</button>
      {open && <MediaPicker multiple={multiple} onClose={() => setOpen(false)} onSelect={(urls, items) => { setOpen(false); onSelect(urls, items); }} />}
    </>
  );
};
