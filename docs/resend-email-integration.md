# ელ. ფოსტა: SMTP და Resend

Render-ის უფასო Web Service გამავალ SMTP კავშირს ბლოკავს (პორტები 25, 465, 587), ამიტომ იქ Gmail SMTP `ETIMEDOUT`-ით სრულდება. Resend წერილს ჩვეულებრივი HTTPS მოთხოვნით (443) იღებს.

## 1. როგორ მუშაობს

```
კონტროლერები → services/email/emailService.js   წერილის ტიპი და შაბლონი
             → services/email/mailer.js         ერთადერთი გაგზავნის წერტილი, ლოგი
             → services/email/config.js         EMAIL_PROVIDER და შემოწმება
             → services/email/providers/        smtp.js | resend.js
```

| წერილი | ვის | თუ ვერ გაიგზავნა |
|---|---|---|
| რეგისტრაციის კოდი | კლიენტი | `502` `EMAIL_FAILED`; კოდი უქმდება, ლოდინის გარეშე შეიძლება თავიდან ცდა |
| პაროლის აღდგენა | კლიენტი | პასუხი იგივეა, რომ ანგარიშის არსებობა არ გამჟღავნდეს; ძველი პაროლი მუშაობს |
| შეკვეთის დადასტურება | კლიენტი | შეკვეთა რჩება; კოდი იწერება `notifications.confirmationEmailError`-ში |
| შეკვეთის სტატუსი | კლიენტი | სტატუსი მაინც იცვლება |
| 2FA-ს ჩართვის კოდი | თანამშრომელი | `502` `EMAIL_FAILED`; მუშაობს ადმინისტრატორის ერთჯერადი კოდი |

- ერთი წერილი — ერთი მცდელობა (Resend-ზე მაქსიმუმ 10 წამი). არც განმეორება ხდება, არც მეორე პროვაიდერზე ან კონსოლზე გადართვა.
- შეკვეთის წერილებს აქვს `Idempotency-Key`: ერთსა და იმავე მოვლენაზე Resend 24 საათში მეორე წერილს არ აგზავნის.
- წარმატება ნიშნავს, რომ პროვაიდერმა წერილი **მიიღო** — არა იმას, რომ მიმღებამდე მივიდა. მიწოდება ჩანს Resend → Emails გვერდზე.

ლოგის მაგალითი:

```json
{"event":"email","type":"verification","provider":"resend","to":"*@example.com","result":"failed","code":"EMAIL_RECIPIENT_RESTRICTED","providerCode":"403:validation_error","at":"2026-01-01T10:00:00.000Z"}
```

თემა, ტექსტი, კოდები, ბმულები, API გასაღები და პროვაიდერის შეტყობინების ტექსტი ლოგში არ იწერება.

## 2. ცვლადები (მხოლოდ backend)

| ცვლადი | აღწერა |
|---|---|
| `EMAIL_PROVIDER` | `smtp` ან `resend`. ცარიელი = `smtp`. სხვა მნიშვნელობაზე წერილები არ იგზავნება |
| `RESEND_API_KEY` | Resend → API Keys, უფლება **Sending access**. სავალდებულოა `resend`-ზე |
| `RESEND_FROM_EMAIL` | მხოლოდ მისამართი, სახელის გარეშე. სავალდებულოა `resend`-ზე |
| `RESEND_FROM_NAME` | გამგზავნის სახელი. ცარიელი = `Arigato` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | საჭიროა მხოლოდ `smtp`-ზე |
| `EMAIL_REPLY_TO` | არასავალდებულო პასუხის მისამართი, ორივე პროვაიდერზე |
| `EMAIL_DELIVERY=log` | წერილი **კოდებით** კონსოლში იბეჭდება და არ იგზავნება. მხოლოდ `NODE_ENV=development`-ზე; production-ში წერილები ითიშება |

არასრული კონფიგურაციისას სერვერი ეშვება და ლოგში წერს, რომელი ცვლადი აკლია. გასაღები არასდროს ჩაწეროთ `VITE_*` ცვლადში: ის ბრაუზერში ხვდება.

