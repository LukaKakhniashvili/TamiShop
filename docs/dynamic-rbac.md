# დინამიური როლები და უფლებები

როლებს ადმინისტრატორი პანელიდან მართავს (`/roles`): ქმნის, ნიშნავს უფლებებს და ანიჭებს თანამშრომლებს. უფლებების სია კოდშია და პანელიდან არ იცვლება. წვდომას ყოველთვის სერვერი ამოწმებს; პანელი მხოლოდ მალავს იმას, რაც აკრძალულია.

## 1. არქიტექტურა

| | ადრე | ახლა |
|---|---|---|
| როლები | ორი, კოდში: `admin`, `manager` | `roles` კოლექცია, რაოდენობა შეუზღუდავია |
| უფლებები | 12 საერთო (`products.manage` …) | 104 ცალკე მოქმედება, `backend/constants/permissions.js` |
| კავშირი | `staff_users.role` (ტექსტი) | `staff_users.roleId` |
| როლის შეცვლა | კოდი და განთავსება | პანელი; მოქმედებს შემდეგივე მოთხოვნაზე |

- სესიის ტოკენში მხოლოდ ანგარიშისა და სესიის იდენტიფიკატორია. როლი და უფლებები **ყოველ მოთხოვნაზე** ბაზიდან იკითხება, ქეშის გარეშე.
- **ადმინისტრატორი** დაცული როლია: მისი უფლებები რეესტრიდან გამოითვლება და ყოველთვის სრულია, მომავალშიც. არ იცვლება, არ ითიშება, არ იშლება.
- **მენეჯერი** სისტემური, მაგრამ ჩვეულებრივი როლია. საწყისი უფლებები ზუსტად ის არის, რაც მანამდე ჰქონდა (პუნქტი 4).
- სხვა როლი ცარიელია, სანამ უფლებას არ მონიშნავთ. ახალი მოდულის უფლებები არცერთ მათგანს ავტომატურად არ ემატება.
- თანამშრომელი, რომლის როლი გათიშულია, წაშლილია ან მინიჭებული არ არის, პანელში ვერ შედის; მიმდინარე სესია მაშინვე წყდება.

| ფაილი | დანიშნულება |
|---|---|
| `backend/constants/permissions.js` | რეესტრი, დონეები, დამოკიდებულებები, საწყისი როლები |
| `backend/services/staffAccess.js` | თანამშრომლის როლი → უფლებები |
| `backend/services/confirmation.js` | რომელ მოქმედებას რა დადასტურება სჭირდება |
| `backend/services/staffGuard.js` | ბოლო ადმინისტრატორისა და უფრო მაღალი ანგარიშების დაცვა |
| `backend/services/productAccess.js` | პროდუქტის ველები უფლებების მიხედვით |
| `backend/middleware/auth.js` | `staff()`, `requirePermission`, `assertPermission`, აუდიტი |
| `backend/controllers/roleController.js`, `auditController.js` | როლებისა და აუდიტის API |
| `admin-frontend/src/pages/Roles.jsx`, `PermissionMatrix.jsx`, `Audit.jsx` | გვერდები |

## 2. ბაზა

**`roles`** (ახალი)

| ველი | |
|---|---|
| `key` | ტექნიკური იდენტიფიკატორი; უნიკალური, არ იცვლება, წაშლილი როლისაც აღარ გამოიყენება ხელახლა |
| `name`, `nameEn`, `description` | ქართული და ინგლისური დასახელება, აღწერა |
| `nameKey` | ნორმალიზებული დასახელება; უნიკალური წაუშლელ როლებს შორის |
| `permissions` | უფლებების სია (ადმინისტრატორისთვის არ გამოიყენება) |
| `isSystem`, `isProtected`, `isActive` | |
| `isDeleted`, `deletedAt` | ლოგიკური წაშლა — აუდიტის ბმულები რჩება |
| `version` | ერთდროული რედაქტირებისგან დაცვა (`409 ROLE_CONFLICT`) |
| `createdBy`, `updatedBy`, `createdAt`, `updatedAt` | |

**`staff_users`**: ახალი ველი `roleId`. ძველი `role` რჩება როლის `key`-ის ასლად მხოლოდ წინა ვერსიაზე დაბრუნებისთვის; წვდომისთვის აღარ იკითხება. `passwordThrottle` — არასწორი პაროლების მრიცხველი დადასტურებისას, საჭიროებისას თვითონ იქმნება.

**`staff_audit`**: ახალი არასავალდებულო ველები `result` (`success`, `denied`, `failed`), `requestId`, `role`, `previous`, `next`, `confirmation`. ჩანაწერს აპლიკაცია ვერ ცვლის და ვერ შლის.

სერვერის გაშვება `roles`-ს და მის ინდექსებს არ ქმნის — მხოლოდ მიგრაცია.

## 3. უფლების სახელი

`<მოდული>.<მოქმედება>`, პატარა ასოებით: `products.view`, `products.price.update`, `promo-codes.create`.

- ნახვა და ცვლილება ცალკეა; გააქტიურება (`activate`) და გამორთვა (`deactivate`) — ასევე.
- **დამოკიდებულება** (`requires`): `products.update`-ს სჭირდება `products.view`. მონიშვნისას საჭირო უფლება თვითონ ემატება, მოხსნისას პანელი დამოკიდებულებს გაჩვენებთ. სერვერი ამას დამოუკიდებლად უზრუნველყოფს.
- **დონე**:

| დონე | მნიშვნელობა |
|---|---|
| — | ჩვეულებრივი |
| მგრძნობიარე | კონფიდენციალური მონაცემების მასობრივი ნახვა ან ექსპორტი |
| უსაფრთხოება | თანამშრომლების ანგარიშების მართვა |
| მხოლოდ ადმინისტრატორი | სხვა როლს ვერ მიენიჭება |

