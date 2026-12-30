# Arigato — ონლაინ მაღაზია

ありがとう · Since 2015. ელექტრონიკა, მობილური აქსესუარები და გაჯეტები.

**React 18 + Vite** · **Node.js + Express** · **MongoDB (Mongoose)**

## შესაძლებლობები

- **კატალოგი**: ნებისმიერი სიღრმის ქვეკატეგორიები, კატეგორიის საკუთარი ფილტრები, ძიება მინიშნებებით, ფილტრები და დალაგება მისამართის ზოლში, ბრენდების და შეთავაზებების გვერდები
- **ორი ენა**: პროდუქტის, კატეგორიის, ბრენდის, ბანერის, კამპანიის, კომპლექტისა და პარამეტრების ტექსტი ქართულად და ინგლისურად; ცარიელ თარგმანს ქართული ცვლის
- **კატალოგის მენიუ**: მრავალდონიანი მენიუ, კატეგორიების გამოჩენა, რიგითობა და მთავარი გვერდის ბარათები პანელიდან — [docs/mega-menu-category-navigation.md](docs/mega-menu-category-navigation.md)
- **SKU და მარაგი**: უნიკალური კოდი პროდუქტსა და ვარიანტს, რეზერვი შეკვეთისას, მოძრაობის უცვლელი ისტორია, დაბალი მარაგი, იმპორტი და ექსპორტი (CSV, XLSX) - [docs/catalog-inventory-localization.md](docs/catalog-inventory-localization.md)
- **მახასიათებლები, ფილტრები და ძიება**: კატეგორიის მახასიათებლები მემკვიდრეობით, ფილტრების პანელი, ბარათის სტრიქონი და რელევანტური ძიება ორ ენაზე, კოდის შეცვლის გარეშე - [docs/category-attributes-search.md](docs/category-attributes-search.md)
- **პროდუქტი**: ვარიანტები (ფერი, მეხსიერება…) საკუთარი ფასით, მარაგით და სურათებით; კომპლექტები ფასდაკლებით; თავსებადი აქსესუარები; მოდერირებული შეფასებები
- **სია და შედარება**: სურვილები, 4-მდე პროდუქტის შედარება, კალათა — ანგარიშით ყველა მოწყობილობაზე ერთნაირია
- **შეკვეთა**: 4 ეტაპი, მხოლოდ ანგარიშით და დადასტურებული ტელეფონით, „ახლავე ყიდვა“ კალათის შეუცვლელად, პრომოკოდი, კურიერთან ან ბარათით (BOG/TBC) გადახდა
- **ანგარიში**: შეკვეთები და მათი მდგომარეობა, მისამართები, ტელეფონის შეცვლა SMS კოდით, ნანახი პროდუქტები, შეტყობინებები, პაროლი
- **სამართავი პანელი** (ცალკე აპლიკაცია, `admin-frontend`): პროდუქტები და ვარიანტები, კატეგორიები, ბრენდები, შეკვეთები, ბანერები, კამპანიები, პრომოკოდები, კომპლექტები, შეფასებები, კლიენტები, თანამშრომლები, მაღაზიის პარამეტრები; შეკვეთების და კლიენტების CSV ექსპორტი
- ღია და მუქი თემა; ქართული (ნაგულისხმევი) და ინგლისური ინტერფეისი

## გაშვება

საჭიროა Node.js 20.19+ (24-ის ჩათვლით) და MongoDB Atlas ან ლოკალური **replica set** (`mongod --replSet rs0`, შემდეგ ერთხელ `rs.initiate()`): შეკვეთა და მარაგი ტრანზაქციით იწერება.

```bash
# API — http://localhost:5000
cd backend
cp .env.example .env        # შეავსეთ MONGO_URI, JWT_SECRET, GOOGLE_CLIENT_ID; პანელისთვის STAFF_MFA_ENCRYPTION_KEY (npm run mfa:key)
npm install
npm run dev

# საიტი — http://localhost:5173
cd frontend
cp .env.example .env        # შეავსეთ VITE_GOOGLE_CLIENT_ID
npm install
npm run dev

# პანელი — http://localhost:5174
cd admin-frontend
cp .env.example .env
npm install
npm run dev
```

**ცარიელი ბაზა:** `npm run seed:catalog` ამატებს სადემონსტრაციო კატალოგს (`-- --dry-run` — მხოლოდ შემოწმება).

