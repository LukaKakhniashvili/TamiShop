/*
 * შეტყობინებების რეესტრი — ერთადერთი წყარო: მოვლენა, არხები, ნებადართული ცვლადები და ნაგულისხმევი ტექსტები.
 * პანელიდან მხოლოდ ტექსტი იცვლება (NotificationTemplate); ახალი მოვლენა ან ცვლადი მხოლოდ აქ ემატება.
 *
 * category: essential — ყოველთვის იგზავნება; updates — კლიენტს შეუძლია ელ. ფოსტა გამორთოს (orderUpdates);
 * marketing — მხოლოდ თანხმობით და ჩართული ავტომატიზაციით (services/marketing/messages.js).
 * უსაფრთხოების წერილები (კოდი, პაროლის აღდგენა, 2FA) აქ განზრახ არ არის: მათი ტექსტი კოდშია და პანელიდან არ იცვლება.
 */
const PLACEHOLDERS = {
  customerName: { ka: 'კლიენტის სახელი', en: 'Customer first name', sample: 'ნინო' },
  storeName: { ka: 'მაღაზიის სახელი', en: 'Store name', sample: 'Arigato' },
  orderNumber: { ka: 'შეკვეთის ნომერი', en: 'Order number', sample: 'AR-270101-0A1B2' },
  orderTotal: { ka: 'შეკვეთის თანხა', en: 'Order amount', sample: '125.00 ₾' },
  deliveryStatus: { ka: 'მიწოდების მდგომარეობა', en: 'Delivery status', sample: 'გადაეცა კურიერს' },
  trackingNumber: { ka: 'თვალყურის ნომერი', en: 'Tracking number', sample: 'TRK-0001' },
  pickupLocation: { ka: 'გატანის წერტილი', en: 'Pickup location', sample: 'სატესტო ფილიალი' },
  returnNumber: { ka: 'დაბრუნების ნომერი', en: 'Return request number', sample: 'RT-270101-0A1B2C' },
  refundAmount: { ka: 'დაბრუნებული თანხა', en: 'Refund amount', sample: '40.00 ₾' },
  productName: { ka: 'პროდუქტის სახელი', en: 'Product name', sample: 'სატესტო პროდუქტი' },
  productPrice: { ka: 'პროდუქტის ფასი', en: 'Product price', sample: '24.90 ₾' },
  cartTotal: { ka: 'კალათის თანხა', en: 'Cart amount', sample: '86.00 ₾' },
};
const ORDER = ['customerName', 'storeName', 'orderNumber', 'orderTotal'];
const DELIVERY = [...ORDER, 'deliveryStatus', 'trackingNumber'];
const PRODUCT = ['customerName', 'storeName', 'productName', 'productPrice'];
const RETURN = ['customerName', 'storeName', 'orderNumber', 'returnNumber'];

const event = (ka, en, category, placeholders, texts, { sms } = {}) => {
  const [subject, subjectEn, body, bodyEn] = texts;
  return {
    ka, en, category, placeholders,
    channels: {
      in_app: { subject, subjectEn, body, bodyEn },
      email: { subject: `${subject} - {{storeName}}`, subjectEn: `${subjectEn} - {{storeName}}`, body: `<p>გამარჯობა, {{customerName}}!</p><p>${body}</p>`, bodyEn: `<p>Hello {{customerName}},</p><p>${bodyEn}</p>` },
      ...(sms ? { sms: { subject: '', subjectEn: '', body: sms[0], bodyEn: sms[1] } } : {}),
    },
  };
};

