const { BRAND, esc, renderLayout } = require('./layout');
const { PAYMENT_METHODS, PAYMENT_BANKS, DELIVERY_METHODS } = require('../../constants/checkout');

const money = (n) => `${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₾`;
const F = BRAND.font;

const ORDER_STATUS_LABELS = {
  pending: 'მიღებულია — მუშავდება',
  processing: 'მუშავდება',
  shipped: 'გაგზავნილია',
  completed: 'დასრულებულია',
  cancelled: 'გაუქმებულია',
};

const PAYMENT_STATUS_LABELS = {
  pay_on_delivery: 'გადასახდელია მიტანისას',
  paid: 'გადახდილია',
  pending: 'მოლოდინში',
};

const formatDate = (d) =>
  new Date(d).toLocaleString('ka-GE', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Tbilisi',
  });

// ---------------------------------------------------------------------------
// ვერიფიკაციის კოდი
// ---------------------------------------------------------------------------

/**
 * @param {object} p
 * @param {string} p.code
 * @param {number} p.expiresInMinutes
 */
// მკაცრად ტრანზაქციული წერილი: მოკლე ტექსტი, ბმულების/სურათების/დამალული ტექსტის გარეშე,
// კოდი თემაში არ იწერება; HTML და plain-text ვერსიები ერთსა და იმავე ინფორმაციას შეიცავს.
const verificationEmail = ({ code, expiresInMinutes }) => {
  const footerNote = `ეს წერილი გამოგზავნილია, რადგან ამ მისამართით დაიწყო რეგისტრაცია ${BRAND.name}-ზე.`;

  const body = `
    <tr><td class="px" style="padding:36px 40px 8px 40px;">
      <h1 class="h1" style="margin:0 0 12px 0;font:800 26px/1.25 ${F};color:${BRAND.ink};">დაადასტურეთ ელ. ფოსტა</h1>
      <p style="margin:0 0 10px 0;font:400 15px/1.65 ${F};color:${BRAND.text};">
        გმადლობთ, რომ რეგისტრირდებით ${esc(BRAND.name)}-ზე.
      </p>
      <p style="margin:0;font:400 15px/1.65 ${F};color:${BRAND.text};">
        რეგისტრაციის დასასრულებლად გამოიყენეთ ვერიფიკაციის კოდი:
      </p>
    </td></tr>
    <tr><td class="px" align="center" style="padding:24px 40px;">
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
        <td align="center" bgcolor="${BRAND.accentSoft}" style="background:${BRAND.accentSoft};border:1px solid ${BRAND.border};border-radius:14px;padding:22px 12px;">
          <div class="code" style="font:800 36px/1 'Courier New',Courier,monospace;letter-spacing:10px;color:${BRAND.ink};padding-left:10px;">${esc(code)}</div>
        </td>
      </tr></table>
    </td></tr>
    <tr><td class="px" style="padding:0 40px 8px 40px;">
      <p style="margin:0;font:400 15px/1.65 ${F};color:${BRAND.text};">
        კოდი მოქმედებს ${esc(expiresInMinutes)} წუთის განმავლობაში.
      </p>
    </td></tr>
    <tr><td class="px" style="padding:16px 40px 36px 40px;">
      <p style="margin:0;padding-top:16px;border-top:1px solid ${BRAND.border};font:400 13px/1.6 ${F};color:${BRAND.muted};">
        თუ ანგარიში თქვენ არ შეგიქმნიათ, უბრალოდ უგულებელყავით ეს წერილი. არავის გაუზიაროთ ეს კოდი.
      </p>
    </td></tr>`;

  const text = [
    'დაადასტურეთ ელ. ფოსტა',
    '',
    `გმადლობთ, რომ რეგისტრირდებით ${BRAND.name}-ზე.`,
    'რეგისტრაციის დასასრულებლად გამოიყენეთ ვერიფიკაციის კოდი:',
    '',
    `    ${code}`,
    '',
    `კოდი მოქმედებს ${expiresInMinutes} წუთის განმავლობაში.`,
    '',
    'თუ ანგარიში თქვენ არ შეგიქმნიათ, უბრალოდ უგულებელყავით ეს წერილი. არავის გაუზიაროთ ეს კოდი.',
    '',
    '—',
    footerNote,
    `© ${new Date().getFullYear()} ${BRAND.name}`,
  ].join('\n');

  return {
    subject: `${BRAND.name} — ვერიფიკაციის კოდი`,
    html: renderLayout({ title: 'ელ. ფოსტის ვერიფიკაცია', body, footerNote: esc(footerNote) }),
    text,
  };
};

