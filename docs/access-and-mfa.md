# წვდომის კოდი და პანელის ორეტაპიანი ავტორიზაცია

ორი დამოუკიდებელი დაცვა:

- **წვდომის კოდი** — ერთი საერთო კოდი სატესტო გარემოსთვის. მაღაზიასა და პანელზე ცალ-ცალკე ირთვება. ანგარიშით შესვლას არ ცვლის.
- **ორეტაპიანი ავტორიზაცია (2FA)** — სავალდებულოა ყველა თანამშრომლისთვის. კლიენტის შესვლა და ტელეფონის დადასტურება უცვლელია.

ყველა საიდუმლო მხოლოდ `arigato-backend`-ის გარემოშია. `frontend` და `admin-frontend` ახალ ცვლადებს არ საჭიროებს.

## 1. ცვლადები (backend)

| ცვლადი | ნაგულისხმევი | აღწერა |
|---|---|---|
| `STAFF_MFA_ENCRYPTION_KEY` | — | **სავალდებულო.** მის გარეშე პანელში შესვლა აბრუნებს `503`-ს; მაღაზია მუშაობს |
| `STAFF_TRUSTED_DEVICE_TTL_DAYS` | `30` | სანდო მოწყობილობის ვადა, 1–30 დღე |
| `CUSTOMER_ACCESS_GATE_ENABLED` | `false` | წვდომის კოდი მაღაზიაზე |
| `ADMIN_ACCESS_GATE_ENABLED` | `false` | წვდომის კოდი პანელზე |
| `APP_ACCESS_CODE_HASH` | — | საერთო კოდის bcrypt ჰეში (არა კოდი) |
| `ACCESS_GATE_SESSION_TTL_HOURS` | `12` | რამდენ ხანს მოქმედებს შეყვანილი კოდი |
| `STAFF_MFA_TOTP_WINDOW` | `1` | დასაშვები საათის სხვაობა 30-წამიან ინტერვალებში, 0–2 |
| `STAFF_MFA_MAX_ATTEMPTS` | `5` | მცდელობები ერთ შესვლაზე, 1–10 |
| `STAFF_MFA_CHALLENGE_TTL_MINUTES` | `5` | კოდის შეყვანის ვადა, 1–15 |

`MONGO_URI`, `JWT_SECRET`, `STAFF_JWT_SECRET`, SMS, ბანკისა და Google-ის ცვლადები უცვლელია.

## 2. გასაღებების შექმნა

ლოკალურ ტერმინალში; შედეგი მხოლოდ ეკრანზე ჩანს. რეპოზიტორიაში, ჩატში ან ტიკეტში არ შეინახოთ.

```bash
cd backend
npm run mfa:key                       # STAFF_MFA_ENCRYPTION_KEY=...
npm run access:hash                   # კოდს დამალულად ითხოვს → APP_ACCESS_CODE_HASH=...
npm run access:hash -- --generate     # ქმნის შემთხვევით კოდსაც
```

- კოდი: მინიმუმ 8 სიმბოლო.
- `STAFF_MFA_ENCRYPTION_KEY` შეინახეთ პაროლების მენეჯერში. დაკარგვის ან შეცვლის შემდეგ შენახული authenticator-ები ვეღარ იკითხება და ყველას თავიდან ჩართვა დასჭირდება (პუნქტი 6).
- ლოკალურმა და Render-ის backend-მა, რომლებიც **ერთ ბაზას** იყენებს, ერთი და იგივე `STAFF_MFA_ENCRYPTION_KEY` უნდა გამოიყენოს.

## 3. Render: ცვლადები და განთავსება

1. გააკეთეთ ბაზის სარეზერვო ასლი (`npm run db:backup`).
2. **arigato-backend → Environment**: დაამატეთ `STAFF_MFA_ENCRYPTION_KEY`. წვდომის კოდისთვის — `APP_ACCESS_CODE_HASH` და საჭირო `*_ACCESS_GATE_ENABLED=true`. ჰეში ჩასვით ზუსტად, ბრჭყალების გარეშე.
3. შეამოწმეთ, რომ უკვე არის: `NODE_ENV=production`, `TRUST_PROXY=1`, `CLIENT_URL`, `ADMIN_URL` და [ელ. ფოსტის პროვაიდერი](resend-email-integration.md). მის გარეშე პირველი ჩართვის კოდი წერილით არ მივა (პუნქტი 5).
4. ხელით განათავსეთ (Manual Deploy → Deploy latest commit) ამ თანმიმდევრობით და შუალედის გარეშე:
   1. `arigato-backend` — დაელოდეთ „Live"-ს და შეამოწმეთ `/api/health`;
   2. `arigato-admin`;
   3. `arigato-frontend`.

   ახალი frontend ძველ backend-თან აჩვენებს „წვდომა ვერ შემოწმდა"-ს, ძველი პანელი კი ახალ backend-თან ვერ შედის.