const CUSTOMER_EVENTS = {
  'customer.registered': event('რეგისტრაცია', 'Customer registration', 'essential', ['customerName', 'storeName'], [
    'კეთილი იყოს თქვენი მობრძანება', 'Welcome', 'თქვენი ანგარიში მზადაა. აქ ნახავთ შეკვეთებს, მისამართებსა და შეტყობინებებს.', 'Your account is ready. Here you can find your orders, addresses and notifications.']),
  'order.confirmed': event('შეკვეთის დადასტურება', 'Order confirmation', 'essential', ORDER, [
    'შეკვეთა {{orderNumber}} მიღებულია', 'Order {{orderNumber}} received', 'გმადლობთ! თქვენი შეკვეთა {{orderNumber}} მიღებულია. ჯამი: {{orderTotal}}.', 'Thank you! We have received your order {{orderNumber}}. Total: {{orderTotal}}.']),
  'payment.succeeded': event('წარმატებული გადახდა', 'Payment success', 'essential', ORDER, [
    'გადახდა მიღებულია: {{orderNumber}}', 'Payment received: {{orderNumber}}', 'შეკვეთის {{orderNumber}} გადახდა ({{orderTotal}}) დადასტურდა.', 'Your payment of {{orderTotal}} for order {{orderNumber}} is confirmed.']),
  'payment.failed': event('წარუმატებელი გადახდა', 'Payment failure', 'essential', ORDER, [
    'გადახდა ვერ შესრულდა: {{orderNumber}}', 'Payment failed: {{orderNumber}}', 'შეკვეთის {{orderNumber}} გადახდა ვერ შესრულდა. შეკვეთის გვერდიდან შეგიძლიათ თავიდან სცადოთ.', 'The payment for order {{orderNumber}} did not go through. You can try again from the order page.']),
  'order.processing': event('შეკვეთა მუშავდება', 'Order processing', 'updates', ORDER, [
    'შეკვეთა {{orderNumber}} მუშავდება', 'Order {{orderNumber}} is being processed', 'დავიწყეთ თქვენი შეკვეთის {{orderNumber}} მომზადება.', 'We have started preparing your order {{orderNumber}}.']),
  'order.ready': event('მზადაა გასატანად', 'Ready for pickup', 'updates', [...ORDER, 'pickupLocation'], [
    'შეკვეთა {{orderNumber}} მზადაა', 'Order {{orderNumber}} is ready', 'თქვენი შეკვეთა {{orderNumber}} მზადაა. {{pickupLocation}}', 'Your order {{orderNumber}} is ready. {{pickupLocation}}'], { sms: ['{{storeName}}: შეკვეთა {{orderNumber}} მზადაა. {{pickupLocation}}', '{{storeName}}: order {{orderNumber}} is ready. {{pickupLocation}}'] }),
  'order.shipped': event('შეკვეთა გაგზავნილია', 'Order dispatched', 'updates', DELIVERY, [
    'შეკვეთა {{orderNumber}} გაგზავნილია', 'Order {{orderNumber}} dispatched', 'თქვენი შეკვეთა {{orderNumber}} კურიერს გადაეცა. {{trackingNumber}}', 'Your order {{orderNumber}} has been handed to the courier. {{trackingNumber}}'], { sms: ['{{storeName}}: შეკვეთა {{orderNumber}} გაგზავნილია.', '{{storeName}}: order {{orderNumber}} has been dispatched.'] }),
  'order.delivered': event('შეკვეთა ჩაბარებულია', 'Order delivered', 'updates', DELIVERY, [
    'შეკვეთა {{orderNumber}} ჩაბარებულია', 'Order {{orderNumber}} delivered', 'თქვენი შეკვეთა {{orderNumber}} ჩაბარებულია.', 'Your order {{orderNumber}} has been delivered.']),
  'order.completed': event('შეკვეთა დასრულებულია', 'Order completed', 'updates', ORDER, [
    'შეკვეთა {{orderNumber}} დასრულებულია', 'Order {{orderNumber}} completed', 'შეკვეთა {{orderNumber}} დასრულებულია. გმადლობთ, რომ ირჩევთ {{storeName}}-ს.', 'Order {{orderNumber}} is completed. Thank you for choosing {{storeName}}.']),
  'order.cancelled': event('შეკვეთის გაუქმება', 'Order cancellation', 'essential', ORDER, [
    'შეკვეთა {{orderNumber}} გაუქმებულია', 'Order {{orderNumber}} cancelled', 'თქვენი შეკვეთა {{orderNumber}} გაუქმდა.', 'Your order {{orderNumber}} has been cancelled.']),
  'return.requested': event('დაბრუნების მოთხოვნა', 'Return request submission', 'essential', RETURN, [
    'მოთხოვნა {{returnNumber}} მიღებულია', 'Request {{returnNumber}} received', 'მივიღეთ თქვენი მოთხოვნა {{returnNumber}} შეკვეთაზე {{orderNumber}}. განხილვის შედეგს შეგატყობინებთ.', 'We have received your request {{returnNumber}} for order {{orderNumber}}. We will notify you after it is reviewed.']),
  'return.approved': event('დაბრუნება დამტკიცდა', 'Return approval', 'essential', RETURN, [
    'მოთხოვნა {{returnNumber}} დამტკიცდა', 'Request {{returnNumber}} approved', 'თქვენი მოთხოვნა {{returnNumber}} დამტკიცდა. შემდეგი ნაბიჯები ნახეთ მოთხოვნის გვერდზე.', 'Your request {{returnNumber}} has been approved. See the request page for the next steps.']),
  'return.rejected': event('დაბრუნება უარყოფილია', 'Return rejection', 'essential', RETURN, [
    'მოთხოვნა {{returnNumber}} უარყოფილია', 'Request {{returnNumber}} rejected', 'თქვენი მოთხოვნა {{returnNumber}} უარყოფილია. მიზეზი ნახეთ მოთხოვნის გვერდზე.', 'Your request {{returnNumber}} has been rejected. See the request page for the reason.']),
  'return.completed': event('დაბრუნება დასრულდა', 'Return completed', 'essential', RETURN, [
    'მოთხოვნა {{returnNumber}} დასრულებულია', 'Request {{returnNumber}} completed', 'თქვენი მოთხოვნა {{returnNumber}} დასრულებულია.', 'Your request {{returnNumber}} is completed.']),
  'refund.completed': event('თანხის დაბრუნება', 'Refund completion', 'essential', [...ORDER, 'refundAmount'], [
    'თანხა დაბრუნებულია: {{refundAmount}}', 'Refund completed: {{refundAmount}}', 'შეკვეთაზე {{orderNumber}} დაგიბრუნდათ {{refundAmount}}. ანგარიშზე ასახვის დრო ბანკზეა დამოკიდებული.', 'We have refunded {{refundAmount}} for order {{orderNumber}}. The time it takes to appear depends on your bank.']),
  'exchange.created': event('გაცვლა', 'Exchange update', 'essential', RETURN, [
    'გაცვლა: ახალი შეკვეთა {{orderNumber}}', 'Exchange: new order {{orderNumber}}', 'მოთხოვნაზე {{returnNumber}} შეიქმნა ჩანაცვლების შეკვეთა {{orderNumber}}.', 'A replacement order {{orderNumber}} has been created for request {{returnNumber}}.']),
};

