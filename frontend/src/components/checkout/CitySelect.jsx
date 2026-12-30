import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { t } from '../../i18n';
import Icon from '../Icon';

/**
 * ძებნადი ქალაქის ამომრჩევი (combobox). ეძებს ქართულად და ლათინურად ("tbil" → თბილისი).
 * @param cities    [{ id, name, latin, available }] — სერვერიდან (GET /api/order-checkout-options)
 * @param all       ძებნისას ყველა ქალაქი მოწმდება, არჩეული რეგიონის მიუხედავად
 * @param value     ქალაქის id
 * @param onChange  (city) => void
 */
const CitySelect = ({ cities = [], all = cities, value, onChange, invalid, placeholder = t('აირჩიეთ ქალაქი'), id }) => {
  const autoId = useId();
  const listId = `${id || autoId}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);
  const searchRef = useRef(null);
  const listRef = useRef(null);

  const selected = cities.find((c) => c.id === value);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cities;
    return all.filter((c) => c.name.toLowerCase().includes(q) || c.latin.toLowerCase().includes(q));
  }, [cities, all, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const idx = Math.max(0, cities.findIndex((c) => c.id === value));
    setActive(idx);
    requestAnimationFrame(() => {
      searchRef.current?.focus();
      listRef.current?.children[idx]?.scrollIntoView({ block: 'nearest' });
    });
    const onDown = (e) => rootRef.current && !rootRef.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  useEffect(() => setActive(0), [query]);

  const choose = (city) => {
    onChange(city);
    setOpen(false);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.min(filtered.length - 1, Math.max(0, active + (e.key === 'ArrowDown' ? 1 : -1)));
      setActive(next);
      listRef.current?.children[next]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[active]) choose(filtered[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className={`city-select ${open ? 'open' : ''}`} ref={rootRef}>
      <button
        type="button"
        id={id}
        className={`input city-trigger ${invalid ? 'is-invalid' : ''} ${selected ? '' : 'placeholder'}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="pin" size={18} />
        <span>{selected?.name || placeholder}</span>
        <Icon name="chevronDown" size={16} className="chev" />
      </button>

      {open && (
        <div className="city-pop">
          <div className="input-group">
            <span className="input-icon">
              <Icon name="search" size={16} />
            </span>
            <input
              ref={searchRef}
              className="input input-sm"
              placeholder={t('მოძებნეთ ქალაქი')}
              aria-label={t('ქალაქის ძიება')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              role="combobox"
              aria-controls={listId}
              aria-expanded="true"
              aria-activedescendant={filtered[active] ? `${listId}-${active}` : undefined}
            />
          </div>
          <ul className="city-list" role="listbox" id={listId} ref={listRef}>
            {filtered.map((c, i) => (
              <li
                key={c.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={c.id === value}
                className={`${i === active ? 'active' : ''} ${c.id === value ? 'selected' : ''}`}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(c);
                }}
              >
                <span>{c.name}</span>
                <small>{c.available === false ? t('მიწოდება მიუწვდომელია') : c.latin !== c.name ? c.latin : ''}</small>
                {c.id === value && <Icon name="check" size={16} />}
              </li>
            ))}
            {filtered.length === 0 && <li className="city-empty">{t('ქალაქი ვერ მოიძებნა')}</li>}
          </ul>
        </div>
      )}
    </div>
  );
};

export default CitySelect;
