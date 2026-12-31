const { BRAND, esc, renderLayout } = require('./layout');

const F = BRAND.font;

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
    '-',
    footerNote,
    `© ${new Date().getFullYear()} ${BRAND.name}`,
  ].join('\n');

  return {
    subject: `${BRAND.name} - ვერიფიკაციის კოდი`,
    html: renderLayout({ title: 'ელ. ფოსტის ვერიფიკაცია', body, footerNote: esc(footerNote) }),
    text,
  };
};

// ---------------------------------------------------------------------------
// პაროლის აღდგენა და სხვა მოკლე წერილები (შეკვეთის წერილები — orderEmail.js)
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
        <td bgcolor="${BRAND.accentFill}" style="background:${BRAND.accentFill};border-radius:10px;">
          <a href="${esc(button.url)}" style="display:inline-block;padding:14px 28px;font:700 15px ${F};color:${BRAND.onAccent};text-decoration:none;">${esc(button.label)}</a>
        </td>
      </tr></table>` : ''}
    </td></tr>`,
  }),
  text: [heading, '', ...paragraphs, '', ...(button ? [`${button.label}: ${button.url}`, ''] : []), '-', footerNote].join('\n'),
});

/** პანელი: ვინაობის დადასტურება authenticator-ის დამატებამდე */
const staffIdentityEmail = ({ code, expiresInMinutes }) =>
  simpleEmail({
    subject: `${BRAND.name} - სამართავი პანელის დადასტურების კოდი`,
    heading: 'ორეტაპიანი ავტორიზაციის გააქტიურება',
    paragraphs: [`დადასტურების კოდი: ${code}`, `კოდი მოქმედებს ${expiresInMinutes} წუთის განმავლობაში. არავის გაუზიაროთ.`, 'თუ პანელში შესვლა თქვენ არ დაგიწყიათ, დაუყოვნებლივ შეცვალეთ პაროლი და აცნობეთ ადმინისტრატორს.'],
    footerNote: `ეს წერილი გამოგზავნილია ${BRAND.name}-ის სამართავი პანელიდან.`,
  });

const passwordResetEmail = ({ url, expiresInMinutes }) =>
  simpleEmail({
    subject: `${BRAND.name} - პაროლის აღდგენა`,
    heading: 'პაროლის აღდგენა',
    paragraphs: [
      'ახალი პაროლის დასაყენებლად დააჭირეთ ღილაკს.',
      `ბმული მოქმედებს ${expiresInMinutes} წუთი და მხოლოდ ერთხელ გამოიყენება.`,
      'თუ პაროლის აღდგენა თქვენ არ მოგითხოვიათ, უგულებელყავით ეს წერილი - პაროლი არ შეიცვლება.',
    ],
    button: { label: 'ახალი პაროლის დაყენება', url },
    footerNote: `ეს წერილი გამოგზავნილია ${BRAND.name}-ზე პაროლის აღდგენის მოთხოვნის გამო.`,
  });

/** ელ. ფოსტის შეცვლა: კოდი ახალ მისამართზე, შეტყობინება ძველზე */
const emailChangeCode = ({ code, expiresInMinutes }) =>
  simpleEmail({
    subject: `${BRAND.name} - ახალი ელ. ფოსტის დადასტურება`,
    heading: 'ახალი ელ. ფოსტის დადასტურება / Confirm your new email',
    paragraphs: [`დადასტურების კოდი / Confirmation code: ${code}`, `კოდი მოქმედებს ${expiresInMinutes} წუთის განმავლობაში. არავის გაუზიაროთ.`, 'თუ შეცვლა თქვენ არ მოგითხოვიათ, უგულებელყავით ეს წერილი. If you did not request this change, ignore this email.'],
    footerNote: `ეს წერილი გამოგზავნილია ${BRAND.name}-ზე ანგარიშის ელ. ფოსტის შეცვლის მოთხოვნის გამო.`,
  });
const emailChangedNotice = () =>
  simpleEmail({
    subject: `${BRAND.name} - ანგარიშის ელ. ფოსტა შეიცვალა`,
    heading: 'ანგარიშის ელ. ფოსტა შეიცვალა / Your account email was changed',
    paragraphs: ['თქვენი ანგარიშის ელ. ფოსტა შეიცვალა და ეს მისამართი შესვლისთვის აღარ გამოიყენება.', 'თუ ეს თქვენ არ გაგიკეთებიათ, დაუყოვნებლივ დაგვიკავშირდით. If this was not you, contact us immediately.'],
    footerNote: `ეს წერილი გამოგზავნილია ${BRAND.name}-ზე ანგარიშის უსაფრთხოებისთვის.`,
  });

/** npm run email:test */
const testEmail = () =>
  simpleEmail({
    subject: `${BRAND.name} - საცდელი წერილი`,
    heading: 'საცდელი წერილი',
    paragraphs: ['ეს წერილი ამოწმებს ელ. ფოსტის კონფიგურაციას. პასუხი ან მოქმედება საჭირო არ არის.'],
    footerNote: `გამოგზავნილია ${BRAND.name}-ის სერვერის საცდელი ბრძანებით.`,
  });

module.exports = { testEmail, staffIdentityEmail, passwordResetEmail, verificationEmail, emailChangeCode, emailChangedNotice };
