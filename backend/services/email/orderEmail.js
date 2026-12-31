const { BRAND, esc, renderLayout } = require('./layout');
const { PAYMENT_METHODS, PAYMENT_BANKS, PAYMENT_STATUS_LABELS } = require('../../constants/checkout');

/* შეტყობინებების ცენტრის წერილები (services/notifications). ბმულის მისამართი და შეკვეთის ცხრილი შაბლონიდან არ იცვლება */

const F = BRAND.font;
const money = (n) => `${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₾`;
const formatDate = (d, language) =>
  new Date(d).toLocaleString(language === 'en' ? 'en-GB' : 'ka-GE', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tbilisi' });

const row = (label, value, { strong = false, color } = {}) => `
  <tr>
    <td width="44%" valign="top" style="padding:7px 12px 7px 0;font:400 14px/1.5 ${F};color:${BRAND.muted};">${label}</td>
    <td align="right" style="padding:7px 0;font:${strong ? 800 : 600} 14px/1.5 ${F};color:${color || BRAND.ink};">${value}</td>
  </tr>`;
const sectionTitle = (text) => `<p style="margin:0 0 8px 0;font:800 13px ${F};letter-spacing:0.8px;text-transform:uppercase;color:${BRAND.ink};">${text}</p>`;
const section = (title, rows) => `
    <tr><td class="px" style="padding:26px 40px 0 40px;">
      ${sectionTitle(title)}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
    </td></tr>`;
const button = (url, label) => `
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td bgcolor="${BRAND.accentFill}" style="background:${BRAND.accentFill};border-radius:12px;">
          <a href="${esc(url)}" style="display:inline-block;padding:14px 28px;font:700 15px ${F};color:${BRAND.onAccent};text-decoration:none;">${esc(label)}</a>
        </td>
      </tr></table>`;
const styled = (html) => html.replace(/<p>/g, `<p style="margin:0 0 10px 0;font:400 15px/1.65 ${F};color:${BRAND.text};">`);

const EN_PAYMENT = { card: 'Card payment', cod: 'Cash on delivery', bank_transfer: 'Bank transfer', exchange: 'Exchange' };
const EN_PAYMENT_STATUS = { pending: 'Awaiting payment', processing: 'Processing', paid: 'Paid', pay_on_delivery: 'Pay on delivery', failed: 'Failed', cancelled: 'Cancelled', expired: 'Expired', partially_refunded: 'Partially refunded', refunded: 'Refunded' };

/** შეკვეთის დადასტურება სრული ცხრილით; ყველა მნიშვნელობა შეკვეთის ასლიდან */
const orderEmail = ({ order, subject, bodyHtml, url, language = 'ka', storeName = BRAND.name }) => {
  const en = language === 'en';
  const L = (ka, english) => (en ? english : ka);
  const pick = (o, field) => (en && o?.[`${field}En`]) || o?.[field] || '';
  const info = order.customerInfo;
  const address = info.address || {};
  const { delivery = {}, payment = {}, discounts = {} } = order;
  const paid = payment.status === 'paid';
  const pickup = delivery.pickup;

  const originalTotal = order.items.reduce((s, i) => s + (i.oldPrice || i.price) * i.quantity, 0);
  const itemsTotal = order.itemsTotal ?? order.items.reduce((s, i) => s + i.price * i.quantity, 0);
  const minus = (label, amount) => (amount >= 0.005 ? row(label, `-${money(amount)}`, { color: BRAND.success }) : '');
  const paymentLabel = `${pick(payment, 'label') || L(PAYMENT_METHODS[payment.method]?.label, EN_PAYMENT[payment.method]) || ''}${PAYMENT_BANKS[payment.provider] ? ` · ${L(PAYMENT_BANKS[payment.provider].name, PAYMENT_BANKS[payment.provider].latin)}` : ''}`;
  const itemRows = order.items.map((i) => `
      <tr>
        <td style="padding:12px 0;border-bottom:1px solid ${BRAND.border};font:600 14px/1.45 ${F};color:${BRAND.ink};">
          ${esc(pick(i, 'name'))}${i.variantLabel ? ` <span style="font-weight:400;color:${BRAND.muted};">(${esc(pick(i, 'variantLabel'))})</span>` : ''}
          <div style="font:400 13px ${F};color:${BRAND.muted};padding-top:3px;">
            ${i.quantity} × ${money(i.price)}${i.oldPrice ? ` <span style="text-decoration:line-through;">${money(i.oldPrice)}</span>` : ''}
          </div>
        </td>
        <td align="right" valign="top" style="padding:12px 0 12px 12px;border-bottom:1px solid ${BRAND.border};font:700 14px ${F};color:${BRAND.ink};white-space:nowrap;">${money(i.price * i.quantity)}</td>
      </tr>`).join('');
  const street = [address.street, address.building && L(`კორპ. ${address.building}`, `bldg. ${address.building}`), address.floor && L(`სართ. ${address.floor}`, `floor ${address.floor}`), address.apartment && L(`ბინა ${address.apartment}`, `apt. ${address.apartment}`), address.details, address.postalCode].filter(Boolean).join(', ');
  const free = L('უფასო', 'Free');

  const body = `
    <tr><td class="px" align="center" style="padding:34px 40px 10px 40px;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td width="56" height="56" align="center" valign="middle" bgcolor="${BRAND.successSoft}" style="width:56px;height:56px;background:${BRAND.successSoft};border-radius:28px;font:800 28px ${F};color:${BRAND.success};">✓</td>
      </tr></table>
      <div style="padding-top:16px;">${styled(bodyHtml)}</div>
    </td></tr>
    <tr><td class="px" style="padding:22px 40px 6px 40px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td bgcolor="${BRAND.accentSoft}" style="background:${BRAND.accentSoft};border-radius:14px;padding:16px 18px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            <td class="stack" style="font:400 12px ${F};color:${BRAND.muted};">
              ${L('შეკვეთის ნომერი', 'Order number')}
              <div style="font:800 22px/1.3 ${F};color:${BRAND.ink};letter-spacing:1px;">${esc(order.orderNumber)}</div>
              <div style="font:400 12px ${F};color:${BRAND.muted};padding-top:2px;">${esc(formatDate(order.createdAt, language))}</div>
            </td>
            <td class="stack" align="right" style="font:400 12px ${F};color:${BRAND.muted};">
              ${paid ? L('გადახდილი თანხა', 'Amount paid') : L('გადასახდელი თანხა', 'Amount due')}
              <div style="font:800 26px/1.3 ${F};color:${BRAND.accentInk};">${money(order.totalPrice)}</div>
            </td>
          </tr></table>
        </td>
      </tr></table>
    </td></tr>
    <tr><td class="px" style="padding:24px 40px 0 40px;">
      ${sectionTitle(L('შეკვეთილი პროდუქტები', 'Ordered products'))}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${itemRows}</table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px;">
        ${row(`${L('ნივთები', 'Items')} (${order.items.reduce((s, i) => s + i.quantity, 0)})`, money(originalTotal))}
        ${minus(L('ფასდაკლება', 'Discount'), originalTotal - itemsTotal)}
        ${minus(L('კომპლექტის ფასდაკლება', 'Bundle discount'), discounts.bundle)}
        ${discounts.promotions?.length ? discounts.promotions.map((p) => minus(esc(pick(p, 'title')) || (p.automatic ? L('შეთავაზება', 'Offer') : `${L('პრომოკოდი', 'Promo code')} ${esc(p.code)}`), p.amount)).join('') : minus(`${L('პრომოკოდი', 'Promo code')} ${esc(discounts.promoCode)}`, discounts.promo)}
        ${minus(L('გაცვლა', 'Exchange credit'), discounts.exchange)}
        ${row(L('მიწოდება', 'Delivery'), delivery.cost > 0 ? money(delivery.cost) : free, { color: delivery.cost > 0 ? undefined : BRAND.success })}
        <tr><td colspan="2" style="padding-top:8px;border-top:2px solid ${BRAND.ink};font-size:0;line-height:0;">&nbsp;</td></tr>
        ${row(`<span style="color:${BRAND.ink};font-weight:800;">${L('სულ', 'Total')}</span>`, `<span style="font-size:18px;">${money(order.totalPrice)}</span>`, { strong: true, color: BRAND.accentInk })}
      </table>
    </td></tr>
    ${section(pickup ? L('გატანა', 'Pickup') : L('მიწოდება', 'Delivery'), [
      row(L('მიმღები', 'Recipient'), esc(info.recipient?.name || `${info.firstName} ${info.lastName}`)),
      row(L('ტელეფონი', 'Phone'), esc(info.recipient?.phone || info.phone)),
      ...(pickup
        ? [row(L('წერტილი', 'Location'), esc(pick(pickup, 'name'))), row(L('მისამართი', 'Address'), esc(pick(pickup, 'address'))), pick(pickup, 'workingHours') && row(L('სამუშაო საათები', 'Working hours'), esc(pick(pickup, 'workingHours')))]
        : [row(L('ქალაქი', 'City'), esc([pick(address, 'city'), pick(address, 'area')].filter(Boolean).join(', '))), row(L('მისამართი', 'Address'), esc(street))]),
      row(L('მეთოდი', 'Method'), esc([pick(delivery, 'label'), pick(delivery, 'estimate')].filter(Boolean).join(' - '))),
    ].filter(Boolean).join(''))}
    ${section(L('გადახდა', 'Payment'), [
      row(L('გადახდის მეთოდი', 'Payment method'), esc(paymentLabel)),
      row(L('გადახდის სტატუსი', 'Payment status'), esc(L(PAYMENT_STATUS_LABELS, EN_PAYMENT_STATUS)[payment.status] || '')),
      !paid && pick(payment, 'instructions') && row(L('ინსტრუქცია', 'Instructions'), esc(pick(payment, 'instructions'))),
    ].filter(Boolean).join(''))}
    <tr><td class="px" align="center" style="padding:30px 40px 36px 40px;">
      ${button(url, L('შეკვეთის ნახვა', 'View order'))}
      ${order.user ? '' : `<p style="margin:18px 0 0 0;font:400 13px/1.6 ${F};color:${BRAND.muted};">${L('ეს ბმული პირადია: არავის გაუზიაროთ.', 'This link is private. Do not share it.')}</p>`}
    </td></tr>`;

  return {
    subject,
    html: renderLayout({ title: subject, language, body, footerNote: L(`ეს წერილი გამოგზავნილია, რადგან ${esc(storeName)}-ზე შეკვეთა გააფორმეთ.`, `You received this email because you placed an order at ${esc(storeName)}.`) }),
  };
};

/** მოკლე შეტყობინება ერთი ღილაკით */
const noticeEmail = ({ subject, bodyHtml, url, language = 'ka', storeName = BRAND.name, unsubscribeUrl }) => {
  const L = (ka, en) => (language === 'en' ? en : ka);
  return {
    subject,
    html: renderLayout({
      title: subject,
      language,
      footerNote: unsubscribeUrl
        ? `${L(`ეს წერილი მიიღეთ, რადგან ${esc(storeName)}-ის სიახლეებზე თანხმობა განაცხადეთ.`, `You received this email because you agreed to receive news from ${esc(storeName)}.`)} <a href="${esc(unsubscribeUrl)}" style="color:${BRAND.muted};">${L('გამოწერის გაუქმება', 'Unsubscribe')}</a>`
        : L(`ეს წერილი გამოგზავნილია ${esc(storeName)}-ზე თქვენი ანგარიშის ან შეკვეთის შესახებ.`, `This email is about your account or order at ${esc(storeName)}.`),
      body: `<tr><td class="px" style="padding:36px 40px;">${styled(bodyHtml)}<div style="padding-top:12px;">${button(url, L('დეტალების ნახვა', 'View details'))}</div></td></tr>`,
    }),
  };
};

module.exports = { orderEmail, noticeEmail };
