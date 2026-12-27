import { API_ORIGIN } from '../api/axios';

export const PLACEHOLDER = '/placeholder.svg';
const isStored = (src) => src?.startsWith('/api/image/');

/** ატვირთული სურათი (/api/image/:id) — API-ს დომენით და საჭირო ზომით; გარე ბმული უცვლელია */
export const imageUrl = (src, { small = false } = {}) => (!src ? PLACEHOLDER : isStored(src) ? `${API_ORIGIN}${src}${small ? '?w=480' : ''}` : src);
export const imageSrcSet = (src) => (isStored(src) ? `${imageUrl(src, { small: true })} 480w, ${imageUrl(src)} 1600w` : undefined);
export const productImages = (p) => {
  const images = p?.images?.length ? p.images : p?.image ? [p.image] : [];
  return p?.image && images.includes(p.image) ? [p.image, ...images.filter((s) => s !== p.image)] : images;
};