5. განთავსებისთანავე პანელის ყველა ძველი სესია წყდება და ყოველი თანამშრომელი 2FA-ს რთავს. კლიენტები სისტემიდან არ გადიან.

ბაზის მიგრაცია საჭირო არ არის: ველები და კოლექციები თვითონ იქმნება (პუნქტი 8).

**უკან დაბრუნება:** განათავსეთ სამივე სერვისის წინა ვერსია. დამატებითი ველები ძველ კოდს ხელს არ უშლის, მაგრამ პანელი ისევ მხოლოდ პაროლით გაიხსნება.

## 4. წვდომის კოდი

| მოქმედება | როგორ |
|---|---|
| ჩართვა / გათიშვა | `CUSTOMER_ACCESS_GATE_ENABLED` ან `ADMIN_ACCESS_GATE_ENABLED` → `true` / `false`, შემდეგ backend-ის ხელახალი გაშვება. frontend-ის build არ სჭირდება |
| კოდის შეცვლა | ახალი `APP_ACCESS_CODE_HASH`. ყველა ადრე მიღებული წვდომა მაშინვე უქმდება |
| მხოლოდ სესიების გაუქმება | იმავე კოდის ახალი ჰეში (`npm run access:hash`) |

- გამორთულია მხოლოდ ცარიელი ან `false` მნიშვნელობა. თუ ჩართულია და ჰეში არ არის ან არასწორია, წვდომა იკეტება (`503`), არ იხსნება.
- მაღაზიის წვდომა პანელს არ ხსნის და პირიქით.
- ბრაუზერში ინახება მხოლოდ ხელმოწერილი სესია HttpOnly cookie-ში; კოდი — არსად. თუ ბრაუზერი cookie-ს ბლოკავს, სესია ამ ჩანართის `sessionStorage`-ში რჩება.
- 10 მცდელობა 15 წუთში ერთი IP-დან.
- კოდის გარეშე ღია რჩება: `/api/health`, `/api/access-gate-*`, `/api/image/:id` (სურათები) და ბანკის `/api/payments/callback/:bank` (სატესტო გადახდის გვერდი — მხოლოდ development-ში).
- `SERVE_FRONTEND=true`-ზე, როცა მაღაზიის კოდი ჩართულია, HTML-ში პროდუქტის მონაცემები არ ემატება, sitemap გათიშულია და `robots.txt` ინდექსაციას კრძალავს.

> **შეზღუდვა:** Render Static Site-ის ფაილები (HTML, JS, CSS) საჯაროა — მათი ჩამოტვირთვა კოდის გარეშეც შეიძლება. დაცულია მონაცემები: API კოდის გარეშე არაფერს აბრუნებს. frontend-ის კოდში საიდუმლო არასდროს უნდა ჩაიწეროს.

## 5. თანამშრომლის პირველი ჩართვა

1. პანელში შედის ელ. ფოსტით და პაროლით.
2. ადასტურებს ვინაობას — მხოლოდ პაროლი საკმარისი არ არის:
   - **6-ნიშნა კოდი** თანამშრომლის ელ. ფოსტაზე (10 წუთი), ან
   - **ადმინისტრატორის ერთჯერადი კოდი** `XXXX-XXXX-XXXX` (24 საათი) — თანამშრომლები → თანამშრომელი → „2FA-ს განულება".
3. ასკანერებს QR კოდს (Google Authenticator, Microsoft Authenticator, 1Password …) და შეჰყავს 6-ნიშნა კოდი.
4. ინახავს 10 აღდგენის კოდს — ისინი მხოლოდ ერთხელ ჩანს.

თუ ელ. ფოსტა არ მუშაობს და პირველი ადმინისტრატორიც ჯერ ჩაურთველია, კოდს პუნქტი 6-ის ბრძანება იძლევა.

