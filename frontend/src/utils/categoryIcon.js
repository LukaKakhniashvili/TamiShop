import { original } from '../i18n/localize';

// ხატულა კატეგორიის სახელით — გამოიყენება, თუ ადმინს ხატულა არ აურჩევია
const rules = [
  [['ტელეფონ', 'სმარტფონ', 'მობილურ', 'phone'], 'smartphone'],
  [['ტაბ', 'პლანშეტ', 'tablet'], 'tablet'],
  [['საათ', 'watch'], 'watch'],
  [['ლეპტოპ', 'კომპიუტერ', 'laptop'], 'laptop'],
  [['აუდიო', 'ყურსასმ', 'audio', 'დინამიკ'], 'headphones'],
  [['გეიმ', 'gaming', 'თამაშ'], 'gamepad'],
  [['tv', 'ტელევიზ', 'მონიტორ', 'ეკრან'], 'monitor'],
  [['დამტენ', 'კაბელ', 'power'], 'plug'],
  [['ფოტო', 'ვიდეო', 'კამერა', 'camera'], 'camera'],
  [['ელექტრონ', 'აქსესუარ'], 'smartphone'],
  [['ფეხსაცმ'], 'sneaker'],
  [['სამოს', 'ტანსაცმ'], 'shirt'],
  [['სამზარეულ'], 'utensils'],
  [['სახლ', 'ბაღ', 'ავეჯ'], 'home'],
  [['სილამაზ', 'კოსმეტ', 'სუნამო'], 'sparkle'],
  [['სპორტ'], 'dumbbell'],
];
export const CATEGORY_ICONS = ['smartphone', 'tablet', 'watch', 'laptop', 'headphones', 'gamepad', 'monitor', 'camera', 'plug', 'box', 'gift', 'home', 'sparkle', 'dumbbell', 'shirt', 'sneaker', 'utensils', 'tag'];
export const categoryIcon = (category) => {
  if (category.icon && CATEGORY_ICONS.includes(category.icon)) return category.icon;
  const name = (original(category, 'name') || '').toLowerCase();
  return rules.find(([keys]) => keys.some((k) => name.includes(k)))?.[1] || 'tag';
};