CUSTOMER_EVENTS['cart.reminder'] = event('კალათის შეხსენება', 'Cart reminder', 'marketing', ['customerName', 'storeName', 'cartTotal'], [
  'კალათაში პროდუქტები დაგრჩათ', 'You left items in your cart', 'თქვენი კალათა შენახულია. მიმდინარე თანხა: {{cartTotal}}.', 'Your cart is saved. Current amount: {{cartTotal}}.'], { sms: ['{{storeName}}: თქვენი კალათა შენახულია.', '{{storeName}}: your cart is saved.'] });
CUSTOMER_EVENTS['product.back_in_stock'] = event('მარაგში დაბრუნება', 'Back in stock', 'marketing', PRODUCT, [
  '{{productName}} ისევ მარაგშია', '{{productName}} is back in stock', '{{productName}} კვლავ ხელმისაწვდომია. ფასი: {{productPrice}}.', '{{productName}} is available again. Price: {{productPrice}}.'], { sms: ['{{storeName}}: {{productName}} ისევ მარაგშია.', '{{storeName}}: {{productName}} is back in stock.'] });
CUSTOMER_EVENTS['product.price_drop'] = event('ფასის შემცირება', 'Price drop', 'marketing', PRODUCT, [
  '{{productName}}: ფასი შემცირდა', '{{productName}}: price drop', '{{productName}} ახლა {{productPrice}} ღირს.', '{{productName}} now costs {{productPrice}}.'], { sms: ['{{storeName}}: {{productName}} - {{productPrice}}.', '{{storeName}}: {{productName}} - {{productPrice}}.'] });

