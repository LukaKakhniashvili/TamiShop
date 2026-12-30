const { escapeRegex, toId } = require('../utils/helpers');
const { normalizeSku } = require('./sku');
const { stripHtml } = require('../utils/sanitize');

/*
 * ძიება. ინდექსი პროდუქტშივე ინახება (services/productService.js ავსებს), ამიტომ ფილტრებთან, დალაგებასა და გვერდებთან ერთად
 * ერთ მოთხოვნაში მუშაობს. ორივე ენა ყოველთვის იძებნება, საიტის ენის მიუხედავად.
 *
 *   search.names    სახელები ზუსტი დამთხვევისთვის
 *   search.title    სახელები            search.group   ბრენდი, კატეგორიების სრული გზა და მათი სინონიმები
 *   search.detail   მახასიათებლები და უპირატესობები   search.body   აღწერა
 *   searchText      body-ს გარდა ყველაფერი და SKU-ები
 *
 * რაოდენობები, რეზერვები და ძველი კლასიფიკაცია ინდექსში არ ხვდება (EXCLUDED_SPECS).
 */
const LIMITS = { words: 8, query: 100, text: 12_000, body: 20_000 };
const NO_MATCH = toId('000000000000000000000000');

/** მცირე ასოები, პუნქტუაციის გარეშე, ერთი შორისით. ათწილადის წერტილი რჩება: 6.1 */
const normalize = (value) =>
  String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[^\p{L}\p{M}\p{N}.+#]+/gu, ' ')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
/** დამატებითი ფორმები: WH-1000XM5 → wh1000xm5, 256 GB → 256gb */
const expand = (value) => {
  const text = normalize(value);
  const joined = String(value ?? '').normalize('NFKC').toLowerCase().split(/[\s,;:()]+/).filter((w) => /[\p{L}\p{N}][-_/.'’][\p{L}\p{N}]/u.test(w) && !/^[\d.,]+$/.test(w)).map((w) => w.replace(/[^\p{L}\p{M}\p{N}]+/gu, ''));
  const units = [...text.matchAll(/(?<=^|\s)(\d+(?:\.\d+)?) (\p{L}{1,3})(?=\s|$)/gu)].map((m) => m[1] + m[2]);
  return [...new Set([text, ...joined, ...units])].filter(Boolean).join(' ');
};

/** ძველი კლასიფიკაცია, ბრენდის ძველი სახელი, კოდი და მარაგი თავისუფალი მახასიათებლებიდან: მოქმედი მონაცემები ცალკე იძებნება */
const EXCLUDED_SPECS = new Set(['ბრენდი', 'brand', 'კატეგორია', 'category', 'ქვეკატეგორია', 'subcategory', 'კოდი', 'code', 'item code', 'პროდუქტის კოდი', 'არტიკული', 'sku', 'მარაგი', 'stock', 'რაოდენობა', 'quantity']);
const excluded = (spec) => [spec.key, spec.keyEn].some((k) => EXCLUDED_SPECS.has(normalize(k)));

const join = (parts, limit) => [...new Set(parts.flat().filter(Boolean).map((p) => expand(p)))].join(' ').slice(0, limit);
/** categories — კატეგორიის გზა; attributes — მახასიათებლების ტექსტები */
const searchFields = (product, { brandName, categories, attributes }) => {
  const title = join([product.name, product.nameEn], 1000);
  const group = join([brandName, ...categories.flatMap((c) => [c.name, c.nameEn, ...(c.searchAliases || []).flatMap((a) => [a.text, a.textEn])])], 3000);
  const specs = (product.specifications || []).filter((s) => !excluded(s)).flatMap((s) => [s.value, s.valueEn]);
  const detail = join([attributes, (product.features || []).flatMap((f) => [f.text, f.textEn]), specs], 8000);
  const skus = join([product.sku, (product.variants || []).map((v) => v.sku)], 3000);
  return {
    search: {
      names: [...new Set([product.name, product.nameEn].map(normalize).filter(Boolean))],
      title, group, detail,
      body: join([product.shortDescription, product.shortDescriptionEn, stripHtml(product.description), stripHtml(product.descriptionEn)], LIMITS.body),
    },
    searchText: [title, skus, group, detail].filter(Boolean).join(' ').slice(0, LIMITS.text),
  };
};

const wordsOf = (query) => normalize(String(query ?? '').slice(0, LIMITS.query)).split(' ').filter(Boolean).slice(0, LIMITS.words);

/** MongoDB პირობა: ყველა სიტყვა (ნაწილობრივაც) უნდა მოიძებნოს. ცარიელი ძიება — null; მხოლოდ სიმბოლოები — არაფერი */
const searchCondition = (query) => {
  if (typeof query !== 'string' || !query.trim()) return null;
  const words = wordsOf(query);
  if (!words.length) return { _id: NO_MATCH };
  return {
    $and: words.map((w) => {
      const re = { $regex: escapeRegex(w) };
      const loose = { ...re, $options: 'i' };
      // ჯერ გადაუთვლელ ჩანაწერს (reindex:search-მდე) სახელი და აღწერა პირდაპირ მოწმდება
      return { $or: [{ searchText: re }, { 'search.body': re }, { name: loose }, { nameEn: loose }, { search: { $exists: false }, $or: [{ searchText: loose }, { description: loose }, { descriptionEn: loose }] }] };
    }),
  };
};

/**
 * რელევანტურობა (მცირე უკეთესია): 0 — ზუსტი SKU, 1 — ზუსტი სახელი, 2-4 — სახელი: დასაწყისი, ფრაზა, ყველა სიტყვა,
 * 5 — ბრენდი და კატეგორია, 6 — მახასიათებლები და უპირატესობები, 7 — აღწერა.
 */
const rankStage = (query) => {
  const words = wordsOf(query);
  const phrase = words.join(' ');
  const sku = { $literal: normalizeSku(query) };
  const field = (path, fallback = '') => ({ $ifNull: [path, fallback] });
  const title = field('$search.title', { $toLower: { $concat: ['$name', ' ', field('$nameEn')] } });
  const [group, detail] = [field('$search.group'), field('$search.detail', field('$searchText'))];
  const position = (source, text) => ({ $indexOfCP: [source, { $literal: text }] });
  const all = (...sources) => ({ $and: words.map((w) => ({ $or: sources.map((s) => ({ $gte: [position(s, w), 0] })) })) });
  const names = field('$search.names', []);
  return {
    $addFields: {
      relevance: {
        $switch: {
          branches: [
            { case: { $or: [{ $eq: ['$sku', sku] }, { $in: [sku, field('$variants.sku', [])] }] }, then: 0 },
            { case: { $in: [{ $literal: phrase }, names] }, then: 1 },
            { case: { $anyElementTrue: [{ $map: { input: names, as: 'n', in: { $eq: [position('$$n', phrase), 0] } } }] }, then: 2 },
            { case: { $gte: [position(title, phrase), 0] }, then: 3 },
            { case: all(title), then: 4 },
            { case: all(title, group), then: 5 },
            { case: all(title, group, detail), then: 6 },
          ],
          default: 7,
        },
      },
    },
  };
};

module.exports = { normalize, expand, searchFields, searchCondition, rankStage, wordsOf };