## 3. ლოკალური გარემო

`backend/.env`:

```
EMAIL_PROVIDER=resend
RESEND_API_KEY=<თქვენი გასაღები>
RESEND_FROM_EMAIL=onboarding@resend.dev
RESEND_FROM_NAME=Arigato
```

შეცვლის შემდეგ backend ხელახლა გაუშვით. რეალური გაგზავნის გარეშე სამუშაოდ — `EMAIL_DELIVERY=log`.

## 4. უსაფრთხო შემოწმება

```powershell
cd backend
npm run email:test -- --to=<მისამართი>          # მხოლოდ კონფიგურაცია, არაფერი იგზავნება
npm run email:test -- --to=<მისამართი> --send   # ერთი რეალური წერილი
```

ბრძანება ბაზას არ უკავშირდება, წერილში კი კოდი ან პერსონალური მონაცემი არ არის. `onboarding@resend.dev`-ით მიმღები Resend ანგარიშის ელ. ფოსტა უნდა იყოს.

მიწოდების სხვადასხვა შედეგის სანახავად Resend-ს აქვს [სატესტო მისამართები](https://resend.com/docs/dashboard/emails/send-test-emails): `delivered@resend.dev`, `bounced@resend.dev`, `complained@resend.dev`. ისინიც ლიმიტში ითვლება. ავტომატური ტესტები (`npm test`) პროვაიდერს არ უკავშირდება.

## 5. შეზღუდვა დომენის გარეშე

`onboarding@resend.dev` წერილს **მხოლოდ Resend ანგარიშის საკუთარ ელ. ფოსტაზე** აგზავნის. სხვა მიმღებზე Resend 403-ს აბრუნებს და აპლიკაცია `EMAIL_RECIPIENT_RESTRICTED`-ს წერს. ანუ დომენის დადასტურებამდე:

- სხვა კლიენტები ელ. ფოსტით ვერ დარეგისტრირდებიან, პაროლს ვერ აღადგენენ და შეკვეთის წერილებს ვერ მიიღებენ;
- სხვა თანამშრომელი 2FA-ს ადმინისტრატორის ერთჯერადი კოდით რთავს ([access-and-mfa.md](access-and-mfa.md)).

წერილები სხვა მისამართზე არ გადამისამართდება. `onrender.com` თქვენი დომენი არ არის და მისი დადასტურება შეუძლებელია.

### საკუთარი დომენის დამატება

1. Resend → Domains → Add domain. რეკომენდებულია ქვედომენი, მაგ. `mail.example.ge`.
2. DNS პროვაიდერთან დაამატეთ ზუსტად ის ჩანაწერები, რომლებსაც Resend აჩვენებს (SPF და DKIM). Cloudflare-ზე CNAME — „DNS only".
3. დაელოდეთ სტატუსს **Verified** (ჩვეულებრივ 15 წუთამდე, მაქსიმუმ 72 საათი). შემდეგ დაამატეთ DMARC.
4. **Open და Click tracking დატოვეთ გამორთული** (ნაგულისხმევად ასეა). ეს დომენის პარამეტრია და კოდიდან ცალკეულ წერილზე არ იმართება; ჩართვისას პაროლის აღდგენის ბმული Resend-ის გადამისამართებით გაივლის.
5. შეცვალეთ მხოლოდ `RESEND_FROM_EMAIL`, მაგ. `no-reply@mail.example.ge`, და ხელახლა გაუშვით backend. კოდის შეცვლა საჭირო არ არის.

## 6. უფასო გეგმის ლიმიტები

- 100 წერილი დღეში და 3 000 თვეში; დღიური ლიმიტი ნულდება 00:00 UTC-ზე (04:00 თბილისში).
- 10 მოთხოვნა წამში მთელ გუნდზე.
- 3 დომენი.

ყოველი რეგისტრაცია, შეკვეთა და სტატუსის ცვლილება თითო წერილია. ლოკალური და Render-ის backend ერთი ანგარიშით საერთო ლიმიტს ხარჯავს. ლიმიტის ამოწურვისას წერილები `EMAIL_QUOTA_EXCEEDED`-ით უარიყოფა და მოგვიანებით აღარ იგზავნება. მიმდინარე პირობები: [ლიმიტები](https://resend.com/docs/knowledge-base/account-quotas-and-limits), [ფასები](https://resend.com/pricing).

> Resend წერილის შინაარსს 30 დღე ინახავს. ანგარიშზე წვდომის მქონე ადამიანი კოდებსა და აღდგენის ბმულებს ხედავს — ჩართეთ Resend-ზე 2FA და შეზღუდეთ წევრები.

## 7. Render

1. **arigato-backend → Environment**: დაამატეთ `EMAIL_PROVIDER`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME`. დარწმუნდით, რომ `NODE_ENV=production` და `EMAIL_DELIVERY` მითითებული არ არის. სასურველია ლოკალურისგან განსხვავებული API გასაღები. SMTP ცვლადები შეიძლება დარჩეს.
2. ხელით განათავსეთ `arigato-backend`. ამ ცვლილებას frontend-ების განახლება და ბაზის მიგრაცია არ სჭირდება.
3. ლოგში არ უნდა იყოს `[email] კონფიგურაცია არასრულია`.
4. პაროლის აღდგენა მოითხოვეთ კლიენტის იმ ანგარიშისთვის, რომლის ელ. ფოსტაც Resend ანგარიშისაა. ლოგში უნდა გამოჩნდეს `"result":"accepted"`.

**უკან დაბრუნება:** `EMAIL_PROVIDER=smtp` და backend-ის ხელახალი გაშვება. Render Free-ზე SMTP კვლავ დაბლოკილი იქნება, ანუ წერილები არ გაიგზავნება. თუ პრობლემა კოდშია, განათავსეთ წინა ვერსია; ბაზაში დასაბრუნებელი არაფერია.

**პროვაიდერის გადართვა:** შეცვალეთ `EMAIL_PROVIDER` და ხელახლა გაუშვით backend. ორივეს ცვლადები შეიძლება ერთდროულად იყოს შევსებული.

## 8. შეცდომები

| ლოგის `code` | მიზეზი და გამოსწორება |
|---|---|
| `EMAIL_NOT_CONFIGURED` | ცვლადი აკლია ან არასწორია — სახელი წერია გაშვების ლოგში |
| `EMAIL_AUTH_FAILED` | გასაღები არასწორია, წაშლილია ან შეჩერებული. შექმენით ახალი |
| `EMAIL_RECIPIENT_RESTRICTED` | `onboarding@resend.dev` და სხვისი მისამართი — დაადასტურეთ დომენი (პუნქტი 5) |
| `EMAIL_DOMAIN_NOT_VERIFIED` | `RESEND_FROM_EMAIL`-ის დომენი Resend-ში დადასტურებული არ არის |
| `EMAIL_SENDER_REJECTED` | `RESEND_FROM_EMAIL` არასწორია |
| `EMAIL_RECIPIENT_INVALID` | მიმღების მისამართი არასწორია |
| `EMAIL_RATE_LIMITED` | წამში ძალიან ბევრი მოთხოვნა — სცადეთ მოგვიანებით |
| `EMAIL_QUOTA_EXCEEDED` | დღიური ან თვიური ლიმიტი ამოიწურა (`providerCode` აჩვენებს რომელი) |
| `EMAIL_TIMEOUT`, `EMAIL_NETWORK_ERROR` | პროვაიდერი მიუწვდომელია. Render Free + `smtp` — მოსალოდნელია, გადართეთ `resend`-ზე |
| `EMAIL_PROVIDER_ERROR` | სხვა შეცდომა — იხილეთ `providerCode` და [Resend-ის სია](https://resend.com/docs/api-reference/errors) |

`accepted` წერია, მაგრამ წერილი არ ჩანს: შეამოწმეთ სპამი და Resend → Emails.

წყარო: [Send email](https://resend.com/docs/api-reference/emails/send-email), [Idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys), [Tracking](https://resend.com/docs/dashboard/domains/tracking), [resend.dev-ის შეზღუდვა](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain).
