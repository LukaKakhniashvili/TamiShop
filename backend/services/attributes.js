/*
 * კატეგორიის მახასიათებლები — ერთადერთი ადგილი, სადაც განისაზღვრება მემკვიდრეობა, მნიშვნელობის წესები და ჩვენების ფორმა.
 *
 *   განმარტება    Category.filterConfiguration: სახელი, ტიპი, ერთეული, დასაშვები მნიშვნელობები და სად ჩანს
 *   მნიშვნელობა   Product.attributes: { key, value, valueEn }; რამდენიმე მნიშვნელობა — რამდენიმე ჩანაწერი ერთი key-თ
 *   ვარიანტი      თუ აქტიურ ვარიანტებს იგივე თვისება აქვს, მოქმედებს ვარიანტების მნიშვნელობები: ფილტრი ვერ დაჰპირდება
 *                 ფერს ან ზომას, რომლის ყიდვაც შეუძლებელია
 *
 * ბაზას არ ეხება: კატეგორიების ხე ამ მოდულს იყენებს და არა პირიქით.
 */
const TYPES = ['text', 'number', 'boolean', 'single', 'multi', 'range'];
const LISTED = ['single', 'multi'];
const NUMERIC = ['number', 'range'];
/** ქვეკატეგორია მშობლის მახასიათებელს მხოლოდ ამ ველებს უცვლის; სახელი, ტიპი და მნიშვნელობები ყოველთვის წყაროსია */
const OVERRIDABLE = ['isActive', 'required', 'filterable', 'searchable', 'showInDetails', 'showOnCard', 'order', 'filterOrder', 'cardOrder', 'cardSuffix', 'cardSuffixEn'];
const DEFAULT_CARD_LIMIT = 3;
const MAX_CARD_LIMIT = 5;

const attributeKey = (value) => String(value ?? '').trim().toLowerCase().replace(/[\s.$]+/g, '-');
/** „256GB" და „256 gb" ერთი და იგივე მნიშვნელობაა */
const sameKey = (value) => String(value ?? '').toLowerCase().replace(/\s+/g, '');

// ---------------------------------------------------------------- მემკვიდრეობა

/** შენახული ჩანაწერი → სრული განმარტება. ძველ ჩანაწერს მხოლოდ key, label და unit აქვს: ის აქტიური ტექსტური ფილტრია, როგორც აქამდე */
const definitionOf = (raw, index) => {
  const order = raw.order ?? index;
  return {
    key: raw.key,
    label: raw.label || raw.key,
    labelEn: raw.labelEn || '',
    type: TYPES.includes(raw.type) ? raw.type : 'text',
    unit: raw.unit || '',
    unitEn: raw.unitEn || '',
    values: (raw.values || []).map((v) => ({ value: v.value, valueEn: v.valueEn || '' })),
    min: raw.min ?? null,
    max: raw.max ?? null,
    isActive: raw.isActive !== false,
    required: Boolean(raw.required),
    filterable: raw.filterable ?? true,
    searchable: raw.searchable ?? true,
    showInDetails: Boolean(raw.showInDetails),
    showOnCard: Boolean(raw.showOnCard),
    order,
    filterOrder: raw.filterOrder ?? order,
    cardOrder: raw.cardOrder ?? order,
    cardSuffix: raw.cardSuffix || '',
    cardSuffixEn: raw.cardSuffixEn || '',
  };
};
const ownFields = (raw) => Object.fromEntries(OVERRIDABLE.filter((f) => raw[f] !== undefined && raw[f] !== null).map((f) => [f, raw[f]]));
const ordered = (field) => (a, b) => a[field] - b[field];

/**
 * გზა მთავარი კატეგორიიდან თვითონ კატეგორიამდე → მოქმედი მახასიათებლები. დამატებით:
 *   source — სად არის განსაზღვრული; inherited — მშობლიდან მოდის; overrides — რა შეცვალა ამ კატეგორიამ
 * მშობელში გამორთული ქვეკატეგორიაში ვერ ჩაირთვება. წყაროს გარეშე დარჩენილი გადაფარვა (მშობელში წაიშალა) უგულებელყოფილია.
 */
