import { useEffect, useState } from 'react';
import { conditionLabels } from '../../constants';
import { t } from '../../i18n';
import Icon from '../Icon';
import { listParam, toggleValue } from './params';

const VISIBLE = 8;

const Group = ({ title, children, open = true }) => (
  <details className="filter-group" open={open}>
    <summary>
      {title} <Icon name="chevronDown" size={16} />
    </summary>
    {children}
  </details>
);

const Check = ({ checked, onChange, label, count, type = 'checkbox', name }) => (
  <label className="filter-check">
    <input type={type} name={name} checked={checked} onChange={onChange} />
    <span>{label}</span>
    {count !== undefined && <small>{count}</small>}
  </label>
);

const OptionList = ({ options, selected, onToggle, title }) => {
  const [all, setAll] = useState(false);
  const [query, setQuery] = useState('');
  const matching = query ? options.filter((o) => o.label.toLowerCase().includes(query.toLowerCase())) : options;
  const shown = all || query ? matching : matching.filter((o, i) => i < VISIBLE || selected.includes(o.value));
  return (
    <>
      {options.length > 12 && (
        <input className="input input-sm" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('ძიება')} aria-label={`${title}: ${t('ძიება')}`} />
      )}
      <div className="filter-options">
        {shown.map((o) => (
          <Check key={o.value} checked={selected.includes(o.value)} onChange={() => onToggle(o.value)} label={o.label} count={o.count} />
        ))}
      </div>
      {!query && matching.length > shown.length && (
        <button type="button" className="link" onClick={() => setAll(true)}>
          {t('კიდევ {n}', { n: matching.length - shown.length })}
        </button>
      )}
    </>
  );
};

/** „დან - მდე": keys — URL-ის ორი პარამეტრი, labels — ეკრანის წამკითხველისთვის, positive — უარყოფითი რიცხვი 0 ხდება */
const NumberRange = ({ params, update, keys: [minKey, maxKey], labels, bounds, unit = '', positive = false }) => {
  const min = params.get(minKey) || '';
  const max = params.get(maxKey) || '';
  const [value, setValue] = useState([min, max]);
  useEffect(() => setValue([min, max]), [min, max]);

  const commit = () => {
    if (value[0] === min && value[1] === max) return;
    let [lo, hi] = value.map((v) => (v === '' ? '' : String(Math.max(positive ? 0 : -Infinity, Number(v) || 0))));
    if (lo && hi && Number(lo) > Number(hi)) [lo, hi] = [hi, lo];
    update((p) => [[minKey, lo], [maxKey, hi]].forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k))));
  };
  const input = (index) => (
    <label>
      <span className="sr-only">{labels[index]}</span>
      <input
        className="input input-sm"
        type="number"
        min={positive ? '0' : undefined}
        step="any"
        inputMode="decimal"
        placeholder={bounds[index] === undefined ? '' : `${bounds[index]} ${unit}`.trim()}
        value={value[index]}
        onChange={(e) => setValue(value.map((v, i) => (i === index ? e.target.value : v)))}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </label>
  );
  return (
    <div className="filter-price">
      {input(0)}
      <span aria-hidden="true">-</span>
      {input(1)}
    </div>
  );
};

/** facets — product-facets API; update(fn) — ცვლის URL-ს და გვერდს აბრუნებს პირველზე */
const FilterPanel = ({ facets, failed, onRetry, params, update, hideBrand }) => {
  if (!facets && failed) {
    return (
      <div className="filter-error" role="alert">
        <p className="muted">{t('ფილტრები ვერ ჩაიტვირთა')}</p>
        <button type="button" className="btn btn-sm" onClick={onRetry}>
          <Icon name="refresh" size={16} /> {t('თავიდან ცდა')}
        </button>
      </div>
    );
  }
  if (!facets) {
    return (
      <div className="filter-skeleton" aria-hidden="true">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="skeleton" />
        ))}
      </div>
    );
  }
  const flag = (key) => () => update((p) => (p.get(key) ? p.delete(key) : p.set(key, '1')));
  const toggle = (key) => (value) => update((p) => toggleValue(p, key, value));
  // უკვე არჩეული მნიშვნელობა ჩანს მაშინაც, თუ სხვა ფილტრმა 0-მდე დაიყვანა
  const withSelected = (options, key, label = (v) => v) => [
    ...options,
    ...listParam(params, key).filter((v) => !options.some((o) => o.value === v)).map((v) => ({ value: v, label: label(v), count: 0 })),
  ];
  const categories = facets.categories.map((c) => ({ value: c.slug, label: c.name, count: c.count }));
  const brands = facets.brands.map((b) => ({ value: b.slug, label: b.name, count: b.count }));

  return (
    <div className="filters-panel">
      {categories.length > 0 && (
        <Group title={t('კატეგორია')}>
          <OptionList title={t('კატეგორია')} options={categories} selected={listParam(params, 'category')} onToggle={toggle('category')} />
        </Group>
      )}
      <Group title={t('ფასი')}>
        <NumberRange params={params} update={update} keys={['minPrice', 'maxPrice']} labels={[t('მინიმალური ფასი'), t('მაქსიმალური ფასი')]} bounds={[facets.price.min, facets.price.max]} unit="₾" positive />
      </Group>
      <Group title={t('ხელმისაწვდომობა')}>
        <div className="filter-options">
          <Check checked={params.get('stock') === '1'} onChange={flag('stock')} label={t('მარაგშია')} count={facets.inStock} />
          <Check checked={params.get('discounted') === '1'} onChange={flag('discounted')} label={t('ფასდაკლებული')} count={facets.discounted} />
        </div>
      </Group>
      {!hideBrand && brands.length > 0 && (
        <Group title={t('ბრენდი')}>
          <OptionList title={t('ბრენდი')} options={withSelected(brands, 'brand')} selected={listParam(params, 'brand')} onToggle={toggle('brand')} />
        </Group>
      )}
      {facets.attributes.map((a) => (
        <Group key={a.key} title={a.label} open={a.values.length <= 12}>
          {a.type === 'range' ? (
            <NumberRange params={params} update={update} keys={[`attr.${a.key}.min`, `attr.${a.key}.max`]} labels={[t('{name}: დან', { name: a.label }), t('{name}: მდე', { name: a.label })]} bounds={[a.min, a.max]} unit={a.unit} />
          ) : (
            <OptionList title={a.label} options={withSelected(a.values, `attr.${a.key}`)} selected={listParam(params, `attr.${a.key}`)} onToggle={toggle(`attr.${a.key}`)} />
          )}
        </Group>
      ))}
      {(facets.conditions.length > 1 || params.get('condition')) && (
        <Group title={t('მდგომარეობა')}>
          <OptionList title={t('მდგომარეობა')} options={facets.conditions.map((c) => ({ value: c.value, label: conditionLabels[c.value], count: c.count }))} selected={listParam(params, 'condition')} onToggle={toggle('condition')} />
        </Group>
      )}
      {(facets.rated > 0 || params.get('rating')) && (
        <Group title={t('შეფასება')}>
          <div className="filter-options">
            {['4', '3', ''].map((r) => (
              <Check key={r} type="radio" name="rating" checked={(params.get('rating') || '') === r} onChange={() => update((p) => (r ? p.set('rating', r) : p.delete('rating')))} label={r ? t('{n}★ და მეტი', { n: r }) : t('ყველა')} />
            ))}
          </div>
        </Group>
      )}
    </div>
  );
};
export default FilterPanel;
