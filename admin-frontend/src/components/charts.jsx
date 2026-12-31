import { useEffect, useId, useRef, useState } from 'react';
import { tr } from '../utils/i18n';
import { formatPrice } from './ui';

/*
 * გრაფიკები SVG-ით, ბიბლიოთეკის გარეშე. ფერები — styles/admin.css (--chart-1…6): რიგი ფიქსირებულია და ორივე თემაში დათვალიერებულია
 * დალტონიზმზე. ყოველ გრაფიკს აქვს ცხრილის ხედი, ამიტომ მნიშვნელობა მხოლოდ ფერით არასდროს გადმოიცემა.
 */
export const number = (v) => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const percent = (v) => (v === null || v === undefined ? '-' : `${number(v)}%`);
export const compact = (v) => (Math.abs(v) >= 10000 ? Number(v).toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 }) : number(v));
export const money = formatPrice;

const useWidth = () => {
  const ref = useRef(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.round(entry.contentRect.width))));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
};
/** ღერძის მრგვალი ნაბიჯი: 1, 2, 2.5, 5 × 10ⁿ */
const scale = (values) => {
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const rough = (max - min || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough);
  const ticks = [];
  for (let t = Math.floor(min / step) * step; t < max + step * 0.999; t += step) ticks.push(Math.round(t * 1e6) / 1e6);
  if (ticks.length < 2) ticks.push(ticks[0] + step);
  return ticks;
};

const Legend = ({ series }) => (
  <ul className="chart-legend">{series.map((s) => <li key={s.key}><span className={`chart-key ${s.muted ? 'muted-key' : ''}`} style={{ '--c': `var(--chart-${s.color || 1})` }} />{s.label}</li>)}</ul>
);

/**
 * ხაზი ან სვეტი დროში. rows: [{ label, full, [key]: რიცხვი }]; series: [{ key, label, color, muted }]; stacked — სვეტები ერთმანეთზე.
 * ისრებით და მაუსით იმავე მინიშნებას ხსნის.
 */