const mergeAttributes = (path) => {
  const map = new Map();
  path.forEach((category, depth) => {
    const last = depth === path.length - 1;
    (category.filterConfiguration || []).forEach((raw) => {
      const parent = map.get(raw.key);
      if (parent && parent.source !== category) {
        const own = ownFields(raw);
        // ძველ ჩანაწერს გადაფარვის ნიშანი არ აქვს: მისი სახელი და ერთეული აქამდეც ცვლიდა მშობლისას
        const names = raw.override ? {} : Object.fromEntries(['label', 'labelEn', 'unit'].filter((f) => raw[f]).map((f) => [f, raw[f]]));
        map.set(raw.key, { ...parent, ...names, ...own, isActive: parent.isActive && own.isActive !== false, overrides: last ? own : {} });
      } else if (!parent && !raw.override) map.set(raw.key, { ...definitionOf(raw, map.size), source: category, overrides: {} });
    });
  });
  const self = path.at(-1);
  return [...map.values()]
    .map(({ source, ...a }) => ({ ...a, sourceId: source._id, sourceName: source.name, inherited: source !== self }))
    .sort(ordered('order'));
};
/** ბარათზე რამდენი მახასიათებელი ჩანს: უახლოესი მითითებული მნიშვნელობა გზაზე */
const cardLimitOf = (path) => path.reduce((limit, c) => c.cardSpecLimit ?? limit, DEFAULT_CARD_LIMIT);

const activeAttributes = (attributes) => attributes.filter((a) => a.isActive);
const filterAttributes = (attributes) => attributes.filter((a) => a.isActive && a.filterable).sort(ordered('filterOrder'));
const cardAttributes = (attributes) => attributes.filter((a) => a.isActive && a.showOnCard).sort(ordered('cardOrder'));

// ---------------------------------------------------------------- მნიშვნელობები

const BOOLEAN = new Map([['true', 'true'], ['yes', 'true'], ['კი', 'true'], ['1', 'true'], ['false', 'false'], ['no', 'false'], ['არა', 'false'], ['0', 'false']]);
const NUMBER = String.raw`-?\d+(?:[.,]\d+)?`;
const RANGE = new RegExp(String.raw`^(${NUMBER})(?:\s*[-\u2013\u2014]\s*(${NUMBER}))?$`);
const toNumber = (value) => Number(String(value).replace(',', '.'));
const withoutUnit = (value, def) => {
  for (const unit of [def.unit, def.unitEn].filter(Boolean)) if (sameKey(value).endsWith(sameKey(unit)) && /\d\s*\D+$/.test(value)) return value.trim().slice(0, value.trim().length - unit.length).trim();
  return value.trim();
};

