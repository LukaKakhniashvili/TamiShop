const path = require('path');
const PDFDocument = require('pdfkit');
const { BRAND_NAME } = require('../constants/brand');
const { PAYMENT_STATUS_LABELS } = require('../constants/checkout');
const { ORDER_STATUS_LABELS, ORDER_STATUS_LABELS_EN } = require('../constants/orderStatus');
const { storeConfig } = require('./storeSettings');

/*
 * შეკვეთის ამონაწერი PDF-ში. ეს ინფორმაციული დოკუმენტია და არა ფისკალური ქვითარი ან ანგარიშფაქტურა — ამას თვითონაც აცხადებს.
 * DejaVu Sans შეიცავს ქართულ მხედრულს, მაგრამ არა ₾ ნიშანს, ამიტომ თანხა „GEL"-ით იწერება.
 */
const fontDir = path.dirname(require.resolve('dejavu-fonts-ttf/package.json'));
const REGULAR = path.join(fontDir, 'ttf/DejaVuSans.ttf');
const BOLD = path.join(fontDir, 'ttf/DejaVuSans-Bold.ttf');

const T = {
  ka: {
    title: 'შეკვეთის ამონაწერი', order: 'შეკვეთა', date: 'თარიღი', status: 'სტატუსი', customer: 'მიმღები', delivery: 'მიწოდება', pickup: 'გატანის წერტილი', payment: 'გადახდა',
    item: 'დასახელება', qty: 'რაოდ.', price: 'ფასი', sum: 'ჯამი', items: 'პროდუქტები', bundle: 'კომპლექტის ფასდაკლება', promo: 'პრომოკოდი', exchange: 'გაცვლის ჩათვლა', shipping: 'მიწოდება', free: 'უფასო', total: 'სულ', refunded: 'დაბრუნებული თანხა', tracking: 'თვალყურის ნომერი',
    note: 'დოკუმენტი საინფორმაციოა და არ არის ფისკალური ქვითარი ან ანგარიშფაქტურა.', page: 'გვერდი', notes: 'შენიშვნა',
  },
  en: {
    title: 'Order summary', order: 'Order', date: 'Date', status: 'Status', customer: 'Recipient', delivery: 'Delivery', pickup: 'Pickup location', payment: 'Payment',
    item: 'Item', qty: 'Qty', price: 'Price', sum: 'Total', items: 'Items', bundle: 'Bundle discount', promo: 'Promo code', exchange: 'Exchange credit', shipping: 'Delivery', free: 'Free', total: 'Total', refunded: 'Refunded', tracking: 'Tracking number',
    note: 'This document is for information only and is not a fiscal receipt or a tax invoice.', page: 'Page', notes: 'Note',
  },
};
const PAYMENT_EN = { pending: 'Awaiting payment', processing: 'Processing', paid: 'Paid', pay_on_delivery: 'Pay on delivery', failed: 'Failed', cancelled: 'Cancelled', expired: 'Expired', partially_refunded: 'Partially refunded', refunded: 'Refunded' };
const money = (n) => `${Number(n || 0).toFixed(2)} GEL`;
const clean = (v) => String(v ?? '').replace(/₾/g, 'GEL').replace(/[\u0000-\u001f]/g, ' ').trim();