**Google-ით შესვლა:** [Google Cloud Console](https://console.cloud.google.com/apis/credentials) → Create Credentials → OAuth client ID → Web application. Authorized JavaScript origins-ში დაამატეთ `http://localhost:5173` და საიტის რეალური მისამართი.

**სამართავი პანელი** ცალკე აპლიკაციაა საკუთარი ანგარიშებით. პირველი ადმინისტრატორი, არსებული ანგარიშების მიგრაცია და Render — [docs/admin-app.md](docs/admin-app.md).

## არსებული ბაზის განახლება

ძველი ვერსიის ბაზაზე ახალი ვერსიის გაშვებამდე ერთხელ:

```bash
cd backend
npm run migrate -- --dry-run   # რა შეიცვლება; არაფერი იწერება
npm run migrate
```

ჯერ გააკეთეთ ბაზის სარეზერვო ასლი. სკრიპტი არაფერს შლის და უსაფრთხოა ხელახლა გასაშვებად; შეცვლილი ველების საწყისი მნიშვნელობები ინახება `migration_backups` კოლექციაში.

1. ტექსტად შენახული ბრენდი, კოდი, მარაგი და ქვეკატეგორია გადადის ცალკე ველებში. ძველი სახელი („Tam`i“) იცვლება „Arigato“-თი.
2. რეიტინგი ითვლება მხოლოდ დამტკიცებული შეფასებებიდან. სადემონსტრაციო რეიტინგები ნულდება.
3. გაყიდვების რაოდენობა ითვლება არსებული შეკვეთებიდან.
4. ბაზაში base64-ით შენახული სურათები გადადის ოპტიმიზებულ WebP-ზე (`/api/image/:id`).
5. ივსება ფილტრები და ძიების ველები.

ტელეფონის დადასტურებას, სტატუსების ისტორიასა და ექსპორტს მიგრაცია არ სჭირდება — ახალი ველები არასავალდებულოა:

- `User.phoneVerified`, `User.phoneVerifiedAt` — ძველ ანგარიშებზე არ არის; მათი ნომერი მაინც მოქმედია და ხელახლა დადასტურებას არ ითხოვს
- `Order.statusHistory[]`: `from`, `actor`, `admin`, `adminName` — ძველ ჩანაწერებში მხოლოდ `status` და `at`
- `phoneverifications` კოლექცია — დაუსრულებელი დადასტურებები; იქმნება და სუფთავდება ავტომატურად (TTL)

## Production

- `NODE_ENV=production`, ძლიერი `JWT_SECRET`, `CLIENT_URL` და `PUBLIC_API_URL` რეალური HTTPS მისამართებით. პროქსის უკან — `TRUST_PROXY=1`.
- **რეკომენდებულია `SERVE_FRONTEND=true`**: backend ემსახურება `frontend/dist`-ს და ყოველ გვერდს სერვერზევე უმატებს სათაურს, აღწერას, canonical-ს, Open Graph-სა და სტრუქტურირებულ მონაცემებს. ამ დროს frontend ააწყვეთ `VITE_API_URL=/api`-ით. ცალკე ჰოსტინგზე ეს მონაცემები მხოლოდ ბრაუზერში ემატება და სოციალური ქსელები მათ ვერ ხედავენ.
- **ბარათით გადახდა**: `CARD_PAYMENTS_ENABLED=true` და ბანკის credentials. Callback მისამართი: `<PUBLIC_API_URL>/api/payments/callback/bog` (ან `tbc`). სატესტო გადახდის გვერდი მუშაობს მხოლოდ development-ში; production-ში ბანკი credentials-ის გარეშე მიუწვდომელია.
- **ელ. ფოსტა**: `EMAIL_PROVIDER=smtp` ან `resend` — [docs/resend-email-integration.md](docs/resend-email-integration.md). რეგისტრაციასა და პაროლის აღდგენას მომუშავე პროვაიდერი სჭირდება. Render Free SMTP-ს ბლოკავს — იქ საჭიროა `resend`.
- **⚠ SMS პროვაიდერი აუცილებელია**: შეკვეთას დადასტურებული ტელეფონი სჭირდება. პროვაიდერის გარეშე production-ში ახალი ნომერი ვერ დადასტურდება, ანუ კლიენტი, რომელსაც ანგარიშზე ნომერი არ აქვს, ვერ შეუკვეთავს. დამატება: ფუნქცია `send({ to, text })` ფაილში `backend/services/sms/`, ჩანაწერი `PROVIDERS`-ში და `SMS_PROVIDER=<სახელი>`.
- **წვდომის კოდი და პანელის ორეტაპიანი ავტორიზაცია**: [docs/access-and-mfa.md](docs/access-and-mfa.md). `STAFF_MFA_ENCRYPTION_KEY` სავალდებულოა — მის გარეშე პანელში შესვლა დაბლოკილია.
- **სატესტო კოდი**: `OTP_TEST_MODE=true` — კოდი ყოველთვის `000000`, SMS არ იგზავნება. მოქმედებს მხოლოდ `NODE_ENV=development` ან `test`-ზე.

ყველა პარამეტრი აღწერილია `backend/.env.example` და `frontend/.env.example` ფაილებში.

## რა უნდა შეავსოს მაღაზიამ

პანელი → **პარამეტრები**. ცარიელი ველი ან გვერდი საიტზე არ ჩანს.

- ტელეფონი, ელ. ფოსტა, მისამართი, სამუშაო საათები, სოციალური ქსელები
- მიწოდების მეთოდები, ფასი, ვადა და უფასო მიწოდების ზღვარი
- გვერდები: ჩვენ შესახებ, გარანტია, დაბრუნება, კონფიდენციალურობა, წესები და პირობები; ხშირი კითხვები
- ოფიციალური ლოგო, თუ არსებობს: `frontend/src/components/Logo.jsx` და `frontend/public/` (favicon, og-image)

## როგორ მუშაობს

- **ფასს მხოლოდ სერვერი ითვლის** (`backend/services/pricing.js`): კალათა, პრომოკოდი, კომპლექტი და მიწოდება მოწმდება `cart-quote`-ზე და ხელახლა `order-create`-ზე.
- **კამპანია ფასს არ ცვლის** — აჯგუფებს პროდუქტებს და მართავს ჩვენების ვადას. ფასდაკლება პროდუქტის ფასში იწერება.
- **შეკვეთა მხოლოდ ანგარიშით**: სტუმარი კალათას ავსებს, გაფორმებისას შედის ან რეგისტრირდება და ბრუნდება `/checkout`-ზე. ძველი სტუმრის შეკვეთები კვლავ იხსნება წერილის საიდუმლო ბმულით.
- **ტელეფონი** იცვლება მხოლოდ SMS კოდით (`backend/services/phoneVerification.js`): 6 ციფრი, 3 წუთი, 5 მცდელობა, ხელახლა გაგზავნა 30 წამში, მაქსიმუმ 5 კოდი საათში. შეკვეთაში ინახება ნომრის ასლი.
- **შეკვეთის სტატუსი** იცვლება მხოლოდ თანმიმდევრულად: მოლოდინში → მუშავდება → გაგზავნილია → დასრულებულია. გაუქმება შესაძლებელია ნებისმიერი ეტაპიდან და შეუქცევადია; თანხას ავტომატურად არ აბრუნებს.
- **ფილტრები**: კატეგორიის ფილტრებს ადმინი განსაზღვრავს (პანელი → კატეგორიები), მნიშვნელობებს — პროდუქტის გვერდზე. ქვეკატეგორია მშობლის ფილტრებსაც იყენებს.
- **გადაუხდელი ბარათის შეკვეთა** მარაგს დროებით იკავებს; გაუქმების ან ვადის ამოწურვისას მარაგი ბრუნდება.
- **კალათის სინქრონიზაცია**: პირველი შესვლისას სტუმრის და ანგარიშის კალათები ერთიანდება, გასვლისას ბრაუზერის კალათა სუფთავდება.
- **თარგმანი**: ტექსტი კოდში ქართულად იწერება — `t('კალათა')`; ინგლისური — `frontend/src/i18n/en.js`. პროდუქტების და კატეგორიების სახელები ბაზიდან მოდის და ერთ ენაზეა. პანელი ქართულია; ორენოვანია მხოლოდ როლების გვერდი.

## ტესტები

```bash
cd backend && npm test      # მეხსიერებაში გაშვებული MongoDB; თქვენს ბაზას არ ეხება
cd frontend && npm run build
cd admin-frontend && npm run build
```

## API

წვდომის კოდი: GET `access-gate-status?app=customer|admin`, POST `access-gate-verify` `{ app, code }`, POST `access-gate-logout` `{ app }`. როცა ჩართულია, დანარჩენი endpoint-ები მის გარეშე აბრუნებს `403 ACCESS_GATE_REQUIRED`-ს.

მისამართების ფორმატი: `/api/<რესურსი>-<მოქმედება>` (`backend/routes/apiRoutes.js`). ძველი მისამართები (`/api/orders`, `/api/products/:id` …) კვლავ მუშაობს და აბრუნებს `Deprecation: true`-ს.

### საჯარო

| მეთოდი | Route | აღწერა |
|---|---|---|
| POST | `auth-google-login`, `auth-register`, `auth-login` | შესვლა და რეგისტრაცია |
| POST | `auth-verification-code-send`, `auth-verification-code-verify` | ელ. ფოსტის დადასტურება |
| POST | `auth-password-forgot`, `auth-password-reset` | პაროლის აღდგენა |
| GET | `product-list` | `category`, `brand`, `search`, `minPrice`, `maxPrice`, `inStock`, `discounted`, `minDiscount`, `newOnly`, `featured`, `minRating`, `condition`, `campaign`, `attr.<გასაღები>`, `sort`, `page`, `limit` |
| GET | `product-facets` | ფილტრების მნიშვნელობები და რაოდენობები |
| GET | `product-suggestions?q=` | ძიების მინიშნებები |
| GET | `product-details/:id`, `product-related/:id`, `product-by-ids?ids=` | პროდუქტი (id ან slug) და დაკავშირებული |
| GET | `product-best-sellers`, `product-recommended` | რეკომენდაციები |
| GET | `category-list`, `category-details/:id`, `brand-list`, `brand-details/:slug` | კატეგორიები და ბრენდები |
| GET | `banner-list`, `campaign-list`, `store-settings`, `store-page/:page` | შიგთავსი |
| GET | `review-list/:productId` | დამტკიცებული შეფასებები |
| POST | `cart-quote` | კალათის ფასი, მარაგი, პრომოკოდი |
| GET | `order-checkout-options` | ქალაქები, მიწოდება, გადახდა |
| GET / POST | `order-details/:id`, `order-cancel/:id`, `payment-status/:orderId` | მფლობელის ტოკენით; ძველი სტუმრის შეკვეთა — `X-Order-Token`-ით |

### ავტორიზებული მომხმარებელი

`auth-profile`, `auth-profile-update`, `auth-password-change`, `wishlist-*`, `cart-save`, `cart-merge`, `viewed-sync`, `address-list`, `address-create`, `address-update/:id`, `address-delete/:id`, `review-create/:productId`, `order-my-list`, `payment-init/:orderId`

- `order-create` — შეკვეთა (`idempotencyKey` — ორმაგი შეკვეთის თავიდან ასაცილებლად); ტელეფონი ანგარიშიდან აიღება
- `phone-verification-send` `{ phone }` → `{ requestId, ... }`, `phone-verification-verify` `{ requestId, phone, code }`, `phone-verification-cancel` `{ requestId }`

### თანამშრომლის სესია

`admin-auth-login` და `admin-auth-mfa-*` (შესვლის ეტაპები), `admin-auth-logout`, `admin-auth-profile`, `admin-auth-password-change`, `admin-auth-device-*` — სრული სია: [docs/access-and-mfa.md](docs/access-and-mfa.md#7-api). ქვემოთ ყველაფერს პანელის ტოკენი სჭირდება — კლიენტის ტოკენი არ მიიღება.

### პანელი

ყოველ endpoint-ს თავისი უფლება აქვს; როლებს ადმინისტრატორი პანელიდან მართავს — [docs/dynamic-rbac.md](docs/dynamic-rbac.md#7-backend).

- `product-create`, `product-update/:id`; `category-create`, `category-update/:id`, `category-delete/:id`, `category-reorder`
- მარაგი, SKU, იმპორტი და ექსპორტი: `inventory-*`, `product-sku-generate`, `product-export`, `product-import-*` — [docs/dynamic-rbac.md](docs/dynamic-rbac.md)
- `brand-*`, `banner-*`, `campaign-*`, `promo-code-*`, `bundle-*`: `admin-list`, `create`, `update/:id`, `delete/:id`
- `review-admin-list`, `review-moderate/:id`, `review-delete/:id`
- `admin-dashboard`; `product-admin-list`, `product-admin-details/:id`, `category-admin-list` (გამორთულებიც)
- `order-list`, `order-admin-details/:id`, `order-status-update/:id` `{ status, currentStatus? }`, `order-export` (CSV, `order-list`-ის ფილტრებით), `store-settings-full`, `image-upload`

- `product-delete/:id`, `store-settings-update`
- კლიენტები: `customer-list`, `customer-details/:id`, `customer-status-update/:id`, `customer-export` (CSV: `search`, `status`, `from`, `to`)
- თანამშრომლები: `admin-user-list`, `admin-user-create`, `admin-user-details/:id`, `admin-user-update/:id`, `admin-user-role-update/:id`, `admin-user-status-update/:id`, `admin-user-password-reset/:id`, `admin-user-password-expire/:id`, `admin-user-sessions-revoke/:id`, `admin-user-mfa-reset/:id`, `admin-user-delete/:id`
- როლები: `permission-list`, `role-list`, `role-details/:id`, `role-create`, `role-update/:id`, `role-status-update/:id`, `role-duplicate/:id`, `role-delete/:id`
- აუდიტი: `audit-list`, `audit-details/:id`, `audit-export` (CSV)

ბანკის callback (`/api/payments/callback/:bank`) უცვლელია.

## დარჩენილი საკითხები

- **SMS პროვაიდერი** არ არის დაკავშირებული (იხ. Production).
- **განვადება** არ არის: საჭიროა პროვაიდერის არჩევა და ხელშეკრულება.