/** მნიშვნელობა განმარტების მიხედვით → { value, valueEn } შესანახი ფორმით ან { issue: [კოდი, პარამეტრები] } */
const canonicalValue = (def, row) => {
  const value = String(row.value ?? '').trim();
  const fail = (code, params = {}) => ({ issue: [code, { label: def.label, value: value.slice(0, 60), ...params }] });
  if (LISTED.includes(def.type)) {
    const found = def.values.find((v) => sameKey(v.value) === sameKey(value)) || def.values.find((v) => v.valueEn && sameKey(v.valueEn) === sameKey(value));
    return found ? { value: found.value, valueEn: found.valueEn } : fail('ATTRIBUTE_VALUE', { values: def.values.slice(0, 15).map((v) => v.value).join(', ') });
  }
  if (def.type === 'boolean') {
    const known = BOOLEAN.get(value.toLowerCase());
    return known ? { value: known, valueEn: '' } : fail('ATTRIBUTE_BOOLEAN');
  }
  if (NUMERIC.includes(def.type)) {
    const parts = RANGE.exec(withoutUnit(value, def));
    if (!parts || (parts[2] !== undefined && def.type === 'number')) return fail(def.type === 'number' ? 'ATTRIBUTE_NUMBER' : 'ATTRIBUTE_RANGE');
    const low = toNumber(parts[1]);
    const high = parts[2] === undefined ? low : toNumber(parts[2]);
    if (low > high) return fail('ATTRIBUTE_RANGE');
    if ((def.min !== null && low < def.min) || (def.max !== null && high > def.max)) return fail('ATTRIBUTE_LIMITS', { limits: `${def.min ?? '…'} - ${def.max ?? '…'}` });
    return { value: low === high ? String(low) : `${low}-${high}`, valueEn: '' };
  }
  return value ? { value, valueEn: String(row.valueEn ?? '').trim() } : fail('ATTRIBUTE_VALUE', { values: '' });
};
/** [ქვედა, ზედა] საზღვარი რიცხვითი ფილტრისთვის */
const boundsOf = (value) => {
  const [, low, high] = RANGE.exec(value) || [];
  return low === undefined ? null : [toNumber(low), toNumber(high ?? low)];
};

const byConfiguredOrder = (def) => {
  const position = new Map(def.values.map((v, i) => [v.value, i]));
  return (a, b) => {
    const [x, y] = [a, b].map((v) => position.get(v.value) ?? Infinity);
    if (x !== y) return x - y;
    if (NUMERIC.includes(def.type)) return (boundsOf(a.value)?.[0] ?? 0) - (boundsOf(b.value)?.[0] ?? 0);
    return a.value.localeCompare(b.value, 'ka', { numeric: true });
  };
};

/**
 * პროდუქტის მოქმედი მნიშვნელობები ერთი მახასიათებლისთვის. მნიშვნელობა, რომელიც განმარტებას აღარ შეესაბამება, ბაზაში რჩება, მაგრამ
 * არსად ჩანს; ვარიანტის რეალური მნიშვნელობა ჩანს მაშინაც, თუ სიაში ჯერ არ არის.
 */
const valuesOf = (product, def) => {
  const own = (product.attributes || []).filter((a) => a.key === def.key);
  const options = (product.variants || []).filter((v) => v.isActive !== false).flatMap((v) => (v.options || []).filter((o) => attributeKey(o.key) === def.key));
  const result = new Map();
  for (const row of options.length ? options : own) {
    const canonical = canonicalValue(def, row);
    const value = canonical.issue ? (options.length && !NUMERIC.includes(def.type) && def.type !== 'boolean' ? { value: String(row.value).trim(), valueEn: row.valueEn || '' } : null) : canonical;
    if (value) result.set(value.value, { value: value.value, valueEn: value.valueEn || result.get(value.value)?.valueEn || '' });
  }
  return [...result.values()].sort(byConfiguredOrder(def));
};

// ---------------------------------------------------------------- ჩვენება

const YES_NO = { true: ['კი', 'Yes'], false: ['არა', 'No'] };
const joinUnit = (value, unit) => (!unit || sameKey(value).endsWith(sameKey(unit)) ? value : `${value}${/^[%°"″']/.test(unit) ? '' : ' '}${unit}`);
/** { value, valueEn } ერთეულით; valueEn ცარიელია, თუ ქართულისგან არ განსხვავდება */
const displayValue = (def, { value, valueEn }) => {
  if (def.type === 'boolean') return { value: YES_NO[value][0], valueEn: YES_NO[value][1] };
  const ka = joinUnit(value.replace(/^(-?[\d.]+)-(?=[\d-])/, NUMERIC.includes(def.type) ? '$1 - ' : '$&'), def.unit);
  const en = joinUnit(valueEn || (NUMERIC.includes(def.type) ? value.replace(/^(-?[\d.]+)-(?=[\d-])/, '$1 - ') : value), def.unitEn || def.unit);
  return { value: ka, valueEn: en === ka ? '' : en };
};