// ---------------------------------------------------------------------------
// შეკვეთის დადასტურება
// ---------------------------------------------------------------------------

const row = (label, value, { strong = false, color } = {}) => `
  <tr>
    <td width="44%" valign="top" style="padding:7px 12px 7px 0;font:400 14px/1.5 ${F};color:${BRAND.muted};">${label}</td>
    <td align="right" style="padding:7px 0;font:${strong ? 800 : 600} 14px/1.5 ${F};color:${color || BRAND.ink};">${value}</td>
  </tr>`;

const sectionTitle = (text) =>
  `<p style="margin:0 0 8px 0;font:800 13px ${F};letter-spacing:0.8px;text-transform:uppercase;color:${BRAND.ink};">${text}</p>`;

/**
 * @param {object} p
 * @param {object} p.order    — Order დოკუმენტი (plain object)
 * @param {string} p.orderUrl — ბმული შეკვეთების გვერდზე
 */
const orderConfirmationEmail = ({ order, orderUrl }) => {
  const info = order.customerInfo || {};
  const address = info.address || {};
  const payment = order.payment || {};
  const delivery = order.delivery || {};
  const deliveryMethod = DELIVERY_METHODS[delivery.method];
  const isCod = payment.method === 'cod';

  const originalTotal = order.items.reduce((s, i) => s + (i.oldPrice || i.price) * i.quantity, 0);
  const itemsTotal = order.itemsTotal ?? order.items.reduce((s, i) => s + i.price * i.quantity, 0);
  const discount = Math.max(0, Math.round((originalTotal - itemsTotal) * 100) / 100);
  const paymentLabel =
    (PAYMENT_METHODS[payment.method]?.label || payment.method) +
    (payment.provider && PAYMENT_BANKS[payment.provider] ? ` · ${PAYMENT_BANKS[payment.provider].name}` : '');

  const itemRows = order.items
    .map(
      (i) => `
      <tr>
        <td style="padding:12px 0;border-bottom:1px solid ${BRAND.border};font:600 14px/1.45 ${F};color:${BRAND.ink};">
          ${esc(i.name)}${i.variantLabel ? ` <span style="font-weight:400;color:${BRAND.muted};">(${esc(i.variantLabel)})</span>` : ''}
          <div style="font:400 13px ${F};color:${BRAND.muted};padding-top:3px;">
            ${i.quantity} × ${money(i.price)}${i.oldPrice ? ` <span style="text-decoration:line-through;">${money(i.oldPrice)}</span>` : ''}
          </div>
        </td>
        <td align="right" valign="top" style="padding:12px 0 12px 12px;border-bottom:1px solid ${BRAND.border};font:700 14px ${F};color:${BRAND.ink};white-space:nowrap;">
          ${money(i.price * i.quantity)}
        </td>
      </tr>`
    )
    .join('');

  const body = `
    <tr><td class="px" align="center" style="padding:34px 40px 10px 40px;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td width="56" height="56" align="center" valign="middle" bgcolor="${BRAND.successSoft}" style="width:56px;height:56px;background:${BRAND.successSoft};border-radius:28px;font:800 28px ${F};color:${BRAND.success};">✓</td>
      </tr></table>
      <h1 class="h1" style="margin:16px 0 8px 0;font:800 26px/1.25 ${F};color:${BRAND.ink};">შეკვეთა მიღებულია!</h1>
      <p style="margin:0;font:400 15px/1.65 ${F};color:${BRAND.text};">
        გმადლობთ, ${esc(info.firstName)}! თქვენი შეკვეთა წარმატებით გაფორმდა.
        ${isCod ? 'გადახდა მოხდება კურიერთან, შეკვეთის მიღებისას.' : ''}
      </p>
    </td></tr>

    <tr><td class="px" style="padding:22px 40px 6px 40px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td bgcolor="${BRAND.accentSoft}" style="background:${BRAND.accentSoft};border-radius:14px;padding:16px 18px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            <td class="stack" style="font:400 12px ${F};color:${BRAND.muted};">
              შეკვეთის ნომერი
              <div style="font:800 22px/1.3 ${F};color:${BRAND.ink};letter-spacing:1px;">${esc(order.orderNumber)}</div>
              <div style="font:400 12px ${F};color:${BRAND.muted};padding-top:2px;">${esc(formatDate(order.createdAt))}</div>
            </td>
            <td class="stack" align="right" style="font:400 12px ${F};color:${BRAND.muted};">
              ${isCod ? 'გადასახდელი თანხა' : 'გადახდილი თანხა'}
              <div style="font:800 26px/1.3 ${F};color:${BRAND.accentInk};">${money(order.totalPrice)}</div>
            </td>
          </tr></table>
        </td>
      </tr></table>
    </td></tr>

    <tr><td class="px" style="padding:24px 40px 0 40px;">
      ${sectionTitle('შეკვეთილი პროდუქტები')}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${itemRows}</table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px;">
        ${row(`ნივთები (${order.items.reduce((s, i) => s + i.quantity, 0)})`, money(originalTotal))}
        ${discount > 0 ? row('ფასდაკლება', `−${money(discount)}`, { color: BRAND.success }) : ''}
        ${order.discounts?.bundle > 0 ? row('კომპლექტის ფასდაკლება', `−${money(order.discounts.bundle)}`, { color: BRAND.success }) : ''}
        ${order.discounts?.promo > 0 ? row(`პრომოკოდი ${esc(order.discounts.promoCode)}`, `−${money(order.discounts.promo)}`, { color: BRAND.success }) : ''}
        ${row('მიწოდება', delivery.cost > 0 ? money(delivery.cost) : 'უფასო', { color: delivery.cost > 0 ? undefined : BRAND.success })}
        <tr><td colspan="2" style="padding-top:8px;border-top:2px solid ${BRAND.ink};font-size:0;line-height:0;">&nbsp;</td></tr>
        ${row('<span style="color:#181818;font-weight:800;">სულ</span>', `<span style="font-size:18px;">${money(order.totalPrice)}</span>`, { strong: true, color: BRAND.accentInk })}
      </table>
    </td></tr>

    <tr><td class="px" style="padding:26px 40px 0 40px;">
      ${sectionTitle('მიწოდება')}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${row('მიმღები', esc(info.recipient?.name || `${info.firstName} ${info.lastName}`))}
        ${row('ტელეფონი', esc(info.recipient?.phone || info.phone))}
        ${row('ქალაქი', esc(address.city))}
        ${row('მისამართი', esc(address.street) + (address.details ? `, ${esc(address.details)}` : '') + (address.postalCode ? `, ${esc(address.postalCode)}` : ''))}
        ${row('მიწოდების მეთოდი', `${esc(delivery.label || deliveryMethod?.label || 'სტანდარტული მიწოდება')} — ${esc(delivery.estimate || deliveryMethod?.estimate || '')}`)}
        ${row('მიწოდების ღირებულება', delivery.cost > 0 ? money(delivery.cost) : 'უფასო')}
      </table>
    </td></tr>

    <tr><td class="px" style="padding:26px 40px 0 40px;">
      ${sectionTitle('გადახდა და სტატუსი')}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${row('გადახდის მეთოდი', esc(paymentLabel))}
        ${row('გადახდის სტატუსი', esc(PAYMENT_STATUS_LABELS[payment.status] || payment.status))}
        ${row('შეკვეთის სტატუსი', esc(ORDER_STATUS_LABELS[order.status] || order.status))}
      </table>
    </td></tr>

    <tr><td class="px" align="center" style="padding:30px 40px 36px 40px;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td bgcolor="${BRAND.accent}" style="background:${BRAND.accent};border-radius:12px;">
          <a href="${esc(orderUrl)}" style="display:inline-block;padding:14px 28px;font:700 15px ${F};color:${BRAND.onAccent};text-decoration:none;">შეკვეთის ნახვა</a>
        </td>
      </tr></table>
      <p style="margin:18px 0 0 0;font:400 13px/1.6 ${F};color:${BRAND.muted};">
        ${order.user ? 'შეკვეთის სტატუსს ნებისმიერ დროს ნახავთ თქვენს პროფილში.' : 'ეს ბმული პირადია — მისი მეშვეობით ნებისმიერ დროს ნახავთ შეკვეთის სტატუსს.'}
      </p>
    </td></tr>`;

  return {
    subject: `შეკვეთა ${order.orderNumber} მიღებულია — ${BRAND.name}`,
    html: renderLayout({
      title: `შეკვეთა ${order.orderNumber}`,
      preheader: `შეკვეთა ${order.orderNumber} · ${money(order.totalPrice)} · ${isCod ? 'გადახდა კურიერთან' : 'გადახდილია'}`,
      body,
      footerNote: `ეს წერილი გამოგზავნილია, რადგან ${esc(BRAND.name)}-ზე შეკვეთა გააფორმეთ.`,
    }),
  };
};