**სანდო მოწყობილობა** მხოლოდ შესვლის კოდს ანაცვლებს. კრიტიკული მოქმედება პაროლს (2FA-ს ცვლილება — კოდსაც) სანდო მოწყობილობიდანაც ითხოვს.

„დაიმახსოვრე ეს მოწყობილობა 30 დღით" ნაგულისხმევად გამორთულია. მონიშვნის შემდეგ ამ ბრაუზერში მხოლოდ პაროლი მოითხოვება. ვადა შესვლისას არ გრძელდება. კოდი ვადამდეც მოითხოვება, თუ:

- მოწყობილობა გაუქმდა (პროფილი → უსაფრთხოება) ან თანამშრომელმა აირჩია „გასვლა და მოწყობილობის დავიწყება";
- შეიცვალა პაროლი ან authenticator, ან ანგარიში გაითიშა;
- 15 წუთში 5 არასწორი პაროლი იყო, ან cookie სხვა ბრაუზერიდან მოვიდა;
- ბრაუზერმა cookie წაშალა ან არ შეინახა — ამ დროს პანელი თანამშრომელს აფრთხილებს.

### როდის მოითხოვება პაროლი და კოდი შესვლის შემდეგ

| მოქმედება | პაროლი | კოდი |
|---|---|---|
| შესვლა | ✓ | ✓ (სანდო მოწყობილობაზე — არა) |
| სხვა თანამშრომლის 2FA-ს განულება | ✓ | ✓ |
| Authenticator-ის შეცვლა | ✓ | ✓ ან აღდგენის კოდი |
| ახალი აღდგენის კოდები | ✓ | ✓ |
| საკუთარი პაროლის შეცვლა | ✓ მიმდინარე | — |
| კრიტიკული მოქმედება როლებსა და თანამშრომლებზე | ✓ | — |
| დანარჩენი | — | — |

