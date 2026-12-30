import { useState } from 'react';
import Icon from './Icon';
import { tr } from '../utils/i18n';

export const formatPrice = (value) => {
  const n = Number(value || 0);
  return `${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })} ₾`;
};

export const Loader = ({ label = tr('იტვირთება...', 'Loading...') }) => (
  <div className="loader" role="status">
    <div className="spinner" />
    <span>{label}</span>
  </div>
);

export const EmptyState = ({ icon = 'box', title, text, children }) => (
  <div className="empty-state">
    <div className="empty-state-icon">
      <Icon name={icon} size={36} strokeWidth={1.6} />
    </div>
    <h2>{title}</h2>
    {text && <p>{text}</p>}
    {children}
  </div>
);

const pageList = (page, total) => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, page, page - 1, page + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const result = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) result.push('…' + p);
    result.push(p);
  });
  return result;
};

export const Pagination = ({ page, totalPages, onChange }) => {
  if (totalPages <= 1) return null;
  return (
    <nav className="pagination" aria-label={tr('გვერდები', 'Pages')}>
      <button className="page-btn" disabled={page === 1} onClick={() => onChange(page - 1)} aria-label={tr('წინა', 'Previous')}>
        <Icon name="chevronLeft" size={18} />
      </button>
      {pageList(page, totalPages).map((p) =>
        typeof p === 'string' ? (
          <span key={p} className="page-gap">…</span>
        ) : (
          <button
            key={p}
            className={`page-btn ${p === page ? 'active' : ''}`}
            onClick={() => onChange(p)}
            aria-current={p === page ? 'page' : undefined}
          >
            {p}
          </button>
        )
      )}
      <button className="page-btn" disabled={page === totalPages} onClick={() => onChange(page + 1)} aria-label={tr('შემდეგი', 'Next')}>
        <Icon name="chevronRight" size={18} />
      </button>
    </nav>
  );
};

export const PasswordInput = ({ className = '', ...props }) => {
  const [show, setShow] = useState(false);
  return (
    <div className="input-group has-action">
      <span className="input-icon">
        <Icon name="lock" size={18} />
      </span>
      <input {...props} type={show ? 'text' : 'password'} className={`input ${className}`} />
      <button
        type="button"
        className="input-action"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? tr('პაროლის დამალვა', 'Hide password') : tr('პაროლის ჩვენება', 'Show password')}
      >
        <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
      </button>
    </div>
  );
};

export const IconInput = ({ icon, className = '', ...props }) => (
  <div className="input-group">
    <span className="input-icon">
      <Icon name={icon} size={18} />
    </span>
    <input {...props} className={`input ${className}`} />
  </div>
);

export const Field = ({ label, required, hint, error, children, className = '' }) => (
  <label className={`field ${className}`}>
    {label && (
      <span className="field-label">
        {label}
        {required && <span className="req">*</span>}
      </span>
    )}
    {children}
    {error ? (
      <span className="field-error" role="alert">{error}</span>
    ) : (
      hint && <span className="field-hint">{hint}</span>
    )}
  </label>
);

export const Alert = ({ type = 'error', children }) =>
  children ? (
    <div className={`alert alert-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <Icon name={type === 'success' ? 'check' : type === 'info' ? 'info' : 'alert'} size={18} />
      <span>{children}</span>
    </div>
  ) : null;

export const Tabs = ({ tabs, active, onChange }) => (
  <div className="tabs" role="tablist">
    {tabs.map((t) => (
      <button
        key={t.id}
        role="tab"
        aria-selected={active === t.id}
        className={`tab ${active === t.id ? 'active' : ''}`}
        onClick={() => onChange(t.id)}
        type="button"
      >
        {t.icon && <Icon name={t.icon} size={16} />}
        {t.label}
        {t.count !== undefined && <span className="tab-count">{t.count}</span>}
      </button>
    ))}
  </div>
);

export const getInitials = (user) => {
  if (!user) return '?';
  const a = user.firstName?.[0] || user.email?.[0] || '?';
  const b = user.lastName?.[0] || '';
  return `${a}${b}`;
};

export const Stars = ({ value, size = 15, count }) => (
  <span className="stars" role="img" aria-label={tr(`შეფასება: ${value} 5-დან`, `Rating: ${value} of 5`)}>
    <span aria-hidden="true" style={{ '--fill': `${(value / 5) * 100}%` }}>
      {[0, 1].map((layer) => (
        <span key={layer} className={layer ? 'on' : 'off'}>
          {[1, 2, 3, 4, 5].map((i) => (
            <Icon key={i} name="star" size={size} strokeWidth={1.5} />
          ))}
        </span>
      ))}
    </span>
    {count !== undefined && <small>({count})</small>}
  </span>
);

export const Submit = ({ loading, children, className = 'btn-primary btn-lg', ...props }) => (
  <button type="submit" className={`btn ${className}`} disabled={loading} {...props}>
    {loading && <span className="spinner" />}
    {children}
  </button>
);
