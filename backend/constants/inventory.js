/** საგაფრთხილებო ზღვარი, თუ მაღაზიის პარამეტრებში სხვა არ არის მითითებული */
const DEFAULT_LOW_STOCK = 5;
/** ერთ შეკვეთაში ერთი ერთეულის მაქსიმუმი */
const MAX_QUANTITY = 99;
const MAX_STOCK = 1_000_000;

const STOCK_STATUSES = {
  in_stock: { ka: 'მარაგშია', en: 'In Stock' },
  low_stock: { ka: 'დაბალი მარაგი', en: 'Low Stock' },
  out_of_stock: { ka: 'ამოწურულია', en: 'Out of Stock' },
  not_tracked: { ka: 'რაოდენობა არ კონტროლდება', en: 'Not Tracked' },
};

/** ხელით კორექტირების ტიპები. direction: რას ნიშნავს მითითებული რაოდენობა */
const ADJUSTMENTS = {
  increase: { direction: 1, ka: 'გაზრდა', en: 'Increase' },
  decrease: { direction: -1, ka: 'შემცირება', en: 'Decrease' },
  set: { direction: 0, ka: 'ზუსტი რაოდენობა', en: 'Set exact quantity' },
  opening: { direction: 0, ka: 'საწყისი მარაგი', en: 'Opening stock' },
  correction: { direction: 0, ka: 'ინვენტარიზაციის კორექცია', en: 'Inventory correction' },
  damaged: { direction: -1, ka: 'დაზიანებული', en: 'Damaged stock' },
  other: { direction: 0, ka: 'სხვა', en: 'Other adjustment' },
};
/** ისტორიის ყველა ტიპი: კორექტირებები და შეკვეთის მოძრაობები */
const MOVEMENTS = {
  ...ADJUSTMENTS,
  reserve: { ka: 'შეკვეთის რეზერვი', en: 'Order reservation' },
  release: { ka: 'რეზერვის გათავისუფლება', en: 'Reservation released' },
  deduct: { ka: 'შეკვეთით ჩამოწერა', en: 'Order stock deduction' },
  restock: { ka: 'გაუქმებული შეკვეთის დაბრუნება', en: 'Order cancellation restock' },
  return: { ka: 'კლიენტის დაბრუნება', en: 'Customer return' },
  return_damaged: { ka: 'დაბრუნდა დაზიანებული', en: 'Returned damaged' },
  import: { ka: 'იმპორტი', en: 'Import adjustment' },
  tracking_off: { ka: 'აღრიცხვის გამორთვა', en: 'Tracking disabled' },
};

module.exports = { DEFAULT_LOW_STOCK, MAX_QUANTITY, MAX_STOCK, STOCK_STATUSES, ADJUSTMENTS, MOVEMENTS };
