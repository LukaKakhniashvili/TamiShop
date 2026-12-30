/*
 * შეკვეთის ოთხი დამოუკიდებელი მდგომარეობა. ერთი ველი ყველა პროცესს არ აღწერს:
 *
 *   order.status              შეკვეთის ეტაპი (ORDER_TRANSITIONS)
 *   order.payment.status      გადახდა (constants/checkout.js; გადასვლები — services/ledger.js)
 *   order.fulfillment.status  მიწოდება ან გატანა (FULFILLMENT_TRANSITIONS)
 *   order.returnStatus        დაბრუნების შეჯამება; დეტალები — ReturnRequest
 *
 * ერთადერთი წყარო: მოდელი, სტატუსის განახლება, CSV.
 */
const ORDER_STATUS_LABELS = {
  pending: 'მოლოდინში',
  processing: 'მუშავდება',
  ready: 'მზადაა',
  shipped: 'გაგზავნილია',
  completed: 'დასრულებულია',
  cancelled: 'გაუქმებულია',
};
const ORDER_STATUS_LABELS_EN = { pending: 'Pending', processing: 'Processing', ready: 'Ready', shipped: 'Shipped', completed: 'Completed', cancelled: 'Cancelled' };
const ORDER_STATUSES = Object.keys(ORDER_STATUS_LABELS);

/*
 * მხოლოდ წინ. ready არასავალდებულო ეტაპია მიწოდებისას და სავალდებულო — გატანისას. გაუქმება დასრულებამდეა შესაძლებელი:
 * დასრულებულ შეკვეთას დაბრუნების პროცესი ემსახურება. გაუქმებული შეკვეთა აღარ იცვლება.
 */
const ORDER_TRANSITIONS = {
  delivery: {
    pending: ['processing', 'cancelled'],
    processing: ['ready', 'shipped', 'cancelled'],
    ready: ['shipped', 'cancelled'],
    shipped: ['completed', 'cancelled'],
    completed: [],
    cancelled: [],
  },
  pickup: {
    pending: ['processing', 'cancelled'],
    processing: ['ready', 'cancelled'],
    ready: ['completed', 'cancelled'],
    shipped: [],
    completed: [],
    cancelled: [],
  },
};
const transitionsOf = (order) => ORDER_TRANSITIONS[order.delivery?.type === 'pickup' ? 'pickup' : 'delivery'][order.status] || [];

const FULFILLMENT_LABELS = {
  not_started: 'არ დაწყებულა',
  preparing: 'მზადდება',
  ready: 'მზადაა',
  dispatched: 'გადაეცა კურიერს',
  in_transit: 'გზაშია',
  out_for_delivery: 'კურიერი მოდის',
  delivered: 'ჩაბარებულია',
  failed: 'ჩაბარება ვერ მოხერხდა',
  returned: 'უკან დაბრუნდა',
  cancelled: 'გაუქმებულია',
};
const FULFILLMENT_LABELS_EN = { not_started: 'Not started', preparing: 'Preparing', ready: 'Ready', dispatched: 'Handed to courier', in_transit: 'In transit', out_for_delivery: 'Out for delivery', delivered: 'Delivered', failed: 'Delivery failed', returned: 'Returned to sender', cancelled: 'Cancelled' };
const FULFILLMENT_STATUSES = Object.keys(FULFILLMENT_LABELS);
/** შეკვეთის ეტაპი მიწოდების მდგომარეობას თვითონ ცვლის; დანარჩენს (გზაშია, ვერ ჩაბარდა) თანამშრომელი უთითებს */
const FULFILLMENT_OF_STATUS = { pending: 'not_started', processing: 'preparing', ready: 'ready', shipped: 'dispatched', completed: 'delivered', cancelled: 'cancelled' };
/** ხელით გადასვლები. შეკვეთის დასრულება ცალკე მოქმედებაა: delivered სტატუსს თვითონ არ ცვლის */
const FULFILLMENT_TRANSITIONS = {
  dispatched: ['in_transit', 'out_for_delivery', 'delivered', 'failed'],
  in_transit: ['out_for_delivery', 'delivered', 'failed'],
  out_for_delivery: ['delivered', 'failed'],
  failed: ['in_transit', 'out_for_delivery', 'delivered', 'returned'],
};
const fulfillmentOf = (order) => order.fulfillment?.status || FULFILLMENT_OF_STATUS[order.status];

const RETURN_SUMMARIES = ['requested', 'in_progress', 'partially_returned', 'returned', 'rejected'];

module.exports = {
  ORDER_STATUSES, ORDER_STATUS_LABELS, ORDER_STATUS_LABELS_EN, ORDER_TRANSITIONS, transitionsOf,
  FULFILLMENT_STATUSES, FULFILLMENT_LABELS, FULFILLMENT_LABELS_EN, FULFILLMENT_OF_STATUS, FULFILLMENT_TRANSITIONS, fulfillmentOf, RETURN_SUMMARIES,
};
