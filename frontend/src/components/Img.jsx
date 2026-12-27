import { PLACEHOLDER, imageSrcSet, imageUrl } from '../utils/image';

/** პროდუქტის სურათი: ზომაზე მორგებული ვერსია, lazy-loading, placeholder შეცდომისას */
const Img = ({ src, alt = '', small = false, sizes, eager = false, className }) => (
  <img
    className={className}
    src={imageUrl(src, { small })}
    srcSet={small ? undefined : imageSrcSet(src)}
    sizes={small ? undefined : sizes}
    alt={alt}
    loading={eager ? 'eager' : 'lazy'}
    decoding="async"
    onError={(e) => {
      if (e.currentTarget.src.endsWith(PLACEHOLDER)) return;
      e.currentTarget.removeAttribute('srcset');
      e.currentTarget.src = PLACEHOLDER;
    }}
  />
);
export default Img;
