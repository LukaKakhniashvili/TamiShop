/*
 * საწყისი მახასიათებლები და ფილტრები: შემოთავაზება მიმდინარე კატალოგის მიხედვით (utils/seedAttributes.js). მაღაზია მათზე არ არის
 * დამოკიდებული — ყველაფერი პანელიდან იცვლება.
 *
 * ზომის ფილტრი სამოსსა და ფეხსაცმელს განზრახ არ აქვს: ძველი ტექსტი „S, M, L" არ ადასტურებს, რომ ზომის ყიდვა შესაძლებელია.
 */
const COLORS = [['შავი', 'Black'], ['თეთრი', 'White'], ['ნაცრისფერი', 'Gray'], ['ვერცხლისფერი', 'Silver'], ['ოქროსფერი', 'Gold'], ['ლურჯი', 'Blue'], ['წითელი', 'Red'], ['ყვითელი', 'Yellow'], ['ვარდისფერი', 'Pink']];
const RAM = [['4 GB'], ['6 GB'], ['8 GB'], ['12 GB'], ['16 GB'], ['32 GB'], ['64 GB']];
const STORAGE = [['64 GB'], ['128 GB'], ['256 GB'], ['512 GB'], ['1 TB'], ['2 TB']];
const FABRIC = [['ბამბა', 'Cotton'], ['სელი', 'Linen'], ['პოლიესტერი', 'Polyester'], ['ვისკოზა', 'Viscose']];
const LEATHER = [['ნატურალური ტყავი', 'Genuine leather'], ['ეკო-ტყავი', 'Faux leather']];

const ram = (type) => ({ id: 'ram', key: 'ოპერატიული-მეხსიერება', label: 'ოპერატიული მეხსიერება', labelEn: 'RAM', type, values: RAM, showOnCard: true, cardSuffix: 'RAM' });
const storage = (type) => ({ id: 'storage', key: 'შიდა-მეხსიერება', label: 'შიდა მეხსიერება', labelEn: 'Storage', type, values: STORAGE, showOnCard: true });
// key ვარიანტის თვისების სახელს უნდა ემთხვეოდეს, რომ ვარიანტის ფერიც იფილტრებოდეს
const color = (extra) => ({ id: 'color', key: 'ფერი', label: 'ფერი', labelEn: 'Color', type: 'multi', values: COLORS, ...extra });
const material = (values) => ({ id: 'mat', key: 'მასალა', label: 'მასალა', labelEn: 'Material', type: 'multi', values, showOnCard: true });

/** categories: slug-ები უპირატესობის მიხედვით; თანმიმდევრობა — ფილტრისა და ბარათის რიგითობა */
const CATEGORIES = [
  { slugs: ['smartphones', 'სმარტფონები'], attributes: [ram('multi'), storage('multi'), color()] },
  { slugs: ['laptops'], attributes: [{ id: 'cpu', key: 'პროცესორი', label: 'პროცესორი', labelEn: 'Processor', type: 'single', values: [['Intel Core i5'], ['Intel Core i7'], ['Intel Core i9'], ['Apple M1 Pro']], showOnCard: true }, ram('single'), storage('single')] },
  { slugs: ['wireless-headphones'], attributes: [{ id: 'type', key: 'ტიპი', label: 'ტიპი', labelEn: 'Type', type: 'single', values: [['ყურზე ჩამოსაცმელი', 'Over-ear'], ['ყურში ჩასადები', 'In-ear'], ['კისრის კაბელით', 'Neckband']], showOnCard: true }, color({ showOnCard: true })] },
  { slugs: ['apparel'], attributes: [material(FABRIC), color({ showOnCard: true })] },
  { slugs: ['shoes'], attributes: [color({ showOnCard: true })] },
  { slugs: ['watches'], attributes: [{ id: 'move', key: 'მექანიზმი', label: 'მექანიზმი', labelEn: 'Movement', type: 'single', values: [['ავტომატური', 'Automatic'], ['კვარცი', 'Quartz'], ['მექანიკური', 'Mechanical']], showOnCard: true }, { id: 'strap', key: 'სამაჯურის-მასალა', label: 'სამაჯურის მასალა', labelEn: 'Strap material', type: 'single', values: [['უჟანგავი ფოლადი', 'Stainless steel'], ['ნატურალური ტყავი', 'Genuine leather']], showOnCard: true }] },
  { slugs: ['bags'], attributes: [material(LEATHER), color({ showOnCard: true })] },
  {
    slugs: ['fragrances'],
    attributes: [
      { id: 'vol', key: 'მოცულობა', label: 'მოცულობა', labelEn: 'Volume', type: 'number', unit: 'მლ', unitEn: 'ml', min: 0, showOnCard: true },
      { id: 'conc', key: 'კონცენტრაცია', label: 'კონცენტრაცია', labelEn: 'Concentration', type: 'single', values: [['Eau de Parfum'], ['Eau de Toilette'], ['Eau de Cologne']], showOnCard: true },
      { id: 'gender', key: 'სქესი', label: 'სქესი', labelEn: 'For', type: 'single', values: [['ქალის', "Women's"], ['მამაკაცის', "Men's"], ['უნისექს', 'Unisex']] },
      { id: 'fam', key: 'არომატის-ოჯახი', label: 'არომატის ოჯახი', labelEn: 'Fragrance family', type: 'single', values: [['ყვავილოვანი', 'Floral'], ['აღმოსავლური-ყვავილოვანი', 'Oriental floral'], ['ციტრუსოვანი-არომატული', 'Citrus aromatic']] },
    ],
  },
];

