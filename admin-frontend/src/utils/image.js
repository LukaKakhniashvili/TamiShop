import { API_ORIGIN } from '../api/axios';

export const PLACEHOLDER = '/placeholder.svg';
const isStored = (src) => src?.startsWith('/api/image/');

/** ატვირთული სურათი (/api/image/:id) — API-ს დომენით და საჭირო ზომით; გარე ბმული უცვლელია */
export const imageUrl = (src, { small = false } = {}) => (!src ? PLACEHOLDER : isStored(src) ? `${API_ORIGIN}${src}${small ? '?w=480' : ''}` : src);
/** ფორმატირებული ტექსტი: ბიბლიოთეკის სურათები მონაცემებში ფარდობითი მისამართით ინახება და API-ს დომენიდან იტვირთება */
export const richHtml = (html) => String(html || '').replace(/(<img[^>]*\ssrc=")(\/api\/image\/)/gi, (_, tag, path) => `${tag}${API_ORIGIN}${path}`);
/** რედაქტორიდან მონაცემებში: ისევ ფარდობითი მისამართი */
export const storedHtml = (html) => String(html || '').split(`src="${API_ORIGIN}/api/image/`).join('src="/api/image/');
export const imageSrcSet = (src) => (isStored(src) ? `${imageUrl(src, { small: true })} 480w, ${imageUrl(src)} 1600w` : undefined);
export const productImages = (p) => {
  const images = p?.images?.length ? p.images : p?.image ? [p.image] : [];
  return p?.image && images.includes(p.image) ? [p.image, ...images.filter((s) => s !== p.image)] : images;
};
