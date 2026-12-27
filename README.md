# Arigato — ონლაინ მაღაზია

ありがとう · Since 2015. ელექტრონიკა, მობილური აქსესუარები და გაჯეტები.

**React 18 + Vite** · **Node.js + Express** · **MongoDB (Mongoose)**

## შესაძლებლობები

- **კატალოგი**: ქვეკატეგორიები, ძიება მინიშნებებით, ფილტრები და დალაგება მისამართის ზოლში, ბრენდების და შეთავაზებების გვერდები
- **პროდუქტი**: ვარიანტები (ფერი, მეხსიერება…) საკუთარი ფასით, მარაგით და სურათებით; კომპლექტები ფასდაკლებით; თავსებადი აქსესუარები; მოდერირებული შეფასებები
- **სია და შედარება**: სურვილები, 4-მდე პროდუქტის შედარება, კალათა — ანგარიშით ყველა მოწყობილობაზე ერთნაირია
- **შეკვეთა**: 4 ეტაპი, სტუმრად ან ანგარიშით, „ახლავე ყიდვა“ კალათის შეუცვლელად, პრომოკოდი, კურიერთან ან ბარათით (BOG/TBC) გადახდა
- **ანგარიში**: შეკვეთები და მათი მდგომარეობა, მისამართები, ნანახი პროდუქტები, შეტყობინებები, პაროლი
- **სამართავი პანელი** (`/admin`): პროდუქტები და ვარიანტები, კატეგორიები, ბრენდები, შეკვეთები, ბანერები, კამპანიები, პრომოკოდები, კომპლექტები, შეფასებები, მომხმარებლები, მაღაზიის პარამეტრები
- ღია და მუქი თემა; ქართული (ნაგულისხმევი) და ინგლისური ინტერფეისი

## გაშვება

საჭიროა Node.js 20.12+ და MongoDB (ლოკალური ან Atlas).

```bash
# API — http://localhost:5000
cd backend
cp .env.example .env        # შეავსეთ MONGO_URI, JWT_SECRET, GOOGLE_CLIENT_ID
npm install
npm run dev

# საიტი — http://localhost:5173
cd frontend
cp .env.example .env        # შეავსეთ VITE_GOOGLE_CLIENT_ID
npm install
npm run dev
```

**ცარიელი ბაზა:** `npm run seed:catalog` ამატებს სადემონსტრაციო კატალოგს (`-- --dry-run` — მხოლოდ შემოწმება).

**Google-ით შესვლა:** [Google Cloud Console](https://console.cloud.google.com/apis/credentials) → Create Credentials → OAuth client ID → Web application. Authorized JavaScript origins-ში დაამატეთ `http://localhost:5173` და საიტის რეალური მისამართი.

**პირველი ადმინისტრატორი:** დარეგისტრირდით საიტზე, შემდეგ `backend` საქაღალდიდან `node utils/makeAdmin.js you@example.com` და თავიდან შედით.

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

## Production

- `NODE_ENV=production`, ძლიერი `JWT_SECRET`, `CLIENT_URL` და `PUBLIC_API_URL` რეალური HTTPS მისამართებით. პროქსის უკან — `TRUST_PROXY=1`.
- **რეკომენდებულია `SERVE_FRONTEND=true`**: backend ემსახურება `frontend/dist`-ს და ყოველ გვერდს სერვერზევე უმატებს სათაურს, აღწერას, canonical-ს, Open Graph-სა და სტრუქტურირებულ მონაცემებს. ამ დროს frontend ააწყვეთ `VITE_API_URL=/api`-ით. ცალკე ჰოსტინგზე ეს მონაცემები მხოლოდ ბრაუზერში ემატება და სოციალური ქსელები მათ ვერ ხედავენ.
- **ბარათით გადახდა**: `CARD_PAYMENTS_ENABLED=true` და ბანკის credentials. Callback მისამართი: `<PUBLIC_API_URL>/api/payments/callback/bog` (ან `tbc`). სატესტო გადახდის გვერდი მუშაობს მხოლოდ development-ში; production-ში ბანკი credentials-ის გარეშე მიუწვდომელია.
- **ელ. ფოსტა**: SMTP-ის გარეშე წერილები მხოლოდ კონსოლში იბეჭდება — რეგისტრაცია, პაროლის აღდგენა და სტუმრის შეკვეთის ბმული SMTP-ს საჭიროებს.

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
- **სტუმრის შეკვეთა** იხსნება მხოლოდ საიდუმლო ბმულით (დადასტურების წერილში) ან იმავე ბრაუზერიდან.
- **გადაუხდელი ბარათის შეკვეთა** მარაგს დროებით იკავებს; გაუქმების ან ვადის ამოწურვისას მარაგი ბრუნდება.
- **კალათის სინქრონიზაცია**: პირველი შესვლისას სტუმრის და ანგარიშის კალათები ერთიანდება, გასვლისას ბრაუზერის კალათა სუფთავდება.
- **თარგმანი**: ტექსტი კოდში ქართულად იწერება — `t('კალათა')`; ინგლისური — `frontend/src/i18n/en.js`. პროდუქტების და კატეგორიების სახელები ბაზიდან მოდის და ერთ ენაზეა. პანელი მხოლოდ ქართულია.

## ტესტები

```bash
cd backend && npm test      # მეხსიერებაში გაშვებული MongoDB; თქვენს ბაზას არ ეხება
cd frontend && npm run build
```

## API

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
| POST | `order-create` | შეკვეთა (`idempotencyKey` — ორმაგი შეკვეთის თავიდან ასაცილებლად) |
| GET / POST | `order-details/:id`, `order-cancel/:id`, `payment-init/:orderId`, `payment-status/:orderId` | მფლობელის ტოკენით ან `X-Order-Token`-ით |

### ავტორიზებული მომხმარებელი

`auth-profile`, `auth-profile-update`, `auth-password-change`, `wishlist-*`, `cart-save`, `cart-merge`, `viewed-sync`, `address-list`, `address-create`, `address-update/:id`, `address-delete/:id`, `review-create/:productId`, `order-my-list`

### ადმინისტრატორი და მენეჯერი

- `product-create`, `product-update/:id`; `category-create`, `category-update/:id`, `category-delete/:id`, `category-reorder`
- `brand-*`, `banner-*`, `campaign-*`, `promo-code-*`, `bundle-*`: `admin-list`, `create`, `update/:id`, `delete/:id`
- `review-admin-list`, `review-moderate/:id`, `review-delete/:id`
- `order-list`, `order-status-update/:id`, `store-settings-full`, `image-upload`

### მხოლოდ ადმინისტრატორი

`product-delete/:id`, `store-settings-update`, `user-list`, `user-create`, `user-update/:id`, `user-delete/:id`, `user-role-update/:id`, `user-status-update/:id`

ბანკის callback (`/api/payments/callback/:bank`) უცვლელია.

## დარჩენილი საკითხები

- **განვადება** არ არის: საჭიროა პროვაიდერის არჩევა და ხელშეკრულება.
- **დამოკიდებულებები**: `npm audit` კვლავ აჩვენებს MongoDB დრაივერის (სწორდება mongoose 9-ით) და react-router-ის (სწორდება v7-ით) გაფრთხილებებს — ორივე მთავარი ვერსიის განახლებაა.
