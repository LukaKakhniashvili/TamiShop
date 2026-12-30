/* პროდუქტების იმპორტი/ექსპორტი: ფორმატის ვერსია, ლიმიტები, რეჟიმები და შეტყობინებები */
const TEMPLATE_VERSION = '1';
const LIMITS = {
  fileBytes: 5 * 1024 * 1024,
  textBytes: 8 * 1024 * 1024, // ყველა უჯრის ტექსტი ერთად: გეგმა ერთ ჩანაწერად ინახება (MongoDB — 16 MB)
  rows: 2000, // პროდუქტები + ვარიანტები
  specRows: 10_000,
  columns: 80,
  exportRows: 20_000,
  selected: 300,
};
const PLAN_MINUTES = 30;
/** რამდენ ხანს ინახება დაბრუნებისთვის საჭირო ძველი მნიშვნელობები და იმპორტის ისტორია */
const ROLLBACK_DAYS = 30;
const HISTORY_DAYS = 365;

const MODES = {
  create: { ka: 'მხოლოდ დამატება', en: 'Create only' },
  update: { ka: 'მხოლოდ განახლება', en: 'Update only' },
  upsert: { ka: 'დამატება ან განახლება', en: 'Create or update' },
};
const STOCK_MODES = { unchanged: 'უცვლელი', set: 'ზუსტი რაოდენობა', increase: 'გაზრდა', decrease: 'შემცირება' };
/** უჯრის განსაკუთრებული მნიშვნელობები */
const CLEAR = '[CLEAR]';
const KEEP = '[UNCHANGED]'; // ექსპორტში: მნიშვნელობა უჯრაში ვერ ჩაეტია