export const TimeChart = ({ rows, series, kind = 'line', stacked = false, format = number, label, height = 240 }) => {
  const [ref, width] = useWidth();
  const [active, setActive] = useState(null);
  const id = useId();
  const pad = { top: 12, right: 14, bottom: 26, left: 52 };
  const [w, h] = [width - pad.left - pad.right, height - pad.top - pad.bottom];
  const totals = stacked ? rows.map((r) => series.reduce((s, x) => s + (r[x.key] || 0), 0)) : rows.flatMap((r) => series.map((s) => r[s.key] || 0));
  const ticks = scale(totals);
  const [low, high] = [ticks[0], ticks.at(-1)];
  const y = (v) => pad.top + h - ((v - low) / (high - low)) * h;
  const slot = w / Math.max(1, rows.length);
  const x = (i) => (kind === 'bar' ? pad.left + slot * (i + 0.5) : pad.left + (rows.length > 1 ? (w * i) / (rows.length - 1) : w / 2));
  const every = Math.ceil(rows.length / Math.max(2, Math.floor(w / 64)));
  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * width - pad.left;
    setActive(Math.min(rows.length - 1, Math.max(0, kind === 'bar' ? Math.floor(px / slot) : Math.round((px / w) * (rows.length - 1)))));
  };
  const onKey = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    setActive((a) => Math.min(rows.length - 1, Math.max(0, (a ?? (step > 0 ? -1 : rows.length)) + step)));
  };
  const bar = Math.min(24, Math.max(2, slot * 0.7));
  const row = active === null ? null : rows[active];
  return (
    <div className="chart" ref={ref}>
      {series.length > 1 && <Legend series={series} />}
      <div className="chart-plot">
        <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img" aria-label={label} tabIndex={0} aria-describedby={id} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setActive(null)} onKeyDown={onKey} onBlur={() => setActive(null)}>
          {ticks.map((t) => <g key={t}><line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} className={t === 0 ? 'chart-base' : 'chart-grid'} /><text x={pad.left - 8} y={y(t) + 4} textAnchor="end">{compact(t)}</text></g>)}
          {rows.map((r, i) => i % every === 0 && <text key={i} x={x(i)} y={height - 6} textAnchor={kind === 'line' && i === 0 ? 'start' : kind === 'line' && i === rows.length - 1 ? 'end' : 'middle'}>{r.label}</text>)}
          {row && <line x1={x(active)} x2={x(active)} y1={pad.top} y2={pad.top + h} className="chart-cross" />}
          {kind === 'bar'
            ? rows.map((r, i) => {
              let from = 0;
              return series.map((s, n) => {
                const value = r[s.key] || 0;
                if (!value) return null;
                const [top, bottom] = [y(from + value), y(from)];
                from += value;
                const gap = n > 0 ? 2 : 0;
                const size = Math.max(1, bottom - top - gap);
                const radius = from === (stacked ? totals[i] : value) ? Math.min(4, bar / 2, size) : 0;
                const left = x(i) - bar / 2;
                return <path key={s.key} style={{ fill: `var(--chart-${s.color || 1})` }} opacity={active === null || active === i ? 1 : 0.55} d={`M${left},${bottom - gap}v${-(size - radius)}q0,${-radius} ${radius},${-radius}h${bar - 2 * radius}q${radius},0 ${radius},${radius}v${size - radius}z`} />;
              });
            })
            : series.map((s) => (
              <g key={s.key} style={{ '--c': s.muted ? 'var(--chart-muted)' : `var(--chart-${s.color || 1})` }}>
                {series.length === 1 && <path className="chart-area" d={`M${x(0)},${y(0)}${rows.map((r, i) => `L${x(i)},${y(r[s.key] || 0)}`).join('')}L${x(rows.length - 1)},${y(0)}z`} />}
                <polyline className="chart-line" points={rows.map((r, i) => `${x(i)},${y(r[s.key] || 0)}`).join(' ')} />
                {(row || rows.length === 1) && <circle className="chart-dot" cx={x(active ?? 0)} cy={y((row || rows[0])[s.key] || 0)} r="5" />}
              </g>
            ))}
        </svg>
        {row && (
          <div className={`chart-tip ${x(active) > width / 2 ? 'left' : ''}`} style={{ left: `${(x(active) / width) * 100}%` }}>
            <span>{row.full || row.label}</span>
            {series.map((s) => <div key={s.key}><i className={`chart-key ${s.muted ? 'muted-key' : ''}`} style={{ '--c': `var(--chart-${s.color || 1})` }} /><strong>{format(row[s.key] || 0)}</strong> {s.label}</div>)}
          </div>
        )}
      </div>
      <p id={id} className="sr-only" aria-live="polite">{row ? `${row.full || row.label}: ${series.map((s) => `${s.label} ${format(row[s.key] || 0)}`).join(', ')}` : tr('ისრებით გადახედეთ მნიშვნელობებს; სრული მონაცემი ცხრილშია', 'Use the arrow keys to read the values; the table has the full data')}</p>
    </div>
  );
};

/** ჰორიზონტალური სვეტები: რიცხვი ყოველთვის წერია. rows: [{ key, label, value, note }] */
export const BarList = ({ rows, format = number, color = 1, empty = tr('ამ პერიოდში მონაცემი არ არის', 'No data for this period') }) => {
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 0) || 1;
  if (!rows.length) return <p className="muted">{empty}</p>;
  return (
    <ul className="bar-list">
      {rows.map((r) => (
        <li key={r.key}>
          <span className="bar-label">{r.label}</span>
          <strong>{format(r.value)}{r.note && <small className="muted"> · {r.note}</small>}</strong>
          <span className="bar-track"><span style={{ width: `${Math.max(1, (Math.abs(r.value) / max) * 100)}%`, background: `var(--chart-${color})` }} /></span>
        </li>
      ))}
    </ul>
  );
};