/** მნიშვნელობა, რომელიც მყიდველს არაფერს ეუბნება */
const MEANINGLESS = /^(?:[-\u2013\u2014.?/\s]*|n\/?a|none|null|undefined|unknown|უცნობია|არ არის მითითებული)$/i;
const compact = (list) => {
  // 128 GB / 256 GB → 128 / 256 GB
  const parts = list.map((v) => /^(\d[\d.]*) (\D+)$/.exec(v));
  const shared = list.length > 1 && parts.every((p) => p && p[2] === parts[0][2]);
  const shown = shared ? parts.map((p) => p[1]) : list;
  const text = shown.length > 3 ? `${shown.slice(0, 2).join(' / ')} +${shown.length - 2}` : shown.join(' / ');
  return shared ? `${text} ${parts[0][2]}` : text;
};
const withSuffix = (text, suffix) => (!suffix || text.toLowerCase().endsWith(suffix.toLowerCase()) ? text : `${text} ${suffix}`);

/** ბარათის სტრიქონი: [{ key, value, valueEn }] კონფიგურაციის თანმიმდევრობით; ცარიელი გამოტოვებულია, ერთი და იგივე ტექსტი არ მეორდება */
const cardSpecsOf = (product, attributes, limit) => {
  const result = [];
  for (const def of cardAttributes(attributes)) {
    if (result.length >= limit) break;
    const values = valuesOf(product, def).filter((v) => !MEANINGLESS.test(v.value));
    if (!values.length || (def.type === 'boolean' && values[0].value !== 'true')) continue; // „წყალგამძლე" ჩანს მხოლოდ დადებითი პასუხისას
    const shown = values.map((v) => displayValue(def, v));
    const [value, valueEn] =
      def.type === 'boolean' ? [def.label, def.labelEn || def.label] : [withSuffix(compact(shown.map((v) => v.value)), def.cardSuffix), withSuffix(compact(shown.map((v) => v.valueEn || v.value)), def.cardSuffixEn || def.cardSuffix)];
    if (!result.some((r) => r.value === value)) result.push({ key: def.key, value, valueEn: valueEn === value ? '' : valueEn });
  }
  return result;
};
/** პროდუქტის გვერდი. თუ იგივე სახელი თავისუფალ მახასიათებლებში უკვე წერია, მეორედ არ ჩანს */
const detailsOf = (product, attributes) => {
  const written = new Set((product.specifications || []).flatMap((s) => [s.key, s.keyEn]).filter(Boolean).map(sameKey));
  return attributes
    .filter((a) => a.isActive && a.showInDetails && !written.has(sameKey(a.label)) && !(a.labelEn && written.has(sameKey(a.labelEn))))
    .flatMap((def) => {
      const shown = valuesOf(product, def).filter((v) => !MEANINGLESS.test(v.value)).map((v) => displayValue(def, v));
      return shown.length ? [{ key: def.key, label: def.label, labelEn: def.labelEn, value: shown.map((v) => v.value).join(', '), valueEn: shown.map((v) => v.valueEn || v.value).join(', ') }] : [];
    });
};

/** ფილტრის ჩანაწერები (Product.facets): v — უცვლელი იდენტიფიკატორი, n და x — რიცხვითი საზღვრები */
const facetsOf = (product, attributes) =>
  activeAttributes(attributes).flatMap((def) =>
    valuesOf(product, def).map(({ value, valueEn }) => {
      const bounds = NUMERIC.includes(def.type) ? boundsOf(value) : null;
      return { k: def.key, v: value, vEn: valueEn, ...(bounds ? { n: bounds[0], x: bounds[1] } : {}) };
    })
  );
