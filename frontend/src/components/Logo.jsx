import { Link } from 'react-router-dom';
import { BRAND } from '../constants';
import { useStore } from '../context/StoreContext';
import { imageUrl } from '../utils/image';

export const LogoMark = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="logo-mark">
    <rect width="32" height="32" rx="8" fill="#FF6000" />
    <path d="M8 24.5 16 7.5l8 17" fill="none" stroke="#181818" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M11.4 18.2c2.6 3 6.6 3 9.2 0" fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" />
  </svg>
);

/** @param full  სლოგანითაც (footer, ავტორიზაცია) */
const Logo = ({ full = false }) => {
  const { name = '', logo } = useStore().settings.general;
  return (
  <Link to="/" className="logo">
    {logo ? <img className="logo-img" src={imageUrl(logo)} alt="" /> : <LogoMark />}
    <span className="logo-text">
      <strong>{name || BRAND.name}</strong>
      <small lang="ja">
        {BRAND.signature}
        {full && <span lang="en"> · {BRAND.tagline}</span>}
      </small>
    </span>
  </Link>
  );
};
export default Logo;
