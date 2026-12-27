import { useEffect, useState } from 'react';
import { t } from '../i18n';

const remaining = (to) => Math.max(0, Math.floor((new Date(to) - Date.now()) / 1000));

/** რეალური დრო აქციის დასრულებამდე (ადმინის მითითებული endsAt) */
const Countdown = ({ to }) => {
  const [left, setLeft] = useState(() => remaining(to));
  useEffect(() => {
    setLeft(remaining(to));
    const timer = setInterval(() => setLeft(remaining(to)), 1000);
    return () => clearInterval(timer);
  }, [to]);
  if (left <= 0) return <span className="countdown">{t('აქცია დასრულდა')}</span>;
  const parts = [[Math.floor(left / 86400), t('დღე')], [Math.floor((left % 86400) / 3600), t('სთ')], [Math.floor((left % 3600) / 60), t('წთ')], [left % 60, t('წმ')]];
  return (
    <span className="countdown" role="timer" aria-label={t('აქციის დასრულებამდე')}>
      {parts.map(([n, label], i) =>
        i === 0 && n === 0 ? null : (
          <span key={label}>
            <b>{String(n).padStart(2, '0')}</b> {label}
          </span>
        )
      )}
    </span>
  );
};
export default Countdown;
