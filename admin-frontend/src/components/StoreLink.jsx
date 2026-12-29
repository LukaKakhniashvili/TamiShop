const STORE_URL = (import.meta.env.VITE_STORE_URL || '').replace(/\/$/, '');

/** პროდუქტი მაღაზიის საიტზე, ახალ ჩანართში. VITE_STORE_URL-ის გარეშე — უბრალოდ სახელი */
const StoreLink = ({ slug, className, children }) =>
  STORE_URL && slug ? (
    <a href={`${STORE_URL}/product/${slug}`} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  ) : (
    <span className={className && 'strong'}>{children}</span>
  );
export default StoreLink;
