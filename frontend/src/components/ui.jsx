import { useState } from 'react';
import Icon from './Icon';
import { t } from '../i18n';

export const formatPrice = (value) => {
  const n = Number(value || 0);
  return `${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })} ₾`;
};

export const Price = ({ price, oldPrice, onSale, className = '' }) => {
  const sale = onSale && oldPrice > price;
  return (
    <div className={`price ${sale ? 'sale' : ''} ${className}`}>
      <span className="price-now">{formatPrice(price)}</span>
      {sale && (
        <s className="price-old">
          <span className="sr-only">{t('ძველი ფასი')}: </span>
          {formatPrice(oldPrice)}
        </s>
      )}
    </div>
  );
};

// ფასდაკლების % — API აბრუნებს `discountPercent`-ს (backend/services/productStats.js).
// თუ ველი არ არის (მაგ. კალათის ძველი ჩანაწერი), ითვლება იმავე ფორმულით: ქვემოთ დამრგვალებით.
export const productDiscount = (p) => {
  if (typeof p.discountPercent === 'number') return p.discountPercent;
  return p.onSale && p.oldPrice > 0 && p.oldPrice > p.price
    ? Math.floor(((p.oldPrice - p.price) / p.oldPrice) * 100 + 1e-9)
    : 0;
};

export const Loader = ({ label = t('იტვირთება...') }) => (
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

export const QuantityStepper = ({ value, onChange, min = 1, max = 99, size, label = '' }) => (
  <div className={`stepper ${size === 'sm' ? 'sm' : ''}`}>
    <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={`${t('შემცირება')} ${label}`.trim()}>
      <Icon name="minus" size={16} strokeWidth={2.5} />
    </button>
    <input
      type="number"
      value={value}
      min={min}
      max={max}
      aria-label={`${t('რაოდენობა')} ${label}`.trim()}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (!Number.isNaN(n)) onChange(Math.min(max, Math.max(min, n)));
      }}
    />
    <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`${t('გაზრდა')} ${label}`.trim()}>
      <Icon name="plus" size={16} strokeWidth={2.5} />
    </button>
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
    <nav className="pagination" aria-label={t('გვერდები')}>
      <button className="page-btn" disabled={page === 1} onClick={() => onChange(page - 1)} aria-label={t('წინა')}>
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
      <button className="page-btn" disabled={page === totalPages} onClick={() => onChange(page + 1)} aria-label={t('შემდეგი')}>
        <Icon name="chevronRight" size={18} />
      </button>
    </nav>
  );
};

export const ProductGridSkeleton = ({ count = 8 }) => (
  <div className="product-grid">
    {Array.from({ length: count }).map((_, i) => (
      <div className="skel-card" key={i}>
        <div className="skeleton media" />
        <div className="body">
          <div className="skeleton" style={{ height: 10, width: '40%' }} />
          <div className="skeleton" style={{ height: 14, width: '90%' }} />
          <div className="skeleton" style={{ height: 14, width: '60%' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
            <div className="skeleton" style={{ height: 18, width: '35%' }} />
          </div>
        </div>
      </div>
    ))}
  </div>
);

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
        aria-label={show ? t('პაროლის დამალვა') : t('პაროლის ჩვენება')}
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
  <span className="stars" role="img" aria-label={t('შეფასება: {n} 5-დან', { n: value })}>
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