const orderPdf = async (order, language) => {
  const t = T[language];
  const pick = (source, field) => clean((language === 'en' && source?.[`${field}En`]) || source?.[field]);
  const settings = await storeConfig();
  const store = pick(settings.general, 'name') || BRAND_NAME;
  const number = order.orderNumber || String(order._id).slice(-8).toUpperCase();
  const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true, info: { Title: `${t.title} ${number}`, Author: store } });
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  doc.registerFont('r', REGULAR);
  doc.registerFont('b', BOLD);
  const left = 48;
  const width = doc.page.width - left * 2;
  const bottom = () => doc.page.height - 80;
  const ensure = (height) => { if (doc.y + height > bottom()) doc.addPage(); };

  doc.font('b').fontSize(18).fillColor('#14181f').text(store, left, 48);
  doc.font('r').fontSize(9).fillColor('#5b6472').text([pick(settings.contact, 'address'), clean(settings.contact.phone), clean(settings.contact.email)].filter(Boolean).join('  |  '), { width });
  doc.moveDown(1.2).font('b').fontSize(14).fillColor('#14181f').text(`${t.title}: ${number}`);
  const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tbilisi', dateStyle: 'short', timeStyle: 'short' }).format(order.createdAt);
  const payment = `${pick(order.payment, 'label')} ${order.payment?.status ? `(${language === 'en' ? PAYMENT_EN[order.payment.status] : PAYMENT_STATUS_LABELS[order.payment.status]})` : ''}`.trim();
  doc.moveDown(0.3).font('r').fontSize(9.5).fillColor('#5b6472').text(`${t.date}: ${date}    ${t.status}: ${(language === 'en' ? ORDER_STATUS_LABELS_EN : ORDER_STATUS_LABELS)[order.status]}`);

  const info = order.customerInfo;
  const a = info.address || {};
  const { delivery = {} } = order;
  const field = (label, lines) => {
    const value = lines.map(clean).filter(Boolean).join('\n');
    if (!value) return;
    ensure(40);
    doc.moveDown(0.7).font('b').fontSize(9.5).fillColor('#14181f').text(label, left, doc.y, { width });
    doc.font('r').fillColor('#333a45').text(value, { width });
  };
  field(t.customer, [info.recipient?.name || `${info.firstName} ${info.lastName}`, info.recipient?.phone || info.phone]);
  if (delivery.type === 'pickup') field(t.pickup, [pick(delivery.pickup, 'name'), pick(delivery.pickup, 'address'), pick(delivery.pickup, 'workingHours'), clean(delivery.pickup?.phone)]);
  else field(t.delivery, [pick(delivery, 'label') + (pick(delivery, 'estimate') ? `, ${pick(delivery, 'estimate')}` : ''), [pick(a, 'region'), pick(a, 'city'), pick(a, 'area'), a.street, a.building, a.apartment, a.postalCode].map(clean).filter(Boolean).join(', '), order.fulfillment?.trackingNumber ? `${t.tracking}: ${order.fulfillment.trackingNumber}` : '']);
  field(t.payment, [payment]);

  // ცხრილი
  const cols = [{ x: left, w: width - 220, align: 'left' }, { x: left + width - 215, w: 40, align: 'right' }, { x: left + width - 170, w: 80, align: 'right' }, { x: left + width - 85, w: 85, align: 'right' }];
  const row = (cells, { font = 'r', size = 9 } = {}) => {
    doc.font(font).fontSize(size);
    const height = Math.max(...cells.map((c, i) => doc.heightOfString(c || ' ', { width: cols[i].w }))) + 8;
    ensure(height);
    const { y } = doc;
    doc.fillColor('#14181f');
    cells.forEach((c, i) => doc.text(c, cols[i].x, y + 4, { width: cols[i].w, align: cols[i].align }));
    doc.moveTo(left, y + height).lineTo(left + width, y + height).lineWidth(0.5).strokeColor('#dfe3e8').stroke();
    doc.y = y + height;
  };
  doc.moveDown(1.2);
  row([t.item, t.qty, t.price, t.sum], { font: 'b' });
  for (const i of order.items) row([[pick(i, 'name'), pick(i, 'variantLabel'), i.sku].filter(Boolean).join('\n'), String(i.quantity), money(i.price), money(i.price * i.quantity)]);

  const totals = [
    [t.items, money(order.itemsTotal ?? order.totalPrice)],
    order.discounts?.bundle > 0 && [t.bundle, `-${money(order.discounts.bundle)}`],
    ...((order.discounts?.promotions || []).filter((p) => p.amount > 0).length ? order.discounts.promotions.filter((p) => p.amount > 0).map((p) => [pick(p, 'title') || `${t.promo} ${p.code}`, `-${money(p.amount)}`]) : []),
    !order.discounts?.promotions?.length && order.discounts?.promo > 0 && [`${t.promo}${order.discounts.promoCode ? ` ${order.discounts.promoCode}` : ''}`, `-${money(order.discounts.promo)}`],
    order.discounts?.exchange > 0 && [t.exchange, `-${money(order.discounts.exchange)}`],
    delivery.method && [t.shipping, delivery.cost > 0 ? money(delivery.cost) : t.free],
    [t.total, money(order.totalPrice), true],
    order.refundedTotal > 0 && [t.refunded, `-${money(order.refundedTotal)}`],
  ].filter(Boolean);
  doc.moveDown(0.6);
  for (const [label, value, strong] of totals) {
    ensure(18);
    const { y } = doc;
    doc.font(strong ? 'b' : 'r').fontSize(strong ? 11 : 9.5).fillColor('#14181f');
    doc.text(label, left + width - 300, y, { width: 190, align: 'right' }).text(value, left + width - 100, y, { width: 100, align: 'right' });
    doc.y = y + (strong ? 20 : 16);
  }
  const visible = (order.notes || []).filter((n) => n.visibility === 'customer');
  if (visible.length) field(t.notes, visible.map((n) => n.text));

  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // ქვედა კოლონტიტული ახალ გვერდს არ უნდა ხსნიდეს
    doc.font('r').fontSize(8).fillColor('#7b8494').text(t.note, left, doc.page.height - 50, { width: width - 80 }).text(`${t.page} ${i + 1}/${count}`, left, doc.page.height - 50, { width, align: 'right' });
  }
  doc.end();
  return done;
};

const sendPdf = async (res, order, language, build) => {
  const pdf = await build(order, language);
  res.set({ 'Content-Disposition': `inline; filename="${(order.orderNumber || String(order._id)).replace(/[^\w-]/g, '')}-${language}.pdf"`, 'Cache-Control': 'private, no-store' }).type('application/pdf').send(pdf);
};

module.exports = { orderPdf, sendPdf, FONTS: { REGULAR, BOLD } };