„მგრძნობიარე" და „უსაფრთხოება" ერთად **მგრძნობიარე უფლებებია**: მათი დამატება ან მოხსნა პაროლით დასტურდება (პუნქტი 10). პროდუქტები, კატეგორიები, შეკვეთების სტატუსი, კლიენტის გათიშვა და მაღაზიის პარამეტრები ჩვეულებრივია.

## 4. უფლებების მატრიცა

ადმინისტრატორს აქვს ყველა. ბოლო სვეტი მენეჯერის საწყისი უფლებებია.

**მთავარი** (`dashboard`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `dashboard.view` | ნახვა — შეკვეთების, პროდუქტებისა და შეფასებების ბლოკები ჩანს მხოლოდ შესაბამისი ნახვის უფლებით | — | — | ✓ |

**პროდუქტები** (`products`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `products.view` | ნახვა — პროდუქტების სია და დეტალები, გამორთულების ჩათვლით | — | — | ✓ |
| `products.create` | დამატება — ახალი პროდუქტი საწყისი ფასით. SKU ავტომატურად ენიჭება; მარაგი, სურათები, ვარიანტები და გამოქვეყნება ცალკე უფლებებია | — | `products.view` | ✓ |
| `products.update` | რედაქტირება — აღწერა, კატეგორია, თავისუფალი მახასიათებლები, ინგლისური თარგმანი და სხვა ველები - SKU-ს, ფასის, მარაგის, სურათების, ვარიანტებისა და სტატუსის გარდა | — | `products.view` | ✓ |
| `products.delete` | წაშლა — სამუდამოდ წაშლა შეფასებებთან ერთად | — | `products.view` | — |
| `products.activate` | გააქტიურება — საიტზე გამოჩენა | — | `products.view` | ✓ |
| `products.deactivate` | გამორთვა — საიტიდან დამალვა | — | `products.view` | ✓ |
| `products.price.update` | ფასის შეცვლა — ფასი, ძველი ფასი და ფასდაკლება, ვარიანტებისაც | — | `products.view` | ✓ |
| `products.stock.update` | მარაგის შეცვლა — რაოდენობა და ხელმისაწვდომობა, ვარიანტებისაც | — | `products.view` | ✓ |
| `products.images.manage` | სურათების მართვა — ატვირთვა, წაშლა და მთავარი სურათი | — | `products.view` | ✓ |
| `products.variants.manage` | ვარიანტების მართვა — ვარიანტის დამატება, წაშლა და თვისებები. ახალ ვარიანტს ფასის უფლებაც სჭირდება | — | `products.view` | ✓ |
| `products.attributes.manage` | მახასიათებლების შევსება — კატეგორიის მახასიათებლების მნიშვნელობები პროდუქტზე, იმპორტითაც | — | `products.view` | — |
| `products.sku.manage` | SKU-ს მართვა — პროდუქტისა და ვარიანტის კოდის ხელით მითითება, შეცვლა და გენერაცია | — | `products.view` | — |
| `products.import` | იმპორტი — CSV და XLSX ფაილი. თითოეულ ცვლილებას თავისი უფლებაც სჭირდება: ფასს - ფასის, SKU-ს - SKU-ს, რაოდენობას - მარაგის კორექტირების | — | `products.view` | — |
| `products.export` | ექსპორტი — კატალოგის ჩამოტვირთვა CSV ან XLSX ფაილად | — | `products.view` | — |
| `products.import.history.view` | იმპორტის ისტორია — ყველა თანამშრომლის იმპორტი, შედეგები და შეცდომების ანგარიში | — | `products.view` | — |
| `products.import.rollback` | იმპორტის გაუქმება — მხოლოდ მაშინ, თუ იმპორტირებული ჩანაწერები მას შემდეგ არ შეცვლილა | — | `products.import.history.view` | — |

**მარაგები** (`inventory`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `inventory.view` | ნახვა — ფაქტობრივი, დაჯავშნილი და ხელმისაწვდომი რაოდენობები | — | — | — |
| `inventory.adjust` | რაოდენობის კორექტირება — გაზრდა, შემცირება და ზუსტი რაოდენობა მიზეზის მითითებით | — | `inventory.view` | — |
| `inventory.tracking.manage` | აღრიცხვის რეჟიმი — რაოდენობის აღრიცხვის ჩართვა საწყისი მარაგით ან გამორთვა | — | `inventory.view` | — |
| `inventory.threshold.manage` | დაბალი მარაგის ზღვარი — საერთო ზღვარი და გამონაკლისები | — | `inventory.view` | — |
| `inventory.history.view` | ისტორიის ნახვა — მარაგის ყველა მოძრაობა | — | `inventory.view` | — |
| `inventory.export` | ექსპორტი (CSV) — გაფილტრული სია რაოდენობებით | — | `inventory.view` | — |

**კატეგორიები** (`categories`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `categories.view` | ნახვა — სია და დეტალები, გამორთულების ჩათვლით | — | — | ✓ |
| `categories.create` | დამატება — გააქტიურების უფლების გარეშე ჩანაწერი გამორთული იქმნება | — | `categories.view` | ✓ |
| `categories.update` | რედაქტირება — ტექსტი, მშობელი, ხატულა, სურათი და საძიებო სინონიმები | — | `categories.view` | ✓ |
| `categories.delete` | წაშლა — მხოლოდ ცარიელი კატეგორია | — | `categories.view` | ✓ |
| `categories.activate` | გააქტიურება — საიტზე გამოჩენა | — | `categories.view` | ✓ |
| `categories.deactivate` | გამორთვა — საიტიდან დამალვა | — | `categories.view` | ✓ |
| `categories.navigation.manage` | ნავიგაციის მართვა — კატალოგსა და მთავარ გვერდზე გამოჩენა და რიგითობა | — | `categories.view` | — |
| `categories.attributes.view` | მახასიათებლების ნახვა — კატეგორიის მახასიათებლები, ფილტრები და ბარათის პარამეტრები | — | `categories.view` | — |
| `categories.attributes.manage` | მახასიათებლების მართვა — დამატება, რედაქტირება, წაშლა და რიგითობა | — | `categories.attributes.view` | — |
| `categories.attributes.activate` | მახასიათებლის ჩართვა და გამორთვა — გამორთული საიტზე არ ჩანს; მნიშვნელობები პროდუქტებში რჩება | — | `categories.attributes.view` | — |
| `categories.filters.manage` | ფილტრების მართვა — რომელი ჩანს ფილტრში, რა რიგით და იძებნება თუ არა | — | `categories.attributes.view` | — |
| `categories.cards.manage` | პროდუქტის ბარათის მართვა — რომელი ჩანს ბარათზე, რა რიგით და რამდენი | — | `categories.attributes.view` | — |

**ბრენდები** (`brands`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `brands.view` | ნახვა — სია და დეტალები, გამორთულების ჩათვლით | — | — | ✓ |
| `brands.create` | დამატება — გააქტიურების უფლების გარეშე ჩანაწერი გამორთული იქმნება | — | `brands.view` | ✓ |
| `brands.update` | რედაქტირება — ყველა ველი, სტატუსის გარდა | — | `brands.view` | ✓ |
| `brands.delete` | წაშლა — მხოლოდ პროდუქტების გარეშე | — | `brands.view` | ✓ |
| `brands.activate` | გააქტიურება — საიტზე გამოჩენა | — | `brands.view` | ✓ |
| `brands.deactivate` | გამორთვა — საიტიდან დამალვა | — | `brands.view` | ✓ |

**შეკვეთები** (`orders`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `orders.view` | ნახვა — სია, ფილტრები და შემოსავლის ჯამი | — | — | ✓ |
| `orders.details.view` | დეტალების ნახვა — კლიენტის მონაცემები, მისამართი, გადახდა და ისტორია | — | `orders.view` | ✓ |
| `orders.status.processing` | სტატუსი: მუშავდება — მოლოდინში → მუშავდება | — | `orders.details.view` | ✓ |
| `orders.status.shipped` | სტატუსი: გაგზავნილია — მუშავდება → გაგზავნილია | — | `orders.details.view` | ✓ |
| `orders.status.completed` | სტატუსი: დასრულებულია — გაგზავნილია → დასრულებულია | — | `orders.details.view` | ✓ |
| `orders.cancel` | გაუქმება — შეუქცევადია; მარაგი თავისუფლდება, გაგზავნილის კი მხოლოდ დაბრუნების დადასტურებით | — | `orders.details.view` | ✓ |
| `orders.export` | ექსპორტი (CSV) — ყველა გაფილტრული შეკვეთა კლიენტის მონაცემებით | მგრძნობიარე | `orders.view` | ✓ |

**კლიენტები** (`customers`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `customers.view` | ნახვა — კლიენტების სია საკონტაქტო მონაცემებით | — | — | — |
| `customers.details.view` | დეტალების ნახვა — მისამართები; შეკვეთები - მხოლოდ შეკვეთების ნახვის უფლებით | — | `customers.view` | — |
| `customers.activate` | გააქტიურება — ანგარიშის ჩართვა | — | `customers.details.view` | — |
| `customers.deactivate` | გათიშვა — კლიენტი ვეღარ შევა მაღაზიაში | — | `customers.details.view` | — |
| `customers.export` | ექსპორტი (CSV) — ყველა გაფილტრული კლიენტი | მგრძნობიარე | `customers.view` | — |

**შეფასებები** (`reviews`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `reviews.view` | ნახვა — ყველა შეფასება, გამოუქვეყნებლებიც | — | — | ✓ |
| `reviews.approve` | გამოქვეყნება — საიტზე გამოჩენა | — | `reviews.view` | ✓ |
| `reviews.reject` | უარყოფა — საიტიდან მოხსნა | — | `reviews.view` | ✓ |
| `reviews.delete` | წაშლა — სამუდამოდ წაშლა | — | `reviews.view` | ✓ |

**ბანერები** (`banners`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `banners.view` | ნახვა — სია და დეტალები, გამორთულების ჩათვლით | — | — | ✓ |
| `banners.create` | დამატება — გააქტიურების უფლების გარეშე ჩანაწერი გამორთული იქმნება | — | `banners.view` | ✓ |
| `banners.update` | რედაქტირება — ყველა ველი, სტატუსის გარდა | — | `banners.view` | ✓ |
| `banners.delete` | წაშლა — სამუდამოდ წაშლა | — | `banners.view` | ✓ |
| `banners.activate` | გააქტიურება — საიტზე გამოჩენა | — | `banners.view` | ✓ |
| `banners.deactivate` | გამორთვა — საიტიდან დამალვა | — | `banners.view` | ✓ |

**კამპანიები** (`campaigns`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `campaigns.view` | ნახვა — სია და დეტალები, გამორთულების ჩათვლით | — | — | ✓ |
| `campaigns.create` | დამატება — გააქტიურების უფლების გარეშე ჩანაწერი გამორთული იქმნება | — | `campaigns.view`, `products.view` | ✓ |
| `campaigns.update` | რედაქტირება — ყველა ველი, სტატუსის გარდა | — | `campaigns.view`, `products.view` | ✓ |
| `campaigns.delete` | წაშლა — სამუდამოდ წაშლა | — | `campaigns.view` | ✓ |
| `campaigns.activate` | გააქტიურება — საიტზე გამოჩენა | — | `campaigns.view` | ✓ |
| `campaigns.deactivate` | გამორთვა — საიტიდან დამალვა | — | `campaigns.view` | ✓ |

**პრომოკოდები** (`promo-codes`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `promo-codes.view` | ნახვა — სია და დეტალები, გამორთულების ჩათვლით | — | — | ✓ |
| `promo-codes.create` | დამატება — გააქტიურების უფლების გარეშე ჩანაწერი გამორთული იქმნება | — | `promo-codes.view` | ✓ |
| `promo-codes.update` | რედაქტირება — ყველა ველი, სტატუსის გარდა | — | `promo-codes.view` | ✓ |
| `promo-codes.delete` | წაშლა — სამუდამოდ წაშლა | — | `promo-codes.view` | ✓ |
| `promo-codes.activate` | გააქტიურება — საიტზე გამოჩენა | — | `promo-codes.view` | ✓ |
| `promo-codes.deactivate` | გამორთვა — საიტიდან დამალვა | — | `promo-codes.view` | ✓ |

**კომპლექტები** (`bundles`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `bundles.view` | ნახვა — სია და დეტალები, გამორთულების ჩათვლით | — | — | ✓ |
| `bundles.create` | დამატება — გააქტიურების უფლების გარეშე ჩანაწერი გამორთული იქმნება | — | `bundles.view`, `products.view` | ✓ |
| `bundles.update` | რედაქტირება — ყველა ველი, სტატუსის გარდა | — | `bundles.view`, `products.view` | ✓ |
| `bundles.delete` | წაშლა — სამუდამოდ წაშლა | — | `bundles.view` | ✓ |
| `bundles.activate` | გააქტიურება — საიტზე გამოჩენა | — | `bundles.view` | ✓ |
| `bundles.deactivate` | გამორთვა — საიტიდან დამალვა | — | `bundles.view` | ✓ |

**მაღაზიის პარამეტრები** (`settings`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `settings.view` | ნახვა — კონტაქტი, მიწოდება, გვერდები და კითხვები | — | — | ✓ |
| `settings.update` | შეცვლა — მიწოდების ფასების ჩათვლით | — | `settings.view` | — |

**თანამშრომლები** (`staff`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `staff.view` | ნახვა — თანამშრომლების სია, როლი და სტატუსი | — | — | — |
| `staff.details.view` | დეტალების ნახვა — სესიები და სანდო მოწყობილობები; მოქმედებები - აუდიტის უფლებით | მგრძნობიარე | `staff.view` | — |
| `staff.create` | დამატება — ახალი ანგარიში როლითაა, ამიტომ მხოლოდ ადმინისტრატორს შეუძლია | მხოლოდ ადმინისტრატორი | `staff.role.assign` | — |
| `staff.update` | რედაქტირება — სახელი და ელ. ფოსტა | უსაფრთხოება | `staff.details.view` | — |
| `staff.activate` | გააქტიურება — ანგარიშის ჩართვა | უსაფრთხოება | `staff.details.view` | — |
| `staff.deactivate` | გათიშვა — წვდომა მაშინვე წყდება | უსაფრთხოება | `staff.details.view` | — |
| `staff.delete` | წაშლა — ანგარიშის წაშლა | უსაფრთხოება | `staff.details.view` | — |
| `staff.password.reset` | პაროლის განულება — დროებითი პაროლი ან პაროლის შეცვლის მოთხოვნა | უსაფრთხოება | `staff.details.view` | — |
| `staff.mfa.reset` | 2FA-ს განულება — საჭიროა საკუთარი პაროლი და კოდი | უსაფრთხოება | `staff.details.view` | — |
| `staff.sessions.revoke` | სესიების დასრულება — თანამშრომელი ყველგან გამოვა სისტემიდან | უსაფრთხოება | `staff.details.view` | — |
| `staff.role.assign` | როლის მინიჭება — მხოლოდ ადმინისტრატორი | მხოლოდ ადმინისტრატორი | `staff.details.view`, `roles.view` | — |

**როლები და უფლებები** (`roles`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `roles.view` | ნახვა — როლები და მათი უფლებები, შეცვლის გარეშე | — | — | — |
| `roles.create` | დამატება — დუბლირების ჩათვლით | მხოლოდ ადმინისტრატორი | `roles.view` | — |
| `roles.update` | რედაქტირება — დასახელება და აღწერა | მხოლოდ ადმინისტრატორი | `roles.view` | — |
| `roles.permissions.manage` | უფლებების მართვა — როლის უფლებების შეცვლა | მხოლოდ ადმინისტრატორი | `roles.update` | — |
| `roles.activate` | გააქტიურება — როლის ჩართვა | მხოლოდ ადმინისტრატორი | `roles.view` | — |
| `roles.deactivate` | დეაქტივაცია — თანამშრომლები მაშინვე კარგავენ წვდომას | მხოლოდ ადმინისტრატორი | `roles.view` | — |
| `roles.delete` | წაშლა — მხოლოდ თანამშრომლების გარეშე | მხოლოდ ადმინისტრატორი | `roles.view` | — |

**აუდიტი** (`audit`)

| უფლება | აღწერა | დონე | საჭიროებს | მენეჯერი |
|---|---|---|---|---|
| `audit.view` | ნახვა — ვინ, როდის და რა შეასრულა | მგრძნობიარე | — | — |
| `audit.details.view` | დეტალების ნახვა — IP მისამართი, ძველი და ახალი მნიშვნელობები | მგრძნობიარე | `audit.view` | — |
| `audit.export` | ექსპორტი (CSV) — ყველა გაფილტრული ჩანაწერი დეტალებით | მგრძნობიარე | `audit.details.view` | — |

**მენეჯერი ადრე და ახლა**

| ძველი უფლება | ახალი |
|---|---|
| `dashboard.view`, `settings.view` | იგივე |
| `products.manage` | `products.*`, წაშლის გარდა |
| `categories.manage`, `reviews.manage` | `categories.*`, `reviews.*` |
| `marketing.manage` | `brands.*`, `banners.*`, `campaigns.*`, `promo-codes.*`, `bundles.*` |
| `orders.manage` | `orders.*`, ექსპორტის ჩათვლით |
| არ ჰქონდა | არ აქვს: `products.delete`, `settings.update`, `customers.*`, `staff.*`, `roles.*`, `audit.*` |

**რაც მოთხოვნაში იყო, მაგრამ უფლება არ აქვს**, რადგან ასეთი ფუნქცია პანელში არ არსებობს: კლიენტის რედაქტირება, შეტყობინებები. პაროლის შეცვლის მოთხოვნა `staff.password.reset`-შია. შეკვეთის სტატუსს ერთი საერთო უფლების ნაცვლად თითო ეტაპისთვის ცალკე აქვს.

## 5. როლების მართვა

პანელი → **როლები და უფლებები**. გვერდი ორენოვანია (ღილაკი „English"); პანელის დანარჩენი ნაწილი ქართულია.

| მოქმედება | წესი |
|---|---|
| დამატება | დასახელება სავალდებულოა. იდენტიფიკატორი თვითონ იქმნება და შემდეგ აღარ იცვლება. ნაგულისხმევად არააქტიურია |
| რედაქტირება | ცვლილება როლის ყველა თანამშრომელზე მაშინვე მოქმედებს. თუ როლი ამასობაში სხვამ შეცვალა, შენახვა ჩერდება |
| დუბლირება | ასლი არააქტიურია და თანამშრომლები არ გადაჰყვება. ადმინისტრატორის ასლს მხოლოდ მინიჭებადი უფლებები აქვს |
| დეაქტივაცია | თანამშრომლები მაშინვე კარგავენ წვდომას, მინიჭება რჩება. სესიები სრულდება: გააქტიურების შემდეგ თავიდან უნდა შევიდნენ |
| წაშლა | მხოლოდ თანამშრომლების გარეშე როლი. პანელიდან ვერ აღდგება |

როლების შექმნა და შეცვლა მხოლოდ ადმინისტრატორს შეუძლია. `roles.view` სხვა როლს მხოლოდ ნახვის უფლებას აძლევს.

## 6. თანამშრომლისთვის როლის მინიჭება

პანელი → **თანამშრომლები** → თანამშრომელი → როლი. არჩევა მხოლოდ აქტიური როლებიდანაა შესაძლებელი.

- პაროლი საჭიროა, როცა ახალი ან ძველი როლი მგრძნობიარე უფლებას შეიცავს (პუნქტი 10). კოდი არ მოითხოვება.
- საკუთარი როლის, სტატუსის შეცვლა და საკუთარი ანგარიშის წაშლა შეუძლებელია.
- ბოლო აქტიური ადმინისტრატორის გათიშვა, წაშლა ან როლის შეცვლა შეუძლებელია, ერთდროული მოთხოვნებითაც.
- როლის შეცვლა პაროლს, 2FA-სა და სანდო მოწყობილობებს არ ეხება; სესია გრძელდება ახალი უფლებებით.

## 7. Backend

```js
// ერთი ან რამდენიმე უფლება — ყველა საჭიროა
panel.get('/order-list', ...staff('orders.view'), orders.getOrders);
// ერთ-ერთი საკმარისია; ზუსტ უფლებას controller ამოწმებს
panel.put('/customer-status-update/:id', ...staff.any('customers.activate', 'customers.deactivate'), customers.updateCustomerStatus);
```

```js
// როცა საჭირო უფლება მოთხოვნის შინაარსზეა დამოკიდებული
assertPermission(req, isActive ? 'staff.activate' : 'staff.deactivate');
if (hasPermission(req, 'orders.view')) result.orders = await loadOrders();
```

`staff()` ამოწმებს სესიას, 2FA-ს, დროებით პაროლს, როლს და უფლებას და წერს აუდიტს. უცნობი უფლების სახელით სერვერი არ გაეშვება. `test/staff.test.js` ამოწმებს, რომ პანელის ყოველ endpoint-ს რეგისტრირებული უფლება აქვს.

| პასუხი | როდის |
|---|---|
| `401 UNAUTHORIZED` | სესია არ არის, ანგარიში ან როლი გათიშულია |
| `403 FORBIDDEN` | უფლება არ აქვს |
| `403 ROLE_INACTIVE` | სწორი პაროლით შესვლა, მაგრამ როლი არ მოქმედებს |
| `403 STEP_UP_REQUIRED` | აკლია დადასტურება; `level`: `password` ან `password_mfa` |
| `400 PASSWORD_INVALID`, `MFA_CODE_INVALID`; `429 MFA_LOCKED` | დადასტურება არასწორია; 10 მცდელობა 15 წუთში |
| `403 STAFF_PROTECTED` | ანგარიშს მოთხოვნის ავტორზე მეტი უფლება აქვს |
| `409 ROLE_CONFLICT`, `LAST_ADMIN`, `OWN_ACCOUNT` | |

**დაცული endpoint-ები**

| მეთოდი | Endpoint | უფლება |
|---|---|---|
| GET | `admin-dashboard` | `dashboard.view` |
| GET | `category-admin-list` | `categories.view` ან `products.view` |
| POST | `category-create` | `categories.create` |
| PUT | `category-reorder` | `categories.navigation.manage` |
| PUT | `category-update/:id` | `categories.update` ან `categories.activate` ან `categories.deactivate` ან `categories.navigation.manage` (შეცვლილი ველის მიხედვით) |
| DELETE | `category-delete/:id` | `categories.delete` |
| GET | `product-admin-list` | `products.view` |
| GET | `product-admin-details/:id` | `products.view` |
| POST | `product-create` | `products.create` |
| PUT | `product-update/:id` | `products.update` ან `products.price.update` ან `products.stock.update` ან `products.images.manage` ან `products.variants.manage` ან `products.activate` ან `products.deactivate` |
| DELETE | `product-delete/:id` | `products.delete` |
| POST | `product-sku-generate` | `products.sku.manage` |
| GET | `product-export` | `products.export` |
| GET | `product-import-template` | `products.import` ან `products.export` |
| POST | `product-import-validate`, `product-import-execute/:id` | `products.import` |
| GET | `product-import-list`, `product-import-details/:id`, `product-import-report/:id` | `products.import` (საკუთარი) ან `products.import.history.view` |
| POST | `product-import-rollback/:id` | `products.import.rollback` |
| GET | `inventory-list` / `inventory-export` / `inventory-movement-list` | `inventory.view` / `inventory.export` / `inventory.history.view` |
| POST | `inventory-adjust/:id` | `inventory.adjust` |
| PUT | `inventory-tracking-update/:id` | `inventory.tracking.manage` |
| PUT | `inventory-threshold-update/:id`, `inventory-settings-update` | `inventory.threshold.manage` |
| GET | `order-list` | `orders.view` |
| GET | `order-export` | `orders.export` |
| GET | `order-admin-details/:id` | `orders.details.view` |
| PUT | `order-status-update/:id` | `orders.status.processing` ან `orders.status.shipped` ან `orders.status.completed` ან `orders.cancel` |
| GET | `customer-list` | `customers.view` |
| GET | `customer-export` | `customers.export` |
| GET | `customer-details/:id` | `customers.details.view` |
| PUT | `customer-status-update/:id` | `customers.activate` ან `customers.deactivate` |
| GET | `admin-user-list` | `staff.view` |
| GET | `admin-user-details/:id` | `staff.details.view` |
| POST | `admin-user-create` | `staff.create` და `staff.role.assign` |
| PUT | `admin-user-update/:id` | `staff.update` |
| PUT | `admin-user-role-update/:id` | `staff.role.assign` |
| PUT | `admin-user-status-update/:id` | `staff.activate` ან `staff.deactivate` |
| POST | `admin-user-password-reset/:id` | `staff.password.reset` |
| PUT | `admin-user-password-expire/:id` | `staff.password.reset` |
| POST | `admin-user-sessions-revoke/:id` | `staff.sessions.revoke` |
| POST | `admin-user-mfa-reset/:id` | `staff.mfa.reset` |
| DELETE | `admin-user-delete/:id` | `staff.delete` |
| GET | `permission-list` | `roles.view` |
| GET | `role-list` | `roles.view` |
| GET | `role-details/:id` | `roles.view` |
| POST | `role-create` | `roles.create` |
| PUT | `role-update/:id` | `roles.update` |
| PUT | `role-status-update/:id` | `roles.activate` ან `roles.deactivate` |
| POST | `role-duplicate/:id` | `roles.create` |
| DELETE | `role-delete/:id` | `roles.delete` |
| GET | `audit-list` | `audit.view` |
| GET | `audit-export` | `audit.export` |
| GET | `audit-details/:id` | `audit.details.view` |
| GET | `review-admin-list` | `reviews.view` |
| PUT | `review-moderate/:id` | `reviews.approve` ან `reviews.reject` |
| DELETE | `review-delete/:id` | `reviews.delete` |
| GET | `store-settings-full` | `settings.view` |
| PUT | `store-settings-update` | `settings.update` |
| POST | `image-upload` | `products.images.manage`, ან კატეგორიების, ბრენდების, ბანერების ან კამპანიების `create`/`update` |

`brand-*`, `banner-*`, `campaign-*`, `promo-code-*`, `bundle-*`: `admin-list` → `<მოდული>.view`, `create` → `.create`, `delete` → `.delete`, `update` → `.update`, `.activate` ან `.deactivate`, შეცვლილი ველის მიხედვით. ბრენდების სია `products.view`-ითაც იხსნება — პროდუქტის ფორმას სჭირდება.

## 8. Frontend

```jsx
const { can, hasPermission, hasAllPermissions, hasAnyPermission } = useAuth(); // can === hasPermission

{can('orders.export') && <button onClick={exportCsv}>CSV ექსპორტი</button>}
<input name="price" disabled={!can('products.price.update')} />
```

- გვერდი და მენიუს პუნქტი ერთ ადგილას აღიწერება: `admin-frontend/src/modules.jsx` (`path`, `permission`).
- აკრძალული მისამართის პირდაპირ გახსნა აჩვენებს „წვდომა შეზღუდულია"-ს; გვერდის კოდი და მონაცემები არ იტვირთება.
- პროფილი ხელახლა იკითხება გვერდის შეცვლისას, ფანჯარაში დაბრუნებისას და `403 FORBIDDEN`-ის შემდეგ. თუ მიმდინარე გვერდის უფლება გაქრა, თანამშრომელი ხელმისაწვდომ გვერდზე გადადის.
- აკრძალული ველი გათიშულია და მოთხოვნაში არ იგზავნება.
- წაშლა და კრიტიკული მოქმედება `useConfirmAction()`-ით სრულდება (პუნქტი 10).

## 9. უსაფრთხოების შეზღუდვები

- როლების მართვა, როლის მინიჭება და თანამშრომლის შექმნა მხოლოდ ადმინისტრატორისაა და სხვა როლს ვერ მიენიჭება — თანამშრომელი საკუთარ უფლებებს ვერ გაზრდის.
- სხვა როლი მართავს მხოლოდ იმ ანგარიშებს, რომელთა უფლებები მისივე უფლებების ნაწილია. ამიტომ პაროლის ან 2FA-ს განულებით ადმინისტრატორის ანგარიშს ვერ დაეუფლება.
- აუდიტში იწერება როლის ყოველი ცვლილება (წინა და ახალი მნიშვნელობა), მინიჭება და აკრძალული მცდელობები მგრძნობიარე მოქმედებებზე (ერთი და იგივე — წუთში ერთხელ).
- აუდიტში ჩანს, რით დადასტურდა მოქმედება (`confirmation`), და ყოველი არასწორი პაროლი ან კოდი. თვითონ პაროლი, კოდი, საიდუმლო და ტოკენი არ იწერება.

## 10. მოქმედების დადასტურება

დონეს სერვერი განსაზღვრავს ერთ ადგილას — `backend/services/confirmation.js` → `POLICY`. უფლებას დადასტურება არ ანაცვლებს: ჯერ უფლება მოწმდება, შემდეგ პაროლი.

| დონე | პანელი | სერვერი |
|---|---|---|
| `none` | მაშინვე სრულდება | სესია, როლი, უფლება |
| `confirmation` | ფანჯარა „დადასტურება / გაუქმება" | იგივე; ფანჯარა მხოლოდ შემთხვევითი დაჭერისგან იცავს |
| `password` | მოქმედი თანამშრომლის პაროლი | პაროლი იმავე მოთხოვნაში, 10 მცდელობა 15 წუთში |
| `password_mfa` | პაროლი და Authenticator-ის კოდი | ორივე; კოდი ერთხელ მიიღება |

**მგრძნობიარე როლი** — ადმინისტრატორი ან როლი ერთი მგრძნობიარე უფლებით მაინც. **პრივილეგირებული** — ადმინისტრატორი ან როლი, რომელიც თანამშრომლების ანგარიშებს მართავს („უსაფრთხოების" დონე).

| მოქმედება | დონე |
|---|---|
| პროდუქტი, კატეგორია, ბრენდი, ბანერი, კამპანია, პრომოკოდი, კომპლექტი: დამატება და შეცვლა; ფასი, მარაგი, სურათები | `none` |
| შეკვეთის სტატუსი; შეფასების გამოქვეყნება და უარყოფა; კლიენტის გააქტიურება; მაღაზიის პარამეტრები | `none` |
| მათი წაშლა, შეფასების წაშლა, შეკვეთის გაუქმება, კლიენტის გათიშვა | `confirmation` |
| კატეგორიების გამოჩენა და რიგითობა, მარაგის ზღვარი, SKU-ს გენერაცია | `none` |
| მარაგის კორექტირება, აღრიცხვის ჩართვა და გამორთვა, იმპორტის შესრულება და გაუქმება | `confirmation` |
| როლი: დასახელება, აღწერა, ჩვეულებრივი უფლებები; ჩვეულებრივი როლის შექმნა, დუბლირება, გააქტიურება | `none` |
| როლი: მგრძნობიარე უფლების დამატება ან მოხსნა; მგრძნობიარე როლის შექმნა, დუბლირება, გააქტიურება | `password` |
| როლის დეაქტივაცია და წაშლა | `confirmation`; პრივილეგირებულის — `password` |
| თანამშრომლის დამატება | `none`; მგრძნობიარე როლით — `password` |
| როლის მინიჭება ან შეცვლა | `confirmation`; თუ ძველი ან ახალი როლი მგრძნობიარეა — `password` |
| თანამშრომლის სახელი და ელ. ფოსტა | `none`; პრივილეგირებულის ელ. ფოსტა — `password` |
| თანამშრომლის გათიშვა, წაშლა, სესიების დასრულება | `confirmation`; პრივილეგირებულის — `password` |
| თანამშრომლის გააქტიურება | `none`; პრივილეგირებულის — `password` |
| პაროლის განულება | `password` |
| პაროლის შეცვლის მოთხოვნა; საკუთარი სანდო მოწყობილობის გაუქმება | `confirmation` |
| საკუთარი პაროლის შეცვლა | მიმდინარე პაროლი |
| 2FA-ს განულება, Authenticator-ის შეცვლა, ახალი აღდგენის კოდები | `password_mfa` |

მენეჯერის როლი მგრძნობიარეა, რადგან `orders.export` (კლიენტების მონაცემები) აქვს: მინიჭება პაროლს ითხოვს. პრივილეგირებული არ არის — მისი გათიშვა ჩვეულებრივი ფანჯრით დასტურდება.

- პაროლი თვითონ მოქმედების მოთხოვნას მოჰყვება (`stepUp: { password }`). მრავალჯერადი „დადასტურებული" მდგომარეობა არ არსებობს.
- დონე ითვლება ბაზის მონაცემებით. კლიენტის გამოგზავნილი ნიშანი მას ვერ ამცირებს.
- პანელი მოსალოდნელ დონეს პასუხიდან იღებს (`confirmations`). თუ სერვერი მეტს ითხოვს, იგივე ფანჯარა პაროლის ველს ამატებს.
- გაუქმების, შეცდომის ან დასრულების შემდეგ ველები სუფთავდება.

```js
await assertManageable(req, staff);
await confirmOperation(req, 'admin-user-delete', { role: await roleOf(staff) }); // ცვლილებამდე, შემოწმებების შემდეგ
```

```jsx
const confirmAction = useConfirmAction();
const done = await confirmAction((stepUp) => api.delete(url, { data: { stepUp } }), { level: role.confirmations.delete, title, message, confirmText: 'წაშლა' });
if (!done) return; // გაუქმდა
```

## 11. მიგრაცია და განთავსება

**ახალი backend მიგრაციამდე პანელში არავის უშვებს**, ამიტომ მიგრაცია განთავსებამდე სრულდება. ძველი ვერსია ახალ ველსა და კოლექციას ყურადღებას არ აქცევს.

მიგრაცია ქმნის `roles` კოლექციას (2 ჩანაწერი, 2 ინდექსი) და ავსებს `staff_users.roleId`-ს. პაროლი, 2FA, სტატუსი და სხვა კოლექციები უცვლელია. ხელახალი გაშვება უსაფრთხოა: არსებულ როლსა და მინიჭებას არ ცვლის. უცნობი როლის, კონფლიქტის ან პაროლიანი აქტიური ადმინისტრატორის არარსებობისას არაფერი იწერება.

```bash
cd backend
npm run db:backup                                              # 1. სარეზერვო ასლი — სავალდებულო
npm run migrate:roles                                          # 2. რა შეიცვლება; არაფერი იწერება
npm run migrate:roles -- --apply --confirm-db=tamishop_dev     # 3. შესრულება
npm run migrate:roles -- --verify                              # 4. შემოწმება
```

5. Render → Manual Deploy, შუალედის გარეშე: `arigato-backend` („Live" და `/api/health`), შემდეგ `arigato-admin`. მაღაზია უცვლელია. ახალი გარემოს ცვლადი საჭირო არ არის.
6. შედით ადმინისტრატორით, გახსენით `/roles` და `/users`.

თუ Render-ზე Auto-Deploy ჩართულია, push-ზე ადრე შეასრულეთ მიგრაცია. backend და პანელი ერთად უნდა განახლდეს: ძველი პანელი ახალ backend-თან ვერ მუშაობს და პირიქით.

ცარიელ ბაზაში ჯერ `migrate:roles -- --apply --confirm-db=<ბაზა>`, შემდეგ `staff:provision`.

### უკან დაბრუნება

განათავსეთ `arigato-backend`-ისა და `arigato-admin`-ის წინა ვერსია. ბაზის შეცვლა საჭირო არ არის. გაითვალისწინეთ:

- ძველ ვერსიაში ყოველ `manager`-ს ძველი სრული უფლებები აქვს, თუნდაც ახალში შეზღუდული ან გათიშული ყოფილიყო. საჭიროების შემთხვევაში ჯერ თვითონ ანგარიში გათიშეთ.
- სხვა როლის მქონე თანამშრომელს ძველ ვერსიაში უფლება არ აქვს.
- ძველ ვერსიაში შეცვლილი როლი `roleId`-ში არ აისახება. ახალზე დაბრუნების შემდეგ გადაამოწმეთ როლები `/users`-ში.

## 12. ახალი მოდულის დამატება

1. `backend/constants/permissions.js` → `MODULES`: მოდული და მისი მოქმედებები; ორენოვანი დასახელება, დონე და `requires`.

   ```js
   {
     key: 'inventory', ka: 'მარაგები', en: 'Inventory',
     operations: [
       op('view', 'ნახვა', 'View', 'ნაშთები', 'Stock levels'),
       op('adjust', 'კორექტირება', 'Adjust', 'ნაშთის ხელით შეცვლა', 'Manual stock changes', { level: 'sensitive' }),
     ],
   }
   ```
2. `routes/apiRoutes.js`: `...staff('inventory.view')`.
3. `admin-frontend/src/modules.jsx`: გვერდი და მისი `permission`; ღილაკებზე — `can('inventory.adjust')`.
4. `services/confirmation.js` → `POLICY`: ყოველი ახალი ცვლილების endpoint და მისი დონე. ჩვეულებრივი მოქმედება — `none`, შეუქცევადი — `confirmation`, წვდომისა და უსაფრთხოების ცვლილება — `password`. `password_mfa` მხოლოდ 2FA-ს ეხება. გამორჩენილ endpoint-ს `test/confirmation.test.js` იპოვის.
5. ტესტი: უფლებით და უფლების გარეშე.

უფლება თვითონ გამოჩნდება როლების გვერდზე და ექნება ადმინისტრატორს. დანარჩენ როლებში ხელით მონიშნეთ. მიგრაცია საჭირო არ არის.

გამოყენებული უფლების სახელს ნუ შეცვლით: როლებში ძველი სახელი დარჩება და აღარ იმოქმედებს.

## 13. შეზღუდვები

- როლი თანამშრომელს ერთი აქვს; ცალკე უფლების დამატება კონკრეტული პირისთვის არ არის — შექმენით როლი.
- ყოველი მოთხოვნა ბაზიდან როლსაც კითხულობს (ერთი ჩანაწერი `_id`-ით). ეს მაშინვე მოქმედების ფასია.
- ღია გვერდი უფლების ცვლილებას შემდეგ მოთხოვნაზე, გადასვლაზე ან ფანჯარაში დაბრუნებისას იგებს. უკვე ნაჩვენები მონაცემი მანამდე ეკრანზე რჩება.
- „ბოლო ადმინისტრატორის" შემოწმება ითვლის აქტიურს, პაროლიანს — 2FA-ს არ მოითხოვს.
- `confirmation` დონე პანელის ფანჯარაა: უფლების მქონე თანამშრომელს API-ით პირდაპირ წაშლა ფანჯრის გარეშეც შეუძლია.
- პაროლი კოდზე სუსტი დაცვაა: ვინც თანამშრომლის ღია სესიასა და პაროლს ფლობს, როლებსა და ანგარიშებს კოდის გარეშე შეცვლის. 2FA-ს შეცვლა კოდს მაინც ითხოვს.
- წაშლილი როლის აღდგენა მხოლოდ ბაზიდანაა შესაძლებელი.