პირველი ჩართვა არსებულ კოდს არ ითხოვს: ვინაობა წერილის ან ადმინისტრატორის ერთჯერადი კოდით დასტურდება. სრული სია: [dynamic-rbac.md](dynamic-rbac.md#10-მოქმედების-დადასტურება).

## 6. დაკარგული authenticator

1. **აღდგენის კოდი** — შესვლისას „აღდგენის კოდის გამოყენება". თითოეული ერთხელ მოქმედებს. შემდეგ პროფილი → უსაფრთხოება → „Authenticator-ის შეცვლა" (სჭირდება პაროლი და კიდევ ერთი აღდგენის კოდი).
2. **სხვა ადმინისტრატორი** — თანამშრომლები → „2FA-ს განულება". ადმინისტრატორი უთითებს მიზეზს და ხელახლა შეჰყავს საკუთარი პაროლი და კოდი. თანამშრომლის სესიები, სანდო მოწყობილობები და აღდგენის კოდები უქმდება. ჯერ დარწმუნდით, რომ მოთხოვნა ნამდვილად მისგანაა.
3. **ბოლო ადმინისტრატორი** — მხოლოდ ბრძანებით, ბაზასთან პირდაპირი წვდომით. ვებიდან ასეთი შესაძლებლობა არ არსებობს.

   ```bash
   cd backend
   npm run staff:mfa-reset -- --email=<ელ. ფოსტა> --reason="<მიზეზი>"                                       # შემოწმება; არაფერი იწერება
   npm run staff:mfa-reset -- --email=<ელ. ფოსტა> --reason="<მიზეზი>" --apply --confirm-db=<ბაზა>           # განულება
   ```

   ბეჭდავს ერთჯერად კოდს. პაროლი არ იცვლება და შესვლისთვის ისევ საჭიროა. მოქმედება იწერება აუდიტში ოპერაციული სისტემის მომხმარებლის სახელით.

## 7. API

შეცდომებს აქვს `code`; პასუხები საიდუმლოს არ შეიცავს, გარდა აღნიშნულისა.

| მეთოდი | Route | მოთხოვნა → პასუხი |
|---|---|---|
| GET | `access-gate-status?app=` | → `{ enabled, granted, expiresAt? }` |
| POST | `access-gate-verify` | `{ app, code }` → cookie და `{ expiresAt, token }` (`token` — სესია, არა კოდი) |
| POST | `access-gate-logout` | `{ app }` |
| POST | `admin-auth-login` | `{ email, password }` → `{ token, staff }` სანდო მოწყობილობაზე, სხვაგან `{ mfa: { step, challenge, expiresInSeconds, … } }` |
| POST | `admin-auth-mfa-verify` | `{ challenge, code, rememberDevice? }` → `{ token, staff }` |
| POST | `admin-auth-mfa-recovery` | `{ challenge, recoveryCode }` → `{ token, staff, recoveryCodesLeft }` |
| POST | `admin-auth-mfa-identity-send` | `{ challenge }` → კოდი ელ. ფოსტაზე |
| POST | `admin-auth-mfa-setup` | `{ challenge, identityCode? }` → `{ qr, secret, … }` |
| POST | `admin-auth-mfa-enable` | `{ challenge, code }` → `{ token, staff, recoveryCodes }` — კოდები მხოლოდ აქ ჩანს |
| POST | `admin-auth-mfa-replace` | სესია; `{ password, code }` → `{ challenge }` |
| POST | `admin-auth-mfa-recovery-codes` | სესია; `{ password, code }` → `{ recoveryCodes }` |
| GET | `admin-auth-device-list` | სესია; საკუთარი მოწყობილობები |
| DELETE | `admin-auth-device-revoke/:id`, `admin-auth-device-revoke-all` | სესია |
| POST | `admin-auth-logout` | სესია; `{ forgetDevice? }` |
| POST | `admin-user-mfa-reset/:id` | უფლება `staff.mfa-reset`; `{ reason, password, code }` → `{ enrollmentCode, expiresAt }` |

კოდები: `ACCESS_GATE_REQUIRED` (403), `ACCESS_GATE_UNAVAILABLE` (503), `ACCESS_CODE_INVALID` (400), `MFA_CODE_INVALID` (400), `MFA_CHALLENGE_EXPIRED` (400), `MFA_LOCKED` (429; 10 მცდელობა 15 წუთში ანგარიშზე), `MFA_UNAVAILABLE` (503), `ORIGIN_FORBIDDEN` (403).

## 8. ბაზა

| კოლექცია | ველები |
|---|---|
| `staff_users` | `mfaEnabled`, `mfaEnrolledAt`, `mfaLastVerifiedAt`; API-ში არასდროს ბრუნდება: `mfaSecretEncrypted` (AES-256-GCM), `mfaLastCounter`, `mfaRecoveryCodeHashes`, `mfaEnrollmentCode`, `mfaThrottle` |
| `staff_sessions` | `mfaVerifiedAt` (მის გარეშე სესია არ მოქმედებს), `mfaMethod` |
| `staff_audit` | `details` — განულების მიზეზი, მოწყობილობის სახელი |
| `staff_mfa_challenges` — ახალი | შესვლის დაუსრულებელი ეტაპები; ტოკენი ჰეშით; იშლება ავტომატურად |
| `staff_trusted_devices` — ახალი | ტოკენის ჰეში, ბრაუზერი, სისტემა, თარიღები, გაუქმება; იშლება ვადიდან 7 დღეში |

აუდიტის მოქმედებები: `admin-auth-login`, `admin-auth-login-failed`, `admin-auth-mfa-enroll-started`, `-enable`, `-verify`, `-failed`, `-recovery`, `-recovery-codes`, `admin-auth-device-created`, `-used`, `-revoke`, `-revoke-all`, `admin-user-mfa-reset-requested`, `admin-user-mfa-reset`. კოდები, საიდუმლოებები და ტოკენები აუდიტსა და ლოგში არ იწერება.

## 9. ბრაუზერები

Render-ის სამი `onrender.com` მისამართი ბრაუზერისთვის სხვადასხვა საიტია, ამიტომ cookie გამოიყენება `SameSite=None; Secure; Partitioned` პარამეტრებით. მუშაობს Chrome/Edge 114+, Firefox 141+ და Safari 26.2+-ში. ძველ Safari-ში წვდომის კოდი ჩანართის დახურვამდე მოქმედებს, სანდო მოწყობილობა კი არ ინახება — კოდი ყოველ შესვლაზე მოითხოვება.

გრძელვადიანი გადაწყვეტა საკუთარი დომენია: მაგალითად, `example.com`, `admin.example.com`, `api.example.com` ერთ საიტად ითვლება და შეზღუდვა ქრება. კოდის შეცვლა არ სჭირდება — მხოლოდ `CLIENT_URL`, `ADMIN_URL`, `PUBLIC_API_URL` და `VITE_API_URL`.
