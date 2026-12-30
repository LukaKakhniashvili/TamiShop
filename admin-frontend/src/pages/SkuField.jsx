import { useEffect, useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import { useToast } from '../context/UIContext';
import { tr } from '../utils/i18n';

// ფორმატი და უნიკალურობა საბოლოოდ სერვერზე მოწმდება (backend/services/sku.js)
export const SKU_MAX = 64;
const SKU_RE = /^[A-Z0-9][A-Z0-9_-]*$/;
export const normalizeSku = (value) => String(value ?? '').trim().toUpperCase();
export const sameSku = (a, b) => normalizeSku(a) === normalizeSku(b);

export const generateSkus = async (options) => (await api.post('/product-sku-generate', options)).data.skus;

export const CopySku = ({ sku }) => {
  const toast = useToast();
  if (!sku) return <span className="muted">-</span>;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sku);
      toast({ title: tr('SKU დაკოპირდა', 'SKU copied'), description: sku });
    } catch {
      toast({ type: 'error', title: tr('კოპირება ვერ მოხერხდა', 'Could not copy') });
    }
  };
  return (
    <button type="button" className="copy-sku" onClick={copy} title={tr('კოპირება', 'Copy')} aria-label={tr(`${sku} - კოპირება`, `Copy ${sku}`)}>
      <code>{sku}</code> <Icon name="copy" size={14} />
    </button>
  );
};

const skusOf = (p) => [p.sku, ...(p.variants || []).map((v) => v.sku)];

/** კოდი უკვე სხვა პროდუქტს ეკუთვნის → მისი სახელი */
const useOwner = (sku, active, productId) => {
  const [owner, setOwner] = useState('');
  useEffect(() => {
    setOwner('');
    if (!active) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api.get('/product-admin-list', { params: { sku, limit: 50 }, signal: controller.signal }).then(
        ({ data }) => setOwner(data.products.find((p) => p._id !== productId && skusOf(p).some((x) => sameSku(x, sku)))?.name || ''),
        () => {} // შენახვისას სერვერი მაინც შეამოწმებს
      );
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [sku, active, productId]);
  return owner;
};

/** original — შენახული კოდი; others — იმავე ფორმის სხვა კოდები; parent — მშობლის კოდი, საიდანაც ვარიანტისა იქმნება */
const SkuField = ({ label, value, original = '', onChange, disabled, others, parent, productId, small = false }) => {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const sku = normalizeSku(value);
  const changed = !sameSku(sku, original);
  const valid = SKU_RE.test(sku) && sku.length <= SKU_MAX;
  const repeated = Boolean(sku) && others.some((x) => sameSku(x, sku));
  const owner = useOwner(sku, Boolean(sku) && changed && valid && !repeated, productId);
  let error = '';
  if (changed && sku && !valid) error = tr(`დასაშვებია A-Z, 0-9, - და _, მაქსიმუმ ${SKU_MAX} სიმბოლო`, `Allowed: A-Z, 0-9, - and _, at most ${SKU_MAX} characters`);
  else if (repeated) error = tr('ეს SKU ამ ფორმაში მეორდება', 'This SKU is repeated in this form');
  else if (owner) error = tr(`უკვე გამოყენებულია: ${owner}`, `Already used by: ${owner}`);
  else if (original && !sku) error = tr('არსებული SKU ვერ გასუფთავდება', 'An existing SKU cannot be cleared');
  const generate = async () => {
    setBusy(true);
    try {
      const [next] = await generateSkus(parent ? { parent, exclude: others.filter(Boolean) } : {});
      onChange(next);
    } catch (err) {
      toast({ type: 'error', title: tr('SKU ვერ შეიქმნა', 'Could not create the SKU'), description: errorText(err) });
    }
    setBusy(false);
  };
  const size = small ? 'input-sm' : '';
  return (
    <div className="field sku-field">
      <span className="field-label">{label}</span>
      <div className="input-row">
        <input className={`input ${size}`} value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} onBlur={() => onChange(sku)} disabled={disabled} aria-label={label} aria-invalid={Boolean(error)} maxLength={80} spellCheck={false} autoComplete="off" />
        {!disabled && !original && (
          <button type="button" className={`btn ${small ? 'btn-sm' : ''}`} onClick={generate} disabled={busy} title={tr('SKU-ს გენერაცია', 'Generate SKU')} aria-label={tr('SKU-ს გენერაცია', 'Generate SKU')}>
            {busy ? <span className="spinner" /> : <Icon name="sparkle" size={16} />} {!small && tr('გენერაცია', 'Generate')}
          </button>
        )}
        {original && <CopySku sku={original} />}
      </div>
      {error ? <span className="field-error" role="alert">{error}</span> : !sku && <span className="field-hint">{tr('ცარიელი - კოდი შენახვისას ავტომატურად მიენიჭება', 'Empty - a code is assigned automatically when you save')}</span>}
    </div>
  );
};
export default SkuField;