/** საძიებო ტექსტები: სახელი და მნიშვნელობები ორ ენაზე, მხოლოდ შევსებული მახასიათებლებისთვის */
const searchTextsOf = (product, attributes) => {
  const configured = new Set(attributes.map((a) => a.key));
  // ვარიანტის თვისება, რომელიც კატეგორიის მახასიათებლებში არ არის, მაინც იძებნება
  const options = (product.variants || []).filter((v) => v.isActive !== false).flatMap((v) => (v.options || []).filter((o) => !configured.has(attributeKey(o.key))));
  const texts = activeAttributes(attributes).filter((a) => a.searchable).flatMap((def) => {
    const values = valuesOf(product, def);
    if (!values.length || (def.type === 'boolean' && values[0].value !== 'true')) return [];
    return [def.label, def.labelEn, ...(def.type === 'boolean' ? [] : values.flatMap((v) => Object.values(displayValue(def, v))))];
  });
  return [...texts, ...options.flatMap((o) => [o.key, o.keyEn, o.value, o.valueEn])];
};

// ---------------------------------------------------------------- პროდუქტის შემოწმება

const rowKey = (a) => JSON.stringify([a.key, a.value, a.valueEn || '']);
/**
 * პროდუქტის მნიშვნელობების შემოწმება კატეგორიის წესებით; სწორს შესანახ ფორმაში ცვლის. before — მდგომარეობა ცვლილებამდე.
 * უკვე შენახული და უცვლელი მნიშვნელობა ყოველთვის რჩება, თუნდაც კატეგორიას აღარ შეესაბამებოდეს: ჩუმად არაფერი იშლება.
 * აბრუნებს პრობლემებს: [[კოდი, პარამეტრები]].
 */
const checkProductAttributes = (product, before, tree) => {
  const stored = new Set((before?.attributes || []).map(rowKey));
  const rows = (product.attributes || []).map((a) => ({ key: attributeKey(a.key), value: a.value, valueEn: a.valueEn || '' }));
  const changed = product.isNew || String(before?.category || '') !== String(product.category?._id || product.category || '') || rows.length !== stored.size || rows.some((r) => !stored.has(rowKey(r)));
  if (!changed) return [];
  const defs = new Map(tree.attributes(product.category?._id || product.category).map((a) => [a.key, a]));
  const issues = [];
  const seen = new Map();
  const result = [];
  for (const row of rows) {
    const def = defs.get(row.key);
    if (stored.has(rowKey(row)) && (!def || !def.isActive || canonicalValue(def, row).issue)) {
      result.push(row);
      continue;
    }
    if (!def) issues.push(['ATTRIBUTE_UNKNOWN', { key: row.key }]);
    else if (!def.isActive) issues.push(['ATTRIBUTE_INACTIVE', { label: def.label }]);
    else {
      const value = canonicalValue(def, row);
      if (value.issue) {
        issues.push(value.issue);
        continue;
      }
      const values = seen.get(def.key) || new Set();
      seen.set(def.key, values);
      if (values.has(value.value)) continue; // იგივე მნიშვნელობა მეორედ
      if (values.size && !['multi', 'text'].includes(def.type)) issues.push(['ATTRIBUTE_SINGLE', { label: def.label }]);
      values.add(value.value);
      result.push({ key: def.key, ...value });
    }
  }
  if (issues.length) return issues;
  const missing = [...defs.values()].filter((d) => d.isActive && d.required && !valuesOf({ attributes: result, variants: product.variants }, d).length);
  if (missing.length) return [['ATTRIBUTE_REQUIRED', { labels: missing.map((d) => d.label).join(', ') }]];
  product.attributes = result;
  return [];
};

module.exports = {
  TYPES, LISTED, NUMERIC, OVERRIDABLE, DEFAULT_CARD_LIMIT, MAX_CARD_LIMIT, attributeKey, sameKey, definitionOf, mergeAttributes, cardLimitOf, filterAttributes,
  canonicalValue, valuesOf, displayValue, byConfiguredOrder, cardSpecsOf, detailsOf, facetsOf, searchTextsOf, checkProductAttributes,
};