// ---------------------------------------------------------------------------
// პაროლის აღდგენა / შეკვეთის სტატუსი
// ---------------------------------------------------------------------------

const simpleEmail = ({ heading, paragraphs, button, footerNote, subject }) => ({
  subject,
  html: renderLayout({
    title: heading,
    footerNote: esc(footerNote),
    body: `
    <tr><td class="px" style="padding:36px 40px;">
      <h1 class="h1" style="margin:0 0 14px 0;font:800 26px/1.25 ${F};color:${BRAND.ink};">${esc(heading)}</h1>
      ${paragraphs.map((p) => `<p style="margin:0 0 12px 0;font:400 15px/1.65 ${F};color:${BRAND.text};">${esc(p)}</p>`).join('')}
      ${button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:12px;"><tr>
        <td bgcolor="${BRAND.accent}" style="background:${BRAND.accent};border-radius:10px;">
          <a href="${esc(button.url)}" style="display:inline-block;padding:14px 28px;font:700 15px ${F};color:${BRAND.onAccent};text-decoration:none;">${esc(button.label)}</a>
        </td>
      </tr></table>` : ''}
    </td></tr>`,
  }),
  text: [heading, '', ...paragraphs, '', ...(button ? [`${button.label}: ${button.url}`, ''] : []), '—', footerNote].join('\n'),
});

/** პანელი: ვინაობის დადასტურება authenticator-ის დამატებამდე */
const staffIdentityEmail = ({ code, expiresInMinutes }) =>
  simpleEmail({
    subject: `${BRAND.name} — სამართავი პანელის დადასტურების კოდი`,
    heading: 'ორეტაპიანი ავტორიზაციის გააქტიურება',
    paragraphs: [`დადასტურების კოდი: ${code}`, `კოდი მოქმედებს ${expiresInMinutes} წუთის განმავლობაში. არავის გაუზიაროთ.`, 'თუ პანელში შესვლა თქვენ არ დაგიწყიათ, დაუყოვნებლივ შეცვალეთ პაროლი და აცნობეთ ადმინისტრატორს.'],
    footerNote: `ეს წერილი გამოგზავნილია ${BRAND.name}-ის სამართავი პანელიდან.`,
  });

const passwordResetEmail = ({ url, expiresInMinutes }) =>
  simpleEmail({
    subject: `${BRAND.name} — პაროლის აღდგენა`,
    heading: 'პაროლის აღდგენა',
    paragraphs: [
      'ახალი პაროლის დასაყენებლად დააჭირეთ ღილაკს.',
      `ბმული მოქმედებს ${expiresInMinutes} წუთი და მხოლოდ ერთხელ გამოიყენება.`,
      'თუ პაროლის აღდგენა თქვენ არ მოგითხოვიათ, უგულებელყავით ეს წერილი — პაროლი არ შეიცვლება.',
    ],
    button: { label: 'ახალი პაროლის დაყენება', url },
    footerNote: `ეს წერილი გამოგზავნილია ${BRAND.name}-ზე პაროლის აღდგენის მოთხოვნის გამო.`,
  });

const orderStatusEmail = ({ order, orderUrl }) =>
  simpleEmail({
    subject: `შეკვეთა ${order.orderNumber}: ${ORDER_STATUS_LABELS[order.status]} — ${BRAND.name}`,
    heading: `შეკვეთა ${ORDER_STATUS_LABELS[order.status]}`,
    paragraphs: [`თქვენი შეკვეთის (${order.orderNumber}) სტატუსი განახლდა: ${ORDER_STATUS_LABELS[order.status]}.`],
    button: { label: 'შეკვეთის ნახვა', url: orderUrl },
    footerNote: `ეს წერილი გამოგზავნილია თქვენი შეკვეთის შესახებ ${BRAND.name}-ზე.`,
  });

/** npm run email:test */
const testEmail = () =>
  simpleEmail({
    subject: `${BRAND.name} — საცდელი წერილი`,
    heading: 'საცდელი წერილი',
    paragraphs: ['ეს წერილი ამოწმებს ელ. ფოსტის კონფიგურაციას. პასუხი ან მოქმედება საჭირო არ არის.'],
    footerNote: `გამოგზავნილია ${BRAND.name}-ის სერვერის საცდელი ბრძანებით.`,
  });

module.exports = { testEmail, staffIdentityEmail, passwordResetEmail, orderStatusEmail, verificationEmail, orderConfirmationEmail };