/** ტექსტი კამპანიიდან მოდის, ამიტომ შაბლონების გვერდზე არ ჩანს */
const CAMPAIGN_EVENT = { ka: 'მარკეტინგული კამპანია', en: 'Marketing campaign' };
const eventLabel = (name) => CUSTOMER_EVENTS[name] || (name === 'marketing.campaign' ? CAMPAIGN_EVENT : { ka: name, en: name });

/** თანამშრომლებისთვის მხოლოდ აპლიკაციაში. permission — ვინ ხედავს; პერსონალური მონაცემი ტექსტში არ იწერება */
const staffEvent = (ka, en, permission, severity, title, titleEn) => ({ ka, en, permission, severity, title, titleEn });
const STAFF_EVENTS = {
  'staff.order_new': staffEvent('ახალი შეკვეთა', 'New order', 'orders.view', 'info', 'ახალი შეკვეთა {{orderNumber}}', 'New order {{orderNumber}}'),
  'staff.payment_exception': staffEvent('გადახდის გამონაკლისი', 'Payment exception', 'transactions.view', 'warning', 'გადახდა საჭიროებს გადაწყვეტას: {{orderNumber}}', 'Payment needs resolution: {{orderNumber}}'),
  'staff.payment_failed': staffEvent('წარუმატებელი გადახდა', 'Failed payment', 'transactions.view', 'info', 'გადახდა ვერ შესრულდა: {{orderNumber}}', 'Payment failed: {{orderNumber}}'),
  'staff.return_requested': staffEvent('დაბრუნების მოთხოვნა', 'Return request', 'returns.view', 'info', 'ახალი მოთხოვნა {{returnNumber}}', 'New request {{returnNumber}}'),
  'staff.refund_failed': staffEvent('დაბრუნება ვერ შესრულდა', 'Refund failure', 'refunds.view', 'warning', 'თანხის დაბრუნება ვერ შესრულდა: {{orderNumber}}', 'Refund failed: {{orderNumber}}'),
  'staff.delivery_issue': staffEvent('მიწოდების პრობლემა', 'Delivery needs attention', 'orders.view', 'warning', 'ჩაბარება ვერ მოხერხდა: {{orderNumber}}', 'Delivery failed: {{orderNumber}}'),
  'staff.low_stock': staffEvent('დაბალი მარაგი', 'Low inventory', 'inventory.view', 'warning', 'მარაგი იწურება: {{sku}}', 'Low stock: {{sku}}'),
  'staff.delivery_failed': staffEvent('შეტყობინება ვერ გაიგზავნა', 'Failed notification', 'notifications.history.view', 'warning', 'შეტყობინება ვერ გაიგზავნა: {{event}}', 'Notification not delivered: {{event}}'),
};
/** რომელი კლიენტის მოვლენა რომელ თანამშრომლის შეტყობინებასაც ქმნის */
const STAFF_MIRROR = { 'order.confirmed': 'staff.order_new', 'payment.failed': 'staff.payment_failed', 'return.requested': 'staff.return_requested' };

/** ჩანს შაბლონების გვერდზე მხოლოდ ინფორმაციისთვის: ტექსტი და ბმულები დაცულია */
const PROTECTED_TEMPLATES = [
  { event: 'security.email_verification', ka: 'ელ. ფოსტის დადასტურების კოდი', en: 'Email verification code' },
  { event: 'security.password_reset', ka: 'პაროლის აღდგენა', en: 'Password reset' },
  { event: 'security.staff_identity', ka: 'თანამშრომლის ვინაობის კოდი', en: 'Staff identity code' },
];

const CHANNELS = { in_app: { ka: 'აპლიკაციაში', en: 'In-app' }, email: { ka: 'ელ. ფოსტა', en: 'Email' }, sms: { ka: 'SMS', en: 'SMS' } };

module.exports = { PLACEHOLDERS, CUSTOMER_EVENTS, eventLabel, STAFF_EVENTS, STAFF_MIRROR, PROTECTED_TEMPLATES, CHANNELS };