const MESSAGES = {
  FORMULA: ['ფორმულა არ მიიღება - ჩასვით მნიშვნელობა', 'Formulas are not accepted - paste the value'],
  REQUIRED: ['სავალდებულო ველია', 'This field is required'],
  TOO_LONG: ['ტექსტი ძალიან გრძელია (მაქსიმუმ {max})', 'The text is too long (maximum {max})'],
  MONEY: ['ფასი უნდა იყოს არაუარყოფითი რიცხვი, მაქსიმუმ 2 ათწილადით', 'The price must be a non-negative number with at most 2 decimals'],
  INTEGER: ['უნდა იყოს მთელი არაუარყოფითი რიცხვი', 'Must be a non-negative whole number'],
  CHOICE: ['დასაშვებია: {values}', 'Allowed values: {values}'],
  NO_CLEAR: ['ამ ველის გასუფთავება შეუძლებელია', 'This field cannot be cleared'],
  PAIRS: ['არასწორი ფორმატი: „{line}"', 'Invalid format: "{line}"'],
  IMAGE: ['სურათის ბმული არასწორია: დასაშვებია /api/image/... ან https://', 'Invalid image link: use /api/image/... or https://'],
  ID: ['იდენტიფიკატორი არასწორია', 'The identifier is invalid'],
  PRODUCT_NOT_FOUND: ['პროდუქტი ამ იდენტიფიკატორით ვერ მოიძებნა', 'No product has this identifier'],
  VARIANT_NOT_FOUND: ['ვარიანტი ამ იდენტიფიკატორით ვერ მოიძებნა', 'No variant has this identifier'],
  SKU_UNKNOWN: ['SKU ვერ მოიძებნა - რეჟიმი მხოლოდ არსებულს ანახლებს', 'Unknown SKU - this mode only updates existing records'],
  SKU_EXISTS: ['SKU უკვე გამოყენებულია - რეჟიმი მხოლოდ ახალს ამატებს', 'The SKU already exists - this mode only creates new records'],
  SKU_TAKEN: ['SKU სხვა პროდუქტს ან ვარიანტს ეკუთვნის', 'The SKU belongs to another product or variant'],
  SKU_RETIRED: ['SKU ადრე გამოიყენებოდა და დაკავებული რჩება', 'The SKU was used before and stays reserved'],
  SKU_INVALID: ['SKU არასწორია: დასაშვებია A-Z, 0-9, - და _, მაქსიმუმ 64 სიმბოლო', 'Invalid SKU: use A-Z, 0-9, - and _, at most 64 characters'],
  SKU_REPEATED: ['SKU ფაილში მეორდება (სტრიქონი {row})', 'The SKU is repeated in the file (row {row})'],
  ROW_REPEATED: ['იგივე ჩანაწერი ფაილში მეორდება (სტრიქონი {row})', 'The same record is repeated in the file (row {row})'],
  CREATE_WITH_ID: ['ახალ ჩანაწერს იდენტიფიკატორი არ უნდა ჰქონდეს', 'A new record must not have an identifier'],
  IDENTITY: ['მიუთითეთ {id} ან SKU', 'Provide {id} or SKU'],
  PARENT: ['ვარიანტს უნდა ჰქონდეს product_id ან parent_sku', 'A variant needs product_id or parent_sku'],
  PARENT_NOT_FOUND: ['მშობელი პროდუქტი ვერ მოიძებნა', 'The parent product was not found'],
  PARENT_INVALID: ['მშობელი პროდუქტის სტრიქონში შეცდომაა', 'The parent product row has errors'],
  PARENT_MISMATCH: ['ვარიანტი სხვა პროდუქტს ეკუთვნის', 'The variant belongs to another product'],
  CREATE_VARIANT: ['ამ რეჟიმში ვარიანტი მხოლოდ ახალ პროდუქტს ემატება', 'In this mode variants can only be added to new products'],
  FIRST_VARIANT: ['ვარიანტების გარეშე შექმნილ პროდუქტს პირველი ვარიანტი პანელიდან ემატება', 'Add the first variant of a simple product in the admin panel'],
  CATEGORY: ['კატეგორია ვერ მოიძებნა - მიუთითეთ არსებული slug ან ID', 'Category not found - use an existing slug or ID'],
  BRAND: ['ბრენდი ვერ მოიძებნა - მიუთითეთ არსებული slug ან ID', 'Brand not found - use an existing slug or ID'],
  VARIANT_FIELD: ['ვარიანტებიანი პროდუქტის ფასი და მარაგი ვარიანტების სტრიქონებში იწერება', 'Price and stock of a product with variants belong to its variant rows'],
  OLD_PRICE: ['ძველი ფასი უნდა აღემატებოდეს მიმდინარეს (ან გაასუფთავეთ: [CLEAR])', 'The old price must be higher than the price (or clear it with [CLEAR])'],
  STOCK_MODE: ['რაოდენობის შესაცვლელად მიუთითეთ stock_adjustment: set, increase ან decrease', 'To change stock set stock_adjustment to set, increase or decrease'],
  STOCK_QUANTITY: ['მიუთითეთ stock_quantity', 'Provide stock_quantity'],
  STOCK_OPENING: ['აღრიცხვის ჩასართავად მიუთითეთ საწყისი რაოდენობა: stock_adjustment = set', 'To start tracking provide the opening quantity with stock_adjustment = set'],
  STOCK_UNTRACKED: ['რაოდენობა არ აღირიცხება - ჯერ მიუთითეთ tracking = tracked', 'Stock is not tracked - set tracking = tracked first'],
  AVAILABILITY: ['აღრიცხვისას ხელმისაწვდომობა რაოდენობით განისაზღვრება', 'Availability of a tracked item follows its quantity'],
  PERMISSION: ['არასაკმარისი უფლება: {permission}', 'Missing permission: {permission}'],
  SKU_CHANGE: ['SKU იცვლება: ძველი კოდი დაკავებული რჩება, ძველ შეკვეთებში კი უცვლელია', 'The SKU changes: the old code stays reserved and past orders keep it'],
  ATTRIBUTE_UNKNOWN: ['„{key}" ამ კატეგორიის მახასიათებელი არ არის - ახალი მახასიათებელი კატეგორიის გვერდიდან ემატება', '"{key}" is not an attribute of this category - add new attributes on the category page'],
  ATTRIBUTE_INACTIVE: ['მახასიათებელი „{label}" გამორთულია', 'The attribute "{label}" is inactive'],
  ATTRIBUTE_VALUE: ['{label}: მნიშვნელობა „{value}" დაუშვებელია. დასაშვებია: {values}', '{label}: the value "{value}" is not allowed. Allowed: {values}'],
  ATTRIBUTE_BOOLEAN: ['{label}: მიუთითეთ yes ან no', '{label}: use yes or no'],
  ATTRIBUTE_NUMBER: ['{label}: „{value}" რიცხვი არ არის', '{label}: "{value}" is not a number'],
  ATTRIBUTE_RANGE: ['{label}: „{value}" არასწორია - მიუთითეთ რიცხვი ან დიაპაზონი, მაგ. 36-42', '{label}: "{value}" is invalid - use a number or a range such as 36-42'],
  ATTRIBUTE_LIMITS: ['{label}: „{value}" დასაშვებ საზღვრებს სცდება ({limits})', '{label}: "{value}" is outside the allowed limits ({limits})'],
  ATTRIBUTE_SINGLE: ['{label}: დასაშვებია მხოლოდ ერთი მნიშვნელობა', '{label}: only one value is allowed'],
  ATTRIBUTE_REQUIRED: ['შეავსეთ სავალდებულო მახასიათებლები: {labels}', 'Fill in the required attributes: {labels}'],
  SPEC_PARENT: ['მახასიათებლის პროდუქტი ამ ფაილის Products ფურცელში უნდა იყოს', 'The product of a specification must be on the Products sheet of this file'],
};
/** შეცდომა ან გაფრთხილება ორივე ენაზე */
const issue = (field, code, params = {}) => {
  const [ka, en] = MESSAGES[code].map((m) => m.replace(/\{(\w+)\}/g, (_, k) => params[k] ?? ''));
  return { field, code, message: ka, messageEn: en };
};

module.exports = { TEMPLATE_VERSION, LIMITS, PLAN_MINUTES, ROLLBACK_DAYS, HISTORY_DAYS, MODES, STOCK_MODES, CLEAR, KEEP, issue };
