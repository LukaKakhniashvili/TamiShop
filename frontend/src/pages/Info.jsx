import { Link } from 'react-router-dom';
import api from '../api/axios';
import Breadcrumbs from '../components/Breadcrumbs';
import Icon from '../components/Icon';
import { useInfoLinks } from '../components/layout/Footer';
import { EmptyState, Loader, formatPrice } from '../components/ui';
import { INFO_PAGES, pagePath } from '../constants';
import { useStore } from '../context/StoreContext';
import { useRequest } from '../hooks/useRequest';
import useSeo from '../hooks/useSeo';
import { t } from '../i18n';
import { richHtml } from '../utils/image';
import LoadError from './LoadError';

const InfoLayout = ({ title, path, jsonLd, seo, children }) => {
  const links = useInfoLinks();
  useSeo({ title, path, jsonLd, ...seo });
  return (
    <div className="container page">
      <Breadcrumbs items={[{ name: title }]} />
      <div className="info-layout">
        <nav aria-label={t('ინფორმაცია')}>
          {links.map((l) => (
            <Link key={l.to} to={l.to} aria-current={l.to === path ? 'page' : undefined}>
              {l.label}
            </Link>
          ))}
        </nav>
        <article className="card card-pad">
          <h1 className="page-title">{title}</h1>
          {children}
        </article>
      </div>
    </div>
  );
};
const usePage = (page) => useRequest((signal) => api.get(`/store-page/${page}`, { signal }).then((r) => r.data), page);
const NotFilled = () => <EmptyState icon="info" title={t('ინფორმაცია მალე დაემატება')} />;

// მოქმედი პირობები პირდაპირ პარამეტრებიდან — ტექსტის შეუვსებლადაც სწორია
const DeliveryFacts = () => {
  const { settings } = useStore();
  return (
    <ul className="info-facts">
      {settings.deliveryMethods.map((m) => (
        <li key={m.id}>
          <Icon name={m.type === 'pickup' ? 'pin' : 'truck'} size={22} />
          <div>
            <strong>{t(m.label)}</strong>
            <span>{[m.estimate && t(m.estimate), m.coverage && t(m.coverage)].filter(Boolean).join(' · ')}</span>
          </div>
          <strong>
            {m.cost > 0 ? formatPrice(m.cost) : t('უფასო')}
            {m.cost > 0 && m.freeFrom > 0 && <small>{t('უფასოა {sum}-დან', { sum: formatPrice(m.freeFrom) })}</small>}
          </strong>
        </li>
      ))}
      {settings.pickupLocations.map((p) => (
        <li key={p.id}>
          <Icon name="pin" size={22} />
          <div>
            <strong>{p.name}</strong>
            <span>{[p.city, p.address, p.workingHours].filter(Boolean).join(' · ')}</span>
            {p.instructions && <span className="pre-line">{p.instructions}</span>}
          </div>
        </li>
      ))}
    </ul>
  );
};
const PaymentFacts = () => {
  const { settings } = useStore();
  return (
    <ul className="info-facts">
      {(settings.paymentMethods || []).map((m) => (
        <li key={m.id}>
          <Icon name={m.id === 'card' ? 'card' : 'truck'} size={22} />
          <div>
            <strong>{t(m.label)}</strong>
            <span>{t(m.description)}</span>
            {m.id === 'card' && settings.banks?.length > 0 && <span>{settings.banks.map((b) => t(b.name)).join(', ')}</span>}
          </div>
        </li>
      ))}
    </ul>
  );
};
const FACTS = { delivery: DeliveryFacts, payment: PaymentFacts };

export const InfoPage = ({ page, notFound }) => {
  const { pages } = useStore().settings;
  const { data, error, reload } = usePage(page);
  const Facts = FACTS[page];
  if (error?.response?.status === 404 && notFound) return notFound;
  if (error) return <LoadError error={error} reload={reload} />;
  const title = data?.title || pages.find((p) => p.slug === page)?.title || INFO_PAGES[page]?.title;
  if (!title) return <Loader />; // უცნობი მისამართი: ჯერ არ ვიცით, არსებობს თუ არა
  return (
    <InfoLayout title={title} path={pagePath(page)} seo={{ title: data?.metaTitle || title, description: data?.metaDescription || undefined }}>
      {Facts && <Facts />}
      {!data ? <Loader /> : data.content ? <div className="rich-text" dangerouslySetInnerHTML={{ __html: richHtml(data.content) }} /> : !Facts && <NotFilled />}
    </InfoLayout>
  );
};

export const Faq = () => {
  const { data, error, reload } = usePage('faq');
  if (error) return <LoadError error={error} reload={reload} />;
  const groups = [...new Set((data?.faq || []).map((f) => f.category || ''))];
  const jsonLd = data?.faq.length
    ? { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: data.faq.map((f) => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer } })) }
    : undefined;
  return (
    <InfoLayout title={t('ხშირად დასმული კითხვები')} path="/faq" jsonLd={jsonLd}>
      {!data ? (
        <Loader />
      ) : data.faq.length ? (
        groups.map((name) => (
          <section className="faq" key={name}>
            {name && <h2>{name}</h2>}
            {data.faq.filter((f) => (f.category || '') === name).map((f, i) => (
              <details key={i}>
                <summary>
                  {f.question} <Icon name="chevronDown" size={18} />
                </summary>
                <p>{f.answer}</p>
              </details>
            ))}
          </section>
        ))
      ) : (
        <NotFilled />
      )}
    </InfoLayout>
  );
};

export const Contact = () => {
  const { contact, general } = useStore().settings;
  const support = { phone: general.supportPhone !== contact.phone && general.supportPhone, email: general.supportEmail !== contact.email && general.supportEmail };
  const rows = [
    contact.phone && { icon: 'phone', label: t('ტელეფონი'), value: <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`}>{contact.phone}</a> },
    contact.email && { icon: 'mail', label: t('ელ. ფოსტა'), value: <a href={`mailto:${contact.email}`}>{contact.email}</a> },
    contact.address && { icon: 'pin', label: t('მისამართი'), value: contact.address },
    contact.workingHours && { icon: 'clock', label: t('სამუშაო საათები'), value: contact.workingHours },
    support.phone && { icon: 'phone', label: t('მხარდაჭერა'), value: <a href={`tel:${support.phone.replace(/[^\d+]/g, '')}`}>{support.phone}</a> },
    support.email && { icon: 'mail', label: t('მხარდაჭერის ელ. ფოსტა'), value: <a href={`mailto:${support.email}`}>{support.email}</a> },
  ].filter(Boolean);
  return (
    <InfoLayout title={t('კონტაქტი')} path="/contact">
      {rows.length ? (
        <ul className="info-facts">
          {rows.map((r) => (
            <li key={r.label}>
              <Icon name={r.icon} size={22} />
              <div>
                <span>{r.label}</span>
                <strong>{r.value}</strong>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <NotFilled />
      )}
      {contact.mapUrl && (
        <a href={contact.mapUrl} target="_blank" rel="noopener noreferrer" className="btn">
          <Icon name="pin" size={17} /> {t('რუკაზე ნახვა')}
        </a>
      )}
    </InfoLayout>
  );
};
