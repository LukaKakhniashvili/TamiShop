import { useState } from 'react';
import api, { errorText } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/UIContext';
import { tr } from './i18n';

/**
 * სურათების ატვირთვა სერვერზე; upload(files) → მისამართები (ვერ ატვირთული გამოტოვებულია შეტყობინებით).
 * ბიბლიოთეკაში ატვირთვის უფლებით სახელიც ინახება; სხვა შემთხვევაში ჩანაწერის რედაქტირების უფლება საკმარისია (/image-upload).
 */
export const useUpload = () => {
  const toast = useToast();
  const { can } = useAuth();
  const [uploading, setUploading] = useState(false);
  const send = async (file, folder) => {
    const options = { headers: { 'Content-Type': file.type } };
    return (await (can('media.upload') ? api.post('/media-upload', file, { ...options, params: { name: file.name, ...(folder ? { folder } : {}) } }) : api.post('/image-upload', file, options))).data.url;
  };
  const upload = async (files, { folder } = {}) => {
    const images = [...files].filter((f) => f.type.startsWith('image/'));
    if (!images.length) return [];
    setUploading(true);
    const results = await Promise.allSettled(images.map((f) => send(f, folder)));
    setUploading(false);
    const failed = results.map((r, i) => r.status === 'rejected' && `${images[i].name}: ${errorText(r.reason)}`).filter(Boolean);
    if (failed.length) toast({ type: 'error', title: tr('სურათი ვერ აიტვირთა', 'Image upload failed'), description: failed.slice(0, 3).join('; ') });
    return results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  };
  return [uploading, upload];
};
