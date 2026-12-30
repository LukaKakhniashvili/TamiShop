import { Link } from 'react-router-dom';
import { BRAND, INFO_PAGES, pagePath } from '../../constants';
import { useStore } from '../../context/StoreContext';
import { t } from '../../i18n';
import Icon from '../Icon';
import Logo from '../Logo';

const SOCIAL = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn' };

/** საინფორმაციო გვერდების ბმულები — შეუვსებელი გვერდი არ ჩანს (მიწოდება/გადახდა აჩვენებს მოქმედ პირობებს) */
export const useInfoLinks = () => {
  const { settings } = useStore();
  const { phone, email, address } = settings.contact;
  const { pages } = settings;
  return [
    ...pages.filter((p) => p.inFooter).map((p) => ({ to: pagePath(p.slug), label: p.title })),
    ...['delivery', 'payment'].filter((slug) => !settings.availablePages.includes(slug)).map((slug) => ({ to: pagePath(slug), label: INFO_PAGES[slug].title })),
    ...(settings.hasFaq ? [{ to: '/faq', label: t('ხშირად დასმული კითხვები') }] : []),
    ...(phone || email || address ? [{ to: '/contact', label: t('კონტაქტი') }] : []),
  ];
};

const Footer = () => {
  const { settings, roots } = useStore();
  const { contact, social, general, features } = settings;
  const info = useInfoLinks();
  const socials = Object.entries(SOCIAL).filter(([key]) => social[key]);
  const providers = [
    ...(settings.banks || []).map((b) => b.latin),
    ...(settings.banks?.length ? ['Visa', 'Mastercard'] : []),
    ...((settings.paymentMethods || []).some((m) => m.id === 'cod') ? [t('გადახდა მიღებისას')] : []),
  ];
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand">
            <Logo full />
            <p>{general.description || t('ელექტრონიკა, მობილური აქსესუარები და გაჯეტები.')}</p>
            {socials.length > 0 && (
              <ul className="footer-social">
                {socials.map(([key, label]) => (
                  <li key={key}>
                    <a href={social[key]} target="_blank" rel="noopener noreferrer">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h2>{t('მაღაზია')}</h2>
            <ul>
              {roots.slice(0, 6).map((c) => (
                <li key={c._id}>
                  <Link to={`/category/${c.slug}`}>{c.name}</Link>
                </li>
              ))}
              <li><Link to="/offers">{t('შეთავაზებები')}</Link></li>
              <li><Link to="/brands">{t('ბრენდები')}</Link></li>
            </ul>
          </div>
          <div>
            <h2>{t('ინფორმაცია')}</h2>
            <ul>
              {info.map((l) => (
                <li key={l.to}>
                  <Link to={l.to}>{l.label}</Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2>{t('ანგარიში')}</h2>
            <ul>
              <li><Link to="/profile">{t('ჩემი ანგარიში')}</Link></li>
              <li><Link to="/profile?tab=orders">{t('ჩემი შეკვეთები')}</Link></li>
              {features.wishlist && <li><Link to="/wishlist">{t('სურვილები')}</Link></li>}
              {features.comparison && <li><Link to="/compare">{t('შედარება')}</Link></li>}
            </ul>
          </div>
          {(contact.phone || contact.email || contact.address || contact.workingHours) && (
            <address>
              <h2>{t('კონტაქტი')}</h2>
              <ul>
                {contact.phone && <li><a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`}><Icon name="phone" size={15} /> {contact.phone}</a></li>}
                {contact.email && <li><a href={`mailto:${contact.email}`}><Icon name="mail" size={15} /> {contact.email}</a></li>}
                {contact.address && <li><Icon name="pin" size={15} /> {contact.address}</li>}
                {contact.workingHours && <li><Icon name="clock" size={15} /> {contact.workingHours}</li>}
              </ul>
            </address>
          )}
        </div>
        <div className="footer-bottom">
          <span>
            © {new Date().getFullYear()} {general.name || BRAND.name}. {t('ყველა უფლება დაცულია.')}
          </span>
          {providers.length > 0 && (
            <ul className="footer-pay" aria-label={t('გადახდის საშუალებები')}>
              {providers.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </footer>
  );
};
export default Footer;
