import { LANGUAGES, lang, setLanguage, t } from '../../i18n';

const LanguageSelect = () => (
  <label className="lang-select">
    <span className="sr-only">{t('ენა')}</span>
    <select value={lang} onChange={(e) => setLanguage(e.target.value)}>
      {Object.entries(LANGUAGES).map(([code, l]) => (
        <option key={code} value={code}>
          {l.label}
        </option>
      ))}
    </select>
  </label>
);
export default LanguageSelect;
