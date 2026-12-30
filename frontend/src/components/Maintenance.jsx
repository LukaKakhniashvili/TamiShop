import { useStore } from '../context/StoreContext';
import { t } from '../i18n';
import useSeo from '../hooks/useSeo';
import { longDateTime } from '../utils/date';
import Icon from './Icon';
import LanguageSelect from './layout/LanguageSelect';
import Logo from './Logo';

const Maintenance = ({ message, endsAt }) => {
  const { contact } = useStore().settings;
  useSeo({ title: t('ტექნიკური სამუშაოები'), noindex: true });
  return (
    <main className="maintenance" id="main">
      <Logo />
      <Icon name="settings" size={48} />
      <h1>{t('მაღაზია დროებით მიუწვდომელია')}</h1>
      <p className="pre-line">{message || t('მიმდინარეობს ტექნიკური სამუშაოები. მალე დავბრუნდებით.')}</p>
      {endsAt && <p className="muted">{t('სავარაუდო დასრულება: {date}', { date: longDateTime(endsAt) })}</p>}
      {(contact.phone || contact.email) && <p>{[contact.phone, contact.email].filter(Boolean).join(' · ')}</p>}
      <LanguageSelect />
    </main>
  );
};
export default Maintenance;
