import { bilingual, tr } from './utils/i18n';

/* ქართული და ინგლისური წარწერები. მნიშვნელობები იგივეა, რაც backend/constants-ში */

export const orderStatuses = ['pending', 'processing', 'ready', 'shipped', 'completed', 'cancelled'];
export const statusLabels = bilingual({ pending: ['მოლოდინში', 'Pending'], processing: ['მუშავდება', 'Processing'], ready: ['მზადაა', 'Ready'], shipped: ['გაგზავნილია', 'Shipped'], completed: ['დასრულებულია', 'Completed'], cancelled: ['გაუქმებულია', 'Cancelled'] });
export const statusPill = { pending: 'pill-warning', processing: 'pill-info', ready: 'pill-info', shipped: 'pill-accent', completed: 'pill-success', cancelled: 'pill-danger' };

export const paymentMethodLabels = bilingual({ card: ['ბარათით', 'Card'], cod: ['კურიერთან', 'On delivery'], bank_transfer: ['გადარიცხვა', 'Bank transfer'], exchange: ['გაცვლა', 'Exchange'] });
export const paymentStatusLabels = bilingual({
  pending: ['გადასახდელია', 'Awaiting payment'], processing: ['მუშავდება', 'Processing'], paid: ['გადახდილია', 'Paid'], pay_on_delivery: ['გადახდა მიტანისას', 'Pay on delivery'], failed: ['წარუმატებელი', 'Failed'],
  cancelled: ['გაუქმებული', 'Cancelled'], expired: ['ვადაგასული', 'Expired'], partially_refunded: ['ნაწილობრივ დაბრუნებული', 'Partially refunded'], refunded: ['დაბრუნებულია', 'Refunded'],
});
export const paymentStatusPill = { pending: 'pill-warning', processing: 'pill-info', paid: 'pill-success', pay_on_delivery: 'pill-info', failed: 'pill-danger', cancelled: 'pill-neutral', expired: 'pill-neutral', partially_refunded: 'pill-warning', refunded: 'pill-neutral' };

export const transactionStatusLabels = bilingual({
  pending: ['მოლოდინში', 'Pending'], processing: ['მუშავდება', 'Processing'], paid: ['გადახდილია', 'Paid'], failed: ['წარუმატებელი', 'Failed'], cancelled: ['გაუქმებული', 'Cancelled'], expired: ['ვადაგასული', 'Expired'],
  partially_refunded: ['ნაწილობრივ დაბრუნებული', 'Partially refunded'], refunded: ['დაბრუნებული', 'Refunded'],
});
export const exceptionLabels = bilingual({
  late_payment: ['დაგვიანებული გადახდა', 'Late payment'], duplicate_payment: ['განმეორებული გადახდა', 'Duplicate payment'], amount_mismatch: ['თანხა არ ემთხვევა', 'Amount mismatch'],
  currency_mismatch: ['ვალუტა არ ემთხვევა', 'Currency mismatch'], reference_mismatch: ['შეკვეთა არ ემთხვევა', 'Reference mismatch'],
});

export const fulfillmentLabels = bilingual({
  not_started: ['არ დაწყებულა', 'Not started'], preparing: ['მზადდება', 'Preparing'], ready: ['მზადაა', 'Ready'], dispatched: ['გადაეცა კურიერს', 'Handed to courier'], in_transit: ['გზაშია', 'In transit'], out_for_delivery: ['კურიერი მოდის', 'Out for delivery'],
  delivered: ['ჩაბარებულია', 'Delivered'], failed: ['ჩაბარება ვერ მოხერხდა', 'Delivery failed'], returned: ['უკან დაბრუნდა', 'Returned to sender'], cancelled: ['გაუქმებულია', 'Cancelled'],
});
export const fulfillmentPill = { delivered: 'pill-success', failed: 'pill-danger', returned: 'pill-danger', cancelled: 'pill-neutral', not_started: 'pill-neutral' };

export const refundStatusLabels = bilingual({ pending: ['დასადასტურებელი', 'Awaiting confirmation'], processing: ['მუშავდება', 'Processing'], completed: ['დაბრუნებულია', 'Completed'], failed: ['ვერ შესრულდა', 'Failed'], cancelled: ['გაუქმებული', 'Cancelled'] });
export const refundStatusPill = { pending: 'pill-warning', processing: 'pill-info', completed: 'pill-success', failed: 'pill-danger', cancelled: 'pill-neutral' };

export const returnStatusLabels = bilingual({
  requested: ['მოთხოვნილია', 'Requested'], under_review: ['განიხილება', 'Under review'], approved: ['დამტკიცებულია', 'Approved'], rejected: ['უარყოფილია', 'Rejected'], awaiting_goods: ['ველოდებით საქონელს', 'Awaiting goods'],
  received: ['საქონელი მიღებულია', 'Goods received'], inspected: ['შემოწმებულია', 'Inspected'], refund_pending: ['თანხის დაბრუნება მიმდინარეობს', 'Refund pending'], completed: ['დასრულებულია', 'Completed'], cancelled: ['გაუქმებულია', 'Cancelled'],
});
export const returnStatusPill = { requested: 'pill-warning', under_review: 'pill-info', approved: 'pill-info', rejected: 'pill-danger', awaiting_goods: 'pill-info', received: 'pill-accent', inspected: 'pill-accent', refund_pending: 'pill-warning', completed: 'pill-success', cancelled: 'pill-neutral' };
export const returnSummaryLabels = bilingual({ requested: ['დაბრუნება მოთხოვნილია', 'Return requested'], in_progress: ['დაბრუნება მიმდინარეობს', 'Return in progress'], partially_returned: ['ნაწილობრივ დაბრუნებულია', 'Partially returned'], returned: ['დაბრუნებულია', 'Returned'], rejected: ['დაბრუნება უარყოფილია', 'Return rejected'] });
export const returnTypeLabels = bilingual({ refund: ['თანხის დაბრუნება', 'Refund'], exchange: ['გაცვლა', 'Exchange'] });
export const dispositionLabels = bilingual({ sellable: ['ვარგისია - მარაგში დაბრუნდება', 'Sellable - returns to stock'], damaged: ['დაზიანებულია - მარაგში არ დაბრუნდება', 'Damaged - not restocked'], none: ['ნივთის დაბრუნება არ არის საჭირო', 'No item to restock'] });

export const locationTypeLabels = bilingual({ country: ['ქვეყანა', 'Country'], region: ['რეგიონი', 'Region'], city: ['ქალაქი', 'City'], area: ['უბანი ან მუნიციპალიტეტი', 'District or municipality'] });
export const timeUnitLabels = bilingual({ hours: ['საათი', 'hours'], days: ['დღე', 'days'], business_days: ['სამუშაო დღე', 'business days'] });

export const conditionLabels = bilingual({ new: ['ახალი', 'New'], refurbished: ['განახლებული', 'Refurbished'], used: ['მეორადი', 'Used'] });
