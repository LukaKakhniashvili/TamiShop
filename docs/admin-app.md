# მაღაზიისა და პანელის გამიჯვნა

| აპლიკაცია | საქაღალდე | ლოკალურად | Render |
|---|---|---|---|
| Arigato Store — კლიენტებისთვის | `frontend` | http://localhost:5173 | Static Site `arigato-frontend` |
| Arigato Admin — თანამშრომლებისთვის | `admin-frontend` | http://localhost:5174 | Static Site `arigato-admin` |
| საერთო API | `backend` | http://localhost:5000 | Web Service `arigato-backend` |

- კლიენტი ინახება `users` კოლექციაში, თანამშრომელი — `staff_users`-ში. ერთი ელ. ფოსტა ორივეგან შეიძლება იყოს; ანგარიშები ერთმანეთს არ უკავშირდება.
- ტოკენებს სხვადასხვა გასაღები და audience აქვს. კლიენტის ტოკენი პანელის endpoint-ზე და თანამშრომლის ტოკენი მაღაზიის endpoint-ზე ყოველთვის `401`-ია; არასაკმარისი უფლება — `403`.
- პანელის ყოველი სესია ბაზაშია (`staff_sessions`), ამიტომ გათიშვა, პაროლის განულება და გასვლა მაშინვე მოქმედებს.
- ცვლილებები და ექსპორტი იწერება `staff_audit`-ში (ვინ, რა, როდის; მოთხოვნის შინაარსის გარეშე).
- როლებს ადმინისტრატორი პანელიდან მართავს: [dynamic-rbac.md](dynamic-rbac.md).
- ყოველდღიური მოქმედება დამატებით პაროლსა და კოდს არ ითხოვს; წაშლა და გაუქმება ფანჯარაში დასტურდება, როლებისა და ანგარიშების კრიტიკული ცვლილება — პაროლით, 2FA-ს ცვლილება — პაროლითა და კოდით: [დადასტურების წესები](dynamic-rbac.md#10-მოქმედების-დადასტურება).

## 1. გარემოს ცვლადები

**backend** (დანარჩენი — `backend/.env.example`)

| ცვლადი | მნიშვნელობა |
|---|---|
| `CLIENT_URL` | მაღაზიის მისამართი |
| `ADMIN_URL` | პანელის მისამართი. ამის გარეშე ბრაუზერი პანელის მოთხოვნებს დაბლოკავს (CORS) |
| `JWT_SECRET` | კლიენტის სესიები — **არ შეცვალოთ**, თორემ ყველა კლიენტი სისტემიდან გავა |
| `STAFF_JWT_SECRET` | პანელის სესიები; გრძელი, შემთხვევითი, `JWT_SECRET`-ისგან განსხვავებული |
| `STAFF_MFA_ENCRYPTION_KEY` | პანელის ორეტაპიანი ავტორიზაცია; სავალდებულო. იხ. [access-and-mfa.md](access-and-mfa.md) |
| `STAFF_JWT_EXPIRES_IN` | არასავალდებულო, ნაგულისხმევი `12h` |

**frontend**: `VITE_API_URL`, `VITE_GOOGLE_CLIENT_ID`

**admin-frontend**: `VITE_API_URL`; არასავალდებულო `VITE_STORE_URL` (პროდუქტის ბმული საიტზე). საიდუმლო მონაცემი აქ არ უნდა მოხვდეს — ყველაფერი ბრაუზერში ჩანს.

## 2. არსებული ადმინისტრატორების გადატანა

> ახალ ვერსიაში ძველი admin/manager ჩანაწერი აღარსად შედის, სანამ მიგრაცია არ შესრულდება. ჯერ გააკეთეთ ბაზის სარეზერვო ასლი.

ბაზის მისამართი `MONGO_URI`-დან აიღება. ჩაწერას ბაზის სახელის დადასტურება სჭირდება. საერთო ბაზაში (`tamishop_dev`) ეს ნაბიჯი უკვე შესრულებულია `copy:staff`-ით და სკრიპტი იქ დაბლოკილია.

```bash
cd backend
npm run migrate:staff                                     # რა შეიცვლება; არაფერი იწერება
npm run migrate:staff -- --apply --confirm-db=<ბაზა>      # გადატანა და ავტომატური შემოწმება
npm run migrate:staff -- --verify                         # შემოწმება ნებისმიერ დროს
```

- გადადის იგივე `_id`, პაროლის ჰეში, როლი და სტატუსი: შედიან იმავე პაროლით, შეკვეთების ისტორია და აუდიტი არ წყდება.
- `users` არ იცვლება და არაფერი იშლება. ხელახალი გაშვება უსაფრთხოა.
- **Google-ით შემსვლელ თანამშრომელს პაროლი არ აქვს.** დროებით პაროლს სხვა ადმინისტრატორი აძლევს (თანამშრომლები → პაროლის განულება). თუ ასეთი ერთადერთი ადმინისტრატორია — იხ. პუნქტი 3 მისივე ელ. ფოსტით.

  ან ტერმინალიდან: `npm run staff:provision -- --set-password --email=<ელ. ფოსტა> --confirm-db=<ბაზა>` (პაროლს დამალულად ითხოვს; არსებულს არ ცვლის).

არასავალდებულო, როცა ყველაფერი შემოწმებულია: `--archive --confirm-db=<ბაზა>` ძველ ჩანაწერებს გადაიტანს `users_staff_archive`-ში, რომ თანამშრომელმა იმავე ელ. ფოსტით კლიენტის ანგარიშის შექმნა შეძლოს. ჩანაწერი, რომელსაც შეკვეთა, შეფასება ან სურვილები უკავშირდება, ადგილზე რჩება.

**უკან დაბრუნება:** `npm run migrate:staff -- --rollback --confirm-db=<ბაზა>`, შემდეგ backend-ის წინა ვერსია. გადატანის შემდეგ შეცვლილი პაროლები დაიკარგება; პანელიდან შექმნილი თანამშრომლები `staff_users`-ში დარჩება.

## 3. პირველი ადმინისტრატორი ცარიელ ბაზაში

```bash
cd backend
npm run migrate:roles -- --apply --confirm-db=<ბაზა>      # საწყისი როლები
STAFF_ADMIN_EMAIL=you@example.com STAFF_ADMIN_PASSWORD='...' npm run staff:provision -- --confirm-db=<ბაზა>
```

PowerShell-ში ჯერ: `$env:STAFF_ADMIN_EMAIL='...'; $env:STAFF_ADMIN_PASSWORD='...'`. თუ აქტიური ადმინისტრატორი პაროლით უკვე არსებობს, სკრიპტი უარს ამბობს. პაროლი პირველი შესვლისას იცვლება. დანარჩენი თანამშრომლები მხოლოდ პანელიდან ემატება.

## 4. საერთო ბაზა და ძველი ვერსიები

მაღაზია და პანელი ერთ ბაზას იყენებს: `tamishop_dev`. მასში ჩაწერა მხოლოდ `copy:staff`, `migrate:legacy`, `migrate:roles` და `staff:mfa-reset` სკრიპტებს შეუძლია, `--confirm-db=tamishop_dev`-ით; დანარჩენი სკრიპტები იქ დაბლოკილია. `copy:staff` დამატებით ითხოვს გადასატანი ჩანაწერების აშკარა სიას: `--ids=<_id>,<_id>`.

**ძველი backend-ები (`main`, `develop`, `arigato`-ს წინა ვერსია) ამ ბაზასთან აღარ უნდა მუშაობდეს.** ისინი ადმინისტრატორს `users.role`-ით ცნობს, ამიტომ პანელში გათიშული ან იქ არარსებული ადმინისტრატორი მათგან მაინც მართავს მონაცემებს, აუდიტის გარეშე.

```bash
cd backend
npm run migrate:legacy                                         # რა შეიცვლება; არაფერი იწერება
npm run migrate:legacy -- --apply --confirm-db=tamishop_dev
npm run migrate:legacy -- --rollback --confirm-db=tamishop_dev
```

გარდაქმნის ვარიანტებს, ბრენდებს, შეკვეთების ისტორიასა და დაჯავშნილ მარაგს, შეფასებებს, სურვილებს და ძიების ველებს. საწყისი მნიშვნელობები ინახება `legacy_compat_backups`-ში. Rollback მხოლოდ მაშინვეა უსაფრთხო: ის საწყის მნიშვნელობებს აბრუნებს და მას შემდეგ შეცვლილ მარაგსა და შეკვეთის ისტორიას გადააწერს.

## 5. Render

> ⚠ `arigato` ტოტზე push შეიძლება ავტომატურად განათავსოს `arigato-backend` და `arigato-frontend` (Settings → Auto-Deploy). ახალი frontend და backend ერთად უნდა გაეშვას: ძველ მაღაზიას ახალ backend-თან `/admin` და სტუმრის შეკვეთა აღარ ემუშავება.

1. შეამოწმეთ Auto-Deploy და გააკეთეთ ბაზის სარეზერვო ასლი.
2. **arigato-backend → Environment**. Build და Start ბრძანებები უცვლელია.

   | ცვლადი | მნიშვნელობა |
   |---|---|
   | `ADMIN_URL` | `https://arigato-admin.onrender.com` — **ახალი** |
   | `STAFF_JWT_SECRET` | ახალი შემთხვევითი — **ახალი**; ლოკალურისგან განსხვავებული |
   | `STAFF_MFA_ENCRYPTION_KEY` | `npm run mfa:key` — **ახალი**; ამის გარეშე პანელში ვერავინ შევა |
   | წვდომის კოდი | არასავალდებულო: [access-and-mfa.md](access-and-mfa.md) |
   | `NODE_ENV` | `production` |
   | `TRUST_PROXY` | `1` — ამის გარეშე შესვლის ლიმიტი ყველა მომხმარებელს საერთო ექნება |
   | `PUBLIC_API_URL` | `https://arigato-backend.onrender.com` |
   | `SMS_PROVIDER` | პროვაიდერის დამატების შემდეგ. მანამდე ახალი კლიენტი ტელეფონს ვერ დაადასტურებს და ვერ შეუკვეთავს |
   | ელ. ფოსტა | [resend-email-integration.md](resend-email-integration.md) |
   | `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL`, Google | უცვლელი |

   `OTP_TEST_MODE` production-ში იგნორირდება.
3. **arigato-admin** — ერთ-ერთი გზით:
   - New → Blueprint → Blueprint Path: `admin-frontend/render.yaml`. ფაილი მხოლოდ ამ სერვისს აღწერს; Render მოითხოვს `VITE_API_URL`-სა და `VITE_STORE_URL`-ს.
   - ან New → Static Site: Branch `arigato`, Root Directory `admin-frontend`, Build `npm install && npm run build`, Publish `dist`; შემდეგ Redirects/Rewrites: `/*` → `/index.html`, **Rewrite**.

   `VITE_API_URL=https://arigato-backend.onrender.com/api`, `VITE_STORE_URL=https://arigato-frontend.onrender.com`
   Node.js-ის ვერსია სამივე `package.json`-შია (`engines`: 20.19–24). თუ სერვისს `NODE_VERSION` ცვლადი აქვს, ის უპირატესია და ამ შუალედში უნდა იყოს.
4. განათავსეთ backend, მაშინვე შემდეგ — frontend და პანელი. `VITE_*` ცვლადის შეცვლას ხელახალი build სჭირდება.
5. **arigato-frontend → Redirects/Rewrites**: `/*` → `/index.html`, Rewrite. ამის გარეშე გვერდის განახლება და წერილებიდან გახსნილი ბმულები 404-ს აბრუნებს.
6. თუ Render-მა პანელს სხვა მისამართი მისცა, `ADMIN_URL` ზუსტად მას უნდა ემთხვეოდეს.

შემოწმება: პანელის `/orders` განახლებისას იხსნება; კლიენტის ანგარიში პანელში ვერ შედის; მაღაზიის `/admin` 404 გვერდს აჩვენებს; `/api/user-list` აბრუნებს 404-ს.