/** სინონიმები სიტყვებისთვის, რომლებიც მხოლოდ ძველ კლასიფიკაციაში ეწერა, მაგრამ მიმდინარე კატეგორიასაც სწორად აღწერს */
const ALIASES = [
  { slugs: ['fragrances'], aliases: [{ text: 'პარფიუმერია', textEn: 'Perfumes' }] },
  { slugs: ['kitchen-accessories'], aliases: [{ text: 'სამზარეულოს ხელსაწყოები', textEn: 'Kitchen tools' }] },
  { slugs: ['womens-footwear'], aliases: [{ text: 'ქალის ფეხსაცმელი', textEn: "Women's shoes" }] },
];

/** შემოწმებული მნიშვნელობები SKU-ით (87 მნიშვნელობა, 33 პროდუქტი); გასაღები — attributes[].id */
const VALUES = {
  'ARG-000001': { type: ['ყურზე ჩამოსაცმელი'], color: ['ვერცხლისფერი'] },
  'ARG-000003': { color: ['თეთრი'], mat: ['ბამბა'] },
  'SM': { ram: ['12 GB'], storage: ['256 GB'], color: ['შავი'] },
  'ARG-000005': { storage: ['256 GB'], color: ['ლურჯი'] },
  'ARG-000006': { ram: ['8 GB', '12 GB'], storage: ['128 GB', '256 GB', '512 GB'] },
  'ARG-000007': { ram: ['8 GB'], storage: ['128 GB'], color: ['ლურჯი'] },
  'ARG-000010': { type: ['ყურში ჩასადები'], color: ['თეთრი'] },
  'ARG-000011': { type: ['კისრის კაბელით'], color: ['ყვითელი'] },
  'ARG-000013': { cpu: ['Apple M1 Pro'], ram: ['16 GB'], storage: ['512 GB'] },
  'ARG-000014': { cpu: ['Intel Core i9'], ram: ['32 GB'], storage: ['1 TB'] },
  'ARG-000015': { cpu: ['Intel Core i7'], ram: ['16 GB'], storage: ['1 TB'] },
  'ARG-000016': { cpu: ['Intel Core i7'], ram: ['16 GB'], storage: ['512 GB'] },
  'ARG-000017': { cpu: ['Intel Core i7'], ram: ['8 GB'], storage: ['256 GB'] },
  'ARG-000018': { color: ['ლურჯი', 'შავი'], mat: ['ბამბა'] },
  'ARG-000019': { color: ['წითელი', 'შავი'], mat: ['ბამბა'] },
  'ARG-000020': { color: ['შავი', 'თეთრი'], mat: ['პოლიესტერი', 'ვისკოზა'] },
  'ARG-000021': { color: ['ნაცრისფერი'], mat: ['სელი', 'ბამბა'] },
  'ARG-000022': { color: ['შავი'], mat: ['პოლიესტერი'] },
  'ARG-000023': { color: ['თეთრი', 'ვარდისფერი'], mat: ['ბამბა'] },
  'ARG-000024': { color: ['წითელი', 'შავი', 'თეთრი'] },
  'ARG-000026': { color: ['თეთრი', 'წითელი'] },
  'ARG-000027': { color: ['შავი'] },
  'ARG-000028': { color: ['ოქროსფერი'] },
  'ARG-000029': { move: ['ავტომატური'], strap: ['უჟანგავი ფოლადი'] },
  'ARG-000030': { move: ['კვარცი'], strap: ['ნატურალური ტყავი'] },
  'ARG-000031': { move: ['კვარცი'] },
  'ARG-000032': { mat: ['ნატურალური ტყავი'] },
  'ARG-000033': { color: ['შავი'], mat: ['ეკო-ტყავი'] },
  'ARG-000034': { color: ['თეთრი'], mat: ['ეკო-ტყავი'] },
  'ARG-000052': { conc: ['Eau de Parfum'], gender: ['ქალის'], vol: ['100'], fam: ['აღმოსავლური-ყვავილოვანი'] },
  'ARG-000053': { conc: ['Eau de Parfum'], gender: ['ქალის'], vol: ['100'], fam: ['ყვავილოვანი'] },
  'ARG-000054': { conc: ['Eau de Toilette'], gender: ['უნისექს'], vol: ['200'], fam: ['ციტრუსოვანი-არომატული'] },
  'ARG-000055': { conc: ['Eau de Parfum'], gender: ['ქალის'], vol: ['100'], fam: ['ყვავილოვანი'] },
};

module.exports = { CATEGORIES, ALIASES, VALUES };
