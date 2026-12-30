/*
 * დაბრუნების მოთხოვნის ეტაპები. approved ჯერ არც მარაგს ცვლის და არც თანხას აბრუნებს:
 * მარაგს მხოლოდ inspected (საქონელი მიღებულია და შეფასებული), თანხას — ცალკე Refund ჩანაწერი.
 */
const RETURN_LABELS = {
  requested: 'მოთხოვნილია',
  under_review: 'განიხილება',
  approved: 'დამტკიცებულია',
  rejected: 'უარყოფილია',
  awaiting_goods: 'ველოდებით საქონელს',
  received: 'საქონელი მიღებულია',
  inspected: 'შემოწმებულია',
  refund_pending: 'თანხის დაბრუნება მიმდინარეობს',
  completed: 'დასრულებულია',
  cancelled: 'გაუქმებულია',
};
const RETURN_LABELS_EN = {
  requested: 'Requested', under_review: 'Under review', approved: 'Approved', rejected: 'Rejected', awaiting_goods: 'Awaiting goods', received: 'Goods received',
  inspected: 'Inspected', refund_pending: 'Refund pending', completed: 'Completed', cancelled: 'Cancelled',
};
const RETURN_STATUSES = Object.keys(RETURN_LABELS);
const RETURN_TRANSITIONS = {
  requested: ['under_review', 'approved', 'rejected', 'cancelled'],
  under_review: ['approved', 'rejected', 'cancelled'],
  approved: ['awaiting_goods', 'received', 'cancelled'],
  awaiting_goods: ['received', 'cancelled'],
  received: ['inspected'],
  inspected: ['refund_pending', 'completed'],
  refund_pending: ['completed'],
  rejected: [],
  completed: [],
  cancelled: [],
};
/** ამ ეტაპებზე ნივთების რაოდენობა დაკავებულია და ახალ მოთხოვნაში ვერ მოხვდება */
const CLOSED_WITHOUT_RETURN = ['rejected', 'cancelled'];
/** კლიენტს თვითონ შეუძლია გააუქმოს */
const CUSTOMER_CANCELLABLE = ['requested', 'under_review', 'approved', 'awaiting_goods'];
/** sellable — მარაგს უბრუნდება; damaged — ისტორიაში იწერება, მარაგი უცვლელია; none — დაბრუნება საჭირო არ არის */
const DISPOSITIONS = ['sellable', 'damaged', 'none'];

module.exports = { RETURN_STATUSES, RETURN_LABELS, RETURN_LABELS_EN, RETURN_TRANSITIONS, CLOSED_WITHOUT_RETURN, CUSTOMER_CANCELLABLE, DISPOSITIONS };
