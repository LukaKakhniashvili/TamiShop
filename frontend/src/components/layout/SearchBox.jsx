import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../../api/axios';
import { t } from '../../i18n';
import { readStore, writeStore } from '../../utils/storage';
import { categoryIcon } from '../../utils/categoryIcon';
import Icon from '../Icon';
import Img from '../Img';
import { Price } from '../ui';

const RECENT_KEY = 'recentSearches';
const MIN_LENGTH = 2;

const SearchBox = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const listId = useId();
  const rootRef = useRef(null);
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [result, setResult] = useState(null); // { q, products, categories, brands, total }
  const [loading, setLoading] = useState(false);
  const [recent, setRecent] = useState(() => readStore(RECENT_KEY, []));

  // URL-თან სინქრონიზაცია; ნავიგაციისას სია იხურება
  useEffect(() => {
    setValue(location.pathname === '/products' ? params.get('search') || '' : '');
    setOpen(false);
  }, [location.pathname, params]);

  const q = value.trim();
  useEffect(() => {
    setActive(-1);
    if (!open || q.length < MIN_LENGTH) {
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      api
        .get('/product-suggestions', { params: { q }, signal: controller.signal })
        .then(({ data }) => setResult({ q, ...data }))
        .catch(() => !controller.signal.aborted && setResult({ q, error: true, products: [], categories: [], brands: [], total: 0 }))
        .finally(() => !controller.signal.aborted && setLoading(false));
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort(); // მოძველებული მოთხოვნა ახალს ვერ გადაფარავს
    };
  }, [q, open]);

  useEffect(() => {
    const onDown = (e) => !rootRef.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('focusin', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('focusin', onDown);
    };
  }, []);

  const remember = (text) => {
    const next = [text, ...recent.filter((r) => r.toLowerCase() !== text.toLowerCase())].slice(0, 6);
    setRecent(next);
    writeStore(RECENT_KEY, next);
  };
  const searchUrl = (text) => `/products?search=${encodeURIComponent(text)}`;

  const showResults = q.length >= MIN_LENGTH && result?.q === q;
  // ისრებით ასარჩევი ელემენტები — ეკრანზე ჩანს იმავე თანმიმდევრობით
  const options = showResults
    ? [
        ...result.categories.map((c) => ({ type: 'category', to: `/category/${c.slug}`, data: c })),
        ...result.brands.map((b) => ({ type: 'brand', to: `/brand/${b.slug}`, data: b })),
        ...result.products.map((p) => ({ type: 'product', to: `/product/${p.slug}`, data: p })),
        ...(result.total > 0 ? [{ type: 'all', to: searchUrl(q) }] : []),
      ]
    : q.length < MIN_LENGTH
      ? recent.map((r) => ({ type: 'recent', to: searchUrl(r), data: r }))
      : [];

  const go = (option) => {
    if (option.type !== 'recent') remember(q);
    setOpen(false);
    navigate(option.to);
  };
  const submit = (e) => {
    e.preventDefault();
    if (options[active]) return go(options[active]);
    if (q) remember(q);
    setOpen(false);
    return navigate(q ? searchUrl(q) : '/products');
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (!['ArrowDown', 'ArrowUp'].includes(e.key) || !options.length) return;
    e.preventDefault();
    setOpen(true);
    const next = e.key === 'ArrowDown' ? active + 1 : active - 1;
    setActive(next >= options.length ? -1 : next < -1 ? options.length - 1 : next);
  };

  const visible = open && (options.length > 0 || (q.length >= MIN_LENGTH && (loading || showResults)));
  const optionProps = (option) => {
    const index = options.indexOf(option);
    return {
      id: `${listId}-${index}`,
      role: 'option',
      'aria-selected': index === active,
      tabIndex: -1,
      to: option.to,
      onClick: (e) => {
        if (e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        go(option);
      },
    };
  };
  const of = (type) => options.filter((o) => o.type === type);

  return (
    <form className="search" onSubmit={submit} role="search" ref={rootRef}>
      <div className="search-field">
        <Icon name="search" size={18} />
        <input
          type="search"
          value={value}
          placeholder={t('მოძებნე პროდუქტი, ბრენდი ან კოდი')}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-label={t('ძიება')}
          aria-expanded={visible}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={100}
        />
        {value && (
          <button type="button" className="search-clear" aria-label={t('გასუფთავება')} onClick={() => setValue('')}>
            <Icon name="x" size={16} />
          </button>
        )}
        <button type="submit" className="search-submit">
          {t('ძიება')}
        </button>
      </div>

      {visible && (
        <div className="search-pop" id={listId} role="listbox" aria-label={t('ძიების მინიშნებები')} aria-busy={loading}>
          {of('recent').length > 0 && (
            <>
              <div className="search-group" role="presentation">
                {t('ბოლო ძიებები')}
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    setRecent([]);
                    writeStore(RECENT_KEY, null);
                  }}
                >
                  {t('გასუფთავება')}
                </button>
              </div>
              {of('recent').map((o) => (
                <Link key={o.to} {...optionProps(o)} className="search-line">
                  <Icon name="search" size={16} /> {o.data}
                </Link>
              ))}
            </>
          )}
          {loading && !showResults && (
            <div className="search-loading">
              {[0, 1, 2].map((i) => (
                <div key={i} className="skeleton" />
              ))}
              <span className="sr-only">{t('იტვირთება...')}</span>
            </div>
          )}
          {showResults && options.length === 0 && (
            <p className="search-empty">{result.error ? t('ძიება დროებით მიუწვდომელია. სცადეთ თავიდან.') : t('„{q}“ — ვერაფერი მოიძებნა', { q })}</p>
          )}
          {[...of('category'), ...of('brand')].map((o) => (
            <Link key={o.to} {...optionProps(o)} className="search-line">
              <Icon name={o.type === 'category' ? categoryIcon(o.data) : 'tag'} size={16} /> {o.data.name}
              <small>{o.type === 'category' ? t('კატეგორია') : t('ბრენდი')}</small>
            </Link>
          ))}
          {of('product').map((o) => (
            <Link key={o.to} {...optionProps(o)} className="search-product">
              <Img src={o.data.image} small />
              <span className="search-product-text">
                <span>{o.data.name}</span>
                <small>
                  {[o.data.brand?.name, o.data.category?.name].filter(Boolean).join(' · ')}
                  <em className={o.data.inStock ? 'in' : 'out'}>{o.data.inStock ? t('მარაგშია') : t('ამოწურულია')}</em>
                </small>
              </span>
              <Price price={o.data.price} oldPrice={o.data.oldPrice} onSale={o.data.onSale} />
            </Link>
          ))}
          {of('all').map((o) => (
            <Link key={o.to} {...optionProps(o)} className="search-all">
              {t('ყველა შედეგის ნახვა ({n})', { n: result.total })} <Icon name="arrowRight" size={16} />
            </Link>
          ))}
        </div>
      )}
      <span className="sr-only" role="status">
        {open && showResults ? t('ნაპოვნია {n} პროდუქტი', { n: result.total }) : ''}
      </span>
    </form>
  );
};
export default SearchBox;
