/* მარაგების გვერდის ტექსტები ორ ენაზე. სტატუსები და ტიპები: backend/constants/inventory.js */
export const STATUS_PILL = { in_stock: 'pill-success', low_stock: 'pill-warning', out_of_stock: 'pill-danger', not_tracked: 'pill-neutral' };
/** direction: 1 — ემატება, -1 — აკლდება, 0 — მითითებული რიცხვი ახალი რაოდენობაა */
export const ADJUSTMENTS = { increase: 1, decrease: -1, set: 0, opening: 0, correction: 0, damaged: -1, other: 0 };

export const INVENTORY_TEXT = {
  ka: {
    title: 'მარაგების მართვა', subtitle: 'ფაქტობრივი, დაჯავშნილი და ხელმისაწვდომი რაოდენობები', language: 'English', stockTab: 'მარაგი', historyTab: 'ისტორია', export: 'ექსპორტი (CSV)', exported: 'ექსპორტი დასრულდა', exportFailed: 'ექსპორტი ვერ მოხერხდა',
    status: 'სტატუსი', statuses: { in_stock: 'მარაგშია', low_stock: 'დაბალი მარაგი', out_of_stock: 'ამოწურულია', not_tracked: 'რაოდენობა არ კონტროლდება' },
    cards: { total: 'სულ პოზიცია', tracked: 'კონტროლდება', untracked: 'არ კონტროლდება', inStock: 'მარაგშია', lowStock: 'დაბალი მარაგი', outOfStock: 'ამოწურულია', available: 'ხელმისაწვდომი ცალი' },
    all: 'ყველა', search: 'ძებნა', searchHint: 'სახელი ან SKU...', category: 'კატეგორია', brand: 'ბრენდი', sort: 'დალაგება', clear: 'გასუფთავება',
    sorts: { name: 'სახელით', sku: 'SKU-თი', available: 'ხელმისაწვდომი: ზრდადი', available_desc: 'ხელმისაწვდომი: კლებადი', on_hand: 'ფაქტობრივი: ზრდადი', on_hand_desc: 'ფაქტობრივი: კლებადი', updated: 'ბოლოს განახლებული' },
    image: 'სურათი', product: 'პროდუქტი', variant: 'ვარიანტი', tracking: 'აღრიცხვა', tracked: 'რაოდენობით', untracked: 'მხოლოდ ხელმისაწვდომობა', onHand: 'ფაქტობრივი', reserved: 'დაჯავშნილი', available: 'ხელმისაწვდომი', threshold: 'ზღვარი', updated: 'ბოლო განახლება', actions: 'მოქმედება', ownThreshold: 'საკუთარი ზღვარი',
    empty: 'მარაგის ჩანაწერი ვერ მოიძებნა', hidden: 'საიტზე გამორთული', forSale: 'იყიდება', notForSale: 'არ იყიდება', adjust: 'კორექტირება', startTracking: 'აღრიცხვის ჩართვა', stopTracking: 'აღრიცხვის გამორთვა', history: 'ისტორია', editThreshold: 'ზღვრის შეცვლა',
    types: { increase: 'გაზრდა', decrease: 'შემცირება', set: 'ზუსტი რაოდენობა', opening: 'საწყისი მარაგი', correction: 'ინვენტარიზაციის კორექცია', damaged: 'დაზიანებული', other: 'სხვა', reserve: 'შეკვეთის რეზერვი', release: 'რეზერვის გათავისუფლება', deduct: 'შეკვეთით ჩამოწერა', restock: 'გაუქმებული შეკვეთის დაბრუნება', import: 'იმპორტი', tracking_off: 'აღრიცხვის გამორთვა' },
    adjustTitle: 'მარაგის კორექტირება', type: 'ტიპი', quantity: 'რაოდენობა', newQuantity: 'ახალი ფაქტობრივი რაოდენობა', reason: 'მიზეზი', reasonHint: 'მაგ. ახალი მიწოდება, ინვენტარიზაცია', comment: 'კომენტარი', optional: 'არასავალდებულო',
    current: 'მიმდინარე', change: 'ცვლილება', result: 'ახალი რაოდენობა', resultAvailable: 'ახალი ხელმისაწვდომი', negative: 'მარაგი უარყოფითი ვერ გახდება', belowReserved: (n) => `რაოდენობა ვერ იქნება დაჯავშნილზე (${n}) ნაკლები`, noChange: 'რაოდენობა არ იცვლება', whole: 'მიუთითეთ მთელი რიცხვი',
    save: 'შენახვა', cancel: 'გაუქმება', continue: 'გაგრძელება', confirm: 'დადასტურება', confirmAdjust: (name, from, to) => `${name}: ${from} → ${to}. ცვლილება ისტორიაში ჩაიწერება.`, adjusted: 'მარაგი განახლდა', repeated: 'მოქმედება უკვე შესრულებული იყო',
    openingText: 'მიუთითეთ დათვლილი რაოდენობა. ამის შემდეგ მარაგი ყოველი შეკვეთისას ავტომატურად შემცირდება.', stopTitle: 'აღრიცხვის გამორთვა', stopText: (name) => `${name}: რაოდენობა აღარ გაკონტროლდება და გაყიდვა რაოდენობით აღარ შეიზღუდება. ხელახლა ჩართვისას საწყისი მარაგი თავიდან უნდა მიუთითოთ.`,
    trackingOn: 'აღრიცხვა ჩაირთო', trackingOff: 'აღრიცხვა გამოირთო', thresholdTitle: 'დაბალი მარაგის ზღვარი', thresholdHint: (n) => `ცარიელი - მაღაზიის საერთო ზღვარი (${n})`, storeThreshold: 'საერთო ზღვარი', storeThresholdText: 'პოზიცია „დაბალ მარაგად" ითვლება, როცა ხელმისაწვდომი რაოდენობა ამ რიცხვს უტოლდება ან ნაკლებია.', thresholdSaved: 'ზღვარი შენახულია',
    date: 'თარიღი', from: 'თარიღიდან', to: 'თარიღამდე', staff: 'თანამშრომელი', order: 'შეკვეთა', orderHint: 'ნომერი...', quantityChange: 'ფაქტობრივი', reservedChange: 'დაჯავშნილი', notCounted: 'არ აღირიცხებოდა', historyEmpty: 'მოძრაობა ვერ მოიძებნა', filteredBy: 'ნაჩვენებია მხოლოდ არჩეული ჩანაწერის ისტორია', showAll: 'ყველას ჩვენება', system: 'სისტემა', productFilter: 'პროდუქტი / ვარიანტი', importBatch: 'იმპორტი',
    sources: { panel: 'პანელი', product_form: 'პროდუქტის ფორმა', order: 'შეკვეთა', payment: 'გადახდა', expiry: 'რეზერვის ვადა', import: 'იმპორტი', rollback: 'იმპორტის გაუქმება', migration: 'მიგრაცია' },
  },
  en: {
    title: 'Inventory Management', subtitle: 'On-hand, reserved and available quantities', language: 'ქართული', stockTab: 'Stock', historyTab: 'History', export: 'Export (CSV)', exported: 'Export finished', exportFailed: 'Export failed',
    status: 'Status', statuses: { in_stock: 'In Stock', low_stock: 'Low Stock', out_of_stock: 'Out of Stock', not_tracked: 'Not Tracked' },
    cards: { total: 'Total items', tracked: 'Tracked', untracked: 'Not tracked', inStock: 'In stock', lowStock: 'Low stock', outOfStock: 'Out of stock', available: 'Available units' },
    all: 'All', search: 'Search', searchHint: 'Name or SKU...', category: 'Category', brand: 'Brand', sort: 'Sort by', clear: 'Clear',
    sorts: { name: 'Name', sku: 'SKU', available: 'Available: low to high', available_desc: 'Available: high to low', on_hand: 'On hand: low to high', on_hand_desc: 'On hand: high to low', updated: 'Recently updated' },
    image: 'Image', product: 'Product', variant: 'Variant', tracking: 'Tracking', tracked: 'By quantity', untracked: 'Availability only', onHand: 'On hand', reserved: 'Reserved', available: 'Available', threshold: 'Threshold', updated: 'Last updated', actions: 'Actions', ownThreshold: 'Own threshold',
    empty: 'No inventory items found', hidden: 'Hidden in the store', forSale: 'On sale', notForSale: 'Not on sale', adjust: 'Adjust stock', startTracking: 'Start tracking', stopTracking: 'Stop tracking', history: 'History', editThreshold: 'Change threshold',
    types: { increase: 'Increase', decrease: 'Decrease', set: 'Set exact quantity', opening: 'Opening stock', correction: 'Inventory correction', damaged: 'Damaged stock', other: 'Other adjustment', reserve: 'Order reservation', release: 'Reservation released', deduct: 'Order stock deduction', restock: 'Order cancellation restock', import: 'Import adjustment', tracking_off: 'Tracking disabled' },
    adjustTitle: 'Adjust stock', type: 'Type', quantity: 'Quantity', newQuantity: 'New on-hand quantity', reason: 'Reason', reasonHint: 'e.g. new delivery, stocktake', comment: 'Comment', optional: 'Optional',
    current: 'Current', change: 'Change', result: 'New quantity', resultAvailable: 'New available', negative: 'Stock cannot be negative', belowReserved: (n) => `Quantity cannot be below the reserved stock (${n})`, noChange: 'The quantity does not change', whole: 'Enter a whole number',
    save: 'Save', cancel: 'Cancel', continue: 'Continue', confirm: 'Confirm', confirmAdjust: (name, from, to) => `${name}: ${from} → ${to}. The change will be recorded in the history.`, adjusted: 'Stock updated', repeated: 'This action had already been completed',
    openingText: 'Enter the counted quantity. From then on, stock decreases automatically with every order.', stopTitle: 'Stop tracking', stopText: (name) => `${name}: the quantity will no longer be tracked and sales will not be limited by it. To start again, you will need to enter an opening quantity.`,
    trackingOn: 'Tracking started', trackingOff: 'Tracking stopped', thresholdTitle: 'Low stock threshold', thresholdHint: (n) => `Empty - store-wide threshold (${n})`, storeThreshold: 'Store threshold', storeThresholdText: 'An item counts as low stock when its available quantity is at or below this number.', thresholdSaved: 'Threshold saved',
    date: 'Date', from: 'From', to: 'To', staff: 'Employee', order: 'Order', orderHint: 'Number...', quantityChange: 'On hand', reservedChange: 'Reserved', notCounted: 'not tracked', historyEmpty: 'No movements found', filteredBy: 'Showing the history of the selected record only', showAll: 'Show all', system: 'System', productFilter: 'Product / variant', importBatch: 'Import',
    sources: { panel: 'Panel', product_form: 'Product form', order: 'Order', payment: 'Payment', expiry: 'Reservation expired', import: 'Import', rollback: 'Import rollback', migration: 'Migration' },
  },
};

/** ჩანაწერის სახელი არჩეულ ენაზე, ცარიელ თარგმანს ქართული ცვლის */
export const localName = (item, lang, field = 'name') => (lang === 'en' && item?.[`${field}En`]) || item?.[field] || '';
