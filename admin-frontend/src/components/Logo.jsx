import { Link } from 'react-router-dom';

export const LogoMark = ({ size = 34 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="#FF6000" />
    <path d="M8 24.5 16 7.5l8 17" fill="none" stroke="#181818" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M11.4 18.2c2.6 3 6.6 3 9.2 0" fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" />
  </svg>
);
const Logo = () => (
  <Link to="/" className="admin-logo">
    <LogoMark />
    <strong>
      Arigato <span>Admin</span>
    </strong>
  </Link>
);
export default Logo;