/** ნაწილები მთელში, მაქსიმუმ 6: დანარჩენი „სხვა"-ში ერთიანდება. ფერი ჩანაწერს ეკუთვნის და არა რიგს (row.color) */
export const Donut = ({ rows, format = number, label }) => {
  const [active, setActive] = useState(null);
  const shown = rows.filter((r) => r.value > 0);
  if (!shown.length) return <p className="muted">{tr('ამ პერიოდში მონაცემი არ არის', 'No data for this period')}</p>;
  const parts = shown.length > 6 ? [...shown.slice(0, 5), { key: 'other', label: tr('სხვა', 'Other'), value: shown.slice(5).reduce((s, r) => s + r.value, 0) }] : shown;
  const total = parts.reduce((s, r) => s + r.value, 0);
  const share = (v) => percent(Math.round((v / total) * 1000) / 10);
  const [R, C] = [42, 2 * Math.PI * 42];
  let offset = 0;
  const current = parts.find((p) => p.key === active);
  return (
    <div className="donut">
      <svg viewBox="0 0 120 120" role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${share(p.value)}`).join(', ')}`}>
        {parts.map((p, i) => {
          const length = (p.value / total) * C;
          const gap = parts.length > 1 ? Math.min(2, length / 2) : 0;
          const arc = <circle key={p.key} cx="60" cy="60" r={R} fill="none" strokeWidth={active === p.key ? 18 : 15} strokeDasharray={`${length - gap} ${C - length + gap}`} strokeDashoffset={-offset} transform="rotate(-90 60 60)" style={{ stroke: `var(--chart-${p.color || i + 1})` }} onPointerEnter={() => setActive(p.key)} onPointerLeave={() => setActive(null)} />;
          offset += length;
          return arc;
        })}
        <text x="60" y="58" textAnchor="middle" className="donut-value">{current ? share(current.value) : compact(total)}</text>
        <text x="60" y="72" textAnchor="middle">{current ? format(current.value) : tr('სულ', 'Total')}</text>
      </svg>
      <ul>{parts.map((p, i) => <li key={p.key} className={active === p.key ? 'active' : ''} onPointerEnter={() => setActive(p.key)} onPointerLeave={() => setActive(null)}><span className="chart-key" style={{ '--c': `var(--chart-${p.color || i + 1})` }} /><span>{p.label}</span><strong>{format(p.value)}</strong><small className="muted">{share(p.value)}</small></li>)}</ul>
    </div>
  );
};

/** ბარათი ცხრილის ხედით. table: { head: [..], rows: [[..]] } */
export const ChartCard = ({ title, hint, table, children, wide }) => {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={`card card-pad chart-card ${wide ? 'wide' : ''}`}>
      <header>
        <div><h2 className="card-title">{title}</h2>{hint && <p className="field-hint">{hint}</p>}</div>
        {table?.rows.length > 0 && <button type="button" className="btn btn-ghost btn-sm" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>{asTable ? tr('გრაფიკი', 'Chart') : tr('ცხრილი', 'Table')}</button>}
      </header>
      {asTable && table ? (
        <div className="table-wrap chart-table"><table className="table"><thead><tr>{table.head.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((c, n) => <td key={n}>{c}</td>)}</tr>)}</tbody></table></div>
      ) : children}
    </section>
  );
};

/** მაჩვენებელი წინა პერიოდთან შედარებით. metric: { value, previous, difference, percent } ან რიცხვი; good — ზრდა კარგია ('up'), ცუდია ('down') ან ნეიტრალურია */
export const Kpi = ({ label, hint, metric, format = number, good = 'up' }) => {
  const compared = metric !== null && typeof metric === 'object';
  const value = compared ? metric.value : metric;
  const up = compared && metric.difference > 0;
  // პროცენტის ცვლილება პუნქტებშია: 85%-დან 70%-მდე არის -15 პუნქტი და არა -17.6%
  const points = format === percent;
  const tone = !compared || !metric.difference || good === 'none' ? '' : up === (good === 'up') ? 'positive' : 'negative';
  return (
    <div className="card kpi" title={hint}>
      <span>{label}</span>
      <strong>{value === null || value === undefined ? '-' : format(value)}</strong>
      {compared && <small className={tone}>{metric.difference === 0 ? tr('უცვლელი', 'No change') : `${up ? '▲' : '▼'} ${points ? `${up ? '+' : '-'}${number(Math.abs(metric.difference))} ${tr('პუნქტი', 'points')}` : `${metric.percent === null ? tr('ახალი', 'New') : `${number(Math.abs(metric.percent))}%`} (${up ? '+' : '-'}${format(Math.abs(metric.difference))})`}`}</small>}
      {hint && <em>{hint}</em>}
    </div>
  );
};
