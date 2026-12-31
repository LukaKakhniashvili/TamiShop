import { useSearchParams } from 'react-router-dom';
import { shortDate } from '../utils/date';
import { bilingual, tr } from '../utils/i18n';
import { Field } from './ui';

const PRESETS = bilingual({ today: ['დღეს', 'Today'], yesterday: ['გუშინ', 'Yesterday'], '7d': ['ბოლო 7 დღე', 'Last 7 days'], '30d': ['ბოლო 30 დღე', 'Last 30 days'], month: ['მიმდინარე თვე', 'This month'], prev_month: ['წინა თვე', 'Previous month'], year: ['მიმდინარე წელი', 'This year'], custom: ['სხვა პერიოდი', 'Custom range'] });
const UNITS = bilingual({ day: ['დღე', 'Day'], week: ['კვირა', 'Week'], month: ['თვე', 'Month'], quarter: ['კვარტალი', 'Quarter'], year: ['წელი', 'Year'] });

/** პერიოდი მისამართშია: ბმული და გვერდის განახლება იმავე ანგარიშს ხსნის. params — null, სანამ პერიოდი სრული არ არის */
export const useRange = () => {
  const [search, setSearch] = useSearchParams();
  const range = PRESETS[search.get('range')] ? search.get('range') : '30d'; // უცნობი მნიშვნელობა ძველი ბმულიდან
  const [from, to, unit] = ['from', 'to', 'unit'].map((k) => search.get(k) || '');
  const set = (changes) => setSearch((prev) => {
    const next = new URLSearchParams(prev);
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    return next;
  }, { replace: true });
  const ready = range !== 'custom' || (from && to && from <= to);
  const query = ready ? new URLSearchParams({ range, ...(range === 'custom' ? { from, to } : {}), ...(unit ? { unit } : {}) }).toString() : null;
  return { range, from, to, unit, set, query };
};

export const RangePicker = ({ state, view, units = true }) => (
  <div className="card filters range-picker">
    <div className="filters-grid">
      <Field label={tr('პერიოდი', 'Period')}><select className="select input-sm" value={state.range} onChange={(e) => state.set({ range: e.target.value })}>{Object.entries(PRESETS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      {state.range === 'custom' && <Field label={tr('თარიღიდან', 'From')}><input type="date" className="input input-sm" value={state.from} max={state.to || undefined} onChange={(e) => state.set({ from: e.target.value })} /></Field>}
      {state.range === 'custom' && <Field label={tr('თარიღამდე', 'To')}><input type="date" className="input input-sm" value={state.to} min={state.from || undefined} onChange={(e) => state.set({ to: e.target.value })} /></Field>}
      {units && <Field label={tr('დაჯგუფება', 'Group by')}><select className="select input-sm" value={state.unit} onChange={(e) => state.set({ unit: e.target.value })}><option value="">{tr('ავტომატური', 'Automatic')}</option>{Object.entries(UNITS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>}
    </div>
    {view && <p className="field-hint">{shortDate(`${view.from}T00:00:00+04:00`)} - {shortDate(`${view.to}T00:00:00+04:00`)} · {tr('შედარება', 'Compared with')}: {shortDate(`${view.previous.from}T00:00:00+04:00`)} - {shortDate(`${view.previous.to}T00:00:00+04:00`)} · {tr('თბილისის დრო, ლარი', 'Tbilisi time, GEL')}</p>}
    {!state.query && <p className="field-hint">{tr('მიუთითეთ ორივე თარიღი', 'Choose both dates')}</p>}
  </div>
);

const MONTHS = [['იან', 'Jan'], ['თებ', 'Feb'], ['მარ', 'Mar'], ['აპრ', 'Apr'], ['მაი', 'May'], ['ივნ', 'Jun'], ['ივლ', 'Jul'], ['აგვ', 'Aug'], ['სექ', 'Sep'], ['ოქტ', 'Oct'], ['ნოე', 'Nov'], ['დეკ', 'Dec']];
/** ინტერვალის წარწერა: 31.12, დეკ 2026, Q4 2026, 2026 */
export const bucketLabel = (date, unit) => {
  const [y, m, d] = date.split('-');
  if (unit === 'year') return y;
  if (unit === 'quarter') return `Q${Math.ceil(m / 3)} ${y}`;
  if (unit === 'month') return `${tr(...MONTHS[m - 1])} ${y}`;
  return `${d}.${m}`;
};
export const bucketFull = (date, unit) => (['day', 'week'].includes(unit) ? `${unit === 'week' ? `${tr('კვირა', 'Week of')} ` : ''}${date.split('-').reverse().join('.')}` : bucketLabel(date, unit));
export const withLabels = (points, unit) => points.map((p) => ({ ...p, label: bucketLabel(p.date, unit), full: bucketFull(p.date, unit) }));
