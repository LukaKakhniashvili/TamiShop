# Arigato API-ს ცნობარი

| დოკუმენტის ვერსია | ბოლო განახლება | ენა |
|---|---|---|
| 1.1 | 2026-12-31 | ქართული |

ცნობარი მოიცავს მოქმედი API-ს ყველა 314 endpoint-ს. ის აგებულია კოდში რეგისტრირებული მისამართებიდან, მათი უფლებებიდან და დადასტურების პოლიტიკიდან. პასუხის ნიმუშების სტრუქტურა ჩაწერილია მომუშავე სერვერიდან ავტომატური ტესტებისა და იზოლირებული გარემოს დროს; მნიშვნელობები შეცვლილია სანიმუშოთი. მანქანურად წასაკითხი ვერსია: [openapi.json](openapi.json). არქიტექტურა და ბიზნეს-წესები: [ტექნიკური დოკუმენტაცია](Arigato_Technical_Documentation_KA.md).

## სარჩევი

- [1. ზოგადი წესები](#1-ზოგადი-წესები)
- [2. საერთო შეცდომები](#2-საერთო-შეცდომები)
- [3. წვდომის კოდი](#3-წვდომის-კოდი)
- [4. კლიენტის ავტორიზაცია](#4-კლიენტის-ავტორიზაცია)
- [5. თანამშრომლის ავტორიზაცია](#5-თანამშრომლის-ავტორიზაცია)
- [6. ტელეფონის დადასტურება](#6-ტელეფონის-დადასტურება)
- [7. კატალოგი](#7-კატალოგი)
- [8. იმპორტი და ექსპორტი](#8-იმპორტი-და-ექსპორტი)
- [9. მარაგი](#9-მარაგი)
- [10. კალათა და შეკვეთის გაფორმება](#10-კალათა-და-შეკვეთის-გაფორმება)
- [11. კლიენტის შეკვეთები](#11-კლიენტის-შეკვეთები)
- [12. შეკვეთების მართვა](#12-შეკვეთების-მართვა)
- [13. გადახდები და თანხის დაბრუნება](#13-გადახდები-და-თანხის-დაბრუნება)
- [14. დაბრუნება და გაცვლა](#14-დაბრუნება-და-გაცვლა)
- [15. შეტყობინებები](#15-შეტყობინებები)
- [16. კლიენტები](#16-კლიენტები)
- [17. თანამშრომლები, როლები და აუდიტი](#17-თანამშრომლები-როლები-და-აუდიტი)
- [18. კლიენტის მონაცემები](#18-კლიენტის-მონაცემები)
- [19. შიგთავსი და პარამეტრები](#19-შიგთავსი-და-პარამეტრები)
- [20. მედია](#20-მედია)
- [21. კონფიგურაციის ჩანაწერები](#21-კონფიგურაციის-ჩანაწერები)
- [22. ანალიტიკა](#22-ანალიტიკა)
- [23. CRM](#23-crm)
- [24. მარკეტინგი](#24-მარკეტინგი)
- [25. სისტემის მდგომარეობა](#25-სისტემის-მდგომარეობა)
- [26. სხვა მისამართები](#26-სხვა-მისამართები)
- [27. შეცდომის კოდები](#27-შეცდომის-კოდები)

## 1. ზოგადი წესები

- მისამართის ფორმაა `/api/<რესურსი>-<მოქმედება>`. სხეული და პასუხი JSON-ია, თუ ფაილი არ არის მითითებული.
- სესია: `Authorization: Bearer <ტოკენი>`. კლიენტისა და თანამშრომლის ტოკენი სხვადასხვა გასაღებით იწერება და ერთმანეთს ვერ ანაცვლებს.
- როცა წვდომის კოდი ჩართულია, ბრაუზერს მისი cookie-ც სჭირდება, სხვა შემთხვევაში პასუხია `403 ACCESS_GATE_REQUIRED`.
- შეცდომის ფორმა: `{ "message": "...", "code": "...", "fields": { "ველი": "..." } }`. `message` ადამიანისთვის განკუთვნილი ქართული ტექსტია, `code` სტაბილურია და პროგრამისთვისაა. `code` და `fields` მხოლოდ საჭიროებისას ჩნდება.
- თუ პაროლი ან კოდია საჭირო, პასუხია `403 STEP_UP_REQUIRED` ველით `level`. იგივე მოთხოვნა მეორდება `stepUp: { password }`-ით.
- გვერდებიანი სია აბრუნებს `total`, `page`, `pages`-ს; ფილტრის თარიღი `YYYY-MM-DD` ფორმატშია, თბილისის დროით.
- თანხა ლარშია. სერვერი მას მთელ თეთრებში ითვლის.
- `*` სახელის შემდეგ ნიშნავს სავალდებულო პარამეტრს. სხეულის უცნობი ველი უგულებელყოფილია.

## 2. საერთო შეცდომები

ეს პასუხები ნებისმიერ endpoint-ს შეიძლება ჰქონდეს და ქვემოთ აღარ მეორდება.

| სტატუსი | კოდი | მნიშვნელობა |
|---|---|---|
| 400 | - | მოთხოვნა არასწორია |
| 401 | `UNAUTHORIZED` | სესია არ არის აქტიური |
| 403 | `FORBIDDEN` | საჭირო უფლება არ არის |
| 403 | `ACCESS_GATE_REQUIRED` | ჯერ წვდომის კოდია საჭირო |
| 403 | `STEP_UP_REQUIRED` | საჭიროა პაროლი ან პაროლი და კოდი (level) |
| 404 | - | ჩანაწერი ვერ მოიძებნა |
| 429 | `RATE_LIMITED` | ძალიან ბევრი მოთხოვნა |
| 503 | `MAINTENANCE` | მაღაზია ტექნიკურ რეჟიმშია; მხოლოდ მაღაზიის endpoint-ები |
| 500 | - | სერვერის შეცდომა |

## 3. წვდომის კოდი

### 3.1 `GET /api/access-gate-status`

რომელ აპლიკაციას სჭირდება წვდომის კოდი და აქვს თუ არა ბრაუზერს წვდომა.

- **წვდომა:** ღია
- **პარამეტრები:** `app*`

**პასუხი** 200

```json
{"enabled": true, "granted": true, "expiresAt": "2027-01-01T10:00:00.000Z"}
```

### 3.2 `POST /api/access-gate-verify`

კოდის შემოწმება და წვდომის cookie-ს გაცემა.

- **წვდომა:** ღია
- **ლიმიტი:** 10 მოთხოვნა 15 წუთში
- **შემოწმება:** app: customer ან admin
- **შეცდომები:** 400 `ACCESS_CODE_INVALID`

**მოთხოვნა** (სავალდებულო: `app`, `code`)

```json
{"app": "customer", "code": "<access code>"}
```

**პასუხი** 200

```json
{"enabled": true, "granted": true, "expiresAt": "2027-01-01T10:00:00.000Z", "token": "<token>"}
```

### 3.3 `POST /api/access-gate-logout`

წვდომის cookie-ს წაშლა.

- **წვდომა:** ღია

**მოთხოვნა** (სავალდებულო: `app`)

```json
{"app": "customer"}
```

**პასუხი** 200

```json
{"message": "..."}
```

## 4. კლიენტის ავტორიზაცია

### 4.1 `POST /api/auth-google-login`

შესვლა ან რეგისტრაცია Google-ის ანგარიშით.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **ლიმიტი:** 20 მოთხოვნა 15 წუთში

**მოთხოვნა** (სავალდებულო: `credential`)

```json
{"credential": "<Google ID token>", "language": "ka"}
```

**პასუხი:** წარმატებული პასუხის ნიმუში არ ჩაწერილა.

### 4.2 `POST /api/auth-register`

რეგისტრაცია ელ. ფოსტაზე მიღებული კოდით.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **ლიმიტი:** 20 მოთხოვნა 15 წუთში
- **შემოწმება:** ტელეფონის გაგზავნა უარყოფილია: ნომერი მხოლოდ SMS კოდით ემატება. პაროლის წესი იგივეა, რაც პაროლის შეცვლისას
- **შეცდომები:** 400 `VERIFICATION_REQUIRED`

**მოთხოვნა** (სავალდებულო: `firstName`, `email`, `password`, `code`)

```json
{
  "firstName": "Nino", "lastName": "Example", "email": "user@example.com", "password": "<password>",
  "code": "<4 digits>", "city": "Tbilisi", "street": "1 Example St", "language": "ka"
}
```

**პასუხი** 201

```json
{
  "token": "<token>",
  "user": {
    "firstName": "...", "lastName": "...", "email": "user@example.com", "phone": "...",
    "phoneVerified": true, "address": {"city": "...", "street": "...", "postalCode": "..."},
    "avatar": "...", "isActive": true,
    "notificationPreferences": {"orderUpdates": true, "promotions": true, "sms": true},
    "_id": "64f0c1a2b3d4e5f601234567", "addresses": [], "createdAt": "2027-01-01T10:00:00.000Z",
    "updatedAt": "2027-01-01T10:00:00.000Z", "id": "64f0c1a2b3d4e5f601234567"
  }
}
```

### 4.3 `POST /api/auth-login`

შესვლა ელ. ფოსტითა და პაროლით.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **ლიმიტი:** 10 მოთხოვნა 15 წუთში

**მოთხოვნა** (სავალდებულო: `email`, `password`)

```json
{"email": "user@example.com", "password": "<password>"}
```

**პასუხი** 200

```json
{
  "token": "<token>",
  "user": {
    "notificationPreferences": {"orderUpdates": true, "promotions": true, "sms": true},
    "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
    "email": "user@example.com", "phone": "...", "phoneVerified": true, "avatar": "...",
    "isActive": true, "address": {"city": "...", "street": "...", "postalCode": "..."},
    "addresses": [{
        "label": "...", "firstName": "...", "lastName": "...", "phone": "...", "city": "...",
        "street": "...", "details": "...", "postalCode": "...", "country": "...", "region": "...",
        "locationId": "64f0c1a2b3d4e5f601234567", "building": "...", "apartment": "...",
        "floor": "...", "instructions": "...", "isDefault": true, "_id": "64f0c1a2b3d4e5f601234567"
      }],
    "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
    "id": "64f0c1a2b3d4e5f601234567"
  }
}
```

### 4.4 `POST /api/auth-verification-code-send`

ელ. ფოსტის დამადასტურებელი კოდის გაგზავნა.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **ლიმიტი:** 10 მოთხოვნა 60 წუთში
- **შეცდომები:** 502 `EMAIL_FAILED`, 429 `RESEND_COOLDOWN`

**მოთხოვნა** (სავალდებულო: `email`)

```json
{"email": "user@example.com"}
```

**პასუხი** 200

```json
{"message": "...", "codeValiditySeconds": 1, "expiresInSeconds": 1, "resendAvailableInSeconds": 1}
```

### 4.5 `GET /api/auth-verification-code-status`

კოდის ვადისა და ხელახლა გაგზავნის დარჩენილი დრო.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **პარამეტრები:** `email*`

**პასუხი** 200

```json
{"active": true, "resendAvailableInSeconds": 1}
```

### 4.6 `POST /api/auth-verification-code-verify`

კოდის შემოწმება.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **ლიმიტი:** 20 მოთხოვნა 15 წუთში
- **შეცდომები:** 400 `CODE_INVALID`

**მოთხოვნა** (სავალდებულო: `email`, `code`)

```json
{"email": "user@example.com", "code": "<4 digits>"}
```

**პასუხი** 200

```json
{"success": true, "message": "..."}
```

### 4.7 `GET /api/auth-profile`

მიმდინარე კლიენტის პროფილი.

- **წვდომა:** კლიენტის სესია

**პასუხი** 200

```json
{
  "notificationPreferences": {"orderUpdates": true, "promotions": true, "sms": true},
  "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
  "email": "user@example.com", "phone": "...", "phoneVerified": true, "avatar": "...",
  "isActive": true, "address": {"city": "...", "street": "...", "postalCode": "..."}, "addresses": [],
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "id": "64f0c1a2b3d4e5f601234567", "hasPassword": true,
  "passwordChangedAt": "2027-01-01T10:00:00.000Z", "googleId": "..."
}
```

### 4.8 `PUT /api/auth-profile-update`

სახელის, ენისა და შეტყობინებების პარამეტრების შეცვლა.

- **წვდომა:** კლიენტის სესია
- **შემოწმება:** phone ამ მისამართით არ იცვლება (PHONE_VERIFICATION_REQUIRED). role და phoneVerified უგულებელყოფილია
- **შეცდომები:** 400 `PHONE_VERIFICATION_REQUIRED`

**მოთხოვნა**

```json
{
  "firstName": "Nino", "lastName": "Example",
  "address": {"city": "Tbilisi", "street": "1 Example St", "postalCode": "0100"},
  "notificationPreferences": {"orderUpdates": true, "promotions": false, "sms": false}
}
```

**პასუხი** 200

```json
{
  "notificationPreferences": {"orderUpdates": true, "promotions": true, "sms": true},
  "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
  "email": "user@example.com", "phone": "...", "phoneVerified": true, "avatar": "...",
  "isActive": true, "address": {"city": "...", "street": "...", "postalCode": "..."}, "addresses": [],
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "id": "64f0c1a2b3d4e5f601234567"
}
```

### 4.9 `POST /api/auth-password-forgot`

პაროლის აღდგენის ბმულის გაგზავნა.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **ლიმიტი:** 10 მოთხოვნა 60 წუთში
- **შემოწმება:** პასუხი ყოველთვის ერთნაირია, რომ ანგარიშის არსებობა არ გამჟღავნდეს

**მოთხოვნა** (სავალდებულო: `email`)

```json
{"email": "user@example.com"}
```

**პასუხი** 200

```json
{"message": "..."}
```

### 4.10 `POST /api/auth-password-reset`

ახალი პაროლის დაყენება ბმულიდან.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **ლიმიტი:** 20 მოთხოვნა 15 წუთში
- **შემოწმება:** ბმული მოქმედებს 30 წუთი და ერთხელ

**მოთხოვნა** (სავალდებულო: `token`, `password`)

```json
{"token": "<token from the link>", "password": "<new password>"}
```

**პასუხი** 200

```json
{
  "token": "<token>",
  "user": {
    "notificationPreferences": {"orderUpdates": true, "promotions": true, "sms": true},
    "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
    "email": "user@example.com", "phone": "...", "phoneVerified": true, "avatar": "...",
    "isActive": true, "address": {"city": "...", "street": "...", "postalCode": "..."},
    "addresses": [], "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
    "passwordChangedAt": "2027-01-01T10:00:00.000Z", "id": "64f0c1a2b3d4e5f601234567"
  }
}
```

### 4.11 `PUT /api/auth-password-change`

პაროლის შეცვლა.

- **წვდომა:** კლიენტის სესია
- **ლიმიტი:** 20 მოთხოვნა 15 წუთში
- **შემოწმება:** currentPassword სავალდებულოა, თუ ანგარიშს პაროლი აქვს. სხვა სესიები სრულდება

**მოთხოვნა** (სავალდებულო: `newPassword`)

```json
{"currentPassword": "<password>", "newPassword": "<new password>"}
```

**პასუხი** 200

```json
{"token": "<token>", "message": "..."}
```

### 4.12 `POST /api/auth-email-change-send`

ახალ ელ. ფოსტაზე კოდის გაგზავნა.

- **წვდომა:** კლიენტის სესია
- **ლიმიტი:** 10 მოთხოვნა 60 წუთში
- **შემოწმება:** password სავალდებულოა, თუ ანგარიშს პაროლი აქვს
- **შეცდომები:** 400 `PASSWORD_INVALID`, 429 `RESEND_COOLDOWN`

**მოთხოვნა** (სავალდებულო: `email`)

```json
{"email": "new@example.com", "password": "<password>"}
```

**პასუხი** 200

```json
{"email": "user@example.com", "expiresInSeconds": 1, "resendAvailableInSeconds": 1}
```

### 4.13 `POST /api/auth-email-change-verify`

ელ. ფოსტის შეცვლა კოდით.

- **წვდომა:** კლიენტის სესია
- **ლიმიტი:** 20 მოთხოვნა 15 წუთში
- **შეცდომები:** 400 `CODE_INVALID`, 400 `CODE_EXPIRED`, 409 `EMAIL_TAKEN`

**მოთხოვნა** (სავალდებულო: `code`)

```json
{"code": "<6 digits>"}
```

**პასუხი** 200

```json
{
  "user": {
    "notificationPreferences": {"orderUpdates": true, "promotions": true, "sms": true},
    "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
    "email": "user@example.com", "phone": "...", "phoneVerified": true, "avatar": "...",
    "isActive": true, "address": {"city": "...", "street": "...", "postalCode": "..."},
    "addresses": [], "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
    "id": "64f0c1a2b3d4e5f601234567"
  }
}
```

### 4.14 `GET /api/account-overview`

ანგარიშის მიმოხილვა: ბოლო შეკვეთები, დაბრუნება, რჩეულები, წაუკითხავი.

- **წვდომა:** კლიენტის სესია

**პასუხი** 200

```json
{
  "recentOrders": [{
      "discounts": {"bundle": 1, "promo": 1, "exchange": 1},
      "customerInfo": {
        "address": "{…}", "recipient": "{…}", "firstName": "...", "lastName": "...", "phone": "...",
        "email": "user@example.com", "instructions": "..."
      },
      "delivery": {
        "method": "...", "label": "...", "labelEn": "...", "cost": 1, "estimate": "...",
        "estimateEn": "...", "type": "...", "baseCost": 1, "discount": 1, "minTime": 1, "maxTime": 1,
        "timeUnit": "...", "instructions": "...", "instructionsEn": "..."
      },
      "_id": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "user": "64f0c1a2b3d4e5f601234567",
      "isGuest": true, "items": ["{…}"], "totalPrice": 1, "itemsTotal": 1, "status": "...",
      "statusHistory": ["{…}"], "termsAcceptedAt": "2027-01-01T10:00:00.000Z", "acknowledgements": [],
      "returnPolicy": {"enabled": true, "periodDays": 1, "statuses": ["…"], "exchanges": true},
      "language": "...", "createdAt": "2027-01-01T10:00:00.000Z",
      "updatedAt": "2027-01-01T10:00:00.000Z",
      "payment": {"method": "...", "label": "...", "labelEn": "...", "status": "...", "started": true},
      "fulfillment": {
        "status": "...", "at": "2027-01-01T10:00:00.000Z", "courier": "...", "trackingNumber": "...",
        "trackingUrl": "...", "customerNote": "..."
      },
      "notes": []
    }],
  "orderCount": 1, "activeOrders": 1, "activeReturns": [], "unreadNotifications": 1,
  "wishlistCount": 1
}
```

## 5. თანამშრომლის ავტორიზაცია

### 5.1 `POST /api/admin-auth-login`

პაროლის შემოწმება. აბრუნებს სესიას (სანდო მოწყობილობა) ან 2FA-ს ეტაპს.

- **წვდომა:** თანამშრომლის შესვლის ეტაპი (სესიის გარეშე)
- **ლიმიტი:** 10 მოთხოვნა 15 წუთში
- **შეცდომები:** 403 `ROLE_INACTIVE`, 503 `MFA_UNAVAILABLE`

**მოთხოვნა** (სავალდებულო: `email`, `password`)

```json
{"email": "staff@example.com", "password": "<password>"}
```

**პასუხი** 200

```json
{
  "mfa": {
    "step": "...", "challenge": "<challenge>", "expiresInSeconds": 1, "trustedDeviceDays": 1,
    "emailAvailable": true
  },
  "token": "<token>",
  "staff": {
    "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
    "email": "user@example.com",
    "role": {
      "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...",
      "isActive": true, "isDeleted": true, "isSystem": true, "isProtected": true
    },
    "isActive": true, "mustChangePassword": true, "mfaEnabled": true, "createdBy": null,
    "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
    "mfaLastVerifiedAt": "2027-01-01T10:00:00.000Z", "lastLoginAt": "2027-01-01T10:00:00.000Z",
    "permissions": ["..."]
  }
}
```

### 5.2 `POST /api/admin-auth-mfa-verify`

Authenticator-ის კოდი და სესიის გახსნა.

- **წვდომა:** თანამშრომლის შესვლის ეტაპი (სესიის გარეშე)
- **ლიმიტი:** 30 მოთხოვნა 15 წუთში
- **შეცდომები:** 400 `MFA_CHALLENGE_EXPIRED`, 400 `MFA_CODE_INVALID`, 429 `MFA_LOCKED`

**მოთხოვნა** (სავალდებულო: `challenge`, `code`)

```json
{"challenge": "<challenge>", "code": "<6 digits>", "rememberDevice": false}
```

**პასუხი** 200

```json
{
  "token": "<token>",
  "staff": {
    "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
    "email": "user@example.com",
    "role": {
      "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...",
      "isActive": true, "isDeleted": true, "isSystem": true, "isProtected": true
    },
    "isActive": true, "mustChangePassword": true, "mfaEnabled": true,
    "createdBy": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
    "updatedAt": "2027-01-01T10:00:00.000Z", "mfaLastVerifiedAt": "2027-01-01T10:00:00.000Z",
    "lastLoginAt": "2027-01-01T10:00:00.000Z", "permissions": ["..."],
    "mfaEnrolledAt": "2027-01-01T10:00:00.000Z"
  },
  "trustedDeviceId": "64f0c1a2b3d4e5f601234567"
}
```

### 5.3 `POST /api/admin-auth-mfa-recovery`

შესვლა აღდგენის კოდით.

- **წვდომა:** თანამშრომლის შესვლის ეტაპი (სესიის გარეშე)
- **ლიმიტი:** 30 მოთხოვნა 15 წუთში
- **შემოწმება:** სარეზერვო კოდით შესვლისას მოწყობილობა სანდოდ არ ინახება
- **შეცდომები:** 400 `MFA_CODE_INVALID`

**მოთხოვნა** (სავალდებულო: `challenge`, `recoveryCode`)

```json
{"challenge": "<challenge>", "recoveryCode": "<recovery code>"}
```

**პასუხი** 200

```json
{
  "token": "<token>",
  "staff": {
    "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
    "email": "user@example.com",
    "role": {
      "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...",
      "isActive": true, "isDeleted": true, "isSystem": true, "isProtected": true
    },
    "isActive": true, "mustChangePassword": true, "mfaEnabled": true, "createdBy": null,
    "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
    "mfaLastVerifiedAt": "2027-01-01T10:00:00.000Z", "lastLoginAt": "2027-01-01T10:00:00.000Z",
    "permissions": ["..."]
  },
  "recoveryCodesLeft": 1
}
```

### 5.4 `POST /api/admin-auth-mfa-identity-send`

2FA-ს პირველი ჩართვისას ელ. ფოსტაზე კოდის გაგზავნა.

- **წვდომა:** თანამშრომლის შესვლის ეტაპი (სესიის გარეშე)
- **ლიმიტი:** 10 მოთხოვნა 60 წუთში
- **შეცდომები:** 429 `RESEND_COOLDOWN`, 503 `EMAIL_UNAVAILABLE`, 502 `EMAIL_FAILED`

**მოთხოვნა** (სავალდებულო: `challenge`)

```json
{"challenge": "<challenge>"}
```

**პასუხი** 200

```json
{"resendAvailableInSeconds": 1, "expiresInMinutes": 1}
```

### 5.5 `POST /api/admin-auth-mfa-setup`

QR კოდისა და გასაღების მიღება.

- **წვდომა:** თანამშრომლის შესვლის ეტაპი (სესიის გარეშე)
- **ლიმიტი:** 30 მოთხოვნა 15 წუთში
- **შეცდომები:** 400 `MFA_CODE_INVALID`

**მოთხოვნა** (სავალდებულო: `challenge`, `identityCode`)

```json
{"challenge": "<challenge>", "identityCode": "<6 digits>"}
```

**პასუხი** 200

```json
{"secret": "<secret>", "qr": "<qr>", "account": "...", "issuer": "..."}
```

### 5.6 `POST /api/admin-auth-mfa-enable`

2FA-ს ჩართვა და აღდგენის კოდების გაცემა.

- **წვდომა:** თანამშრომლის შესვლის ეტაპი (სესიის გარეშე)
- **ლიმიტი:** 30 მოთხოვნა 15 წუთში
- **შეცდომები:** 409 `MFA_IDENTITY_REQUIRED`, 400 `MFA_CODE_INVALID`, 400 `MFA_CHALLENGE_EXPIRED`

**მოთხოვნა** (სავალდებულო: `challenge`, `code`)

```json
{"challenge": "<challenge>", "code": "<6 digits>"}
```

**პასუხი** 200

```json
{
  "token": "<token>",
  "staff": {
    "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
    "email": "user@example.com",
    "role": {
      "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...",
      "isActive": true, "isDeleted": true, "isSystem": true, "isProtected": true
    },
    "isActive": true, "mustChangePassword": true, "mfaEnabled": true,
    "createdBy": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
    "updatedAt": "2027-01-01T10:00:00.000Z", "mfaEnrolledAt": "2027-01-01T10:00:00.000Z",
    "mfaLastVerifiedAt": "2027-01-01T10:00:00.000Z", "lastLoginAt": "2027-01-01T10:00:00.000Z",
    "permissions": ["..."], "migratedAt": "2027-01-01T10:00:00.000Z"
  },
  "recoveryCodes": ["<recoveryCodes>"]
}
```

### 5.7 `POST /api/admin-auth-mfa-replace`

Authenticator-ის შეცვლის დაწყება.

- **წვდომა:** თანამშრომლის სესია, უფლების გარეშე
- **დადასტურება:** პაროლი და Authenticator-ის კოდი
- **ლიმიტი:** 10 მოთხოვნა 15 წუთში
- **შემოწმება:** კოდის ნაცვლად სარეზერვო კოდიც მიიღება
- **შეცდომები:** 400 `MFA_CODE_INVALID`

**მოთხოვნა** (სავალდებულო: `password`, `code`)

```json
{"password": "<password>", "code": "<6 digits>"}
```

**პასუხი** 200

```json
{"challenge": "<challenge>", "expiresInSeconds": 1}
```

### 5.8 `POST /api/admin-auth-mfa-recovery-codes`

ახალი აღდგენის კოდები; ძველები უქმდება.

- **წვდომა:** თანამშრომლის სესია, უფლების გარეშე
- **დადასტურება:** პაროლი და Authenticator-ის კოდი
- **ლიმიტი:** 10 მოთხოვნა 15 წუთში
- **შეცდომები:** 400 `MFA_CODE_INVALID`, 400 `PASSWORD_INVALID`

**მოთხოვნა** (სავალდებულო: `password`, `code`)

```json
{"password": "<password>", "code": "<6 digits>"}
```

**პასუხი** 200

```json
{"recoveryCodes": ["<recoveryCodes>"]}
```

### 5.9 `GET /api/admin-auth-device-list`

საკუთარი სანდო მოწყობილობები.

- **წვდომა:** თანამშრომლის სესია, უფლების გარეშე

**პასუხი** 200

```json
{
  "devices": [{
      "_id": "64f0c1a2b3d4e5f601234567", "browser": "...", "os": "...",
      "lastUsedAt": "2027-01-01T10:00:00.000Z", "expiresAt": "2027-01-01T10:00:00.000Z",
      "revokedAt": null, "createdAt": "2027-01-01T10:00:00.000Z", "deviceName": "...",
      "current": true, "status": "..."
    }],
  "recoveryCodesLeft": 1, "trustedDeviceDays": 1
}
```

### 5.10 `DELETE /api/admin-auth-device-revoke/:id`

ერთი სანდო მოწყობილობის გაუქმება.

- **წვდომა:** თანამშრომლის სესია, უფლების გარეშე
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**პასუხი** 200

```json
{"revoked": 1}
```

### 5.11 `DELETE /api/admin-auth-device-revoke-all`

ყველა სანდო მოწყობილობის გაუქმება.

- **წვდომა:** თანამშრომლის სესია, უფლების გარეშე
- **დადასტურება:** დადასტურების ფანჯარა

**პასუხი** 200

```json
{"revoked": 1}
```

### 5.12 `POST /api/admin-auth-logout`

სესიის დასრულება.

- **წვდომა:** თანამშრომლის სესია, უფლების გარეშე

**მოთხოვნა**

```json
{"forgetDevice": false}
```

**პასუხი** 200

```json
{"message": "..."}
```

### 5.13 `GET /api/admin-auth-profile`

თანამშრომლის პროფილი, როლი და უფლებები.

- **წვდომა:** თანამშრომლის სესია, უფლების გარეშე

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
  "email": "user@example.com",
  "role": {
    "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...", "isActive": true,
    "isDeleted": true, "isSystem": true, "isProtected": true
  },
  "isActive": true, "mustChangePassword": true, "mfaEnabled": true,
  "createdBy": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "permissions": ["..."],
  "mfaEnrolledAt": "2027-01-01T10:00:00.000Z", "mfaLastVerifiedAt": "2027-01-01T10:00:00.000Z",
  "lastLoginAt": "2027-01-01T10:00:00.000Z"
}
```

### 5.14 `POST /api/admin-auth-password-change`

საკუთარი პაროლის შეცვლა.

- **წვდომა:** თანამშრომლის სესია, უფლების გარეშე
- **დადასტურება:** პაროლი
- **ლიმიტი:** 10 მოთხოვნა 15 წუთში

**მოთხოვნა** (სავალდებულო: `currentPassword`, `newPassword`)

```json
{"currentPassword": "<password>", "newPassword": "<new password>"}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
  "email": "user@example.com",
  "role": {
    "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...", "isActive": true,
    "isDeleted": true, "isSystem": true, "isProtected": true
  },
  "isActive": true, "mustChangePassword": true, "mfaEnabled": true,
  "createdBy": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "mfaEnrolledAt": "2027-01-01T10:00:00.000Z",
  "mfaLastVerifiedAt": "2027-01-01T10:00:00.000Z", "lastLoginAt": "2027-01-01T10:00:00.000Z",
  "permissions": ["..."]
}
```

### 5.15 `GET /api/admin-dashboard`

მთავარი გვერდის მაჩვენებლები უფლებების მიხედვით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `dashboard.view`

**პასუხი** 200

```json
{
  "orders": {
    "total": 1, "pending": 1, "revenue": 1, "today": 1,
    "byStatus": {"pending": 1, "cancelled": 1, "processing": 1}
  },
  "products": {"active": 1, "outOfStock": 1}, "pendingReviews": 1,
  "recentOrders": [{
      "_id": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "totalPrice": 1,
      "customerInfo": {"firstName": "...", "lastName": "..."}, "status": "...",
      "createdAt": "2027-01-01T10:00:00.000Z"
    }],
  "inventory": {"total": 1, "tracked": 1, "untracked": 1, "inStock": 1, "lowStock": 1, "outOfStock": 1, "available": 1}
}
```

## 6. ტელეფონის დადასტურება

### 6.1 `POST /api/phone-verification-send`

ნომერზე კოდის გაგზავნა.

- **წვდომა:** კლიენტის სესია
- **ლიმიტი:** 15 მოთხოვნა 60 წუთში
- **შეცდომები:** 400 `PHONE_UNCHANGED`, 400 `PHONE_INVALID`, 429 `RESEND_COOLDOWN`, 429 `SEND_LIMIT`, 503 `SMS_UNAVAILABLE`

**მოთხოვნა** (სავალდებულო: `phone`)

```json
{"phone": "+995500000000"}
```

**პასუხი** 200

```json
{
  "message": "...", "requestId": "...", "phone": "...", "codeValiditySeconds": 1,
  "expiresInSeconds": 1, "resendAvailableInSeconds": 1
}
```

### 6.2 `POST /api/phone-verification-verify`

ნომრის დადასტურება კოდით.

- **წვდომა:** კლიენტის სესია
- **ლიმიტი:** 20 მოთხოვნა 15 წუთში
- **შეცდომები:** 400 `CODE_NOT_FOUND`, 400 `CODE_INVALID`, 400 `CODE_FORMAT`, 429 `TOO_MANY_ATTEMPTS`, 400 `CODE_EXPIRED`

**მოთხოვნა** (სავალდებულო: `phone`, `requestId`, `code`)

```json
{"phone": "+995500000000", "requestId": "<request id>", "code": "<6 digits>"}
```

**პასუხი** 200

```json
{
  "message": "...",
  "user": {
    "notificationPreferences": {"orderUpdates": true, "promotions": true, "sms": true},
    "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
    "email": "user@example.com", "phone": "...", "phoneVerified": true, "avatar": "...",
    "isActive": true, "address": {"city": "...", "street": "...", "postalCode": "..."},
    "addresses": [], "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
    "phoneVerifiedAt": "2027-01-01T10:00:00.000Z", "id": "64f0c1a2b3d4e5f601234567"
  }
}
```

### 6.3 `POST /api/phone-verification-cancel`

დაწყებული დადასტურების გაუქმება.

- **წვდომა:** კლიენტის სესია

**მოთხოვნა** (სავალდებულო: `requestId`)

```json
{"requestId": "<request id>"}
```

**პასუხი** 200

```json
{"cancelled": true}
```

## 7. კატალოგი

### 7.1 `GET /api/category-list`

აქტიური კატეგორიების ხე.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **პარამეტრები:** `withStats`

**პასუხი** 200

```json
[{
    "_id": "64f0c1a2b3d4e5f601234567", "parentId": "64f0c1a2b3d4e5f601234567", "name": "...",
    "nameEn": "...", "slug": "...", "description": "...", "descriptionEn": "...", "icon": "...",
    "image": "...", "order": 1, "isActive": true, "isFeatured": true, "homeOrder": 1,
    "inCatalog": true, "productCount": 1, "previewImage": "..."
  }]
```

### 7.2 `GET /api/category-admin-list`

ყველა კატეგორია, გამორთულის ჩათვლით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `categories.view`, `products.view`

**პასუხი** 200

```json
[{
    "_id": "64f0c1a2b3d4e5f601234567", "nameEn": "...", "slug": "...",
    "parentId": "64f0c1a2b3d4e5f601234567", "description": "...", "descriptionEn": "...",
    "image": "...", "icon": "...", "showInCatalog": true, "order": 1, "isFeatured": true,
    "homeOrder": 1, "isActive": true, "searchAliases": [], "name": "...",
    "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1,
    "inCatalog": true, "isPublic": true, "translationStatus": "...", "filterConfiguration": [],
    "cardSpecLimit": null
  }]
```

### 7.3 `GET /api/category-details/:id`

ერთი კატეგორია.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "parentId": "64f0c1a2b3d4e5f601234567", "name": "...",
  "nameEn": "...", "slug": "...", "description": "...", "descriptionEn": "...", "icon": "...",
  "image": "...", "order": 1, "isActive": true, "isFeatured": true, "homeOrder": null,
  "inCatalog": true,
  "breadcrumbs": [{
      "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "icon": "...",
      "image": "..."
    }],
  "children": [{
      "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "icon": "...",
      "image": "..."
    }]
}
```

### 7.4 `POST /api/category-create`

კატეგორიის დამატება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `categories.create`
- **შემოწმება:** ნავიგაციის ველებს (showInCatalog, isFeatured, order, homeOrder) categories.navigation.manage სჭირდება, მახასიათებლებს - შესაბამისი categories.attributes / filters / cards უფლება

**მოთხოვნა** (სავალდებულო: `name`)

```json
{
  "name": "ყურსასმენები", "nameEn": "Headphones", "description": "", "descriptionEn": "",
  "parentId": "64f0c1a2b3d4e5f601234567", "icon": "headphones",
  "image": "/api/image/64f0c1a2b3d4e5f601234567", "isActive": true, "showInCatalog": true,
  "isFeatured": false, "order": 1, "homeOrder": null, "cardSpecLimit": 3,
  "searchAliases": [{"text": "ყურსასმენი", "textEn": "earphones"}],
  "filterConfiguration": [{
      "key": "connection", "label": "კავშირი", "labelEn": "Connection", "type": "single", "unit": "",
      "unitEn": "", "values": [{"value": "Bluetooth", "valueEn": "Bluetooth"}], "min": null,
      "max": null, "required": false, "isActive": true, "filterable": true, "searchable": true,
      "filterOrder": 1, "showInDetails": true, "order": 1, "showOnCard": true, "cardOrder": 1
    }]
}
```

**პასუხი** 201

```json
{
  "nameEn": "...", "slug": "...", "parentId": "64f0c1a2b3d4e5f601234567", "description": "...",
  "descriptionEn": "...", "image": "...", "icon": "...", "showInCatalog": true, "order": 1,
  "isFeatured": true, "homeOrder": null, "isActive": true, "_id": "64f0c1a2b3d4e5f601234567",
  "searchAliases": [], "name": "...", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1,
  "filterConfiguration": [{
      "key": "...", "label": "...", "labelEn": "...", "type": "...", "unit": "...", "unitEn": "...",
      "isActive": true, "required": true, "filterable": true, "searchable": true,
      "showInDetails": true, "showOnCard": true, "order": 1, "filterOrder": 1, "cardOrder": 1,
      "cardSuffix": "...", "cardSuffixEn": "..."
    }],
  "cardSpecLimit": null
}
```

### 7.5 `PUT /api/category-reorder`

რიგითობის შეცვლა კატალოგში ან მთავარ გვერდზე.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `categories.navigation.manage`
- **შემოწმება:** scope: catalog ან home. expected - რიგი, რომელიც პანელმა ნახა; განსხვავებისას 409
- **შეცდომები:** 409 `CATEGORY_ORDER_CHANGED`

**მოთხოვნა** (სავალდებულო: `ids`)

```json
{"ids": ["64f0c1a2b3d4e5f601234567"], "scope": "catalog", "expected": ["64f0c1a2b3d4e5f601234567"]}
```

**პასუხი** 200

```json
{"message": "..."}
```

### 7.6 `GET /api/category-attribute-details`

კატეგორიის საკუთარი და მემკვიდრეობითი მახასიათებლები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `categories.attributes.view`, `products.attributes.manage`
- **პარამეტრები:** `category`, `parent`

**პასუხი** 200

```json
{
  "inherited": [{
      "key": "...", "label": "...", "labelEn": "...", "type": "...", "unit": "...", "unitEn": "...",
      "values": ["{…}"], "min": null, "max": null, "isActive": true, "required": true,
      "filterable": true, "searchable": true, "showInDetails": true, "showOnCard": true, "order": 1,
      "filterOrder": 1, "cardOrder": 1, "cardSuffix": "...", "cardSuffixEn": "...",
      "overrides": {"showOnCard": true, "order": 1, "isActive": true},
      "sourceId": "64f0c1a2b3d4e5f601234567", "sourceName": "...", "inherited": true
    }],
  "attributes": [{
      "key": "...", "label": "...", "labelEn": "...", "type": "...", "unit": "...", "unitEn": "...",
      "values": ["{…}"], "min": 1, "max": 1, "isActive": true, "required": true, "filterable": true,
      "searchable": true, "showInDetails": true, "showOnCard": true, "order": 1, "filterOrder": 1,
      "cardOrder": 1, "cardSuffix": "...", "cardSuffixEn": "...",
      "overrides": {"showOnCard": true, "order": 1}, "sourceId": "64f0c1a2b3d4e5f601234567",
      "sourceName": "...", "inherited": true
    }],
  "cardSpecLimit": null, "inheritedCardLimit": 1,
  "usage": {"ფერი": {"products": 1, "values": ["{…}"]}, "ram": {"products": 1, "values": ["{…}"]}}
}
```

### 7.7 `PUT /api/category-update/:id`

კატეგორიის შეცვლა. ზუსტ უფლებას შეცვლილი ველი განსაზღვრავს.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `categories.update`, `categories.activate`, `categories.deactivate`, `categories.navigation.manage`, `categories.attributes.manage`, `categories.attributes.activate`, `categories.filters.manage`, `categories.cards.manage`
- **მისამართში:** `id`
- **შემოწმება:** თუ ცვლილება პროდუქტების მნიშვნელობებს ეხება, სერვერი 409-ს აბრუნებს, სანამ confirmAttributeImpact: true არ გაიგზავნება
- **შეცდომები:** 400 `ATTRIBUTE_INVALID`, 400 `ATTRIBUTE_DUPLICATE`, 409 `ATTRIBUTE_DUPLICATE`, 409 `ATTRIBUTE_CONFLICT`, 409 `ATTRIBUTE_IMPACT`

**მოთხოვნა**

```json
{
  "name": "ყურსასმენები", "nameEn": "Headphones", "description": "", "descriptionEn": "",
  "parentId": "64f0c1a2b3d4e5f601234567", "icon": "headphones",
  "image": "/api/image/64f0c1a2b3d4e5f601234567", "isActive": true, "showInCatalog": true,
  "isFeatured": false, "order": 1, "homeOrder": null, "cardSpecLimit": 3,
  "searchAliases": [{"text": "ყურსასმენი", "textEn": "earphones"}],
  "filterConfiguration": [{
      "key": "connection", "label": "კავშირი", "labelEn": "Connection", "type": "single", "unit": "",
      "unitEn": "", "values": [{"value": "Bluetooth", "valueEn": "Bluetooth"}], "min": null,
      "max": null, "required": false, "isActive": true, "filterable": true, "searchable": true,
      "filterOrder": 1, "showInDetails": true, "order": 1, "showOnCard": true, "cardOrder": 1
    }],
  "confirmAttributeImpact": false
}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "nameEn": "...", "slug": "...",
  "parentId": "64f0c1a2b3d4e5f601234567", "description": "...", "descriptionEn": "...",
  "image": "...", "icon": "...", "showInCatalog": true, "order": 1, "isFeatured": true,
  "homeOrder": 1, "isActive": true, "searchAliases": [{"text": "...", "textEn": "..."}],
  "name": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "__v": 1,
  "filterConfiguration": [{
      "key": "...", "label": "...", "labelEn": "...", "type": "...", "unit": "...", "unitEn": "...",
      "isActive": true, "required": true, "filterable": true, "searchable": true,
      "showInDetails": true, "showOnCard": true, "order": 1, "filterOrder": 1, "cardOrder": 1,
      "cardSuffix": "...", "cardSuffixEn": "...", "min": 1, "max": 1, "values": ["{…}"],
      "override": true
    }],
  "cardSpecLimit": 1
}
```

### 7.8 `DELETE /api/category-delete/:id`

კატეგორიის წაშლა, თუ არ გამოიყენება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `categories.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**პასუხი** 200

```json
{"message": "..."}
```

### 7.9 `GET /api/product-list`

პროდუქტების სია ძებნით, ფილტრებითა და დალაგებით.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **პარამეტრები:** `category`, `brand`, `search`, `minPrice`, `maxPrice`, `inStock`, `discounted`, `minDiscount`, `newOnly`, `featured`, `minRating`, `condition`, `campaign`, `attr.<key>`, `attr.<key>.min`, `attr.<key>.max`, `sort`, `page`, `limit`, `lang`

**პასუხი** 200

```json
{
  "products": [{
      "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...",
      "brand": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "logo": "..."},
      "shortDescription": "...", "shortDescriptionEn": "...", "price": 1, "oldPrice": 1,
      "onSale": true, "image": "...", "images": [],
      "category": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "..."},
      "stockQuantity": 1, "inStock": true, "isActive": true, "isFeatured": true, "condition": "...",
      "warranty": "...", "warrantyEn": "...", "rating": 1, "reviewCount": 1, "salesCount": 1,
      "features": ["{…}"], "specifications": ["{…}"], "variants": ["{…}"],
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
      "discountPercent": 1, "isNew": true, "stockStatus": "...", "cardSpecs": ["{…}"],
      "attributeDetails": ["{…}"], "sku": "..."
    }],
  "page": 1, "pages": 1, "total": 1
}
```

### 7.10 `GET /api/product-admin-list`

პროდუქტების სია პანელისთვის.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `products.view`
- **პარამეტრები:** `category`, `brand`, `search`, `minPrice`, `maxPrice`, `inStock`, `discounted`, `minDiscount`, `newOnly`, `featured`, `minRating`, `condition`, `campaign`, `attr.<key>`, `attr.<key>.min`, `attr.<key>.max`, `sku`, `active`, `translation`, `sort`, `page`, `limit`

**პასუხი** 200

```json
{
  "products": [{
      "_id": "64f0c1a2b3d4e5f601234567", "nameEn": "...", "slug": "...",
      "brand": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "logo": "..."},
      "shortDescription": "...", "shortDescriptionEn": "...", "oldPrice": 1, "onSale": true,
      "image": "...", "images": [], "stockQuantity": 1, "reservedQuantity": 1,
      "lowStockThreshold": null, "stockUpdatedAt": "2027-01-01T10:00:00.000Z", "inStock": true,
      "isActive": true, "isFeatured": true, "condition": "...", "warranty": "...",
      "warrantyEn": "...", "rating": 1, "reviewCount": 1, "salesCount": 1, "features": [],
      "specifications": ["{…}"], "attributes": ["{…}"], "variants": ["{…}"], "name": "...",
      "price": 1,
      "category": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "..."},
      "sku": "...", "translationStatus": "...", "createdAt": "2027-01-01T10:00:00.000Z",
      "updatedAt": "2027-01-01T10:00:00.000Z", "discountPercent": 1, "isNew": true
    }],
  "page": 1, "pages": 1, "total": 1
}
```

### 7.11 `GET /api/product-admin-details/:id`

პროდუქტის სრული მონაცემი.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `products.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "brand": null,
  "shortDescription": "...", "shortDescriptionEn": "...", "description": "...",
  "descriptionEn": "...", "price": 1, "oldPrice": null, "onSale": true, "image": "...", "images": [],
  "category": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "..."},
  "stockQuantity": 1, "reservedQuantity": 1, "lowStockThreshold": null,
  "stockUpdatedAt": "2027-01-01T10:00:00.000Z", "inStock": true, "isActive": true, "isFeatured": true,
  "condition": "...", "warranty": "...", "warrantyEn": "...", "relatedProducts": [],
  "compatibleProducts": [], "rating": 1, "reviewCount": 1, "salesCount": 1, "features": [],
  "specifications": [], "attributes": [], "variants": [], "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1, "translationStatus": "...", "discountPercent": 1,
  "isNew": true,
  "breadcrumbs": [{"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "..."}],
  "rootCategory": "64f0c1a2b3d4e5f601234567", "skuInUse": true
}
```

### 7.12 `GET /api/product-facets`

მოცემული სიისთვის ხელმისაწვდომი ფილტრები.

- **წვდომა:** ღია ორივე აპლიკაციისთვის (წვდომის კოდი, თუ ჩართულია)
- **პარამეტრები:** `category`, `brand`, `search`, `minPrice`, `maxPrice`, `inStock`, `discounted`, `minDiscount`, `newOnly`, `featured`, `minRating`, `condition`, `campaign`, `attr.<key>`, `attr.<key>.min`, `attr.<key>.max`, `within`

**პასუხი** 200

```json
{
  "categories": [{"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "count": 1}],
  "brands": [{"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "count": 1}],
  "conditions": [{"value": "...", "count": 1}], "price": {"min": 1, "max": 1}, "inStock": 1,
  "discounted": 1, "rated": 1,
  "attributes": [{
      "key": "...", "label": "...", "labelEn": "...", "type": "...", "unit": "...", "unitEn": "...",
      "values": ["{…}"], "min": 9.9, "max": 9.9
    }],
  "incompatible": [{"key": "...", "value": "..."}]
}
```

### 7.13 `GET /api/product-suggestions`

ძებნის მინიშნებები.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **პარამეტრები:** `q*`

**პასუხი** 200

```json
{
  "products": [{
      "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...",
      "brand": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "logo": "..."},
      "price": 1, "oldPrice": 1, "onSale": true,
      "category": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "..."},
      "inStock": true, "image": "..."
    }],
  "categories": [{"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "..."}],
  "brands": [{"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "..."}],
  "total": 1
}
```

### 7.14 `GET /api/product-by-ids`

პროდუქტები ID-ებით (მაქს. 100).

- **წვდომა:** ღია ორივე აპლიკაციისთვის (წვდომის კოდი, თუ ჩართულია)
- **პარამეტრები:** `ids*`

**პასუხი** 200

```json
[{
    "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...",
    "brand": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "logo": "..."},
    "shortDescription": "...", "shortDescriptionEn": "...", "price": 1, "oldPrice": null,
    "onSale": true, "image": "...", "images": [],
    "category": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "..."},
    "stockQuantity": 1, "inStock": true, "isActive": true, "isFeatured": true, "condition": "...",
    "warranty": "...", "warrantyEn": "...", "rating": 1, "reviewCount": 1, "salesCount": 1,
    "features": [], "specifications": [], "variants": [], "createdAt": "2027-01-01T10:00:00.000Z",
    "updatedAt": "2027-01-01T10:00:00.000Z", "discountPercent": 1, "isNew": true,
    "stockStatus": "...", "cardSpecs": [], "attributeDetails": [], "unavailable": true,
    "rootCategory": "64f0c1a2b3d4e5f601234567"
  }]
```

### 7.15 `GET /api/product-related/:id`

მსგავსი პროდუქტები.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "related": [{
      "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "brand": null,
      "shortDescription": "...", "shortDescriptionEn": "...", "price": 1, "oldPrice": null,
      "onSale": true, "image": "...", "images": [],
      "category": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "..."},
      "stockQuantity": 1, "inStock": true, "isActive": true, "isFeatured": true, "condition": "...",
      "warranty": "...", "warrantyEn": "...", "rating": 1, "reviewCount": 1, "salesCount": 1,
      "features": [], "specifications": [], "variants": ["{…}"],
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
      "discountPercent": 1, "isNew": true, "stockStatus": "...", "cardSpecs": [],
      "attributeDetails": []
    }],
  "compatible": [],
  "bundles": [{
      "_id": "64f0c1a2b3d4e5f601234567", "title": "...", "titleEn": "...", "discountPercent": 1,
      "products": ["{…}"]
    }]
}
```

### 7.16 `GET /api/product-best-sellers`

ბესტსელერები.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **პარამეტრები:** `limit`

**პასუხი** 200

```json
[{
    "_id": "64f0c1a2b3d4e5f601234567", "nameEn": "...", "slug": "...",
    "brand": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "logo": "..."},
    "shortDescription": "...", "shortDescriptionEn": "...", "oldPrice": 1, "onSale": true,
    "image": "...", "images": [], "stockQuantity": 1, "inStock": true, "isActive": true,
    "isFeatured": true, "condition": "...", "warranty": "...", "warrantyEn": "...", "rating": 1,
    "reviewCount": 1, "salesCount": 1, "features": [{"text": "...", "textEn": "..."}],
    "specifications": [],
    "variants": [{
        "sku": "...", "options": ["…"], "price": 1, "oldPrice": null, "stockQuantity": 1,
        "inStock": true, "images": [], "isActive": true, "_id": "64f0c1a2b3d4e5f601234567",
        "stockStatus": "..."
      }],
    "name": "...", "price": 1,
    "category": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "..."},
    "sku": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
    "stockStatus": "...", "cardSpecs": [{"key": "...", "value": "...", "valueEn": "..."}],
    "attributeDetails": [{"key": "...", "label": "...", "labelEn": "...", "value": "...", "valueEn": "..."}],
    "discountPercent": 1, "isNew": true, "soldCount": 1
  }]
```

### 7.17 `GET /api/product-recommended`

რეკომენდებული პროდუქტები.

- **წვდომა:** ღია; კლიენტის სესია არასავალდებულო
- **პარამეტრები:** `viewed`, `cart`, `limit`

**პასუხი** 200

```json
{
  "strategy": "...",
  "products": [{
      "_id": "64f0c1a2b3d4e5f601234567", "nameEn": "...", "slug": "...",
      "brand": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "logo": "..."},
      "shortDescription": "...", "shortDescriptionEn": "...", "oldPrice": null, "onSale": true,
      "image": "...", "images": [], "stockQuantity": 1, "inStock": true, "isActive": true,
      "isFeatured": true, "condition": "...", "warranty": "...", "warrantyEn": "...", "rating": 1,
      "reviewCount": 1, "salesCount": 1, "features": [], "specifications": [], "variants": [],
      "name": "...", "price": 1,
      "category": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "..."},
      "sku": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
      "stockStatus": "...", "cardSpecs": ["{…}"], "attributeDetails": ["{…}"], "discountPercent": 1,
      "isNew": true
    }]
}
```

### 7.18 `GET /api/product-details/:id`

პროდუქტი ID-ით ან slug-ით.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "nameEn": "...", "shortDescription": "...", "shortDescriptionEn": "...", "description": "...",
  "descriptionEn": "...", "stockQuantity": 1, "isFeatured": true, "condition": "...",
  "warranty": "...", "warrantyEn": "...", "relatedProducts": [], "compatibleProducts": [],
  "salesCount": 1, "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "slug": "...", "price": 1,
  "oldPrice": null, "onSale": true,
  "category": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "..."},
  "isActive": true, "inStock": true, "images": [], "image": "...", "rating": 1, "reviewCount": 1,
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "specifications": [{"keyEn": "...", "valueEn": "...", "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "value": "..."}],
  "brand": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "logo": "..."},
  "features": [],
  "variants": [{
      "sku": "...", "options": ["{…}"], "price": 1, "oldPrice": null, "stockQuantity": 1,
      "inStock": true, "images": [], "isActive": true, "_id": "64f0c1a2b3d4e5f601234567",
      "stockStatus": "..."
    }],
  "stockStatus": "...", "cardSpecs": [{"key": "...", "value": "...", "valueEn": "..."}],
  "attributeDetails": [{"key": "...", "label": "...", "labelEn": "...", "value": "...", "valueEn": "..."}],
  "discountPercent": 1, "isNew": true,
  "breadcrumbs": [{"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "..."}],
  "rootCategory": "64f0c1a2b3d4e5f601234567", "sku": "...", "__v": 1
}
```

### 7.19 `POST /api/product-create`

პროდუქტის დამატება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `products.create`
- **შემოწმება:** ფასი სავალდებულოა, თუ ვარიანტები არ იგზავნება. SKU ცარიელზე ავტომატურად იქმნება. უფლება მოწმდება ველების მიხედვით
- **შეცდომები:** 400 `ATTRIBUTES_INVALID`, 400 `SKU_INVALID`, 409 `SKU_DUPLICATE`

**მოთხოვნა** (სავალდებულო: `name`, `category`, `price`)

```json
{
  "name": "უსადენო ყურსასმენი", "nameEn": "Wireless headphones",
  "category": "64f0c1a2b3d4e5f601234567", "brand": "64f0c1a2b3d4e5f601234567", "sku": "ARG-000001",
  "shortDescription": "", "shortDescriptionEn": "", "description": "<p>...</p>",
  "descriptionEn": "<p>...</p>", "features": [{"text": "...", "textEn": "..."}],
  "specifications": [{"key": "წონა", "keyEn": "Weight", "value": "250 გ", "valueEn": "250 g"}],
  "attributes": [{"key": "connection", "value": "Bluetooth", "valueEn": "Bluetooth"}], "price": 199.9,
  "oldPrice": 249.9, "onSale": true, "stockQuantity": 10, "inStock": true,
  "image": "/api/image/64f0c1a2b3d4e5f601234567", "images": ["/api/image/64f0c1a2b3d4e5f601234567"],
  "variants": [{
      "options": [{"key": "ფერი", "keyEn": "Color", "value": "შავი", "valueEn": "Black"}],
      "sku": "ARG-000001-01", "price": 199.9, "oldPrice": null, "stockQuantity": 5, "images": [],
      "isActive": true
    }],
  "condition": "new", "warranty": "", "warrantyEn": "",
  "relatedProducts": ["64f0c1a2b3d4e5f601234567"], "compatibleProducts": [], "isActive": true,
  "isFeatured": false
}
```

**პასუხი** 201

```json
{
  "nameEn": "...", "slug": "...", "brand": "64f0c1a2b3d4e5f601234567", "shortDescription": "...",
  "shortDescriptionEn": "...", "description": "...", "descriptionEn": "...", "oldPrice": 1,
  "onSale": true, "image": "...", "images": ["..."], "stockQuantity": 1, "reservedQuantity": 1,
  "lowStockThreshold": null, "stockUpdatedAt": "2027-01-01T10:00:00.000Z", "inStock": true,
  "isActive": true, "isFeatured": true, "condition": "...", "warranty": "...", "warrantyEn": "...",
  "relatedProducts": [], "compatibleProducts": [], "rating": 1, "reviewCount": 1, "salesCount": 1,
  "searchText": "...", "_id": "64f0c1a2b3d4e5f601234567",
  "features": [{"text": "...", "textEn": "..."}],
  "specifications": [{"key": "...", "value": "...", "keyEn": "...", "valueEn": "...", "_id": "64f0c1a2b3d4e5f601234567"}],
  "attributes": [{"key": "...", "value": "...", "valueEn": "..."}],
  "variants": [{
      "sku": "...", "options": ["{…}"], "price": 1, "oldPrice": 1, "stockQuantity": 1,
      "inStock": true, "reservedQuantity": 1, "lowStockThreshold": null,
      "stockUpdatedAt": "2027-01-01T10:00:00.000Z", "images": [], "isActive": true,
      "_id": "64f0c1a2b3d4e5f601234567"
    }],
  "facets": [{"k": "...", "v": "...", "vEn": "...", "n": 9.9, "x": 9.9}], "name": "...", "price": 1,
  "category": "64f0c1a2b3d4e5f601234567", "sku": "...",
  "search": {"names": ["..."], "title": "...", "group": "...", "detail": "...", "body": "..."},
  "translationStatus": "...", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 7.20 `PUT /api/product-update/:id`

პროდუქტის შეცვლა. ზუსტ უფლებას შეცვლილი ველი განსაზღვრავს.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `products.update`, `products.attributes.manage`, `products.price.update`, `products.stock.update`, `products.images.manage`, `products.variants.manage`, `products.sku.manage`, `products.activate`, `products.deactivate`
- **მისამართში:** `id`
- **შემოწმება:** გაგზავნილი ველები იცვლება. რაოდენობასთან ერთად stockQuantityBefore იგზავნება: თუ მარაგი ამასობაში შეიცვალა, პასუხია 409
- **შეცდომები:** 409 `STOCK_RESERVED`, 400 `SKU_REQUIRED`

**მოთხოვნა**

```json
{
  "name": "უსადენო ყურსასმენი", "nameEn": "Wireless headphones",
  "category": "64f0c1a2b3d4e5f601234567", "brand": "64f0c1a2b3d4e5f601234567", "sku": "ARG-000001",
  "shortDescription": "", "shortDescriptionEn": "", "description": "<p>...</p>",
  "descriptionEn": "<p>...</p>", "features": [{"text": "...", "textEn": "..."}],
  "specifications": [{"key": "წონა", "keyEn": "Weight", "value": "250 გ", "valueEn": "250 g"}],
  "attributes": [{"key": "connection", "value": "Bluetooth", "valueEn": "Bluetooth"}], "price": 199.9,
  "oldPrice": 249.9, "onSale": true, "stockQuantity": 10, "inStock": true,
  "image": "/api/image/64f0c1a2b3d4e5f601234567", "images": ["/api/image/64f0c1a2b3d4e5f601234567"],
  "variants": [{
      "options": [{"key": "ფერი", "keyEn": "Color", "value": "შავი", "valueEn": "Black"}],
      "sku": "ARG-000001-01", "price": 199.9, "oldPrice": null, "stockQuantity": 5, "images": [],
      "isActive": true
    }],
  "condition": "new", "warranty": "", "warrantyEn": "",
  "relatedProducts": ["64f0c1a2b3d4e5f601234567"], "compatibleProducts": [], "isActive": true,
  "isFeatured": false, "stockQuantityBefore": 10
}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...",
  "brand": "64f0c1a2b3d4e5f601234567", "shortDescription": "...", "shortDescriptionEn": "...",
  "description": "...", "descriptionEn": "...", "price": 1, "oldPrice": null, "onSale": true,
  "image": "...", "images": ["..."], "category": "64f0c1a2b3d4e5f601234567", "stockQuantity": 1,
  "reservedQuantity": 1, "lowStockThreshold": null, "stockUpdatedAt": "2027-01-01T10:00:00.000Z",
  "inStock": true, "isActive": true, "isFeatured": true, "condition": "...", "warranty": "...",
  "warrantyEn": "...", "relatedProducts": [], "compatibleProducts": [], "rating": 1, "reviewCount": 1,
  "salesCount": 1, "features": [],
  "specifications": [{"key": "...", "value": "...", "keyEn": "...", "valueEn": "...", "_id": "64f0c1a2b3d4e5f601234567"}],
  "attributes": [{"key": "...", "value": "...", "valueEn": "..."}],
  "variants": [{
      "sku": "...", "options": ["{…}"], "price": 1, "oldPrice": null, "stockQuantity": 1,
      "inStock": true, "reservedQuantity": 1, "lowStockThreshold": null,
      "stockUpdatedAt": "2027-01-01T10:00:00.000Z", "images": [], "isActive": true,
      "_id": "64f0c1a2b3d4e5f601234567"
    }],
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1,
  "translationStatus": "...", "facets": [{"k": "...", "v": "...", "vEn": "..."}],
  "search": {"names": ["..."], "title": "...", "group": "...", "detail": "...", "body": "..."},
  "searchText": "...", "sku": "..."
}
```

### 7.21 `POST /api/product-sku-generate`

თავისუფალი SKU-ს გენერაცია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `products.sku.manage`

**მოთხოვნა**

```json
{"count": 1, "parent": "ARG-000001", "exclude": ["ARG-000001-01"]}
```

**პასუხი** 200

```json
{"skus": ["..."]}
```

### 7.22 `DELETE /api/product-delete/:id`

პროდუქტის წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `products.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 409 `STOCK_RESERVED`

**პასუხი** 200

```json
{"message": "..."}
```

## 8. იმპორტი და ექსპორტი

### 8.1 `GET /api/product-export`

პროდუქტების ფაილი (CSV ან XLSX).

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `products.export`
- **ლიმიტი:** 20 მოთხოვნა 5 წუთში
- **პარამეტრები:** `category`, `brand`, `search`, `minPrice`, `maxPrice`, `inStock`, `discounted`, `minDiscount`, `newOnly`, `featured`, `minRating`, `condition`, `campaign`, `attr.<key>`, `attr.<key>.min`, `attr.<key>.max`, `ids`, `stock`, `format`
- **შეცდომები:** 404 `EXPORT_EMPTY`

**პასუხი** 200: `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`

### 8.2 `GET /api/product-import-template`

იმპორტის შაბლონი.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `products.import`, `products.export`
- **პარამეტრები:** `format`

**პასუხი** 200: `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`

### 8.3 `POST /api/product-import-validate`

ფაილის შემოწმება და გეგმის შენახვა; პროდუქტები არ იცვლება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `products.import`
- **ლიმიტი:** 30 მოთხოვნა 5 წუთში
- **პარამეტრები:** `mode*`
- **შემოწმება:** mode: create, update ან upsert. სხეული - CSV ან XLSX ფაილის ბაიტები (6 მბ-მდე), სახელი X-File-Name ჰედერში (encodeURIComponent)
- **მოთხოვნა:** სხეული: ფაილის ბაიტები
- **შეცდომები:** 400 `FILE_TYPE`, 400 `COLUMNS_UNKNOWN`, 400 `COLUMNS_MISSING`, 400 `TEMPLATE_VERSION`, 400 `FILE_EMPTY`, 413 `FILE_TOO_LARGE`, 400 `MODE_REQUIRED`

**პასუხი** 200

```json
{
  "plan": "64f0c1a2b3d4e5f601234567", "ready": true, "mode": "...", "fileName": "...",
  "format": "...", "expiresAt": "2027-01-01T10:00:00.000Z",
  "summary": {
    "total": 1, "productsCreated": 1, "productsUpdated": 1, "variantsCreated": 1,
    "variantsUpdated": 1, "unchanged": 1, "invalid": 1, "stockAdjustments": 1, "priceChanges": 1
  },
  "rows": [{
      "row": 1, "kind": "...", "sku": "...", "name": "...", "operation": "...", "errors": ["{…}"],
      "warnings": ["{…}"], "changes": ["{…}"]
    }],
  "importedBefore": {"_id": "64f0c1a2b3d4e5f601234567", "staffName": "...", "createdAt": "2027-01-01T10:00:00.000Z"}
}
```

### 8.4 `POST /api/product-import-execute/:id`

შემოწმებული გეგმის შესრულება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `products.import`
- **დადასტურება:** დადასტურების ფანჯარა
- **ლიმიტი:** 30 მოთხოვნა 5 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 409 `PLAN_USED`, 409 `PLAN_INVALID`, 410 `PLAN_EXPIRED`, 409 `PLAN_STALE`

**პასუხი** 202

```json
{"batch": "64f0c1a2b3d4e5f601234567"}
```

### 8.5 `GET /api/product-import-list`

იმპორტის ისტორია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `products.import`, `products.import.history.view`
- **პარამეტრები:** `status`, `page`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "status": "...", "mode": "...", "fileName": "...",
      "format": "...", "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...",
      "summary": {
        "total": 1, "productsCreated": 1, "productsUpdated": 1, "variantsCreated": 1,
        "variantsUpdated": 1, "unchanged": 1, "invalid": 1, "stockAdjustments": 1, "priceChanges": 1
      },
      "result": {
        "created": 1, "updated": 1, "variantsCreated": 1, "variantsUpdated": 1, "unchanged": 1,
        "failed": 1, "stockAdjustments": 1
      },
      "progress": {"done": 1, "total": 1}, "heartbeatAt": "2027-01-01T10:00:00.000Z",
      "startedAt": "2027-01-01T10:00:00.000Z", "expiresAt": "2027-01-01T10:00:00.000Z",
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1,
      "finishedAt": "2027-01-01T10:00:00.000Z", "errorCount": 1, "errorSummary": "..."
    }],
  "total": 1, "page": 1, "pages": 1
}
```

### 8.6 `GET /api/product-import-details/:id`

ერთი იმპორტი და მისი მიმდინარეობა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `products.import`, `products.import.history.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "status": "...", "mode": "...", "fileName": "...",
  "format": "...", "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...",
  "summary": {
    "total": 1, "productsCreated": 1, "productsUpdated": 1, "variantsCreated": 1,
    "variantsUpdated": 1, "unchanged": 1, "invalid": 1, "stockAdjustments": 1, "priceChanges": 1
  },
  "result": {
    "created": 1, "updated": 1, "variantsCreated": 1, "variantsUpdated": 1, "unchanged": 1,
    "failed": 1, "stockAdjustments": 1
  },
  "progress": {"done": 1, "total": 1}, "heartbeatAt": "2027-01-01T10:00:00.000Z",
  "startedAt": "2027-01-01T10:00:00.000Z", "expiresAt": "2027-01-01T10:00:00.000Z",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1,
  "errorCount": 1, "errors": [], "finishedAt": "2027-01-01T10:00:00.000Z",
  "rollback": {
    "at": "2027-01-01T10:00:00.000Z", "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...",
    "products": 1, "_id": "64f0c1a2b3d4e5f601234567"
  }
}
```

### 8.7 `GET /api/product-import-report/:id`

შეცდომების ანგარიში.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `products.import`, `products.import.history.view`
- **მისამართში:** `id`

**პასუხი** 200: `text/csv`

### 8.8 `POST /api/product-import-rollback/:id`

იმპორტის გაუქმება, თუ პროდუქტები მას შემდეგ არ შეცვლილა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `products.import.rollback`
- **დადასტურება:** დადასტურების ფანჯარა
- **ლიმიტი:** 30 მოთხოვნა 5 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 409 `ALREADY_ROLLED_BACK`, 409 `ROLLBACK_CONFLICT`

**პასუხი** 200

```json
{"message": "...", "products": 1}
```

## 9. მარაგი

### 9.1 `GET /api/inventory-list`

მარაგის სია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `inventory.view`
- **პარამეტრები:** `category`, `brand`, `product`, `search`, `sku`, `status`, `sort`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [{
      "nameEn": "...", "slug": "...",
      "brand": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "..."}, "isActive": true,
      "name": "...", "category": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "..."},
      "_id": "...", "product": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567",
      "productSku": "...", "label": "...", "labelEn": "...", "sku": "...", "onHand": 1, "reserved": 1,
      "ownThreshold": null, "lowStockThreshold": 1, "inStock": true,
      "stockUpdatedAt": "2027-01-01T10:00:00.000Z", "tracked": true, "available": 1, "status": "..."
    }],
  "total": 1, "page": 1, "pages": 1,
  "summary": {"total": 1, "tracked": 1, "untracked": 1, "inStock": 1, "lowStock": 1, "outOfStock": 1, "available": 1},
  "lowStockThreshold": 1
}
```

### 9.2 `GET /api/inventory-export`

მარაგის CSV.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `inventory.export`
- **ლიმიტი:** 20 მოთხოვნა 5 წუთში
- **პარამეტრები:** `category`, `brand`, `product`, `search`, `sku`, `status`

**პასუხი** 200: `text/csv`

### 9.3 `GET /api/inventory-movement-list`

მარაგის ცვლილებების ისტორია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `inventory.history.view`
- **პარამეტრები:** `product`, `variant`, `staff`, `batch`, `type`, `search`, `sku`, `order`, `from`, `to`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "product": "64f0c1a2b3d4e5f601234567", "variant": null,
      "sku": "...", "name": "...", "type": "...", "change": 1, "previousQuantity": 1,
      "newQuantity": 1, "previousReserved": 1, "newReserved": 1, "reason": "...", "comment": "...",
      "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...", "source": "...",
      "createdAt": "2027-01-01T10:00:00.000Z", "__v": 1, "order": "64f0c1a2b3d4e5f601234567",
      "orderNumber": "..."
    }],
  "total": 1, "page": 1, "pages": 1, "staff": [{"_id": "64f0c1a2b3d4e5f601234567", "name": "..."}]
}
```

### 9.4 `POST /api/inventory-adjust/:id`

მარაგის კორექტირება მიზეზით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `inventory.adjust`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შემოწმება:** type: increase, decrease ან set. expected - ნანახი ნაშთი
- **შეცდომები:** 409 `STOCK_NEGATIVE`, 400 `STOCK_INVALID`, 400 `REASON_REQUIRED`, 409 `STOCK_TRACKED`, 409 `STOCK_CHANGED`, 400 `VARIANT_REQUIRED`, 409 `STOCK_NOT_TRACKED`

**მოთხოვნა** (სავალდებულო: `type`, `quantity`, `reason`)

```json
{
  "variantId": "64f0c1a2b3d4e5f601234567", "type": "increase", "quantity": 5,
  "reason": "ინვენტარიზაცია", "comment": "", "expected": 10,
  "idempotencyKey": "3f1c9a52-7b1e-4c0d-9d55-0a1b2c3d4e5f"
}
```

**პასუხი** 200

```json
{
  "item": {
    "product": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567", "sku": "...",
    "name": "...", "tracked": true, "onHand": 1, "reserved": 1, "available": 1, "ownThreshold": null,
    "lowStockThreshold": 1, "status": "...", "stockUpdatedAt": "2027-01-01T10:00:00.000Z"
  },
  "movement": {
    "product": "64f0c1a2b3d4e5f601234567", "variant": "64f0c1a2b3d4e5f601234567", "sku": "...",
    "name": "...", "type": "...", "change": 1, "previousQuantity": 1, "newQuantity": 1,
    "previousReserved": 1, "newReserved": 1, "reason": "...", "comment": "...",
    "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...", "source": "...",
    "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z", "__v": 1,
    "idempotencyKey": "..."
  },
  "repeated": true
}
```

### 9.5 `PUT /api/inventory-tracking-update/:id`

რაოდენობის აღრიცხვის ჩართვა ან გამორთვა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `inventory.tracking.manage`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 400 `STOCK_INVALID`, 409 `STOCK_RESERVED`

**მოთხოვნა** (სავალდებულო: `enabled`)

```json
{
  "variantId": "64f0c1a2b3d4e5f601234567", "enabled": true, "quantity": 10, "reason": "",
  "idempotencyKey": "3f1c9a52-7b1e-4c0d-9d55-0a1b2c3d4e5f"
}
```

**პასუხი** 200

```json
{
  "item": {
    "product": "64f0c1a2b3d4e5f601234567", "variantId": null, "sku": "...", "name": "...",
    "tracked": true, "onHand": 1, "reserved": 1, "available": 1, "ownThreshold": null,
    "lowStockThreshold": 1, "status": "...", "stockUpdatedAt": "2027-01-01T10:00:00.000Z"
  },
  "movement": {
    "product": "64f0c1a2b3d4e5f601234567", "variant": null, "sku": "...", "name": "...",
    "type": "...", "change": 1, "previousQuantity": 1, "newQuantity": 1, "previousReserved": 1,
    "newReserved": 1, "reason": "...", "comment": "...", "staff": "64f0c1a2b3d4e5f601234567",
    "staffName": "...", "source": "...", "_id": "64f0c1a2b3d4e5f601234567",
    "createdAt": "2027-01-01T10:00:00.000Z", "__v": 1
  },
  "repeated": true
}
```

### 9.6 `PUT /api/inventory-threshold-update/:id`

დაბალი მარაგის ზღვარი ერთ პოზიციაზე.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `inventory.threshold.manage`
- **მისამართში:** `id`
- **შეცდომები:** 400 `STOCK_INVALID`

**მოთხოვნა** (სავალდებულო: `lowStockThreshold`)

```json
{"variantId": "64f0c1a2b3d4e5f601234567", "lowStockThreshold": 3}
```

**პასუხი** 200

```json
{
  "item": {
    "product": "64f0c1a2b3d4e5f601234567", "variantId": null, "sku": "...", "name": "...",
    "tracked": true, "onHand": 1, "reserved": 1, "available": 1, "ownThreshold": 1,
    "lowStockThreshold": 1, "status": "...", "stockUpdatedAt": "2027-01-01T10:00:00.000Z"
  }
}
```

### 9.7 `PUT /api/inventory-settings-update`

დაბალი მარაგის საერთო ზღვარი.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `inventory.threshold.manage`

**მოთხოვნა** (სავალდებულო: `lowStockThreshold`)

```json
{"lowStockThreshold": 3}
```

**პასუხი** 200

```json
{"lowStockThreshold": 1}
```

## 10. კალათა და შეკვეთის გაფორმება

### 10.1 `POST /api/cart-quote`

ფასი, ფასდაკლება, მიწოდება და პრობლემები მიმდინარე მონაცემებით.

- **წვდომა:** ღია; კლიენტის სესია არასავალდებულო
- **ლიმიტი:** 60 მოთხოვნა 5 წუთში
- **შემოწმება:** ფასი კლიენტიდან არ მიიღება
- **შეცდომები:** 401 `LOGIN_REQUIRED`

**მოთხოვნა** (სავალდებულო: `items`)

```json
{
  "items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567", "quantity": 1}],
  "promoCode": "SAMPLE10", "deliveryMethod": "standard",
  "destination": {"locationId": "64f0c1a2b3d4e5f601234567"},
  "pickupLocationId": "64f0c1a2b3d4e5f601234567"
}
```

**პასუხი** 200

```json
{
  "lines": [{
      "productId": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567", "quantity": 1,
      "available": 1, "issue": {"code": "...", "message": "...", "available": 1}, "name": "...",
      "nameEn": "...", "slug": "...", "sku": "...", "variantLabel": "...", "variantLabelEn": "...",
      "image": "...", "price": 1, "oldPrice": null, "category": "64f0c1a2b3d4e5f601234567",
      "compatibleProducts": [], "stockTracked": true
    }],
  "hasIssues": true, "orderIssue": {"code": "...", "amount": 1, "message": "..."}, "originalTotal": 1,
  "itemsTotal": 1, "productDiscount": 1,
  "bundles": [{"bundleId": "64f0c1a2b3d4e5f601234567", "title": "...", "titleEn": "...", "amount": 1}],
  "bundleDiscount": 1,
  "promo": {"code": "...", "valid": true, "message": "...", "amount": 1, "type": "...", "value": 1, "freeDelivery": true},
  "promoDiscount": 1, "subtotal": 1,
  "deliveryOptions": [{
      "id": "...", "type": "...", "label": "...", "labelEn": "...", "coverage": "...",
      "coverageEn": "...", "instructions": "...", "instructionsEn": "...", "baseCost": 1, "cost": 1,
      "discount": 1, "freeFrom": 1, "freeReason": "...", "minTime": 1, "maxTime": 1,
      "timeUnit": "...", "minDays": 1, "maxDays": 1, "estimate": "...", "estimateEn": "...",
      "paymentMethods": [], "minOrder": null, "maxOrder": null, "available": true,
      "reason": {"code": "..."}
    }],
  "delivery": {
    "id": "...", "type": "...", "label": "...", "labelEn": "...", "coverage": "...",
    "coverageEn": "...", "instructions": "...", "instructionsEn": "...", "baseCost": 1, "cost": 1,
    "discount": 1, "freeFrom": 1, "freeReason": "...", "minTime": 1, "maxTime": 1, "timeUnit": "...",
    "minDays": 1, "maxDays": 1, "estimate": "...", "estimateEn": "...", "paymentMethods": [],
    "minOrder": null, "maxOrder": null, "available": true, "reason": null
  },
  "deliveryIssue": null, "pickup": null, "total": 1, "currency": "..."
}
```

### 10.2 `PUT /api/cart-save`

ანგარიშის კალათის შენახვა.

- **წვდომა:** კლიენტის სესია

**მოთხოვნა** (სავალდებულო: `items`)

```json
{
  "items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567", "quantity": 1}]
}
```

**პასუხი** 200

```json
{
  "items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567", "quantity": 1}]
}
```

### 10.3 `POST /api/cart-merge`

სტუმრის კალათის გაერთიანება ანგარიშთან შესვლისას.

- **წვდომა:** კლიენტის სესია

**მოთხოვნა** (სავალდებულო: `items`)

```json
{
  "items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567", "quantity": 1}]
}
```

**პასუხი** 200

```json
{"items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": null, "quantity": 1}]}
```

### 10.4 `GET /api/order-checkout-options`

მიწოდება, გატანა, გადახდის მეთოდები, ლოკაციები და შეკვეთის წესები.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)

**პასუხი** 200

```json
{
  "regions": [{"id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "..."}],
  "cities": [{
      "id": "...", "name": "...", "nameEn": "...", "latin": "...",
      "regionId": "64f0c1a2b3d4e5f601234567", "available": true, "areas": ["{…}"]
    }],
  "deliveryMethods": [{
      "id": "...", "type": "...", "label": "...", "labelEn": "...", "coverage": "...",
      "coverageEn": "...", "instructions": "...", "instructionsEn": "...", "baseCost": 1,
      "freeFrom": 1, "minTime": 1, "maxTime": 1, "timeUnit": "...", "minDays": 1, "maxDays": 1,
      "estimate": "...", "estimateEn": "...", "paymentMethods": [], "minOrder": null,
      "maxOrder": null, "cost": 1
    }],
  "defaultDeliveryMethod": "...",
  "pickupLocations": [{
      "id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "address": "...",
      "addressEn": "...", "city": "...", "cityEn": "...", "phone": "...", "email": "user@example.com",
      "workingHours": "...", "workingHoursEn": "...", "instructions": "...", "instructionsEn": "..."
    }],
  "paymentMethods": [{
      "id": "...", "label": "...", "labelEn": "...", "description": "...", "descriptionEn": "...",
      "instructions": "...", "instructionsEn": "...", "deliveryMethods": [], "minAmount": null,
      "maxAmount": null, "currency": "...", "enabled": true
    }],
  "banks": [{"id": "...", "name": "...", "latin": "...", "short": "...", "mode": "..."}],
  "rules": {
    "minOrderAmount": 1, "maxItemQuantity": 1, "checkoutNotes": true, "guestCart": true,
    "confirmationNote": "...", "confirmationNoteEn": "..."
  },
  "acknowledgements": [{"slug": "...", "title": "...", "titleEn": "..."}]
}
```

### 10.5 `POST /api/order-create`

შეკვეთის შექმნა. იგივე idempotencyKey მეორე შეკვეთას არ ქმნის.

- **წვდომა:** კლიენტის სესია
- **ლიმიტი:** 30 მოთხოვნა 15 წუთში
- **შემოწმება:** ტელეფონი ანგარიშის დადასტურებული ნომრიდან აიღება. ფასი, მიწოდება და ფასდაკლება სერვერზე ითვლება; expectedTotal-თან განსხვავებისას 409 ახალი ჯამით. იგივე idempotencyKey იმავე შეკვეთას აბრუნებს (200)
- **შეცდომები:** 409 `CART_CHANGED`, 400 `PHONE_VERIFICATION_REQUIRED`, 409 `PRICE_CHANGED`, 409 `PROMO_INVALID`, 409 `MIN_ORDER_AMOUNT`, 409 `DELIVERY_UNAVAILABLE`

**მოთხოვნა** (სავალდებულო: `items`, `customerInfo`, `paymentMethod`, `termsAccepted`)

```json
{
  "items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567", "quantity": 1}],
  "customerInfo": {
    "firstName": "Nino", "lastName": "Example", "email": "user@example.com",
    "recipient": {"name": "Example Recipient", "phone": "+995500000000"}, "instructions": "",
    "address": {
      "locationId": "64f0c1a2b3d4e5f601234567", "street": "1 Example St", "building": "1",
      "apartment": "2", "floor": "3", "details": "", "postalCode": "0100"
    }
  },
  "deliveryMethod": "standard", "pickupLocationId": "64f0c1a2b3d4e5f601234567",
  "paymentMethod": "card", "bank": "BOG", "promoCode": "", "termsAccepted": true,
  "expectedTotal": 211.9, "idempotencyKey": "3f1c9a52-7b1e-4c0d-9d55-0a1b2c3d4e5f", "language": "ka"
}
```

**პასუხი** 201

```json
{
  "orderNumber": "...", "user": "64f0c1a2b3d4e5f601234567", "isGuest": true,
  "items": [{
      "product": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "price": 9.9,
      "oldPrice": 1, "quantity": 1, "variantId": "64f0c1a2b3d4e5f601234567", "variantLabel": "...",
      "variantLabelEn": "...", "sku": "...", "image": "...", "slug": "...", "stockTracked": true
    }],
  "totalPrice": 9.9, "itemsTotal": 9.9,
  "discounts": {"bundle": 1, "promo": 9.9, "exchange": 1, "promoCode": "..."},
  "customerInfo": {
    "firstName": "...", "lastName": "...", "phone": "...", "email": "user@example.com",
    "address": {
      "city": "...", "street": "...", "details": "...", "postalCode": "...", "building": "...",
      "apartment": "...", "floor": "...", "cityEn": "...", "country": "...", "countryEn": "...",
      "locationId": "...", "region": "...", "regionEn": "...", "area": "...", "areaEn": "..."
    },
    "recipient": {"name": "...", "phone": "..."}, "instructions": "..."
  },
  "delivery": {
    "method": "...", "label": "...", "labelEn": "...", "cost": 1, "estimate": "...",
    "estimateEn": "...", "type": "...", "baseCost": 1, "discount": 1, "minTime": 1, "maxTime": 1,
    "timeUnit": "...", "instructions": "...", "instructionsEn": "...", "freeReason": "...",
    "pickup": {
      "id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "address": "...",
      "addressEn": "...", "city": "...", "cityEn": "...", "phone": "...", "email": "user@example.com",
      "workingHours": "...", "workingHoursEn": "...", "instructions": "...", "instructionsEn": "..."
    }
  },
  "status": "...", "statusHistory": [{"status": "...", "at": "2027-01-01T10:00:00.000Z"}],
  "termsAcceptedAt": "2027-01-01T10:00:00.000Z",
  "acknowledgements": [{
      "page": "64f0c1a2b3d4e5f601234567", "slug": "...", "title": "...", "version": 1,
      "language": "...", "at": "2027-01-01T10:00:00.000Z"
    }],
  "returnPolicy": {"enabled": true, "periodDays": 1, "statuses": ["..."], "exchanges": true},
  "language": "...", "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z",
  "payment": {
    "method": "...", "label": "...", "labelEn": "...", "status": "...", "started": true,
    "provider": "...", "instructions": "...", "instructionsEn": "..."
  },
  "fulfillment": {
    "status": "...", "at": "2027-01-01T10:00:00.000Z", "courier": "...", "trackingNumber": "...",
    "trackingUrl": "...", "customerNote": "..."
  },
  "notes": [], "reservationExpiresAt": "2027-01-01T10:00:00.000Z"
}
```

## 11. კლიენტის შეკვეთები

### 11.1 `GET /api/order-details/:id`

საკუთარი შეკვეთა ან სტუმრის შეკვეთა წვდომის ტოკენით.

- **წვდომა:** ღია; კლიენტის სესია არასავალდებულო
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "discounts": {"exchange": 1, "bundle": 1, "promo": 1},
  "customerInfo": {
    "address": {
      "city": "...", "street": "...", "details": "...", "postalCode": "...", "building": "...",
      "apartment": "...", "floor": "...", "cityEn": "...", "country": "...", "countryEn": "...",
      "region": "...", "regionEn": "...", "area": "...", "areaEn": "...", "locationId": "..."
    },
    "recipient": {"name": "...", "phone": "..."}, "firstName": "...", "lastName": "...",
    "phone": "...", "email": "user@example.com", "instructions": "..."
  },
  "delivery": {
    "method": "...", "label": "...", "labelEn": "...", "cost": 1, "estimate": "...",
    "estimateEn": "...", "type": "...", "baseCost": 1, "discount": 1, "minTime": 1, "maxTime": 1,
    "timeUnit": "...", "instructions": "...", "instructionsEn": "..."
  },
  "exchangeOf": {
    "order": "64f0c1a2b3d4e5f601234567", "orderNumber": "...",
    "returnRequest": "64f0c1a2b3d4e5f601234567", "returnNumber": "..."
  },
  "_id": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "user": "64f0c1a2b3d4e5f601234567",
  "isGuest": true,
  "items": [{
      "product": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "price": 1,
      "oldPrice": null, "quantity": 1, "variantId": "64f0c1a2b3d4e5f601234567", "variantLabel": "...",
      "variantLabelEn": "...", "sku": "...", "image": "...", "slug": "...", "stockTracked": true
    }],
  "totalPrice": 1, "itemsTotal": 1, "status": "...",
  "statusHistory": [{"status": "...", "at": "2027-01-01T10:00:00.000Z"}],
  "returnPolicy": {"enabled": true, "periodDays": 1, "statuses": ["..."], "exchanges": true},
  "language": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "payment": {
    "method": "...", "label": "...", "labelEn": "...", "status": "...", "started": true,
    "provider": "...", "cardBrand": "...", "cardLast4": "...", "paidAt": "2027-01-01T10:00:00.000Z"
  },
  "fulfillment": {
    "status": "...", "at": "2027-01-01T10:00:00.000Z", "courier": "...", "trackingNumber": "...",
    "trackingUrl": "...", "customerNote": "...", "dispatchedAt": "2027-01-01T10:00:00.000Z",
    "deliveredAt": "2027-01-01T10:00:00.000Z"
  },
  "notes": [{"text": "...", "at": "2027-01-01T10:00:00.000Z"}],
  "actions": {
    "cancel": true, "pay": true, "return": true, "returnReason": {"code": "...", "message": "..."},
    "returnDeadline": null
  },
  "termsAcceptedAt": "2027-01-01T10:00:00.000Z", "acknowledgements": []
}
```

### 11.2 `GET /api/order-my-list`

საკუთარი შეკვეთების სია.

- **წვდომა:** კლიენტის სესია
- **პარამეტრები:** `status`, `page`, `limit`

**პასუხი** 200

```json
[{
    "discounts": {"bundle": 1, "promo": 1, "exchange": 1},
    "customerInfo": {
      "address": {
        "city": "...", "street": "...", "details": "...", "postalCode": "...", "building": "...",
        "apartment": "...", "floor": "...", "cityEn": "...", "country": "...", "countryEn": "...",
        "region": "...", "regionEn": "...", "locationId": "64f0c1a2b3d4e5f601234567", "area": "...",
        "areaEn": "..."
      },
      "recipient": {"name": "...", "phone": "..."}, "firstName": "...", "lastName": "...",
      "phone": "...", "email": "user@example.com", "instructions": "..."
    },
    "delivery": {
      "method": "...", "label": "...", "labelEn": "...", "cost": 1, "estimate": "...",
      "estimateEn": "...", "type": "...", "baseCost": 1, "discount": 1, "freeReason": "...",
      "minTime": 1, "maxTime": 1, "timeUnit": "...", "instructions": "...", "instructionsEn": "..."
    },
    "_id": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "user": "64f0c1a2b3d4e5f601234567",
    "isGuest": true,
    "items": [{
        "product": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "price": 1,
        "oldPrice": 1, "quantity": 1, "variantId": "64f0c1a2b3d4e5f601234567", "variantLabel": "...",
        "variantLabelEn": "...", "sku": "...", "image": "...", "slug": "...", "stockTracked": true
      }],
    "totalPrice": 1, "itemsTotal": 1, "status": "...",
    "statusHistory": [{"status": "...", "at": "2027-01-01T10:00:00.000Z"}],
    "termsAcceptedAt": "2027-01-01T10:00:00.000Z",
    "acknowledgements": [{
        "page": "64f0c1a2b3d4e5f601234567", "slug": "...", "title": "...", "version": 1,
        "language": "...", "at": "2027-01-01T10:00:00.000Z"
      }],
    "returnPolicy": {"enabled": true, "periodDays": 1, "statuses": ["..."], "exchanges": true},
    "language": "...", "createdAt": "2027-01-01T10:00:00.000Z",
    "updatedAt": "2027-01-01T10:00:00.000Z",
    "payment": {
      "method": "...", "label": "...", "labelEn": "...", "status": "...",
      "paidAt": "2027-01-01T10:00:00.000Z", "started": true, "provider": "...", "cardBrand": "...",
      "cardLast4": "..."
    },
    "fulfillment": {
      "status": "...", "at": "2027-01-01T10:00:00.000Z", "courier": "...", "trackingNumber": "...",
      "trackingUrl": "...", "customerNote": "...", "dispatchedAt": "2027-01-01T10:00:00.000Z",
      "deliveredAt": "2027-01-01T10:00:00.000Z"
    },
    "notes": [{"text": "...", "at": "2027-01-01T10:00:00.000Z"}], "returnStatus": "...",
    "refundedTotal": 1
  }]
```

### 11.3 `POST /api/order-cancel/:id`

შეკვეთის გაუქმება, თუ წესი უშვებს.

- **წვდომა:** ღია; კლიენტის სესია არასავალდებულო
- **მისამართში:** `id`
- **შეცდომები:** 409 `CANCELLATION_NOT_ALLOWED`

**მოთხოვნა**

```json
{"reason": "cart_changed"}
```

**პასუხი** 200

```json
{
  "cancelled": true,
  "order": {
    "discounts": {"bundle": 1, "promo": 1, "exchange": 1},
    "customerInfo": {
      "address": {
        "city": "...", "street": "...", "details": "...", "postalCode": "...", "building": "...",
        "apartment": "...", "floor": "...", "cityEn": "...", "country": "...", "countryEn": "...",
        "locationId": "...", "region": "...", "regionEn": "...", "area": "...", "areaEn": "..."
      },
      "recipient": {"name": "...", "phone": "..."}, "firstName": "...", "lastName": "...",
      "phone": "...", "email": "user@example.com", "instructions": "..."
    },
    "delivery": {
      "method": "...", "label": "...", "labelEn": "...", "cost": 1, "estimate": "...",
      "estimateEn": "...", "type": "...", "baseCost": 1, "discount": 1, "minTime": 1, "maxTime": 1,
      "timeUnit": "...", "instructions": "...", "instructionsEn": "..."
    },
    "_id": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "user": "64f0c1a2b3d4e5f601234567",
    "isGuest": true,
    "items": [{
        "product": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "price": 1,
        "oldPrice": null, "quantity": 1, "variantId": null, "variantLabel": "...",
        "variantLabelEn": "...", "sku": "...", "image": "...", "slug": "...", "stockTracked": true
      }],
    "totalPrice": 1, "itemsTotal": 1, "status": "...",
    "statusHistory": [{"status": "...", "at": "2027-01-01T10:00:00.000Z"}],
    "termsAcceptedAt": "2027-01-01T10:00:00.000Z", "acknowledgements": [],
    "returnPolicy": {"enabled": true, "periodDays": 1, "statuses": ["..."], "exchanges": true},
    "language": "...", "reservationExpiresAt": "2027-01-01T10:00:00.000Z",
    "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
    "payment": {
      "method": "...", "label": "...", "labelEn": "...", "status": "...", "provider": "...",
      "failureReason": "...", "started": true
    },
    "fulfillment": {
      "status": "...", "at": "2027-01-01T10:00:00.000Z", "courier": "...", "trackingNumber": "...",
      "trackingUrl": "...", "customerNote": "..."
    },
    "notes": []
  }
}
```

### 11.4 `GET /api/order-reorder/:id`

ძველი შეკვეთის ნივთები დღევანდელი ფასით.

- **წვდომა:** კლიენტის სესია
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": null, "quantity": 1}],
  "changed": [{
      "name": "...", "nameEn": "...", "variantLabel": "...", "variantLabelEn": "...", "oldPrice": 1,
      "price": 1, "requested": 1, "quantity": 1
    }],
  "unavailable": [{"name": "...", "nameEn": "...", "variantLabel": "...", "variantLabelEn": "...", "code": "..."}]
}
```

### 11.5 `GET /api/order-document/:id`

შეკვეთის PDF ამონაწერი (lang=ka ან en).

- **წვდომა:** ღია; კლიენტის სესია არასავალდებულო
- **ლიმიტი:** 40 მოთხოვნა 5 წუთში
- **მისამართში:** `id`
- **პარამეტრები:** `lang`

**პასუხი** 200: `application/pdf`

## 12. შეკვეთების მართვა

### 12.1 `GET /api/order-list`

შეკვეთების სია ფილტრებით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `orders.view`
- **პარამეტრები:** `orderNumber`, `phone`, `customer`, `status`, `paymentMethod`, `paymentStatus`, `fulfillment`, `deliveryType`, `returnStatus`, `assignee`, `attention`, `minPrice`, `maxPrice`, `from`, `to`, `page`, `limit`, `stale`
- **შეცდომები:** 403 `PASSWORD_CHANGE_REQUIRED`

**პასუხი** 200

```json
{
  "orders": [{
      "_id": "64f0c1a2b3d4e5f601234567", "orderNumber": "...",
      "user": {
        "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
        "email": "user@example.com"
      },
      "isGuest": true, "items": ["{…}"], "totalPrice": 1, "itemsTotal": 1,
      "discounts": {"bundle": 1, "promo": 1, "exchange": 1},
      "customerInfo": {
        "firstName": "...", "lastName": "...", "phone": "...", "email": "user@example.com",
        "address": "{…}", "recipient": "{…}", "instructions": "..."
      },
      "delivery": {
        "method": "...", "label": "...", "labelEn": "...", "cost": 1, "estimate": "...",
        "estimateEn": "...", "type": "...", "baseCost": 1, "discount": 1, "freeReason": "...",
        "minTime": 1, "maxTime": 1, "timeUnit": "...", "instructions": "...", "instructionsEn": "..."
      },
      "fulfillment": {
        "status": "...", "at": "2027-01-01T10:00:00.000Z", "courier": "...", "trackingNumber": "...",
        "trackingUrl": "...", "customerNote": "...", "dispatchedAt": "2027-01-01T10:00:00.000Z",
        "deliveredAt": "2027-01-01T10:00:00.000Z"
      },
      "payment": {
        "method": "...", "label": "...", "labelEn": "...", "status": "...",
        "paidAt": "2027-01-01T10:00:00.000Z"
      },
      "status": "...", "termsAcceptedAt": "2027-01-01T10:00:00.000Z", "acknowledgements": ["{…}"],
      "returnPolicy": {"enabled": true, "periodDays": 1, "statuses": ["…"], "exchanges": true},
      "language": "...", "stockReserved": true,
      "inventory": {"state": "...", "at": "2027-01-01T10:00:00.000Z"}, "salesCounted": true,
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1,
      "notifications": {"confirmationEmailSentAt": "2027-01-01T10:00:00.000Z", "confirmationEmailError": "..."},
      "exchangeOf": {
        "order": "64f0c1a2b3d4e5f601234567", "orderNumber": "...",
        "returnRequest": "64f0c1a2b3d4e5f601234567", "returnNumber": "..."
      },
      "returnStatus": "...", "refundedTotal": 1,
      "assignee": {"staff": "64f0c1a2b3d4e5f601234567", "name": "...", "at": "2027-01-01T10:00:00.000Z"}
    }],
  "total": 1, "page": 1, "pages": 1, "stats": {"total": 1, "pending": 1, "revenue": 1}
}
```

### 12.2 `GET /api/order-export`

შეკვეთების CSV, ფილტრით ან მონიშნული.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `orders.export`
- **ლიმიტი:** 20 მოთხოვნა 5 წუთში
- **პარამეტრები:** `ids`, `orderNumber`, `phone`, `customer`, `status`, `paymentMethod`, `paymentStatus`, `from`, `to`
- **შეცდომები:** 404 `EXPORT_EMPTY`

**პასუხი** 200: `text/csv`

### 12.3 `GET /api/order-admin-details/:id`

შეკვეთის სრული მონაცემი და დასაშვები მოქმედებები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `orders.details.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "discounts": {"bundle": 1, "promo": 1, "exchange": 1},
  "customerInfo": {
    "address": {
      "city": "...", "cityEn": "...", "details": "...", "postalCode": "...", "building": "...",
      "apartment": "...", "floor": "...", "country": "...", "countryEn": "...", "region": "...",
      "regionEn": "...", "area": "...", "areaEn": "...", "locationId": "...", "street": "..."
    },
    "recipient": {"name": "...", "phone": "..."}, "firstName": "...", "lastName": "...",
    "phone": "...", "email": "user@example.com", "instructions": "..."
  },
  "delivery": {
    "method": "...", "label": "...", "labelEn": "...", "cost": 1, "estimate": "...",
    "estimateEn": "...", "type": "...", "baseCost": 1, "discount": 1, "minTime": 1, "maxTime": 1,
    "timeUnit": "...", "instructions": "...", "instructionsEn": "...",
    "pickup": {
      "id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "address": "...",
      "addressEn": "...", "city": "...", "cityEn": "...", "phone": "...", "email": "user@example.com",
      "workingHours": "...", "workingHoursEn": "...", "instructions": "...", "instructionsEn": "..."
    }
  },
  "fulfillment": {
    "status": "...", "at": "2027-01-01T10:00:00.000Z", "courier": "...", "trackingNumber": "...",
    "trackingUrl": "...", "internalNote": "...", "customerNote": "...",
    "dispatchedAt": "2027-01-01T10:00:00.000Z", "deliveredAt": "2027-01-01T10:00:00.000Z"
  },
  "payment": {"method": "...", "label": "...", "labelEn": "...", "status": "...", "paidAt": "2027-01-01T10:00:00.000Z"},
  "inventory": {"state": "...", "at": "2027-01-01T10:00:00.000Z"},
  "notifications": {"confirmationEmailError": "..."}, "_id": "64f0c1a2b3d4e5f601234567",
  "orderNumber": "...",
  "user": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...", "email": "user@example.com"},
  "isGuest": true,
  "items": [{
      "product": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "price": 1,
      "oldPrice": null, "quantity": 1, "variantId": null, "variantLabel": "...",
      "variantLabelEn": "...", "sku": "...", "image": "...", "slug": "...", "stockTracked": true
    }],
  "totalPrice": 1, "itemsTotal": 1, "status": "...",
  "statusHistory": [{
      "status": "...", "actor": "...", "at": "2027-01-01T10:00:00.000Z", "from": "...",
      "admin": "64f0c1a2b3d4e5f601234567", "adminName": "..."
    }],
  "termsAcceptedAt": "2027-01-01T10:00:00.000Z", "acknowledgements": [],
  "returnPolicy": {"enabled": true, "periodDays": 1, "statuses": ["..."], "exchanges": true},
  "language": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "allowedTransitions": ["..."], "allowedFulfillment": [], "awaitsPayment": true,
  "transactions": [{
      "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "kind": "...", "method": "...",
      "expectedMinor": 1, "paidMinor": 1, "refundedMinor": 1, "creditedMinor": 1, "currency": "...",
      "status": "...", "createdAt": "2027-01-01T10:00:00.000Z", "paidAt": "2027-01-01T10:00:00.000Z"
    }],
  "refunds": [], "returns": []
}
```

### 12.4 `GET /api/order-admin-document/:id`

შეკვეთის PDF პანელიდან.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `orders.details.view`
- **ლიმიტი:** 40 მოთხოვნა 5 წუთში
- **მისამართში:** `id`
- **პარამეტრები:** `lang`

**პასუხი** 200: `application/pdf`

### 12.5 `PUT /api/order-status-update/:id`

სტატუსის შეცვლა დასაშვებ მომდევნოზე.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `orders.status.processing`, `orders.status.ready`, `orders.status.shipped`, `orders.status.completed`, `orders.cancel`
- **დადასტურება:** ფანჯარა გაუქმებისას
- **მისამართში:** `id`
- **შემოწმება:** დასაშვები გადასვლები: მე-14 თავი. stockReturned საჭიროა გაგზავნილი შეკვეთის გაუქმებისას
- **შეცდომები:** 409 `INVALID_STATUS_TRANSITION`, 409 `ORDER_STATUS_CONFLICT`, 409 `ORDER_CANCELLED`, 409 `PAYMENT_REQUIRED`

**მოთხოვნა** (სავალდებულო: `status`)

```json
{"status": "processing", "currentStatus": "pending", "stockReturned": false}
```

**პასუხი** 200

```json
{
  "discounts": {"bundle": 1, "promo": 1, "exchange": 1, "promoCode": "..."},
  "customerInfo": {
    "address": {
      "city": "...", "street": "...", "details": "...", "postalCode": "...", "building": "...",
      "apartment": "...", "floor": "...", "cityEn": "...", "country": "...", "countryEn": "...",
      "locationId": "...", "region": "...", "regionEn": "...", "area": "...", "areaEn": "..."
    },
    "recipient": {"name": "...", "phone": "..."}, "firstName": "...", "lastName": "...",
    "phone": "...", "email": "user@example.com", "instructions": "..."
  },
  "delivery": {
    "method": "...", "label": "...", "labelEn": "...", "cost": 1, "estimate": "...",
    "estimateEn": "...", "type": "...", "baseCost": 1, "discount": 1, "minTime": 1, "maxTime": 1,
    "timeUnit": "...", "instructions": "...", "instructionsEn": "...", "freeReason": "...",
    "pickup": {
      "id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "address": "...",
      "addressEn": "...", "city": "...", "cityEn": "...", "phone": "...", "email": "user@example.com",
      "workingHours": "...", "workingHoursEn": "...", "instructions": "...", "instructionsEn": "..."
    }
  },
  "fulfillment": {
    "status": "...", "at": "2027-01-01T10:00:00.000Z", "courier": "...", "trackingNumber": "...",
    "trackingUrl": "...", "internalNote": "...", "customerNote": "...",
    "dispatchedAt": "2027-01-01T10:00:00.000Z", "deliveredAt": "2027-01-01T10:00:00.000Z"
  },
  "payment": {
    "method": "...", "label": "...", "labelEn": "...", "status": "...", "refundRequired": true,
    "provider": "...", "mode": "...", "sessionId": "...", "cardBrand": "...", "cardLast4": "...",
    "paidAt": "2027-01-01T10:00:00.000Z", "transactionId": "...", "instructions": "...",
    "instructionsEn": "..."
  },
  "inventory": {"state": "...", "at": "2027-01-01T10:00:00.000Z", "reserved": true},
  "notifications": {"confirmationEmailError": "...", "confirmationEmailSentAt": "2027-01-01T10:00:00.000Z"},
  "_id": "64f0c1a2b3d4e5f601234567", "orderNumber": "...",
  "user": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...", "email": "user@example.com"},
  "isGuest": true,
  "items": [{
      "product": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "price": 9.9,
      "oldPrice": 1, "quantity": 1, "variantId": "64f0c1a2b3d4e5f601234567", "variantLabel": "...",
      "variantLabelEn": "...", "sku": "...", "image": "...", "slug": "...", "stockTracked": true,
      "variant": {"id": "64f0c1a2b3d4e5f601234567", "sku": "...", "options": ["…"]}
    }],
  "totalPrice": 9.9, "itemsTotal": 9.9, "status": "...",
  "statusHistory": [{
      "status": "...", "actor": "...", "at": "2027-01-01T10:00:00.000Z", "from": "...",
      "admin": "64f0c1a2b3d4e5f601234567", "adminName": "...", "to": "...",
      "by": "64f0c1a2b3d4e5f601234567", "reason": "..."
    }],
  "termsAcceptedAt": "2027-01-01T10:00:00.000Z",
  "acknowledgements": [{
      "page": "64f0c1a2b3d4e5f601234567", "slug": "...", "title": "...", "version": 1,
      "language": "...", "at": "2027-01-01T10:00:00.000Z"
    }],
  "returnPolicy": {"enabled": true, "periodDays": 1, "statuses": ["..."], "exchanges": true},
  "language": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "allowedTransitions": ["..."], "allowedFulfillment": ["..."], "awaitsPayment": true,
  "transactions": [{
      "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "kind": "...", "method": "...",
      "expectedMinor": 1, "paidMinor": 1, "refundedMinor": 1, "creditedMinor": 1, "currency": "...",
      "status": "...", "createdAt": "2027-01-01T10:00:00.000Z", "provider": "...", "mode": "...",
      "paidAt": "2027-01-01T10:00:00.000Z"
    }],
  "refunds": [], "returns": [],
  "exchangeOf": {
    "order": "64f0c1a2b3d4e5f601234567", "orderNumber": "...",
    "returnRequest": "64f0c1a2b3d4e5f601234567", "returnNumber": "..."
  }
}
```

### 12.6 `PUT /api/order-shipping-update/:id`

კურიერი, ტრეკინგი, თარიღები და მიწოდების მდგომარეობა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `orders.shipping.manage`
- **მისამართში:** `id`
- **შემოწმება:** trackingUrl - მხოლოდ http/https
- **შეცდომები:** 409 `INVALID_FULFILLMENT_TRANSITION`, 400 `TRACKING_URL_INVALID`

**მოთხოვნა**

```json
{
  "status": "in_transit", "courier": "Example Courier", "trackingNumber": "EX123",
  "trackingUrl": "https://courier.example.com/EX123", "dispatchedAt": null,
  "estimatedAt": "2027-01-31", "deliveredAt": null, "internalNote": "", "customerNote": ""
}
```

**პასუხი** 200

```json
{
  "discounts": {"bundle": 1, "promo": 1, "exchange": 1},
  "customerInfo": {
    "address": {
      "city": "...", "street": "...", "details": "...", "postalCode": "...", "building": "...",
      "apartment": "...", "floor": "...", "cityEn": "...", "country": "...", "countryEn": "...",
      "region": "...", "regionEn": "...", "locationId": "64f0c1a2b3d4e5f601234567", "area": "...",
      "areaEn": "..."
    },
    "recipient": {"name": "...", "phone": "..."}, "firstName": "...", "lastName": "...",
    "phone": "...", "email": "user@example.com", "instructions": "..."
  },
  "delivery": {
    "method": "...", "label": "...", "labelEn": "...", "cost": 1, "estimate": "...",
    "estimateEn": "...", "type": "...", "baseCost": 1, "discount": 1, "freeReason": "...",
    "minTime": 1, "maxTime": 1, "timeUnit": "...", "instructions": "...", "instructionsEn": "..."
  },
  "fulfillment": {
    "status": "...", "at": "2027-01-01T10:00:00.000Z", "courier": "...", "trackingNumber": "...",
    "trackingUrl": "...", "internalNote": "...", "customerNote": "...",
    "dispatchedAt": "2027-01-01T10:00:00.000Z", "deliveredAt": "2027-01-01T10:00:00.000Z"
  },
  "payment": {
    "method": "...", "label": "...", "labelEn": "...", "status": "...", "provider": "...",
    "mode": "...", "sessionId": "...", "cardBrand": "...", "cardLast4": "...",
    "paidAt": "2027-01-01T10:00:00.000Z", "transactionId": "..."
  },
  "inventory": {"state": "...", "at": "2027-01-01T10:00:00.000Z"}, "_id": "64f0c1a2b3d4e5f601234567",
  "orderNumber": "...",
  "user": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...", "email": "user@example.com"},
  "isGuest": true,
  "items": [{
      "product": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "price": 1,
      "oldPrice": 1, "quantity": 1, "variantId": null, "variantLabel": "...", "variantLabelEn": "...",
      "sku": "...", "image": "...", "slug": "...", "stockTracked": true
    }],
  "totalPrice": 1, "itemsTotal": 1, "status": "...",
  "statusHistory": [{
      "status": "...", "actor": "...", "at": "2027-01-01T10:00:00.000Z", "from": "...",
      "admin": "64f0c1a2b3d4e5f601234567", "adminName": "..."
    }],
  "termsAcceptedAt": "2027-01-01T10:00:00.000Z",
  "acknowledgements": [{
      "page": "64f0c1a2b3d4e5f601234567", "slug": "...", "title": "...", "version": 1,
      "language": "...", "at": "2027-01-01T10:00:00.000Z"
    }],
  "returnPolicy": {"enabled": true, "periodDays": 1, "statuses": ["..."], "exchanges": true},
  "language": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "allowedTransitions": ["..."], "allowedFulfillment": ["..."], "awaitsPayment": true,
  "transactions": [{
      "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "kind": "...", "method": "...",
      "provider": "...", "mode": "...", "expectedMinor": 1, "paidMinor": 1, "refundedMinor": 1,
      "creditedMinor": 1, "currency": "...", "status": "...", "createdAt": "2027-01-01T10:00:00.000Z",
      "paidAt": "2027-01-01T10:00:00.000Z"
    }],
  "refunds": [], "returns": [], "notifications": {"confirmationEmailError": "..."},
  "notes": [{
      "text": "...", "visibility": "...", "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...",
      "at": "2027-01-01T10:00:00.000Z", "_id": "64f0c1a2b3d4e5f601234567"
    }]
}
```

### 12.7 `GET /api/order-assignee-list`

თანამშრომლები, ვისაც შეკვეთა შეიძლება მიენიჭოს.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `orders.assign`

**პასუხი** 200

```json
[{"id": "64f0c1a2b3d4e5f601234567", "name": "..."}]
```

### 12.8 `PUT /api/order-assign/:id`

პასუხისმგებელი თანამშრომელი.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `orders.assign`
- **მისამართში:** `id`
- **შემოწმება:** staffId: null ხსნის პასუხისმგებელს

**მოთხოვნა**

```json
{"staffId": "64f0c1a2b3d4e5f601234567"}
```

**პასუხი** 200

```json
{
  "discounts": {"bundle": 1, "promo": 1, "exchange": 1},
  "customerInfo": {
    "address": {
      "city": "...", "street": "...", "details": "...", "postalCode": "...", "building": "...",
      "apartment": "...", "floor": "...", "cityEn": "...", "country": "...", "countryEn": "...",
      "region": "...", "regionEn": "...", "locationId": "64f0c1a2b3d4e5f601234567", "area": "...",
      "areaEn": "..."
    },
    "recipient": {"name": "...", "phone": "..."}, "firstName": "...", "lastName": "...",
    "phone": "...", "email": "user@example.com", "instructions": "..."
  },
  "delivery": {
    "method": "...", "label": "...", "labelEn": "...", "cost": 1, "estimate": "...",
    "estimateEn": "...", "type": "...", "baseCost": 1, "discount": 1, "freeReason": "...",
    "minTime": 1, "maxTime": 1, "timeUnit": "...", "instructions": "...", "instructionsEn": "..."
  },
  "fulfillment": {
    "status": "...", "at": "2027-01-01T10:00:00.000Z", "courier": "...", "trackingNumber": "...",
    "trackingUrl": "...", "internalNote": "...", "customerNote": "...",
    "dispatchedAt": "2027-01-01T10:00:00.000Z"
  },
  "payment": {
    "method": "...", "label": "...", "labelEn": "...", "status": "...", "provider": "...",
    "mode": "...", "sessionId": "...", "cardBrand": "...", "cardLast4": "...",
    "paidAt": "2027-01-01T10:00:00.000Z", "transactionId": "..."
  },
  "assignee": {"staff": "64f0c1a2b3d4e5f601234567", "name": "...", "at": "2027-01-01T10:00:00.000Z"},
  "inventory": {"state": "...", "at": "2027-01-01T10:00:00.000Z"},
  "notifications": {"confirmationEmailSentAt": "2027-01-01T10:00:00.000Z"},
  "_id": "64f0c1a2b3d4e5f601234567", "orderNumber": "...",
  "user": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...", "email": "user@example.com"},
  "isGuest": true,
  "items": [{
      "product": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "price": 1,
      "oldPrice": 1, "quantity": 1, "variantId": null, "variantLabel": "...", "variantLabelEn": "...",
      "sku": "...", "image": "...", "slug": "...", "stockTracked": true
    }],
  "totalPrice": 1, "itemsTotal": 1, "status": "...",
  "statusHistory": [{
      "status": "...", "actor": "...", "at": "2027-01-01T10:00:00.000Z", "from": "...",
      "admin": "64f0c1a2b3d4e5f601234567", "adminName": "..."
    }],
  "termsAcceptedAt": "2027-01-01T10:00:00.000Z",
  "acknowledgements": [{
      "page": "64f0c1a2b3d4e5f601234567", "slug": "...", "title": "...", "version": 1,
      "language": "...", "at": "2027-01-01T10:00:00.000Z"
    }],
  "returnPolicy": {"enabled": true, "periodDays": 1, "statuses": ["..."], "exchanges": true},
  "language": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "notes": [{
      "text": "...", "visibility": "...", "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...",
      "at": "2027-01-01T10:00:00.000Z", "_id": "64f0c1a2b3d4e5f601234567"
    }],
  "allowedTransitions": ["..."], "allowedFulfillment": ["..."], "awaitsPayment": true,
  "transactions": [{
      "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "kind": "...", "method": "...",
      "provider": "...", "mode": "...", "expectedMinor": 1, "paidMinor": 1, "refundedMinor": 1,
      "creditedMinor": 1, "currency": "...", "status": "...", "createdAt": "2027-01-01T10:00:00.000Z",
      "paidAt": "2027-01-01T10:00:00.000Z"
    }],
  "refunds": [], "returns": []
}
```

### 12.9 `POST /api/order-note-create/:id`

შიდა ან კლიენტისთვის ხილული შენიშვნა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `orders.notes.manage`
- **მისამართში:** `id`
- **შემოწმება:** visibility: internal ან customer

**მოთხოვნა** (სავალდებულო: `text`, `visibility`)

```json
{"text": "...", "visibility": "internal"}
```

**პასუხი** 200

```json
{
  "discounts": {"bundle": 1, "promo": 1, "exchange": 1},
  "customerInfo": {
    "address": {
      "city": "...", "street": "...", "details": "...", "postalCode": "...", "building": "...",
      "apartment": "...", "floor": "...", "cityEn": "...", "country": "...", "countryEn": "...",
      "region": "...", "regionEn": "...", "locationId": "64f0c1a2b3d4e5f601234567", "area": "...",
      "areaEn": "..."
    },
    "recipient": {"name": "...", "phone": "..."}, "firstName": "...", "lastName": "...",
    "phone": "...", "email": "user@example.com", "instructions": "..."
  },
  "delivery": {
    "method": "...", "label": "...", "labelEn": "...", "cost": 1, "estimate": "...",
    "estimateEn": "...", "type": "...", "baseCost": 1, "discount": 1, "freeReason": "...",
    "minTime": 1, "maxTime": 1, "timeUnit": "...", "instructions": "...", "instructionsEn": "..."
  },
  "fulfillment": {
    "status": "...", "at": "2027-01-01T10:00:00.000Z", "courier": "...", "trackingNumber": "...",
    "trackingUrl": "...", "internalNote": "...", "customerNote": "...",
    "dispatchedAt": "2027-01-01T10:00:00.000Z"
  },
  "payment": {
    "method": "...", "label": "...", "labelEn": "...", "status": "...", "provider": "...",
    "mode": "...", "sessionId": "...", "cardBrand": "...", "cardLast4": "...",
    "paidAt": "2027-01-01T10:00:00.000Z", "transactionId": "..."
  },
  "inventory": {"state": "...", "at": "2027-01-01T10:00:00.000Z"}, "_id": "64f0c1a2b3d4e5f601234567",
  "orderNumber": "...",
  "user": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...", "email": "user@example.com"},
  "isGuest": true,
  "items": [{
      "product": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "price": 1,
      "oldPrice": 1, "quantity": 1, "variantId": null, "variantLabel": "...", "variantLabelEn": "...",
      "sku": "...", "image": "...", "slug": "...", "stockTracked": true
    }],
  "totalPrice": 1, "itemsTotal": 1, "status": "...",
  "statusHistory": [{
      "status": "...", "actor": "...", "at": "2027-01-01T10:00:00.000Z", "from": "...",
      "admin": "64f0c1a2b3d4e5f601234567", "adminName": "..."
    }],
  "termsAcceptedAt": "2027-01-01T10:00:00.000Z",
  "acknowledgements": [{
      "page": "64f0c1a2b3d4e5f601234567", "slug": "...", "title": "...", "version": 1,
      "language": "...", "at": "2027-01-01T10:00:00.000Z"
    }],
  "returnPolicy": {"enabled": true, "periodDays": 1, "statuses": ["..."], "exchanges": true},
  "language": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "notes": [{
      "text": "...", "visibility": "...", "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...",
      "at": "2027-01-01T10:00:00.000Z", "_id": "64f0c1a2b3d4e5f601234567"
    }],
  "allowedTransitions": ["..."], "allowedFulfillment": ["..."], "awaitsPayment": true,
  "transactions": [{
      "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "kind": "...", "method": "...",
      "provider": "...", "mode": "...", "expectedMinor": 1, "paidMinor": 1, "refundedMinor": 1,
      "creditedMinor": 1, "currency": "...", "status": "...", "createdAt": "2027-01-01T10:00:00.000Z",
      "paidAt": "2027-01-01T10:00:00.000Z"
    }],
  "refunds": [], "returns": [], "notifications": {"confirmationEmailError": "..."}
}
```

### 12.10 `POST /api/order-bulk-assign`

რამდენიმე შეკვეთის მინიჭება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `orders.bulk.update`, `orders.assign`
- **შეცდომები:** 400 `ASSIGNEE_INVALID`

**მოთხოვნა** (სავალდებულო: `ids`)

```json
{"ids": ["64f0c1a2b3d4e5f601234567"], "staffId": "64f0c1a2b3d4e5f601234567"}
```

**პასუხი** 200

```json
{
  "total": 1, "succeeded": 1, "failed": 1,
  "results": [{"id": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "ok": true}]
}
```

### 12.11 `POST /api/order-bulk-status`

რამდენიმე შეკვეთის სტატუსი; თითოს თავისი შედეგი აქვს.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `orders.bulk.update`
- **დადასტურება:** დადასტურების ფანჯარა
- **შეცდომები:** 400 `BULK_STATUS_INVALID`

**მოთხოვნა** (სავალდებულო: `ids`, `status`)

```json
{"ids": ["64f0c1a2b3d4e5f601234567"], "status": "processing"}
```

**პასუხი** 200

```json
{
  "total": 1, "succeeded": 1, "failed": 1,
  "results": [{"id": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "ok": true, "code": "...", "message": "..."}]
}
```

## 13. გადახდები და თანხის დაბრუნება

### 13.1 `POST /api/payment-init/:orderId`

ბარათით გადახდის დაწყება ან განმეორება.

- **წვდომა:** კლიენტის სესია
- **ლიმიტი:** 30 მოთხოვნა 15 წუთში
- **მისამართში:** `orderId`
- **შემოწმება:** bank: BOG ან TBC. ცარიელზე შეკვეთაში არჩეული ბანკი

**მოთხოვნა**

```json
{"bank": "BOG"}
```

**პასუხი** 200

```json
{"sessionId": "...", "paymentUrl": "...", "provider": "...", "mode": "..."}
```

### 13.2 `GET /api/payment-status/:orderId`

გადახდის მდგომარეობა ბანკიდან დაბრუნების შემდეგ.

- **წვდომა:** ღია; კლიენტის სესია არასავალდებულო
- **მისამართში:** `orderId`

**პასუხი** 200

```json
{
  "status": "...", "message": "...",
  "order": {
    "discounts": {"bundle": 1, "promo": 1, "exchange": 1},
    "customerInfo": {
      "address": {
        "city": "...", "street": "...", "details": "...", "postalCode": "...", "building": "...",
        "apartment": "...", "floor": "...", "cityEn": "...", "country": "...", "countryEn": "...",
        "locationId": "...", "region": "...", "regionEn": "...", "area": "...", "areaEn": "..."
      },
      "recipient": {"name": "...", "phone": "..."}, "firstName": "...", "lastName": "...",
      "phone": "...", "email": "user@example.com", "instructions": "..."
    },
    "delivery": {
      "method": "...", "label": "...", "labelEn": "...", "cost": 1, "estimate": "...",
      "estimateEn": "...", "type": "...", "baseCost": 1, "discount": 1, "minTime": 1, "maxTime": 1,
      "timeUnit": "...", "instructions": "...", "instructionsEn": "...", "freeReason": "..."
    },
    "_id": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "user": "64f0c1a2b3d4e5f601234567",
    "isGuest": true,
    "items": [{
        "product": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "price": 1,
        "oldPrice": 1, "quantity": 1, "variantId": null, "variantLabel": "...",
        "variantLabelEn": "...", "sku": "...", "image": "...", "slug": "...", "stockTracked": true
      }],
    "totalPrice": 1, "itemsTotal": 1, "status": "...",
    "statusHistory": [{"status": "...", "at": "2027-01-01T10:00:00.000Z"}],
    "termsAcceptedAt": "2027-01-01T10:00:00.000Z",
    "acknowledgements": [{
        "page": "64f0c1a2b3d4e5f601234567", "slug": "...", "title": "...", "version": 1,
        "language": "...", "at": "2027-01-01T10:00:00.000Z"
      }],
    "returnPolicy": {"enabled": true, "periodDays": 1, "statuses": ["..."], "exchanges": true},
    "language": "...", "createdAt": "2027-01-01T10:00:00.000Z",
    "updatedAt": "2027-01-01T10:00:00.000Z",
    "payment": {
      "method": "...", "label": "...", "labelEn": "...", "status": "...", "provider": "...",
      "cardBrand": "...", "cardLast4": "...", "paidAt": "2027-01-01T10:00:00.000Z", "started": true,
      "failureReason": "..."
    },
    "fulfillment": {
      "status": "...", "at": "2027-01-01T10:00:00.000Z", "courier": "...", "trackingNumber": "...",
      "trackingUrl": "...", "customerNote": "...", "dispatchedAt": "2027-01-01T10:00:00.000Z",
      "deliveredAt": "2027-01-01T10:00:00.000Z"
    },
    "notes": [], "reservationExpiresAt": "2027-01-01T10:00:00.000Z"
  }
}
```

### 13.3 `GET /api/payment-method-admin-list`

გადახდის მეთოდები და მათი მზადყოფნა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `payment-methods.view`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "code": "...", "name": "...", "nameEn": "...",
      "description": "...", "descriptionEn": "...", "instructions": "...", "instructionsEn": "...",
      "banks": ["..."], "deliveryMethods": [], "minAmount": null, "maxAmount": null,
      "currency": "...", "order": 1, "isActive": true, "__v": 1,
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
      "configured": true, "implemented": true, "issue": "...", "availableBanks": ["{…}"]
    }],
  "migrated": true
}
```

### 13.4 `PUT /api/payment-method-update/:id`

მეთოდის ტექსტი, პირობები და ჩართვა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `payment-methods.update`, `payment-methods.activate`, `payment-methods.deactivate`
- **დადასტურება:** ფანჯარა გამორთვისას
- **მისამართში:** `id`
- **შემოწმება:** :id არის კოდი - card, cod ან bank_transfer
- **შეცდომები:** 409 `CARD_DISABLED_BY_SERVER`, 409 `INSTRUCTIONS_REQUIRED`

**მოთხოვნა**

```json
{
  "name": "ბარათით", "nameEn": "Card", "description": "", "descriptionEn": "", "instructions": "",
  "instructionsEn": "", "banks": ["BOG", "TBC"], "deliveryMethods": [], "minAmount": null,
  "maxAmount": null, "order": 0, "isActive": true
}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "code": "...", "name": "...", "nameEn": "...",
  "description": "...", "descriptionEn": "...", "instructions": "...", "instructionsEn": "...",
  "banks": ["..."], "deliveryMethods": [], "minAmount": null, "maxAmount": 1, "currency": "...",
  "order": 1, "isActive": true, "__v": 1, "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "configured": true, "implemented": true, "issue": "...",
  "availableBanks": [{"id": "...", "name": "...", "latin": "...", "mode": "..."}]
}
```

### 13.5 `GET /api/transaction-list`

ტრანზაქციები ფილტრებით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `transactions.view`
- **პარამეტრები:** `search`, `status`, `method`, `provider`, `exceptions`, `from`, `to`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "kind": "...",
      "order": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "user": "64f0c1a2b3d4e5f601234567",
      "method": "...", "providerReference": "...", "currency": "...", "status": "...",
      "failure": "...", "origin": "...", "createdAt": "2027-01-01T10:00:00.000Z",
      "updatedAt": "2027-01-01T10:00:00.000Z", "paidAt": "2027-01-01T10:00:00.000Z", "expected": 1,
      "paid": 1, "refunded": 1, "refundPending": 1, "credited": 1, "refundable": 1,
      "canConfirm": true, "canSync": true, "creditSource": "64f0c1a2b3d4e5f601234567",
      "provider": "...", "mode": "...",
      "exception": {"type": "...", "at": "2027-01-01T10:00:00.000Z"},
      "manual": {
        "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...", "reason": "...",
        "at": "2027-01-01T10:00:00.000Z"
      }
    }],
  "total": 1, "page": 1, "pages": 1, "openExceptions": 1
}
```

### 13.6 `GET /api/transaction-details/:id`

ტრანზაქცია, ისტორია და დაბრუნებები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `transactions.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "kind": "...",
  "order": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "user": "64f0c1a2b3d4e5f601234567",
  "method": "...", "providerReference": "...", "currency": "...", "status": "...", "failure": "...",
  "history": [{"status": "...", "source": "...", "at": "2027-01-01T10:00:00.000Z", "from": "..."}],
  "origin": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "expected": 1, "paid": 1, "refunded": 1, "refundPending": 1, "credited": 1, "refundable": 1,
  "canConfirm": true, "canSync": true,
  "orderInfo": {
    "_id": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "totalPrice": 1,
    "customerInfo": {"firstName": "...", "lastName": "..."}, "payment": {"status": "..."},
    "status": "..."
  },
  "refunds": [], "callbacks": []
}
```

### 13.7 `GET /api/transaction-export`

ტრანზაქციების CSV ან XLSX.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `transactions.export`
- **ლიმიტი:** 20 მოთხოვნა 5 წუთში
- **პარამეტრები:** `search`, `status`, `method`, `provider`, `exceptions`, `from`, `to`, `format`

**პასუხი** 200: `text/csv`

### 13.8 `POST /api/transaction-confirm/:id`

საბანკო გადარიცხვის მიღების დადასტურება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `transactions.confirm`
- **დადასტურება:** პაროლი
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 400 `REASON_REQUIRED`, 409 `TRANSACTION_STATUS_CONFLICT`, 409 `MANUAL_NOT_ALLOWED`

**მოთხოვნა** (სავალდებულო: `reason`, `stepUp`)

```json
{"reason": "ამონაწერი ნანახია", "stepUp": {"password": "<staff password>"}}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "kind": "...",
  "order": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "user": "64f0c1a2b3d4e5f601234567",
  "method": "...", "providerReference": "...", "currency": "...", "status": "...", "failure": "...",
  "history": [{"status": "...", "source": "...", "at": "2027-01-01T10:00:00.000Z", "from": "..."}],
  "origin": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "manual": {
    "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...", "reason": "...",
    "at": "2027-01-01T10:00:00.000Z"
  },
  "paidAt": "2027-01-01T10:00:00.000Z", "expected": 1, "paid": 1, "refunded": 1, "refundPending": 1,
  "credited": 1, "refundable": 1, "canConfirm": true, "canSync": true
}
```

### 13.9 `POST /api/transaction-sync/:id`

სტატუსის გადამოწმება პროვაიდერთან.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `transactions.sync`
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "result": "...",
  "transaction": {
    "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "kind": "...",
    "order": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "user": "64f0c1a2b3d4e5f601234567",
    "method": "...", "provider": "...", "mode": "...", "providerReference": "...", "currency": "...",
    "status": "...", "failure": "...",
    "history": [{"status": "...", "source": "...", "at": "2027-01-01T10:00:00.000Z", "from": "..."}],
    "origin": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
    "expected": 1, "paid": 1, "refunded": 1, "refundPending": 1, "credited": 1, "refundable": 1,
    "canConfirm": true, "canSync": true
  }
}
```

### 13.10 `POST /api/transaction-exception-resolve/:id`

გამონაკლისის დახურვა მიზეზით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `transactions.exceptions.resolve`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 409 `EXCEPTION_CLOSED`

**მოთხოვნა** (სავალდებულო: `resolution`)

```json
{"resolution": "..."}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "kind": "...",
  "order": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "user": "64f0c1a2b3d4e5f601234567",
  "method": "...", "provider": "...", "mode": "...", "providerReference": "...", "currency": "...",
  "status": "...", "failure": "...",
  "history": [{"status": "...", "source": "...", "at": "2027-01-01T10:00:00.000Z", "from": "..."}],
  "origin": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "paidAt": "2027-01-01T10:00:00.000Z",
  "exception": {
    "type": "...", "at": "2027-01-01T10:00:00.000Z", "resolution": "...",
    "resolvedAt": "2027-01-01T10:00:00.000Z", "resolvedBy": "64f0c1a2b3d4e5f601234567",
    "resolvedByName": "..."
  },
  "expected": 1, "paid": 1, "refunded": 1, "refundPending": 1, "credited": 1, "refundable": 1,
  "canConfirm": true, "canSync": true
}
```

### 13.11 `GET /api/refund-list`

თანხის დაბრუნებები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `refunds.view`
- **პარამეტრები:** `search`, `status`, `from`, `to`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "order": "64f0c1a2b3d4e5f601234567",
      "orderNumber": "...", "transaction": "64f0c1a2b3d4e5f601234567",
      "returnRequest": "64f0c1a2b3d4e5f601234567", "returnNumber": "...",
      "user": "64f0c1a2b3d4e5f601234567", "channel": "...", "currency": "...", "reason": "...",
      "status": "...", "providerReference": "...", "failure": "...", "history": ["{…}"],
      "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
      "completedAt": "2027-01-01T10:00:00.000Z",
      "confirmedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "...", "at": "2027-01-01T10:00:00.000Z"},
      "amount": 1, "delivery": 1, "other": 1, "items": ["{…}"]
    }],
  "total": 1, "page": 1, "pages": 1
}
```

### 13.12 `GET /api/refund-details/:id`

ერთი დაბრუნება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `refunds.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "confirmedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "...", "at": "2027-01-01T10:00:00.000Z"},
  "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "order": "64f0c1a2b3d4e5f601234567",
  "orderNumber": "...", "transaction": "64f0c1a2b3d4e5f601234567",
  "returnRequest": "64f0c1a2b3d4e5f601234567", "returnNumber": "...",
  "user": "64f0c1a2b3d4e5f601234567", "channel": "...", "currency": "...", "reason": "...",
  "status": "...", "providerReference": "...", "failure": "...",
  "history": [{"status": "...", "staffName": "...", "at": "2027-01-01T10:00:00.000Z", "from": "..."}],
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "completedAt": "2027-01-01T10:00:00.000Z", "amount": 1, "delivery": 1, "other": 1,
  "items": [{"line": 1, "name": "...", "sku": "...", "quantity": 1, "amountMinor": 1, "amount": 1}]
}
```

### 13.13 `GET /api/refund-options/:orderId`

რა და რამდენი შეიძლება დაბრუნდეს შეკვეთიდან.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `refunds.create`
- **მისამართში:** `orderId`

**პასუხი** 200

```json
{
  "transactions": [{
      "id": "64f0c1a2b3d4e5f601234567", "number": "...", "method": "...", "mode": null, "kind": "...",
      "exception": null, "paid": 9.9, "refundable": 9.9
    }],
  "items": [{
      "line": 1, "name": "...", "variantLabel": "...", "sku": "...", "purchased": 1, "available": 1,
      "units": [9.9]
    }],
  "delivery": 1
}
```

### 13.14 `POST /api/refund-create/:orderId`

სრული ან ნაწილობრივი დაბრუნების შექმნა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `refunds.create`
- **დადასტურება:** პაროლი
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `orderId`
- **შემოწმება:** მინიმუმ ერთი თანხა უნდა იყოს: items, delivery ან other. ნაშთზე მეტი თანხა უარყოფილია (REFUND_EXCEEDS)
- **შეცდომები:** 409 `RETURN_NOT_INSPECTED`, 409 `REFUND_EXCEEDS`, 409 `REFUND_DELIVERY`, 400 `AMOUNT_INVALID`

**მოთხოვნა** (სავალდებულო: `transactionId`, `reason`, `idempotencyKey`, `stepUp`)

```json
{
  "transactionId": "64f0c1a2b3d4e5f601234567", "items": [{"line": 0, "quantity": 1}], "delivery": 0,
  "other": 0, "reason": "...", "returnId": "64f0c1a2b3d4e5f601234567",
  "idempotencyKey": "3f1c9a52-7b1e-4c0d-9d55-0a1b2c3d4e5f",
  "stepUp": {"password": "<staff password>"}
}
```

**პასუხი** 201

```json
{
  "number": "...", "order": "64f0c1a2b3d4e5f601234567", "orderNumber": "...",
  "transaction": "64f0c1a2b3d4e5f601234567", "returnRequest": "64f0c1a2b3d4e5f601234567",
  "returnNumber": "...", "user": "64f0c1a2b3d4e5f601234567", "channel": "...", "currency": "...",
  "reason": "...", "status": "...", "providerReference": "...", "failure": "...",
  "history": [{"status": "...", "staffName": "...", "at": "2027-01-01T10:00:00.000Z"}],
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "amount": 9.9, "delivery": 1, "other": 1,
  "items": [{"line": 1, "name": "...", "sku": "...", "quantity": 1, "amountMinor": 1, "amount": 9.9}]
}
```

### 13.15 `POST /api/refund-confirm/:id`

ხელით გადარიცხული თანხის დადასტურება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `refunds.confirm`
- **დადასტურება:** პაროლი
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 400 `REFERENCE_REQUIRED`, 409 `REFUND_STATUS_CONFLICT`

**მოთხოვნა** (სავალდებულო: `reference`, `stepUp`)

```json
{"reference": "<bank reference>", "stepUp": {"password": "<staff password>"}}
```

**პასუხი** 200

```json
{
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "confirmedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "...", "at": "2027-01-01T10:00:00.000Z"},
  "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "order": "64f0c1a2b3d4e5f601234567",
  "orderNumber": "...", "transaction": "64f0c1a2b3d4e5f601234567",
  "returnRequest": "64f0c1a2b3d4e5f601234567", "returnNumber": "...",
  "user": "64f0c1a2b3d4e5f601234567", "channel": "...", "currency": "...", "reason": "...",
  "status": "...", "providerReference": "...", "failure": "...",
  "history": [{"status": "...", "staffName": "...", "at": "2027-01-01T10:00:00.000Z", "from": "..."}],
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "completedAt": "2027-01-01T10:00:00.000Z", "amount": 9.9, "delivery": 1, "other": 1,
  "items": [{"line": 1, "name": "...", "sku": "...", "quantity": 1, "amountMinor": 1, "amount": 9.9}]
}
```

### 13.16 `POST /api/refund-cancel/:id`

დაუსრულებელი დაბრუნების გაუქმება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `refunds.cancel`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**მოთხოვნა** (სავალდებულო: `reason`)

```json
{"reason": "..."}
```

**პასუხი** 200

```json
{
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "confirmedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "...", "at": "2027-01-01T10:00:00.000Z"},
  "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "order": "64f0c1a2b3d4e5f601234567",
  "orderNumber": "...", "transaction": "64f0c1a2b3d4e5f601234567", "user": "64f0c1a2b3d4e5f601234567",
  "channel": "...", "currency": "...", "reason": "...", "status": "...", "providerReference": "...",
  "failure": "...",
  "history": [{"status": "...", "staffName": "...", "at": "2027-01-01T10:00:00.000Z", "from": "..."}],
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "amount": 1,
  "delivery": 1, "other": 1, "items": []
}
```

## 14. დაბრუნება და გაცვლა

### 14.1 `GET /api/return-options/:orderId`

რა შეიძლება დაბრუნდეს შეკვეთიდან და რატომ არა.

- **წვდომა:** კლიენტის სესია
- **მისამართში:** `orderId`

**პასუხი** 200

```json
{
  "order": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "eligible": true, "reason": null,
  "deadline": "2027-01-01T10:00:00.000Z", "periodDays": 1, "exchanges": true,
  "items": [{
      "line": 1, "product": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...",
      "variantLabel": "...", "variantLabelEn": "...", "image": "...", "purchased": 1,
      "excluded": true, "available": 1
    }],
  "reasons": [{"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "requiresComment": true}],
  "instructions": "...", "instructionsEn": "..."
}
```

### 14.2 `POST /api/return-create/:orderId`

დაბრუნების ან გაცვლის მოთხოვნა.

- **წვდომა:** კლიენტის სესია
- **ლიმიტი:** 20 მოთხოვნა 60 წუთში
- **მისამართში:** `orderId`
- **შემოწმება:** type: return ან exchange. comment სავალდებულოა, თუ მიზეზი მას ითხოვს
- **შეცდომები:** 409 `RETURN_STATUS`, 409 `RETURN_QUANTITY`, 400 `RETURN_ITEMS_INVALID`, 409 `RETURN_EXPIRED`, 409 `RETURN_NOTHING_LEFT`, 403 `FEATURE_DISABLED`

**მოთხოვნა** (სავალდებულო: `type`, `reasonId`, `items`)

```json
{
  "type": "return", "reasonId": "64f0c1a2b3d4e5f601234567", "comment": "",
  "items": [{"line": 0, "quantity": 1}], "images": ["64f0c1a2b3d4e5f601234567"],
  "idempotencyKey": "3f1c9a52-7b1e-4c0d-9d55-0a1b2c3d4e5f"
}
```

**პასუხი** 201

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "order": "64f0c1a2b3d4e5f601234567",
  "orderNumber": "...", "type": "...", "status": "...", "reason": {"name": "...", "nameEn": "..."},
  "comment": "...", "images": ["64f0c1a2b3d4e5f601234567"], "createdAt": "2027-01-01T10:00:00.000Z",
  "items": [{
      "line": 1, "name": "...", "nameEn": "...", "variantLabel": "...", "variantLabelEn": "...",
      "image": "...", "quantity": 1, "value": 9.9
    }],
  "statusHistory": [{"status": "...", "at": "2027-01-01T10:00:00.000Z"}], "notes": [],
  "exchange": null, "canCancel": true
}
```

### 14.3 `GET /api/return-list`

საკუთარი მოთხოვნები.

- **წვდომა:** კლიენტის სესია
- **პარამეტრები:** `status`, `page`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "order": "64f0c1a2b3d4e5f601234567",
      "orderNumber": "...", "type": "...", "status": "...",
      "reason": {"name": "...", "nameEn": "..."}, "comment": "...", "images": [],
      "createdAt": "2027-01-01T10:00:00.000Z", "items": ["{…}"], "statusHistory": ["{…}"],
      "notes": [], "exchange": null, "canCancel": true
    }],
  "total": 1, "page": 1, "pages": 1
}
```

### 14.4 `GET /api/return-details/:id`

ერთი მოთხოვნა.

- **წვდომა:** კლიენტის სესია
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "order": "64f0c1a2b3d4e5f601234567",
  "orderNumber": "...", "type": "...", "status": "...", "reason": {"name": "...", "nameEn": "..."},
  "comment": "...", "images": [], "createdAt": "2027-01-01T10:00:00.000Z",
  "items": [{
      "line": 1, "name": "...", "nameEn": "...", "variantLabel": "...", "variantLabelEn": "...",
      "image": "...", "quantity": 1, "value": 1
    }],
  "statusHistory": [{"status": "...", "at": "2027-01-01T10:00:00.000Z", "reason": "..."}],
  "notes": [], "exchange": null, "canCancel": true,
  "refunds": [{"amount": 1, "status": "...", "completedAt": "2027-01-01T10:00:00.000Z"}]
}
```

### 14.5 `POST /api/return-cancel/:id`

მოთხოვნის გაუქმება განხილვამდე.

- **წვდომა:** კლიენტის სესია
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "order": "64f0c1a2b3d4e5f601234567",
  "orderNumber": "...", "type": "...", "status": "...", "reason": {"name": "...", "nameEn": "..."},
  "comment": "...", "images": [], "createdAt": "2027-01-01T10:00:00.000Z",
  "items": [{
      "line": 1, "name": "...", "nameEn": "...", "variantLabel": "...", "variantLabelEn": "...",
      "image": "...", "quantity": 1, "value": 1
    }],
  "statusHistory": [{"status": "...", "at": "2027-01-01T10:00:00.000Z"}], "notes": [],
  "exchange": null, "canCancel": true
}
```

### 14.6 `POST /api/return-image-upload`

პირადი ფოტოს ატვირთვა.

- **წვდომა:** კლიენტის სესია
- **ლიმიტი:** 20 მოთხოვნა 60 წუთში
- **მოთხოვნა:** სხეული: სურათის ბაიტები (Content-Type: image/*)
- **შეცდომები:** 400 `IMAGE_INVALID`

**პასუხი** 201

```json
{"id": "64f0c1a2b3d4e5f601234567"}
```

### 14.7 `GET /api/return-image/:id`

საკუთარი პირადი ფოტო.

- **წვდომა:** კლიენტის სესია
- **მისამართში:** `id`

**პასუხი** 200: `image/webp`

### 14.8 `GET /api/return-admin-list`

მოთხოვნები პანელში.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `returns.view`
- **პარამეტრები:** `search`, `status`, `type`, `from`, `to`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "order": "64f0c1a2b3d4e5f601234567",
      "orderNumber": "...",
      "user": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "..."},
      "type": "...", "items": ["{…}"],
      "reason": {"id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "..."}, "status": "...",
      "createdAt": "2027-01-01T10:00:00.000Z"
    }],
  "total": 1, "page": 1, "pages": 1
}
```

### 14.9 `GET /api/return-admin-details/:id`

მოთხოვნა და დასაშვები მოქმედებები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `returns.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "reason": {"id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "order": "64f0c1a2b3d4e5f601234567",
  "orderNumber": "...",
  "user": {
    "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
    "email": "user@example.com", "phone": "..."
  },
  "type": "...",
  "items": [{
      "line": 1, "product": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567",
      "name": "...", "nameEn": "...", "variantLabel": "...", "variantLabelEn": "...", "sku": "...",
      "image": "...", "quantity": 1, "valueMinor": 1, "value": 9.9, "disposition": "...",
      "inspectionNote": "...", "restockedAt": "2027-01-01T10:00:00.000Z"
    }],
  "comment": "...", "images": [], "status": "...",
  "statusHistory": [{
      "status": "...", "actor": "...", "at": "2027-01-01T10:00:00.000Z", "from": "...",
      "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...", "reason": "..."
    }],
  "policy": {"periodDays": 1, "deadline": "2027-01-01T10:00:00.000Z"}, "notes": [],
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "exchange": null,
  "allowedTransitions": ["..."], "canInspect": true, "canExchange": true, "canRefund": true,
  "refunds": [{
      "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "order": "64f0c1a2b3d4e5f601234567",
      "orderNumber": "...", "transaction": "64f0c1a2b3d4e5f601234567",
      "returnRequest": "64f0c1a2b3d4e5f601234567", "returnNumber": "...",
      "user": "64f0c1a2b3d4e5f601234567", "channel": "...", "currency": "...", "reason": "...",
      "status": "...", "providerReference": "...", "failure": "...", "history": ["{…}"],
      "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "amount": 9.9,
      "delivery": 1, "other": 1, "items": ["{…}"]
    }]
}
```

### 14.10 `GET /api/return-admin-image/:id`

კლიენტის ფოტო თანამშრომლისთვის.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `returns.view`
- **მისამართში:** `id`

**პასუხი** 200: `image/webp`

### 14.11 `PUT /api/return-status-update/:id`

მოთხოვნის ეტაპის შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `returns.review`, `returns.approve`, `returns.reject`, `returns.receive`, `returns.complete`
- **დადასტურება:** ფანჯარა უარყოფისა და გაუქმებისას
- **მისამართში:** `id`
- **შემოწმება:** reason სავალდებულოა უარყოფისას
- **შეცდომები:** 400 `REASON_REQUIRED`, 409 `INVALID_RETURN_TRANSITION`

**მოთხოვნა** (სავალდებულო: `status`)

```json
{"status": "approved", "reason": ""}
```

**პასუხი** 200

```json
{
  "reason": {"id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "order": "64f0c1a2b3d4e5f601234567",
  "orderNumber": "...",
  "user": {
    "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
    "email": "user@example.com", "phone": "..."
  },
  "type": "...",
  "items": [{
      "line": 1, "product": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567",
      "name": "...", "nameEn": "...", "variantLabel": "...", "variantLabelEn": "...", "sku": "...",
      "image": "...", "quantity": 1, "valueMinor": 1, "value": 9.9, "disposition": "...",
      "inspectionNote": "..."
    }],
  "comment": "...", "images": [], "status": "...",
  "statusHistory": [{
      "status": "...", "actor": "...", "at": "2027-01-01T10:00:00.000Z", "from": "...",
      "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...", "reason": "..."
    }],
  "policy": {"periodDays": 1, "deadline": "2027-01-01T10:00:00.000Z"}, "notes": [],
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "exchange": null,
  "allowedTransitions": ["..."], "canInspect": true, "canExchange": true, "canRefund": true,
  "refunds": []
}
```

### 14.12 `POST /api/return-inspect/:id`

საქონლის მდგომარეობა და მარაგში დაბრუნება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `returns.receive`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შემოწმება:** disposition: sellable, damaged ან none - ყოველ ხაზზე. sellable-ს returns.restock სჭირდება
- **შეცდომები:** 400 `DISPOSITION_REQUIRED`, 409 `RETURN_STATUS_CONFLICT`

**მოთხოვნა** (სავალდებულო: `items`)

```json
{"items": [{"line": 0, "disposition": "sellable", "note": ""}]}
```

**პასუხი** 200

```json
{
  "reason": {"id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "order": "64f0c1a2b3d4e5f601234567",
  "orderNumber": "...",
  "user": {
    "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
    "email": "user@example.com", "phone": "..."
  },
  "type": "...",
  "items": [{
      "line": 1, "product": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567",
      "name": "...", "nameEn": "...", "variantLabel": "...", "variantLabelEn": "...", "sku": "...",
      "image": "...", "quantity": 1, "valueMinor": 1, "disposition": "...", "inspectionNote": "...",
      "restockedAt": "2027-01-01T10:00:00.000Z", "value": 9.9
    }],
  "comment": "...", "images": [], "status": "...",
  "statusHistory": [{
      "status": "...", "actor": "...", "at": "2027-01-01T10:00:00.000Z", "from": "...",
      "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...", "reason": "..."
    }],
  "policy": {"periodDays": 1, "deadline": "2027-01-01T10:00:00.000Z"}, "notes": [],
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "exchange": null,
  "allowedTransitions": ["..."], "canInspect": true, "canExchange": true, "canRefund": true,
  "refunds": [], "untracked": []
}
```

### 14.13 `POST /api/return-note-create/:id`

შენიშვნა მოთხოვნაზე.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `returns.notes.manage`
- **მისამართში:** `id`

**მოთხოვნა** (სავალდებულო: `text`, `visibility`)

```json
{"text": "...", "visibility": "internal"}
```

**პასუხი** 200

```json
{
  "reason": {"id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "order": "64f0c1a2b3d4e5f601234567",
  "orderNumber": "...",
  "user": {
    "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
    "email": "user@example.com", "phone": "..."
  },
  "type": "...",
  "items": [{
      "line": 1, "product": "64f0c1a2b3d4e5f601234567", "variantId": null, "name": "...",
      "nameEn": "...", "variantLabel": "...", "variantLabelEn": "...", "sku": "...", "image": "...",
      "quantity": 1, "valueMinor": 1, "value": 1
    }],
  "comment": "...", "images": [], "status": "...",
  "statusHistory": [{"status": "...", "actor": "...", "at": "2027-01-01T10:00:00.000Z"}],
  "policy": {"periodDays": 1, "deadline": "2027-01-01T10:00:00.000Z"},
  "notes": [{
      "text": "...", "visibility": "...", "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...",
      "at": "2027-01-01T10:00:00.000Z", "_id": "64f0c1a2b3d4e5f601234567"
    }],
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "exchange": null,
  "allowedTransitions": ["..."], "canInspect": true, "canExchange": true, "canRefund": true,
  "refunds": []
}
```

### 14.14 `POST /api/return-exchange-quote/:id`

გაცვლის სხვაობის გამოთვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `returns.exchange`
- **მისამართში:** `id`

**მოთხოვნა** (სავალდებულო: `items`)

```json
{
  "items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567", "quantity": 1}]
}
```

**პასუხი** 200

```json
{
  "lines": [{
      "productId": "64f0c1a2b3d4e5f601234567", "variantId": null, "quantity": 1, "available": 1,
      "issue": null, "name": "...", "nameEn": "...", "slug": "...", "sku": "...",
      "variantLabel": "...", "variantLabelEn": "...", "image": "...", "price": 1, "oldPrice": null,
      "category": "64f0c1a2b3d4e5f601234567", "compatibleProducts": [], "stockTracked": true
    }],
  "credit": 1, "total": 1, "difference": 1
}
```

### 14.15 `POST /api/return-exchange-create/:id`

ჩანაცვლების შეკვეთის შექმნა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `returns.exchange`
- **დადასტურება:** პაროლი
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `id`
- **შემოწმება:** paymentMethod საჭიროა მხოლოდ დადებითი სხვაობისას
- **შეცდომები:** 409 `PRICE_CHANGED`, 409 `CREDIT_EXCEEDS`

**მოთხოვნა** (სავალდებულო: `items`, `stepUp`)

```json
{
  "items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567", "quantity": 1}],
  "paymentMethod": "cod", "expectedDifference": 0, "stepUp": {"password": "<staff password>"}
}
```

**პასუხი** 201

```json
{
  "reason": {"id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "number": "...", "order": "64f0c1a2b3d4e5f601234567",
  "orderNumber": "...",
  "user": {
    "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
    "email": "user@example.com", "phone": "..."
  },
  "type": "...",
  "items": [{
      "line": 1, "product": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567",
      "name": "...", "nameEn": "...", "variantLabel": "...", "variantLabelEn": "...", "sku": "...",
      "image": "...", "quantity": 1, "valueMinor": 1, "disposition": "...", "inspectionNote": "...",
      "restockedAt": "2027-01-01T10:00:00.000Z", "value": 1
    }],
  "comment": "...", "images": [], "status": "...",
  "statusHistory": [{
      "status": "...", "actor": "...", "at": "2027-01-01T10:00:00.000Z", "from": "...",
      "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...", "reason": "..."
    }],
  "policy": {"periodDays": 1, "deadline": "2027-01-01T10:00:00.000Z"}, "notes": [],
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "exchange": {
    "order": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "differenceMinor": 1, "creditMinor": 1,
    "difference": 1, "credit": 1
  },
  "allowedTransitions": ["..."], "canInspect": true, "canExchange": true, "canRefund": true,
  "refunds": []
}
```

## 15. შეტყობინებები

### 15.1 `GET /api/notification-list`

საკუთარი შეტყობინებები.

- **წვდომა:** კლიენტის სესია
- **პარამეტრები:** `unread`, `page`, `limit`, `archive`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "body": "...", "bodyEn": "...",
      "createdAt": "2027-01-01T10:00:00.000Z", "event": "...",
      "link": {"type": "...", "id": "64f0c1a2b3d4e5f601234567"}, "readAt": null, "severity": "...",
      "title": "...", "titleEn": "..."
    }],
  "total": 1, "unread": 1, "page": 1, "pages": 1
}
```

### 15.2 `GET /api/notification-count`

წაუკითხავის რაოდენობა.

- **წვდომა:** კლიენტის სესია

**პასუხი** 200

```json
{"unread": 1}
```

### 15.3 `POST /api/notification-read/:id`

ერთის წაკითხულად მონიშვნა.

- **წვდომა:** კლიენტის სესია
- **მისამართში:** `id`

**პასუხი** 200

```json
{"unread": 1}
```

### 15.4 `POST /api/notification-read-all`

ყველას წაკითხულად მონიშვნა.

- **წვდომა:** კლიენტის სესია

**პასუხი** 200

```json
{"unread": 1}
```

### 15.5 `GET /api/admin-notification-list`

თანამშრომლის შეტყობინებები უფლებების მიხედვით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `orders.view`, `transactions.view`, `returns.view`, `refunds.view`, `inventory.view`, `notifications.history.view`
- **პარამეტრები:** `unread`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "body": "...", "bodyEn": "...",
      "createdAt": "2027-01-01T10:00:00.000Z", "event": "...",
      "link": {"type": "...", "id": "64f0c1a2b3d4e5f601234567"}, "severity": "...", "title": "...",
      "titleEn": "...", "read": true
    }],
  "total": 1, "unread": 1, "page": 1, "pages": 1
}
```

### 15.6 `POST /api/admin-notification-read`

ერთის ან ყველას წაკითხულად მონიშვნა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `orders.view`, `transactions.view`, `returns.view`, `refunds.view`, `inventory.view`, `notifications.history.view`
- **შემოწმება:** id-ის გარეშე ყველა ხილული შეტყობინება ინიშნება

**მოთხოვნა**

```json
{"id": "64f0c1a2b3d4e5f601234567"}
```

**პასუხი** 200

```json
{"unread": 1}
```

### 15.7 `GET /api/notification-template-list`

მოვლენები, არხები და შაბლონების მდგომარეობა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `notifications.view`

**პასუხი** 200

```json
{
  "channels": {"in_app": {"ka": "...", "en": "..."}, "email": {"ka": "...", "en": "..."}, "sms": {"ka": "...", "en": "..."}},
  "smsAvailable": true,
  "events": [{"event": "...", "ka": "...", "en": "...", "category": "...", "channels": ["{…}"]}],
  "protected": [{"event": "...", "ka": "...", "en": "..."}]
}
```

### 15.8 `GET /api/notification-template-details`

შაბლონი, ცვლადები და ისტორია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `notifications.view`
- **პარამეტრები:** `event*`, `channel*`

**პასუხი** 200

```json
{
  "event": "...", "channel": "...", "subject": "...", "subjectEn": "...", "body": "...",
  "bodyEn": "...", "isActive": true, "version": 1, "isDefault": true, "history": [],
  "placeholders": [{"name": "...", "ka": "...", "en": "...", "sample": "..."}], "eventKa": "...",
  "eventEn": "...",
  "defaults": {"subject": "...", "subjectEn": "...", "body": "...", "bodyEn": "..."}
}
```

### 15.9 `PUT /api/notification-template-update`

შაბლონის შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `notifications.templates.update`
- **შემოწმება:** უცნობი {ცვლადი} უარყოფილია; subject SMS-ს არ აქვს
- **შეცდომები:** 400 `PLACEHOLDER_UNKNOWN`, 400 `PLACEHOLDER_INVALID`, 409 `TEMPLATE_CONFLICT`

**მოთხოვნა** (სავალდებულო: `event`, `channel`, `body`)

```json
{
  "event": "order.shipped", "channel": "email", "subject": "...", "subjectEn": "...", "body": "...",
  "bodyEn": "...", "isActive": true, "version": 1
}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "channel": "...", "event": "...", "__v": 1, "body": "...",
  "bodyEn": "...", "createdAt": "2027-01-01T10:00:00.000Z",
  "history": [{
      "version": 1, "subject": "...", "subjectEn": "...", "body": "...", "bodyEn": "...",
      "isActive": true, "at": "2027-01-01T10:00:00.000Z", "name": "..."
    }],
  "isActive": true, "subject": "...", "subjectEn": "...", "updatedAt": "2027-01-01T10:00:00.000Z",
  "updatedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."}, "version": 1,
  "placeholders": [{"name": "...", "ka": "...", "en": "...", "sample": "..."}], "eventKa": "...",
  "eventEn": "...",
  "defaults": {"subject": "...", "subjectEn": "...", "body": "...", "bodyEn": "..."}
}
```

### 15.10 `POST /api/notification-template-reset`

საწყისი ტექსტის აღდგენა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `notifications.templates.update`
- **დადასტურება:** დადასტურების ფანჯარა

**მოთხოვნა** (სავალდებულო: `event`, `channel`)

```json
{"event": "order.shipped", "channel": "email", "version": 1}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "channel": "...", "event": "...", "__v": 1, "body": "...",
  "bodyEn": "...", "createdAt": "2027-01-01T10:00:00.000Z",
  "history": [{
      "version": 1, "subject": "...", "subjectEn": "...", "body": "...", "bodyEn": "...",
      "isActive": true, "at": "2027-01-01T10:00:00.000Z", "name": "..."
    }],
  "isActive": true, "subject": "...", "subjectEn": "...", "updatedAt": "2027-01-01T10:00:00.000Z",
  "updatedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."}, "version": 1,
  "placeholders": [{"name": "...", "ka": "...", "en": "...", "sample": "..."}], "eventKa": "...",
  "eventEn": "...",
  "defaults": {"subject": "...", "subjectEn": "...", "body": "...", "bodyEn": "..."}
}
```

### 15.11 `POST /api/notification-template-preview`

ნიმუში გამოგონილი მონაცემებით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `notifications.view`

**მოთხოვნა** (სავალდებულო: `event`, `channel`, `body`)

```json
{"event": "order.shipped", "channel": "email", "subject": "...", "body": "...", "language": "en"}
```

**პასუხი** 200

```json
{"subject": "...", "body": "...", "html": "..."}
```

### 15.12 `GET /api/notification-delivery-list`

წერილებისა და SMS-ის გაგზავნის ისტორია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `notifications.history.view`
- **პარამეტრები:** `search`, `status`, `channel`, `event`, `page`, `limit`, `category`

**პასუხი** 200

```json
{
  "items": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "__v": 0, "attempts": 1, "category": "...",
      "channel": "in_app", "createdAt": "2027-01-01T10:00:00.000Z", "error": "",
      "event": "cart.reminder", "language": "...", "manualRetries": 1,
      "nextAttemptAt": "2027-01-01T10:00:00.000Z", "orderNumber": "", "recipient": "",
      "returnNumber": "", "status": "sent", "templateVersion": 1,
      "updatedAt": "2027-01-01T10:00:00.000Z", "lastAttemptAt": "2027-01-01T10:00:00.000Z",
      "sentAt": "2027-01-01T10:00:00.000Z", "eventKa": "...", "eventEn": "...", "canRetry": false
    }
  ],
  "total": 1, "page": 1, "pages": 1, "maxAttempts": 1
}
```

### 15.13 `POST /api/notification-delivery-retry/:id`

წარუმატებელი გაგზავნის გამეორება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `notifications.history.retry`
- **მისამართში:** `id`
- **შეცდომები:** 409 `DELIVERY_NOT_FAILED`

**პასუხი** 200

```json
{"status": "..."}
```

## 16. კლიენტები

### 16.1 `GET /api/customer-list`

კლიენტები გვერდებად. `page`-ის გარეშე პასუხი ძველი ფორმატის სრული სიაა, მასივი. ჭდესა და სეგმენტს `crm.view` სჭირდება; შეკვეთების მაჩვენებელი `orders.view`-ით ჩანს.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `customers.view`
- **პარამეტრები:** `page`, `limit`, `search`, `status`, `from`, `to`, `tag`, `segment`, `sort`

**პასუხი** 200

```json
{
  "items": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
      "email": "user@example.com", "phone": "...", "phoneVerified": true, "isActive": true,
      "createdAt": "2027-01-01T10:00:00.000Z", "lastActiveAt": "2027-01-01T10:00:00.000Z",
      "tags": [{"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "color": "red"}],
      "orders": 1, "value": 1, "lastPurchase": "2027-01-01T10:00:00.000Z"
    }
  ],
  "total": 1, "page": 1, "pages": 1
}
```

### 16.2 `GET /api/customer-export`

კლიენტების CSV.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `customers.export`
- **ლიმიტი:** 20 მოთხოვნა 5 წუთში
- **პარამეტრები:** `search`, `status`, `from`, `to`
- **შეცდომები:** 404 `EXPORT_EMPTY`

**პასუხი** 200: `text/csv`

### 16.3 `GET /api/customer-details/:id`

კლიენტი და მისი შეკვეთები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `customers.details.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
  "email": "user@example.com", "phone": "...", "phoneVerified": true, "avatar": "...",
  "isActive": true, "address": {"city": "...", "street": "...", "postalCode": "..."}, "addresses": [],
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "orders": [{
      "_id": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "totalPrice": 1, "status": "...",
      "createdAt": "2027-01-01T10:00:00.000Z"
    }],
  "orderCount": 1
}
```

### 16.4 `PUT /api/customer-status-update/:id`

ანგარიშის ჩართვა ან დაბლოკვა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `customers.activate`, `customers.deactivate`
- **დადასტურება:** ფანჯარა გათიშვისას
- **მისამართში:** `id`

**მოთხოვნა** (სავალდებულო: `isActive`)

```json
{"isActive": false}
```

**პასუხი** 200

```json
{"_id": "64f0c1a2b3d4e5f601234567", "isActive": true}
```

## 17. თანამშრომლები, როლები და აუდიტი

### 17.1 `GET /api/admin-user-list`

თანამშრომლების სია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `staff.view`

**პასუხი** 200

```json
[{
    "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
    "email": "user@example.com",
    "role": {
      "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...",
      "isActive": true, "isDeleted": true, "isSystem": true, "isProtected": true
    },
    "isActive": true, "mustChangePassword": true, "mfaEnabled": true,
    "createdBy": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "..."},
    "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z"
  }]
```

### 17.2 `GET /api/admin-user-details/:id`

თანამშრომელი და მისი სესიები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `staff.details.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
  "email": "user@example.com",
  "role": {
    "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...", "isActive": true,
    "isDeleted": true, "isSystem": true, "isProtected": true
  },
  "isActive": true, "mustChangePassword": true, "mfaEnabled": true, "createdBy": null,
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "sessions": [{"ip": "...", "userAgent": "...", "createdAt": "2027-01-01T10:00:00.000Z"}],
  "trustedDevices": 1,
  "activity": [{
      "_id": "64f0c1a2b3d4e5f601234567", "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...",
      "action": "...", "target": "...", "details": "...", "result": "...",
      "createdAt": "2027-01-01T10:00:00.000Z"
    }],
  "confirmations": {
    "roleChange": "...", "activate": "...", "deactivate": "...", "delete": "...",
    "passwordReset": "...", "passwordExpire": "...", "sessionsRevoke": "..."
  },
  "mfaLastVerifiedAt": "2027-01-01T10:00:00.000Z", "lastLoginAt": "2027-01-01T10:00:00.000Z"
}
```

### 17.3 `POST /api/admin-user-create`

ანგარიშის შექმნა დროებითი პაროლით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `staff.create`, `staff.role.assign`
- **დადასტურება:** პაროლი, თუ მინიჭებული როლი მგრძნობიარეა
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **შეცდომები:** 400 `ROLE_INVALID`, 409 `ROLE_INACTIVE`

**მოთხოვნა** (სავალდებულო: `firstName`, `email`, `password`, `roleId`)

```json
{
  "firstName": "Example", "lastName": "Staff", "email": "staff@example.com",
  "password": "<temporary password>", "roleId": "64f0c1a2b3d4e5f601234567", "isActive": true,
  "stepUp": {"password": "<staff password>"}
}
```

**პასუხი** 201

```json
{
  "firstName": "...", "lastName": "...", "email": "user@example.com",
  "role": {
    "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...", "isActive": true,
    "isDeleted": true, "isSystem": true, "isProtected": true
  },
  "isActive": true, "mustChangePassword": true, "mfaEnabled": true,
  "createdBy": "64f0c1a2b3d4e5f601234567", "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z"
}
```

### 17.4 `PUT /api/admin-user-update/:id`

სახელი და ელ. ფოსტა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `staff.update`
- **დადასტურება:** პაროლი, თუ პრივილეგირებული ანგარიშის ელ. ფოსტა იცვლება
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 403 `STAFF_PROTECTED`

**მოთხოვნა**

```json
{
  "firstName": "Example", "lastName": "Staff", "email": "staff@example.com",
  "stepUp": {"password": "<staff password>"}
}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
  "email": "user@example.com",
  "role": {
    "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...", "isActive": true,
    "isDeleted": true, "isSystem": true, "isProtected": true
  },
  "isActive": true, "mustChangePassword": true, "mfaEnabled": true, "createdBy": null,
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z"
}
```

### 17.5 `PUT /api/admin-user-role-update/:id`

როლის შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `staff.role.assign`
- **დადასტურება:** პაროლი, თუ ძველი ან ახალი როლი მგრძნობიარეა, სხვა შემთხვევაში ფანჯარა
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 400 `ROLE_INVALID`, 409 `LAST_ADMIN`, 409 `OWN_ACCOUNT`, 409 `ROLE_INACTIVE`

**მოთხოვნა** (სავალდებულო: `roleId`)

```json
{"roleId": "64f0c1a2b3d4e5f601234567", "stepUp": {"password": "<staff password>"}}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
  "email": "user@example.com",
  "role": {
    "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...", "isActive": true,
    "isDeleted": true, "isSystem": true, "isProtected": true
  },
  "isActive": true, "mustChangePassword": true, "mfaEnabled": true, "createdBy": null,
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z"
}
```

### 17.6 `PUT /api/admin-user-status-update/:id`

ანგარიშის ჩართვა ან გამორთვა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `staff.activate`, `staff.deactivate`
- **დადასტურება:** პაროლი პრივილეგირებულ ანგარიშზე; სხვისი გამორთვა - ფანჯარა
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 409 `OWN_ACCOUNT`, 409 `LAST_ADMIN`, 403 `STAFF_PROTECTED`

**მოთხოვნა** (სავალდებულო: `isActive`)

```json
{"isActive": false, "stepUp": {"password": "<staff password>"}}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
  "email": "user@example.com",
  "role": {
    "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...", "isActive": true,
    "isDeleted": true, "isSystem": true, "isProtected": true
  },
  "isActive": true, "mustChangePassword": true, "mfaEnabled": true, "createdBy": null,
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "mfaLastVerifiedAt": "2027-01-01T10:00:00.000Z", "lastLoginAt": "2027-01-01T10:00:00.000Z"
}
```

### 17.7 `POST /api/admin-user-password-reset/:id`

ახალი დროებითი პაროლი.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `staff.password.reset`
- **დადასტურება:** პაროლი
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 400 `PASSWORD_INVALID`, 429 `MFA_LOCKED`, 403 `STAFF_PROTECTED`

**მოთხოვნა** (სავალდებულო: `stepUp`)

```json
{"stepUp": {"password": "<staff password>"}}
```

**პასუხი** 200

```json
{"temporaryPassword": "..."}
```

### 17.8 `PUT /api/admin-user-password-expire/:id`

შემდეგ შესვლაზე პაროლის შეცვლის მოთხოვნა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `staff.password.reset`
- **დადასტურება:** დადასტურების ფანჯარა
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 403 `STAFF_PROTECTED`

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
  "email": "user@example.com",
  "role": {
    "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...", "isActive": true,
    "isDeleted": true, "isSystem": true, "isProtected": true
  },
  "isActive": true, "mustChangePassword": true, "mfaEnabled": true, "createdBy": null,
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z"
}
```

### 17.9 `POST /api/admin-user-sessions-revoke/:id`

ყველა სესიის დასრულება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `staff.sessions.revoke`
- **დადასტურება:** პაროლი პრივილეგირებულ ანგარიშზე, სხვა შემთხვევაში ფანჯარა
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 403 `STAFF_PROTECTED`

**მოთხოვნა**

```json
{"stepUp": {"password": "<staff password>"}}
```

**პასუხი** 200

```json
{"revoked": 1}
```

### 17.10 `POST /api/admin-user-mfa-reset/:id`

სხვა თანამშრომლის 2FA-ს განულება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `staff.mfa.reset`
- **დადასტურება:** პაროლი და Authenticator-ის კოდი
- **ლიმიტი:** 10 მოთხოვნა 15 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 400 `MFA_CODE_INVALID`, 409 `OWN_ACCOUNT`, 400 `PASSWORD_INVALID`, 403 `STAFF_PROTECTED`

**მოთხოვნა** (სავალდებულო: `reason`, `password`, `code`)

```json
{"reason": "...", "password": "<password>", "code": "<6 digits>"}
```

**პასუხი** 200

```json
{"enrollmentCode": "...", "expiresAt": "2027-01-01T10:00:00.000Z"}
```

### 17.11 `DELETE /api/admin-user-delete/:id`

ანგარიშის წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `staff.delete`
- **დადასტურება:** პაროლი პრივილეგირებულ ანგარიშზე, სხვა შემთხვევაში ფანჯარა
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 409 `LAST_ADMIN`, 400 `PASSWORD_INVALID`, 403 `STAFF_PROTECTED`

**მოთხოვნა**

```json
{"stepUp": {"password": "<staff password>"}}
```

**პასუხი** 200

```json
{"message": "..."}
```

### 17.12 `GET /api/permission-list`

უფლებების რეესტრი.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `roles.view`

**პასუხი** 200

```json
{"total": 1, "modules": [{"key": "...", "ka": "...", "en": "...", "permissions": ["{…}"]}]}
```

### 17.13 `GET /api/role-list`

როლები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `roles.view`
- **პარამეტრები:** `search`, `status`, `type`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...",
      "description": "...", "isSystem": true, "isProtected": true, "isActive": true, "version": 1,
      "createdBy": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "..."},
      "updatedBy": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "..."},
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
      "permissions": ["..."], "permissionCount": 1, "staffCount": 1,
      "confirmations": {"assign": "...", "activate": "...", "deactivate": "...", "delete": "...", "duplicate": "..."}
    }],
  "total": 1, "page": 1, "pages": 1
}
```

### 17.14 `GET /api/role-details/:id`

როლი, უფლებები და თანამშრომლები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `roles.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...",
  "description": "...", "isSystem": true, "isProtected": true, "isActive": true, "version": 1,
  "createdBy": null, "updatedBy": null, "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "permissions": ["..."], "permissionCount": 1,
  "staffCount": 1,
  "confirmations": {"assign": "...", "activate": "...", "deactivate": "...", "delete": "...", "duplicate": "..."},
  "staff": [{
      "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
      "email": "user@example.com", "isActive": true
    }]
}
```

### 17.15 `POST /api/role-create`

როლის შექმნა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `roles.create`
- **დადასტურება:** პაროლი, თუ მგრძნობიარე უფლება ემატება
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **შეცდომები:** 409 `ROLE_NAME_TAKEN`, 400 `ROLE_NAME_REQUIRED`, 409 `ROLE_KEY_TAKEN`, 400 `ROLE_KEY_INVALID`, 400 `ROLE_KEY_RESERVED`, 400 `PERMISSION_UNKNOWN`, 400 `PERMISSION_DEPENDENCY`, 400 `PERMISSION_NOT_DELEGABLE`, 400 `PERMISSIONS_INVALID`

**მოთხოვნა** (სავალდებულო: `name`)

```json
{
  "name": "საწყობი", "nameEn": "Warehouse", "description": "", "permissions": ["inventory.view"],
  "isActive": true, "stepUp": {"password": "<staff password>"}
}
```

**პასუხი** 201

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...",
  "description": "...", "isSystem": true, "isProtected": true, "isActive": true, "version": 1,
  "createdBy": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "..."},
  "updatedBy": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "..."},
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "permissions": ["..."], "permissionCount": 1, "staffCount": 1,
  "confirmations": {"assign": "...", "activate": "...", "deactivate": "...", "delete": "...", "duplicate": "..."},
  "staff": []
}
```

### 17.16 `PUT /api/role-update/:id`

როლის სახელი, აღწერა და უფლებები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `roles.update`
- **დადასტურება:** პაროლი, თუ მგრძნობიარე უფლება ემატება ან იხსნება
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 400 `PASSWORD_INVALID`, 409 `ROLE_CONFLICT`, 400 `ROLE_VERSION_REQUIRED`, 400 `ROLE_KEY_IMMUTABLE`, 403 `ROLE_PROTECTED`

**მოთხოვნა** (სავალდებულო: `version`)

```json
{
  "version": 1, "name": "საწყობი", "nameEn": "Warehouse", "description": "",
  "permissions": ["inventory.view"], "stepUp": {"password": "<staff password>"}
}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...",
  "description": "...", "isSystem": true, "isProtected": true, "isActive": true, "version": 1,
  "createdBy": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "..."},
  "updatedBy": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "..."},
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "permissions": ["..."], "permissionCount": 1, "staffCount": 1,
  "confirmations": {"assign": "...", "activate": "...", "deactivate": "...", "delete": "...", "duplicate": "..."},
  "staff": [{
      "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
      "email": "user@example.com", "isActive": true
    }]
}
```

### 17.17 `PUT /api/role-status-update/:id`

როლის ჩართვა ან გამორთვა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `roles.activate`, `roles.deactivate`
- **დადასტურება:** ჩართვა: პაროლი მგრძნობიარე როლზე. გამორთვა: პაროლი პრივილეგირებულ როლზე, სხვა შემთხვევაში ფანჯარა
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 403 `ROLE_PROTECTED`

**მოთხოვნა** (სავალდებულო: `isActive`)

```json
{"isActive": true, "stepUp": {"password": "<staff password>"}}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...",
  "description": "...", "isSystem": true, "isProtected": true, "isActive": true, "version": 1,
  "createdBy": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "..."},
  "updatedBy": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "..."},
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "permissions": ["..."], "permissionCount": 1, "staffCount": 1,
  "confirmations": {"assign": "...", "activate": "...", "deactivate": "...", "delete": "...", "duplicate": "..."},
  "staff": [{
      "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
      "email": "user@example.com", "isActive": true
    }]
}
```

### 17.18 `POST /api/role-duplicate/:id`

როლის ასლი.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `roles.create`
- **დადასტურება:** პაროლი, თუ როლი მგრძნობიარეა
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 409 `ROLE_NAME_TAKEN`

**მოთხოვნა**

```json
{"name": "საწყობი 2", "stepUp": {"password": "<staff password>"}}
```

**პასუხი** 201

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "name": "...", "nameEn": "...",
  "description": "...", "isSystem": true, "isProtected": true, "isActive": true, "version": 1,
  "createdBy": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "..."},
  "updatedBy": {"_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "..."},
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "permissions": ["..."], "permissionCount": 1, "staffCount": 1,
  "confirmations": {"assign": "...", "activate": "...", "deactivate": "...", "delete": "...", "duplicate": "..."},
  "staff": []
}
```

### 17.19 `DELETE /api/role-delete/:id`

როლის წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `roles.delete`
- **დადასტურება:** პაროლი პრივილეგირებულ როლზე, სხვა შემთხვევაში ფანჯარა
- **ლიმიტი:** 60 მოთხოვნა 15 წუთში
- **მისამართში:** `id`
- **შეცდომები:** 409 `ROLE_ASSIGNED`, 403 `ROLE_PROTECTED`

**მოთხოვნა**

```json
{"stepUp": {"password": "<staff password>"}}
```

**პასუხი** 200

```json
{"message": "..."}
```

### 17.20 `GET /api/audit-list`

აუდიტის ჩანაწერები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `audit.view`
- **პარამეტრები:** `search`, `action`, `result`, `from`, `to`, `page`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "staff": "64f0c1a2b3d4e5f601234567", "staffName": "...",
      "action": "...", "details": "...", "result": "...", "createdAt": "2027-01-01T10:00:00.000Z"
    }],
  "total": 1, "page": 1, "pages": 1
}
```

### 17.21 `GET /api/audit-export`

აუდიტის CSV.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `audit.export`
- **ლიმიტი:** 20 მოთხოვნა 5 წუთში
- **პარამეტრები:** `search`, `action`, `result`, `from`, `to`

**პასუხი** 200: `text/csv`

### 17.22 `GET /api/audit-details/:id`

ერთი ჩანაწერი ძველი და ახალი მნიშვნელობით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `audit.details.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567",
  "staff": {"_id": "64f0c1a2b3d4e5f601234567", "email": "user@example.com"}, "staffName": "...",
  "action": "...", "target": "64f0c1a2b3d4e5f601234567", "details": "...", "ip": "...",
  "result": "...", "requestId": "...", "role": "64f0c1a2b3d4e5f601234567", "next": ["..."],
  "createdAt": "2027-01-01T10:00:00.000Z"
}
```

## 18. კლიენტის მონაცემები

### 18.1 `GET /api/review-list/:productId`

პროდუქტის დამტკიცებული შეფასებები.

- **წვდომა:** ღია; კლიენტის სესია არასავალდებულო
- **მისამართში:** `productId`
- **პარამეტრები:** `page`
- **შეცდომები:** 403 `FEATURE_DISABLED`

**პასუხი** 200

```json
{
  "reviews": [{
      "_id": "64f0c1a2b3d4e5f601234567", "rating": 1, "createdAt": "2027-01-01T10:00:00.000Z",
      "displayName": "...", "isVerifiedPurchase": true, "text": "..."
    }],
  "total": 1, "page": 1, "pages": 1, "average": 1,
  "distribution": {"1": 1, "2": 1, "3": 1, "4": 1, "5": 1},
  "mine": {"_id": "64f0c1a2b3d4e5f601234567", "displayName": "...", "rating": 1, "status": "...", "text": "..."}
}
```

### 18.2 `POST /api/review-create/:productId`

შეფასების დამატება ან შეცვლა.

- **წვდომა:** კლიენტის სესია
- **ლიმიტი:** 20 მოთხოვნა 60 წუთში
- **მისამართში:** `productId`

**მოთხოვნა** (სავალდებულო: `rating`)

```json
{"rating": 5, "text": "...", "displayName": "Nino"}
```

**პასუხი** 201

```json
{"rating": 1, "text": "...", "status": "...", "displayName": "..."}
```

### 18.3 `GET /api/review-admin-list`

შეფასებები მოდერაციისთვის.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `reviews.view`
- **პარამეტრები:** `status`, `page`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567",
      "user": {
        "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
        "email": "user@example.com"
      },
      "product": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "slug": "...", "image": "..."},
      "__v": 1, "createdAt": "2027-01-01T10:00:00.000Z", "displayName": "...",
      "isVerifiedPurchase": true, "rating": 1, "status": "...", "text": "...",
      "updatedAt": "2027-01-01T10:00:00.000Z"
    }],
  "total": 1, "page": 1, "pages": 1, "pending": 1
}
```

### 18.4 `PUT /api/review-moderate/:id`

შეფასების დამტკიცება ან უარყოფა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `reviews.approve`, `reviews.reject`
- **მისამართში:** `id`

**მოთხოვნა** (სავალდებულო: `status`)

```json
{"status": "approved"}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "user": "64f0c1a2b3d4e5f601234567",
  "product": "64f0c1a2b3d4e5f601234567", "__v": 1, "createdAt": "2027-01-01T10:00:00.000Z",
  "displayName": "...", "isVerifiedPurchase": true, "rating": 1, "status": "...", "text": "...",
  "updatedAt": "2027-01-01T10:00:00.000Z"
}
```

### 18.5 `DELETE /api/review-delete/:id`

შეფასების წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `reviews.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**პასუხი:** წარმატებული პასუხის ნიმუში არ ჩაწერილა.

### 18.6 `GET /api/wishlist-list`

რჩეულები.

- **წვდომა:** კლიენტის სესია
- **შეცდომები:** 403 `FEATURE_DISABLED`

**პასუხი** 200

```json
{
  "ids": ["64f0c1a2b3d4e5f601234567"],
  "products": [{
      "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "slug": "...", "price": 1, "oldPrice": null,
      "onSale": true,
      "category": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "..."},
      "isActive": true, "inStock": true, "images": [], "image": "...", "rating": 1, "reviewCount": 1,
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
      "specifications": ["{…}"],
      "brand": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "logo": "..."},
      "discountPercent": 1, "isNew": true, "stockQuantity": 1, "stockStatus": "...", "cardSpecs": [],
      "attributeDetails": [], "unavailable": true, "nameEn": "...", "shortDescription": "...",
      "shortDescriptionEn": "...", "isFeatured": true, "condition": "...", "warranty": "...",
      "warrantyEn": "...", "salesCount": 1, "features": [], "variants": []
    }]
}
```

### 18.7 `POST /api/wishlist-add`

რჩეულებში დამატება.

- **წვდომა:** კლიენტის სესია

**მოთხოვნა** (სავალდებულო: `ids`)

```json
{"ids": ["64f0c1a2b3d4e5f601234567"]}
```

**პასუხი** 200

```json
{"ids": ["64f0c1a2b3d4e5f601234567"]}
```

### 18.8 `DELETE /api/wishlist-remove/:id`

რჩეულებიდან ამოღება.

- **წვდომა:** კლიენტის სესია
- **მისამართში:** `id`

**პასუხი** 200

```json
{"ids": ["64f0c1a2b3d4e5f601234567"]}
```

### 18.9 `POST /api/viewed-sync`

ნანახი პროდუქტების შენახვა ანგარიშში.

- **წვდომა:** კლიენტის სესია

**მოთხოვნა** (სავალდებულო: `ids`)

```json
{"ids": ["64f0c1a2b3d4e5f601234567"]}
```

**პასუხი** 200

```json
{"ids": ["64f0c1a2b3d4e5f601234567"]}
```

### 18.10 `GET /api/address-list`

მისამართები.

- **წვდომა:** კლიენტის სესია

**პასუხი** 200

```json
[{
    "label": "...", "firstName": "...", "lastName": "...", "phone": "...", "city": "...",
    "street": "...", "details": "...", "postalCode": "...", "country": "...", "region": "...",
    "locationId": "64f0c1a2b3d4e5f601234567", "building": "...", "apartment": "...", "floor": "...",
    "instructions": "...", "isDefault": true, "_id": "64f0c1a2b3d4e5f601234567"
  }]
```

### 18.11 `POST /api/address-create`

მისამართის დამატება.

- **წვდომა:** კლიენტის სესია
- **შემოწმება:** სავალდებულო ველები ჩართულ ლოკაციებზეა დამოკიდებული

**მოთხოვნა** (სავალდებულო: `locationId`, `street`)

```json
{
  "label": "სახლი", "firstName": "Nino", "lastName": "Example", "phone": "+995500000000",
  "locationId": "64f0c1a2b3d4e5f601234567", "street": "1 Example St", "building": "1",
  "apartment": "2", "floor": "3", "details": "", "postalCode": "0100", "instructions": "",
  "isDefault": true
}
```

**პასუხი** 201

```json
[{
    "label": "...", "firstName": "...", "lastName": "...", "phone": "...", "city": "...",
    "street": "...", "details": "...", "postalCode": "...", "country": "...", "region": "...",
    "locationId": "64f0c1a2b3d4e5f601234567", "building": "...", "apartment": "...", "floor": "...",
    "instructions": "...", "isDefault": true, "_id": "64f0c1a2b3d4e5f601234567"
  }]
```

### 18.12 `PUT /api/address-update/:id`

მისამართის შეცვლა.

- **წვდომა:** კლიენტის სესია
- **მისამართში:** `id`

**მოთხოვნა**

```json
{
  "label": "სახლი", "firstName": "Nino", "lastName": "Example", "phone": "+995500000000",
  "locationId": "64f0c1a2b3d4e5f601234567", "street": "1 Example St", "building": "1",
  "apartment": "2", "floor": "3", "details": "", "postalCode": "0100", "instructions": "",
  "isDefault": true
}
```

**პასუხი** 200

```json
[{
    "label": "...", "firstName": "...", "lastName": "...", "phone": "...", "city": "...",
    "street": "...", "details": "...", "postalCode": "...", "country": "...", "region": "...",
    "locationId": "64f0c1a2b3d4e5f601234567", "building": "...", "apartment": "...", "floor": "...",
    "instructions": "...", "isDefault": true, "_id": "64f0c1a2b3d4e5f601234567"
  }]
```

### 18.13 `DELETE /api/address-delete/:id`

მისამართის წაშლა.

- **წვდომა:** კლიენტის სესია
- **მისამართში:** `id`

**პასუხი** 200

```json
[{
    "label": "...", "firstName": "...", "lastName": "...", "phone": "...", "city": "...",
    "street": "...", "details": "...", "postalCode": "...", "country": "...", "region": "...",
    "locationId": "...", "building": "...", "apartment": "...", "floor": "...", "instructions": "...",
    "isDefault": true, "_id": "64f0c1a2b3d4e5f601234567"
  }]
```

## 19. შიგთავსი და პარამეტრები

### 19.1 `GET /api/brand-list`

აქტიური ბრენდები.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)

**პასუხი** 200

```json
[{
    "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "logo": "...",
    "description": "...", "descriptionEn": "...", "order": 1, "isFeatured": true, "isActive": true,
    "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1,
    "productCount": 1
  }]
```

### 19.2 `GET /api/brand-details/:slug`

ბრენდი slug-ით.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **მისამართში:** `slug`

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "logo": "...",
  "description": "...", "descriptionEn": "...", "order": 1, "isFeatured": true, "isActive": true,
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 19.3 `GET /api/banner-list`

მოქმედი ბანერები.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)

**პასუხი** 200

```json
[{
    "_id": "64f0c1a2b3d4e5f601234567", "title": "...", "titleEn": "...", "subtitle": "...",
    "subtitleEn": "...", "imageDesktop": "...", "imageMobile": "...", "ctaText": "...",
    "ctaTextEn": "...", "targetUrl": "...", "order": 1, "showCountdown": true, "startsAt": null,
    "endsAt": "2027-01-01T10:00:00.000Z"
  }]
```

### 19.4 `GET /api/campaign-list`

მიმდინარე კამპანიები.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)

**პასუხი** 200

```json
[{
    "_id": "64f0c1a2b3d4e5f601234567", "title": "...", "titleEn": "...", "slug": "...", "type": "...",
    "description": "...", "descriptionEn": "...", "image": "...",
    "products": [{
        "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...",
        "sku": "...", "brand": "{…}", "shortDescription": "...", "shortDescriptionEn": "...",
        "price": 1, "oldPrice": 1, "onSale": true, "image": "...", "images": [], "category": "{…}",
        "stockQuantity": 1, "inStock": true, "isActive": true, "isFeatured": true, "condition": "...",
        "warranty": "...", "warrantyEn": "...", "rating": 1, "reviewCount": 1, "salesCount": 1,
        "features": [], "specifications": [], "variants": [], "createdAt": "2027-01-01T10:00:00.000Z",
        "updatedAt": "2027-01-01T10:00:00.000Z", "discountPercent": 1, "isNew": true,
        "stockStatus": "...", "cardSpecs": [], "attributeDetails": []
      }],
    "order": 1, "isActive": true, "startsAt": null, "endsAt": "2027-01-01T10:00:00.000Z",
    "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
  }]
```

### 19.5 `GET /api/store-settings`

საჯარო პარამეტრები.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)

**პასუხი** 200

```json
{
  "contact": {
    "mapUrl": "", "phone": "...", "email": "user@example.com", "address": "...", "addressEn": "...",
    "workingHours": "...", "workingHoursEn": "..."
  },
  "social": {"facebook": "", "instagram": "", "linkedin": "", "tiktok": "", "youtube": ""},
  "topBarText": "", "topBarTextEn": "",
  "general": {
    "name": "...", "nameEn": "...", "description": "...", "descriptionEn": "...", "logo": "",
    "favicon": "", "supportPhone": "...", "supportEmail": "user@example.com",
    "defaultLanguage": "..."
  },
  "features": {
    "wishlist": true, "reviews": true, "promotions": true, "comparison": true, "pickup": true,
    "returns": true, "notifications": true
  },
  "updatedAt": "2027-01-01T10:00:00.000Z",
  "maintenance": {"active": false, "message": "", "messageEn": "", "endsAt": null},
  "alerts": {"backInStock": true, "priceDrop": true},
  "commerce": {"minOrderAmount": 1, "maxItemQuantity": 1, "guestCart": true},
  "deliveryMethods": [
    {
      "id": "...", "type": "delivery", "label": "...", "labelEn": "...", "coverage": "...",
      "coverageEn": "...", "cost": 1, "freeFrom": 1, "minDays": 1, "maxDays": 1, "estimate": "...",
      "estimateEn": "..."
    }
  ],
  "pickupLocations": [
    {
      "id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "address": "...",
      "addressEn": "...", "city": "...", "cityEn": "...", "phone": "...", "email": "",
      "workingHours": "...", "workingHoursEn": "...", "instructions": "...", "instructionsEn": "..."
    }
  ],
  "pages": [
    {
      "slug": "...", "order": 1, "inFooter": true, "inHeader": false,
      "checkoutAcknowledgement": false, "updatedAt": "2027-01-01T10:00:00.000Z", "title": "...",
      "titleEn": "..."
    }
  ],
  "availablePages": ["..."], "hasFaq": true,
  "paymentMethods": [{"id": "...", "label": "...", "labelEn": "...", "description": "...", "descriptionEn": "..."}],
  "banks": []
}
```

### 19.6 `GET /api/store-page/:page`

გამოქვეყნებული გვერდი.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **მისამართში:** `page`

**პასუხი** 200

```json
{
  "page": "...", "slug": "...", "order": 1, "inFooter": true, "inHeader": true,
  "checkoutAcknowledgement": true, "title": "...", "titleEn": "...", "content": "...",
  "contentEn": "...", "metaTitle": "...", "metaTitleEn": "...", "metaDescription": "...",
  "metaDescriptionEn": "...",
  "faq": [{
      "question": "...", "questionEn": "...", "answer": "...", "answerEn": "...",
      "_id": "64f0c1a2b3d4e5f601234567", "category": "...", "categoryEn": "..."
    }],
  "updatedAt": "2027-01-01T10:00:00.000Z"
}
```

### 19.7 `GET /api/page-list`

გამოქვეყნებული გვერდების სია.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)

**პასუხი** 200

```json
[{
    "slug": "...", "order": 1, "inFooter": true, "inHeader": true, "checkoutAcknowledgement": true,
    "updatedAt": "2027-01-01T10:00:00.000Z", "title": "...", "titleEn": "..."
  }]
```

### 19.8 `GET /api/homepage`

მთავარი გვერდის გამოქვეყნებული სექციები.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)

**პასუხი** 200

```json
{
  "sections": [{
      "key": "...", "type": "...", "title": "...", "titleEn": "...", "text": "...", "textEn": "...",
      "content": "...", "contentEn": "...", "image": "...", "imageMobile": "...", "imageAlt": "...",
      "imageAltEn": "...", "link": "...", "limit": 1, "campaignType": "...", "sourceKind": "..."
    }]
}
```

### 19.9 `GET /api/homepage-products/:key`

ერთი სექციის პროდუქტები.

- **წვდომა:** ღია (წვდომის კოდი, თუ ჩართულია)
- **მისამართში:** `key`

**პასუხი** 200

```json
[{
    "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "brand": null,
    "shortDescription": "...", "shortDescriptionEn": "...", "price": 1, "oldPrice": null,
    "onSale": true, "image": "...", "images": [],
    "category": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "..."},
    "stockQuantity": 1, "inStock": true, "isActive": true, "isFeatured": true, "condition": "...",
    "warranty": "...", "warrantyEn": "...", "rating": 1, "reviewCount": 1, "salesCount": 1,
    "features": [], "specifications": [], "variants": [], "createdAt": "2027-01-01T10:00:00.000Z",
    "updatedAt": "2027-01-01T10:00:00.000Z", "discountPercent": 1, "isNew": true,
    "stockStatus": "...", "cardSpecs": [], "attributeDetails": []
  }]
```

### 19.10 `GET /api/store-settings-full`

პარამეტრების სრული ჩანაწერი.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `settings.view`

**პასუხი** 200

```json
{
  "contact": {
    "mapUrl": "", "phone": "...", "email": "user@example.com", "address": "...", "addressEn": "...",
    "workingHours": "...", "workingHoursEn": "..."
  },
  "social": {"facebook": "", "instagram": "", "linkedin": "", "tiktok": "", "youtube": ""},
  "pages": {
    "about": "", "aboutEn": "", "delivery": "", "deliveryEn": "", "payment": "", "paymentEn": "",
    "privacy": "", "privacyEn": "", "returns": "", "returnsEn": "", "terms": "", "termsEn": "",
    "warranty": "", "warrantyEn": ""
  },
  "general": {
    "name": "...", "nameEn": "...", "description": "...", "descriptionEn": "...", "logo": "",
    "favicon": "", "supportPhone": "...", "supportEmail": "user@example.com",
    "defaultLanguage": "..."
  },
  "commerce": {
    "minOrderAmount": 1, "maxItemQuantity": 1, "checkoutNotes": true, "guestCart": true,
    "cashOnDelivery": true, "defaultDeliveryMethod": "...", "confirmationNote": "...",
    "confirmationNoteEn": "...", "reservationMinutes": null, "transferExpiryHours": 1,
    "customerCancellation": "..."
  },
  "returns": {
    "periodDays": 1, "statuses": ["..."], "exchanges": true, "excludedProducts": [],
    "excludedCategories": [], "instructions": "...", "instructionsEn": "..."
  },
  "features": {
    "wishlist": true, "reviews": true, "promotions": true, "comparison": true, "pickup": true,
    "returns": true, "notifications": true
  },
  "communications": {"maxAttempts": 1, "backoffMinutes": 1, "perMinute": 1, "notificationRetentionDays": 1},
  "crm": {"inactivityDays": 1},
  "marketing": {
    "externalDelivery": true, "emailEnabled": true, "smsEnabled": true, "inAppEnabled": true,
    "abandonedCart": true, "backInStock": true, "priceDrop": true, "abandonedAfterMinutes": 1,
    "reminderIntervalHours": 1, "maxReminders": 1, "priceDropPercent": 1, "maxPerWeek": 1,
    "attributionDays": 1, "batchSize": 1, "consentVersion": "..."
  },
  "maintenance": {"enabled": false, "endsAt": null, "message": "", "messageEn": "", "startsAt": null},
  "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "__v": 0, "createdAt": "2027-01-01T10:00:00.000Z",
  "deliveryMethods": [
    {
      "labelEn": "", "freeFrom": null, "estimateEn": "", "coverageEn": "", "isActive": true,
      "id": "...", "label": "...", "cost": 1, "minDays": 1, "maxDays": 1, "estimate": "...",
      "coverage": "..."
    }
  ],
  "faq": [], "lowStockThreshold": 1, "revision": 0, "topBarText": "", "topBarTextEn": "",
  "updatedAt": "2027-01-01T10:00:00.000Z"
}
```

### 19.11 `PUT /api/store-settings-update`

კონტაქტი და სოციალური ქსელები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `settings.update`

**მოთხოვნა**

```json
{
  "contact": {
    "phone": "+995320000000", "email": "support@example.com", "address": "...", "addressEn": "...",
    "workingHours": "...", "workingHoursEn": "...", "mapUrl": ""
  },
  "social": {"facebook": "", "instagram": ""}, "topBarText": "", "topBarTextEn": "", "revision": 3
}
```

**პასუხი** 200

```json
{
  "contact": {
    "address": "...", "addressEn": "...", "email": "user@example.com", "mapUrl": "...",
    "phone": "...", "workingHours": "...", "workingHoursEn": "..."
  },
  "social": {"facebook": "...", "instagram": "...", "linkedin": "...", "tiktok": "...", "youtube": "..."},
  "pages": {
    "about": "...", "aboutEn": "...", "delivery": "...", "deliveryEn": "...", "payment": "...",
    "paymentEn": "...", "privacy": "...", "privacyEn": "...", "returns": "...", "returnsEn": "...",
    "terms": "...", "termsEn": "...", "warranty": "...", "warrantyEn": "..."
  },
  "general": {
    "defaultLanguage": "...", "description": "...", "descriptionEn": "...", "favicon": "...",
    "logo": "...", "name": "...", "nameEn": "...", "supportEmail": "...", "supportPhone": "..."
  },
  "commerce": {
    "cashOnDelivery": true, "checkoutNotes": true, "confirmationNote": "...",
    "confirmationNoteEn": "...", "customerCancellation": "...", "defaultDeliveryMethod": "...",
    "guestCart": true, "maxItemQuantity": 1, "minOrderAmount": 1, "reservationMinutes": null,
    "transferExpiryHours": 1
  },
  "returns": {
    "exchanges": true, "excludedCategories": [], "excludedProducts": [], "instructions": "...",
    "instructionsEn": "...", "periodDays": 1, "statuses": ["..."]
  },
  "features": {
    "comparison": true, "notifications": true, "pickup": true, "promotions": true, "returns": true,
    "reviews": true, "wishlist": true
  },
  "maintenance": {"enabled": true, "endsAt": null, "message": "...", "messageEn": "...", "startsAt": null},
  "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "__v": 1, "createdAt": "2027-01-01T10:00:00.000Z",
  "deliveryMethods": [{
      "labelEn": "...", "freeFrom": null, "estimateEn": "...", "coverageEn": "...", "isActive": true,
      "id": "...", "label": "...", "cost": 1, "minDays": 1, "maxDays": 1, "estimate": "...",
      "coverage": "..."
    }],
  "faq": [{"question": "...", "questionEn": "...", "answer": "...", "answerEn": "..."}],
  "lowStockThreshold": 1, "revision": 1, "topBarText": "...", "topBarTextEn": "...",
  "updatedAt": "2027-01-01T10:00:00.000Z"
}
```

### 19.12 `PUT /api/store-settings-section-update/:section`

ერთი სექცია: general, commerce, returns, features, maintenance, communications, crm ან marketing.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `settings.general.update`, `settings.commerce.update`, `settings.returns.update`, `settings.features.manage`, `settings.maintenance.manage`, `settings.communications.manage`, `settings.marketing.manage`
- **დადასტურება:** ფანჯარა ფუნქციებზე, ტექნიკურ რეჟიმსა და მარკეტინგზე
- **მისამართში:** `section`
- **შემოწმება:** section: general, commerce, returns, features, maintenance, communications, crm, marketing. შეუსაბამო revision - 409 EDIT_CONFLICT
- **შეცდომები:** 409 `EDIT_CONFLICT`, 400 `SETTINGS_INVALID`

**მოთხოვნა** (სავალდებულო: `values`, `revision`)

```json
{"values": {"minOrderAmount": 10}, "revision": 3}
```

**პასუხი** 200

```json
{
  "contact": {
    "mapUrl": "...", "phone": "...", "email": "user@example.com", "address": "...",
    "addressEn": "...", "workingHours": "...", "workingHoursEn": "..."
  },
  "social": {"facebook": "...", "instagram": "...", "linkedin": "...", "tiktok": "...", "youtube": "..."},
  "pages": {
    "about": "...", "aboutEn": "...", "delivery": "...", "deliveryEn": "...", "payment": "...",
    "paymentEn": "...", "privacy": "...", "privacyEn": "...", "returns": "...", "returnsEn": "...",
    "terms": "...", "termsEn": "...", "warranty": "...", "warrantyEn": "..."
  },
  "general": {
    "defaultLanguage": "...", "description": "...", "descriptionEn": "...", "favicon": "...",
    "logo": "...", "name": "...", "nameEn": "...", "supportEmail": "...", "supportPhone": "..."
  },
  "commerce": {
    "cashOnDelivery": true, "checkoutNotes": true, "confirmationNote": "...",
    "confirmationNoteEn": "...", "customerCancellation": "...", "defaultDeliveryMethod": "...",
    "guestCart": true, "maxItemQuantity": 1, "minOrderAmount": 1, "reservationMinutes": null,
    "transferExpiryHours": 1
  },
  "returns": {
    "exchanges": true, "excludedCategories": [], "excludedProducts": [], "instructions": "...",
    "instructionsEn": "...", "periodDays": 1, "statuses": ["..."]
  },
  "features": {
    "wishlist": true, "reviews": true, "promotions": true, "comparison": true, "pickup": true,
    "returns": true, "notifications": true
  },
  "maintenance": {
    "enabled": true, "endsAt": null, "message": "...", "messageEn": "...",
    "startsAt": "2027-01-01T10:00:00.000Z"
  },
  "_id": "64f0c1a2b3d4e5f601234567", "key": "...", "__v": 1, "createdAt": "2027-01-01T10:00:00.000Z",
  "deliveryMethods": [{
      "labelEn": "...", "freeFrom": null, "estimateEn": "...", "coverageEn": "...", "isActive": true,
      "id": "...", "label": "...", "cost": 1, "minDays": 1, "maxDays": 1, "estimate": "...",
      "coverage": "..."
    }],
  "faq": [{"question": "...", "questionEn": "...", "answer": "...", "answerEn": "..."}],
  "lowStockThreshold": 1, "revision": 1, "topBarText": "...", "topBarTextEn": "...",
  "updatedAt": "2027-01-01T10:00:00.000Z"
}
```

### 19.13 `GET /api/store-settings-history`

პარამეტრების ბოლო 50 ცვლილება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `settings.view`
- **პარამეტრები:** `section`

**პასუხი** 200

```json
[{
    "_id": "64f0c1a2b3d4e5f601234567", "staffName": "...", "target": "...",
    "previous": {"minOrderAmount": 1}, "next": {"minOrderAmount": 1},
    "createdAt": "2027-01-01T10:00:00.000Z"
  }]
```

### 19.14 `GET /api/page-admin-list`

გვერდები პანელში.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `pages.view`

**პასუხი** 200

```json
[{
    "_id": "64f0c1a2b3d4e5f601234567", "slug": "...", "status": "...",
    "draft": {
      "title": "...", "titleEn": "...", "metaTitle": "...", "metaTitleEn": "...",
      "metaDescription": "...", "metaDescriptionEn": "..."
    },
    "hasChanges": true, "version": 1, "order": 1, "inFooter": true, "inHeader": true,
    "checkoutAcknowledgement": true, "createdBy": {"name": "..."}, "__v": 1,
    "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
    "reserved": true
  }]
```

### 19.15 `GET /api/page-admin-details/:id`

გვერდის მონახაზი და ვერსიები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `pages.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "updatedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "slug": "...", "status": "...",
  "draft": {
    "title": "...", "titleEn": "...", "content": "...", "contentEn": "...", "metaTitle": "...",
    "metaTitleEn": "...", "metaDescription": "...", "metaDescriptionEn": "..."
  },
  "hasChanges": true, "version": 1, "order": 1, "inFooter": true, "inHeader": true,
  "checkoutAcknowledgement": true, "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1,
  "published": {
    "title": "...", "titleEn": "...", "content": "...", "contentEn": "...", "metaTitle": "...",
    "metaTitleEn": "...", "metaDescription": "...", "metaDescriptionEn": "..."
  },
  "publishedAt": "2027-01-01T10:00:00.000Z", "reserved": true,
  "revisions": [{
      "_id": "64f0c1a2b3d4e5f601234567", "version": 1,
      "publishedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
      "at": "2027-01-01T10:00:00.000Z"
    }]
}
```

### 19.16 `GET /api/page-revision-details/:id`

ერთი ვერსიის ტექსტი.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `pages.view`
- **მისამართში:** `id`
- **პარამეტრები:** `version*`
- **შემოწმება:** :id გვერდის იდენტიფიკატორია

**პასუხი:** წარმატებული პასუხის ნიმუში არ ჩაწერილა.

### 19.17 `POST /api/page-create`

გვერდის დამატება მონახაზად.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `pages.create`
- **შეცდომები:** 400 `SLUG_RESERVED`

**მოთხოვნა** (სავალდებულო: `slug`, `title`)

```json
{
  "slug": "size-guide", "title": "ზომები", "titleEn": "Size guide", "content": "<p>...</p>",
  "contentEn": "<p>...</p>", "metaTitle": "", "metaTitleEn": "", "metaDescription": "",
  "metaDescriptionEn": "", "order": 1, "inFooter": true, "inHeader": false,
  "checkoutAcknowledgement": false
}
```

**პასუხი** 201

```json
{
  "slug": "...", "status": "...",
  "draft": {
    "title": "...", "titleEn": "...", "content": "...", "contentEn": "...", "metaTitle": "...",
    "metaTitleEn": "...", "metaDescription": "...", "metaDescriptionEn": "..."
  },
  "hasChanges": true, "version": 1, "order": 1, "inFooter": true, "inHeader": true,
  "checkoutAcknowledgement": true, "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "updatedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1, "reserved": true
}
```

### 19.18 `PUT /api/page-update/:id`

მონახაზის შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `pages.update`
- **მისამართში:** `id`
- **შემოწმება:** იცვლება მხოლოდ მონახაზი. updatedAt კონფლიქტს ამოწმებს
- **შეცდომები:** 409 `SLUG_LOCKED`, 409 `EDIT_CONFLICT`

**მოთხოვნა**

```json
{
  "slug": "size-guide", "title": "ზომები", "titleEn": "Size guide", "content": "<p>...</p>",
  "contentEn": "<p>...</p>", "metaTitle": "", "metaTitleEn": "", "metaDescription": "",
  "metaDescriptionEn": "", "order": 1, "inFooter": true, "inHeader": false,
  "checkoutAcknowledgement": false, "updatedAt": "2027-01-01T10:00:00.000Z"
}
```

**პასუხი** 200

```json
{
  "slug": "...", "status": "...",
  "draft": {
    "title": "...", "titleEn": "...", "content": "...", "contentEn": "...", "metaTitle": "...",
    "metaTitleEn": "...", "metaDescription": "...", "metaDescriptionEn": "..."
  },
  "published": {
    "title": "...", "titleEn": "...", "content": "...", "contentEn": "...", "metaTitle": "...",
    "metaTitleEn": "...", "metaDescription": "...", "metaDescriptionEn": "..."
  },
  "hasChanges": true, "version": 1, "publishedAt": "2027-01-01T10:00:00.000Z", "order": 1,
  "inFooter": true, "inHeader": true, "checkoutAcknowledgement": true,
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "updatedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1, "reserved": true
}
```

### 19.19 `POST /api/page-publish/:id`

მონახაზის გამოქვეყნება ახალ ვერსიად.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `pages.publish`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**მოთხოვნა**

```json
{"updatedAt": "2027-01-01T10:00:00.000Z"}
```

**პასუხი** 200

```json
{
  "createdBy": {"name": "...", "staff": "64f0c1a2b3d4e5f601234567"},
  "updatedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "slug": "...", "status": "...",
  "draft": {
    "title": "...", "titleEn": "...", "content": "...", "contentEn": "...", "metaTitle": "...",
    "metaTitleEn": "...", "metaDescription": "...", "metaDescriptionEn": "..."
  },
  "hasChanges": true, "version": 1, "order": 1, "inFooter": true, "inHeader": true,
  "checkoutAcknowledgement": true, "__v": 1, "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z",
  "published": {
    "title": "...", "titleEn": "...", "content": "...", "contentEn": "...", "metaTitle": "...",
    "metaTitleEn": "...", "metaDescription": "...", "metaDescriptionEn": "..."
  },
  "publishedAt": "2027-01-01T10:00:00.000Z", "reserved": true
}
```

### 19.20 `POST /api/page-unpublish/:id`

საიტიდან მოხსნა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `pages.publish`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 409 `PAGE_IN_USE`

**პასუხი** 200

```json
{
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "updatedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "slug": "...", "status": "...",
  "draft": {
    "title": "...", "titleEn": "...", "content": "...", "contentEn": "...", "metaTitle": "...",
    "metaTitleEn": "...", "metaDescription": "...", "metaDescriptionEn": "..."
  },
  "hasChanges": true, "version": 1, "order": 1, "inFooter": true, "inHeader": true,
  "checkoutAcknowledgement": true, "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1,
  "published": {
    "title": "...", "titleEn": "...", "content": "...", "contentEn": "...", "metaTitle": "...",
    "metaTitleEn": "...", "metaDescription": "...", "metaDescriptionEn": "..."
  },
  "publishedAt": "2027-01-01T10:00:00.000Z", "reserved": true
}
```

### 19.21 `POST /api/page-archive/:id`

არქივში გადატანა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `pages.archive`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 409 `PAGE_IN_USE`

**პასუხი** 200

```json
{
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "updatedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "slug": "...", "status": "...",
  "draft": {
    "title": "...", "titleEn": "...", "content": "...", "contentEn": "...", "metaTitle": "...",
    "metaTitleEn": "...", "metaDescription": "...", "metaDescriptionEn": "..."
  },
  "hasChanges": true, "version": 1, "order": 1, "inFooter": true, "inHeader": true,
  "checkoutAcknowledgement": true, "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1,
  "published": {
    "title": "...", "titleEn": "...", "content": "...", "contentEn": "...", "metaTitle": "...",
    "metaTitleEn": "...", "metaDescription": "...", "metaDescriptionEn": "..."
  },
  "publishedAt": "2027-01-01T10:00:00.000Z", "reserved": true
}
```

### 19.22 `POST /api/page-revision-restore/:id`

ძველი ვერსიის აღდგენა მონახაზში.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `pages.update`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**მოთხოვნა** (სავალდებულო: `version`)

```json
{"version": 1}
```

**პასუხი** 200

```json
{
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "updatedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "slug": "...", "status": "...",
  "draft": {
    "title": "...", "titleEn": "...", "content": "...", "contentEn": "...", "metaTitle": "...",
    "metaTitleEn": "...", "metaDescription": "...", "metaDescriptionEn": "..."
  },
  "hasChanges": true, "version": 1, "order": 1, "inFooter": true, "inHeader": true,
  "checkoutAcknowledgement": true, "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1,
  "published": {
    "title": "...", "titleEn": "...", "content": "...", "contentEn": "...", "metaTitle": "...",
    "metaTitleEn": "...", "metaDescription": "...", "metaDescriptionEn": "..."
  },
  "publishedAt": "2027-01-01T10:00:00.000Z", "reserved": true
}
```

### 19.23 `GET /api/homepage-admin`

მონახაზი, ვერსიები, სექციების ტიპები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `homepage.view`

**პასუხი** 200

```json
{
  "sections": [{
      "key": "...", "type": "...", "title": "...", "titleEn": "...", "text": "...", "textEn": "...",
      "content": "...", "contentEn": "...", "image": "...", "imageMobile": "...", "imageAlt": "...",
      "imageAltEn": "...", "link": "...", "limit": 1, "campaignType": "...", "isActive": true,
      "startsAt": "2027-01-01T10:00:00.000Z", "endsAt": null,
      "source": {"kind": "...", "products": ["…"]}
    }],
  "version": 1, "revision": 1, "publishedAt": "2027-01-01T10:00:00.000Z", "publishedBy": "...",
  "updatedAt": "2027-01-01T10:00:00.000Z", "updatedBy": "...", "hasChanges": true, "history": [],
  "types": {
    "hero": {"ka": "...", "en": "...", "single": true},
    "categories": {"ka": "...", "en": "...", "single": true},
    "benefits": {"ka": "...", "en": "...", "single": true},
    "products": {"ka": "...", "en": "...", "source": true, "limit": true},
    "recommended": {"ka": "...", "en": "...", "limit": true, "single": true},
    "recent": {"ka": "...", "en": "...", "single": true},
    "campaigns": {"ka": "...", "en": "...", "campaignType": true},
    "brands": {"ka": "...", "en": "...", "limit": true, "single": true},
    "image": {"ka": "...", "en": "...", "image": true},
    "info": {"ka": "...", "en": "...", "content": true}
  },
  "sources": {
    "featured": {"ka": "...", "en": "..."}, "deals": {"ka": "...", "en": "..."},
    "discounted": {"ka": "...", "en": "..."}, "new": {"ka": "...", "en": "..."},
    "best_sellers": {"ka": "...", "en": "..."}, "category": {"ka": "...", "en": "..."},
    "brand": {"ka": "...", "en": "..."}, "manual": {"ka": "...", "en": "..."}
  }
}
```

### 19.24 `GET /api/homepage-preview`

მონახაზი მიმდინარე მონაცემებით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `homepage.view`

**პასუხი** 200

```json
[{
    "key": "...", "type": "...", "title": "...", "titleEn": "...", "text": "...", "textEn": "...",
    "content": "...", "contentEn": "...", "image": "...", "imageMobile": "...", "imageAlt": "...",
    "imageAltEn": "...", "link": "...", "limit": 1, "campaignType": "...", "isActive": true,
    "startsAt": null, "endsAt": null, "banners": []
  }]
```

### 19.25 `PUT /api/homepage-update`

მონახაზის შენახვა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `homepage.update`
- **შეცდომები:** 409 `EDIT_CONFLICT`, 400 `SECTION_TYPE`, 400 `SECTION_INVALID`

**მოთხოვნა** (სავალდებულო: `sections`, `revision`)

```json
{
  "sections": [{
      "key": "featured", "type": "products", "title": "რჩეული", "titleEn": "Featured", "limit": 10,
      "isActive": true, "source": {"kind": "featured"}
    }],
  "revision": 4
}
```

**პასუხი** 200

```json
{
  "sections": [{
      "key": "...", "type": "...", "title": "...", "titleEn": "...", "text": "...", "textEn": "...",
      "content": "...", "contentEn": "...", "image": "...", "imageMobile": "...", "imageAlt": "...",
      "imageAltEn": "...", "link": "...", "limit": 1, "campaignType": "...", "isActive": true,
      "startsAt": "2027-01-01T10:00:00.000Z", "endsAt": null,
      "source": {"kind": "...", "products": ["…"]}
    }],
  "version": 1, "revision": 1, "publishedAt": null, "publishedBy": null,
  "updatedAt": "2027-01-01T10:00:00.000Z", "updatedBy": "...", "hasChanges": true, "history": [],
  "types": {
    "hero": {"ka": "...", "en": "...", "single": true},
    "categories": {"ka": "...", "en": "...", "single": true},
    "benefits": {"ka": "...", "en": "...", "single": true},
    "products": {"ka": "...", "en": "...", "source": true, "limit": true},
    "recommended": {"ka": "...", "en": "...", "limit": true, "single": true},
    "recent": {"ka": "...", "en": "...", "single": true},
    "campaigns": {"ka": "...", "en": "...", "campaignType": true},
    "brands": {"ka": "...", "en": "...", "limit": true, "single": true},
    "image": {"ka": "...", "en": "...", "image": true},
    "info": {"ka": "...", "en": "...", "content": true}
  },
  "sources": {
    "featured": {"ka": "...", "en": "..."}, "deals": {"ka": "...", "en": "..."},
    "discounted": {"ka": "...", "en": "..."}, "new": {"ka": "...", "en": "..."},
    "best_sellers": {"ka": "...", "en": "..."}, "category": {"ka": "...", "en": "..."},
    "brand": {"ka": "...", "en": "..."}, "manual": {"ka": "...", "en": "..."}
  }
}
```

### 19.26 `POST /api/homepage-publish`

მთავარი გვერდის გამოქვეყნება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `homepage.publish`
- **დადასტურება:** დადასტურების ფანჯარა

**მოთხოვნა** (სავალდებულო: `revision`)

```json
{"revision": 4}
```

**პასუხი** 200

```json
{
  "sections": [{
      "key": "...", "type": "...", "title": "...", "titleEn": "...", "text": "...", "textEn": "...",
      "content": "...", "contentEn": "...", "image": "...", "imageMobile": "...", "imageAlt": "...",
      "imageAltEn": "...", "link": "...", "limit": 1, "campaignType": "...", "isActive": true,
      "startsAt": "2027-01-01T10:00:00.000Z", "endsAt": null,
      "source": {"kind": "...", "products": ["…"]}
    }],
  "version": 1, "revision": 1, "publishedAt": "2027-01-01T10:00:00.000Z", "publishedBy": "...",
  "updatedAt": "2027-01-01T10:00:00.000Z", "updatedBy": "...", "hasChanges": true, "history": [],
  "types": {
    "hero": {"ka": "...", "en": "...", "single": true},
    "categories": {"ka": "...", "en": "...", "single": true},
    "benefits": {"ka": "...", "en": "...", "single": true},
    "products": {"ka": "...", "en": "...", "source": true, "limit": true},
    "recommended": {"ka": "...", "en": "...", "limit": true, "single": true},
    "recent": {"ka": "...", "en": "...", "single": true},
    "campaigns": {"ka": "...", "en": "...", "campaignType": true},
    "brands": {"ka": "...", "en": "...", "limit": true, "single": true},
    "image": {"ka": "...", "en": "...", "image": true},
    "info": {"ka": "...", "en": "...", "content": true}
  },
  "sources": {
    "featured": {"ka": "...", "en": "..."}, "deals": {"ka": "...", "en": "..."},
    "discounted": {"ka": "...", "en": "..."}, "new": {"ka": "...", "en": "..."},
    "best_sellers": {"ka": "...", "en": "..."}, "category": {"ka": "...", "en": "..."},
    "brand": {"ka": "...", "en": "..."}, "manual": {"ka": "...", "en": "..."}
  }
}
```

### 19.27 `POST /api/homepage-restore`

ვერსიის ან საწყისი წყობის აღდგენა მონახაზში.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `homepage.update`
- **დადასტურება:** დადასტურების ფანჯარა

**მოთხოვნა** (სავალდებულო: `version`, `revision`)

```json
{"version": 1, "revision": 4}
```

**პასუხი** 200

```json
{
  "sections": [{
      "key": "...", "type": "...", "title": "...", "titleEn": "...", "text": "...", "textEn": "...",
      "content": "...", "contentEn": "...", "image": "...", "imageMobile": "...", "imageAlt": "...",
      "imageAltEn": "...", "link": "...", "limit": 1, "campaignType": "...", "isActive": true,
      "startsAt": null, "endsAt": null, "source": {"kind": "..."}
    }],
  "version": 1, "revision": 1, "publishedAt": "2027-01-01T10:00:00.000Z", "publishedBy": "...",
  "updatedAt": "2027-01-01T10:00:00.000Z", "updatedBy": "...", "hasChanges": true, "history": [],
  "types": {
    "hero": {"ka": "...", "en": "...", "single": true},
    "categories": {"ka": "...", "en": "...", "single": true},
    "benefits": {"ka": "...", "en": "...", "single": true},
    "products": {"ka": "...", "en": "...", "source": true, "limit": true},
    "recommended": {"ka": "...", "en": "...", "limit": true, "single": true},
    "recent": {"ka": "...", "en": "...", "single": true},
    "campaigns": {"ka": "...", "en": "...", "campaignType": true},
    "brands": {"ka": "...", "en": "...", "limit": true, "single": true},
    "image": {"ka": "...", "en": "...", "image": true},
    "info": {"ka": "...", "en": "...", "content": true}
  },
  "sources": {
    "featured": {"ka": "...", "en": "..."}, "deals": {"ka": "...", "en": "..."},
    "discounted": {"ka": "...", "en": "..."}, "new": {"ka": "...", "en": "..."},
    "best_sellers": {"ka": "...", "en": "..."}, "category": {"ka": "...", "en": "..."},
    "brand": {"ka": "...", "en": "..."}, "manual": {"ka": "...", "en": "..."}
  }
}
```

## 20. მედია

### 20.1 `GET /api/media-list`

სურათების სია ფილტრებით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `media.view`
- **პარამეტრები:** `search`, `type`, `folder`, `status`, `from`, `to`, `sort`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "width": 1, "height": 1, "originalName": "...",
      "mimeType": "...", "size": 1, "alt": "...", "altEn": "...", "folder": "...",
      "uploadedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."}, "provider": "...",
      "status": "...", "createdAt": "2027-01-01T10:00:00.000Z",
      "updatedAt": "2027-01-01T10:00:00.000Z", "url": "..."
    }],
  "total": 1, "page": 1, "pages": 1, "folders": ["..."]
}
```

### 20.2 `GET /api/media-details/:id`

სურათი და სად გამოიყენება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `media.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "uploadedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "width": 1, "height": 1, "originalName": "...",
  "mimeType": "...", "size": 1, "alt": "...", "altEn": "...", "folder": "...", "provider": "...",
  "status": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "url": "...", "usage": [{"type": "...", "id": "64f0c1a2b3d4e5f601234567", "name": "..."}]
}
```

### 20.3 `POST /api/media-upload`

სურათის ატვირთვა ბიბლიოთეკაში.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `media.upload`
- **ლიმიტი:** 120 მოთხოვნა 5 წუთში
- **პარამეტრები:** `name`, `folder`
- **მოთხოვნა:** სხეული: სურათის ბაიტები (Content-Type: image/*)
- **შეცდომები:** 400 `IMAGE_INVALID`, 400 `IMAGE_DIMENSIONS`

**პასუხი** 200

```json
{
  "uploadedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "width": 1, "height": 1, "originalName": "...",
  "mimeType": "...", "size": 1, "alt": "...", "altEn": "...", "folder": "...", "provider": "...",
  "status": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "url": "...", "created": true
}
```

### 20.4 `PUT /api/media-update/:id`

აღწერა, საქაღალდე და ფაილის სახელი.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `media.update`
- **მისამართში:** `id`

**მოთხოვნა**

```json
{"alt": "...", "altEn": "...", "folder": "catalog", "originalName": "photo.jpg"}
```

**პასუხი** 200

```json
{
  "uploadedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "width": 1, "height": 1, "originalName": "...",
  "mimeType": "...", "size": 1, "alt": "...", "altEn": "...", "folder": "...", "provider": "...",
  "status": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "url": "..."
}
```

### 20.5 `PUT /api/media-status-update/:id`

არქივში გადატანა ან აღდგენა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `media.archive`
- **მისამართში:** `id`

**მოთხოვნა** (სავალდებულო: `archived`)

```json
{"archived": true}
```

**პასუხი** 200

```json
{
  "uploadedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "width": 1, "height": 1, "originalName": "...",
  "mimeType": "...", "size": 1, "alt": "...", "altEn": "...", "folder": "...", "provider": "...",
  "status": "...", "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "url": "..."
}
```

### 20.6 `DELETE /api/media-delete/:id`

გამოუყენებელი სურათის წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `media.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 409 `MEDIA_IN_USE`

**პასუხი** 200

```json
{"message": "..."}
```

### 20.7 `POST /api/image-upload`

სურათის ატვირთვა რედაქტორიდან.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `products.images.manage`, `categories.create`, `categories.update`, `brands.create`, `brands.update`, `banners.create`, `banners.update`, `campaigns.create`, `campaigns.update`
- **ლიმიტი:** 120 მოთხოვნა 5 წუთში
- **პარამეტრები:** `name`, `folder`
- **მოთხოვნა:** სხეული: სურათის ბაიტები (Content-Type: image/*)
- **შეცდომები:** 400 `IMAGE_INVALID`

**პასუხი** 201

```json
{"url": "..."}
```

### 20.8 `GET /api/image/:id`

საჯარო სურათი (w — სიგანე).

- **წვდომა:** ღია (სურათი მისამართით იხსნება)
- **მისამართში:** `id`
- **პარამეტრები:** `w`
- **შემოწმება:** w ≤ 480-ზე მცირე ზომა ბრუნდება, სხვა შემთხვევაში დიდი

**პასუხი** 200: `image/webp`

## 21. კონფიგურაციის ჩანაწერები

### 21.1 `GET /api/brand-admin-list`

ბრენდები: სია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `brands.view`, `products.view`
- **პარამეტრები:** `search`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "logo": "...",
      "description": "...", "descriptionEn": "...", "order": 1, "isFeatured": true, "isActive": true,
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1,
      "translationStatus": "..."
    }],
  "total": 1, "page": 1, "pages": 1
}
```

### 21.2 `POST /api/brand-create`

ბრენდი: დამატება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `brands.create`

**მოთხოვნა** (სავალდებულო: `name`)

```json
{
  "name": "Example", "nameEn": "Example", "logo": "/api/image/64f0c1a2b3d4e5f601234567",
  "description": "", "descriptionEn": "", "order": 0, "isFeatured": false, "isActive": true
}
```

**პასუხი** 201

```json
{
  "name": "...", "nameEn": "...", "slug": "...", "logo": "...", "description": "...",
  "descriptionEn": "...", "order": 1, "isFeatured": true, "isActive": true,
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.3 `PUT /api/brand-update/:id`

ბრენდი: შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `brands.update`, `brands.activate`, `brands.deactivate`
- **მისამართში:** `id`
- **შემოწმება:** გაგზავნილი ველები იცვლება, დანარჩენი უცვლელია

**მოთხოვნა**

```json
{
  "name": "Example", "nameEn": "Example", "logo": "/api/image/64f0c1a2b3d4e5f601234567",
  "description": "", "descriptionEn": "", "order": 0, "isFeatured": false, "isActive": true
}
```

**პასუხი** 200

```json
{
  "name": "...", "nameEn": "...", "slug": "...", "logo": "...", "description": "...",
  "descriptionEn": "...", "order": 1, "isFeatured": true, "isActive": true,
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.4 `DELETE /api/brand-delete/:id`

ბრენდი: წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `brands.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**პასუხი** 200

```json
{"message": "..."}
```

### 21.5 `GET /api/banner-admin-list`

ბანერები: სია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `banners.view`
- **პარამეტრები:** `search`, `page`, `limit`

**პასუხი** 200

```json
{"items": [], "total": 1, "page": 1, "pages": 1}
```

### 21.6 `POST /api/banner-create`

ბანერი: დამატება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `banners.create`

**მოთხოვნა** (სავალდებულო: `title`)

```json
{
  "title": "...", "titleEn": "...", "subtitle": "", "subtitleEn": "",
  "imageDesktop": "/api/image/64f0c1a2b3d4e5f601234567",
  "imageMobile": "/api/image/64f0c1a2b3d4e5f601234567", "ctaText": "", "ctaTextEn": "",
  "targetUrl": "/catalog", "order": 0, "showCountdown": false, "isActive": true,
  "startsAt": "2027-01-01T00:00:00.000Z", "endsAt": "2027-01-31T20:00:00.000Z"
}
```

**პასუხი** 201

```json
{
  "title": "...", "titleEn": "...", "subtitle": "...", "subtitleEn": "...", "imageDesktop": "...",
  "imageMobile": "...", "ctaText": "...", "ctaTextEn": "...", "targetUrl": "...", "order": 1,
  "showCountdown": true, "isActive": true, "startsAt": "2027-01-01T10:00:00.000Z",
  "endsAt": "2027-01-01T10:00:00.000Z", "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.7 `PUT /api/banner-update/:id`

ბანერი: შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `banners.update`, `banners.activate`, `banners.deactivate`
- **მისამართში:** `id`
- **შემოწმება:** გაგზავნილი ველები იცვლება, დანარჩენი უცვლელია

**მოთხოვნა**

```json
{
  "title": "...", "titleEn": "...", "subtitle": "", "subtitleEn": "",
  "imageDesktop": "/api/image/64f0c1a2b3d4e5f601234567",
  "imageMobile": "/api/image/64f0c1a2b3d4e5f601234567", "ctaText": "", "ctaTextEn": "",
  "targetUrl": "/catalog", "order": 0, "showCountdown": false, "isActive": true,
  "startsAt": "2027-01-01T00:00:00.000Z", "endsAt": "2027-01-31T20:00:00.000Z"
}
```

**პასუხი** 200

```json
{
  "title": "...", "titleEn": "...", "subtitle": "...", "subtitleEn": "...", "imageDesktop": "...",
  "imageMobile": "...", "ctaText": "...", "ctaTextEn": "...", "targetUrl": "...", "order": 1,
  "showCountdown": true, "isActive": true, "startsAt": null, "endsAt": null,
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.8 `DELETE /api/banner-delete/:id`

ბანერი: წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `banners.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**პასუხი** 200

```json
{"message": "..."}
```

### 21.9 `GET /api/campaign-admin-list`

კამპანიები: სია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `campaigns.view`
- **პარამეტრები:** `search`, `page`, `limit`

**პასუხი** 200

```json
{"items": [], "total": 1, "page": 1, "pages": 1}
```

### 21.10 `POST /api/campaign-create`

კამპანია: დამატება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `campaigns.create`

**მოთხოვნა** (სავალდებულო: `title`)

```json
{
  "title": "...", "titleEn": "...", "type": "flash", "description": "", "descriptionEn": "",
  "image": "/api/image/64f0c1a2b3d4e5f601234567", "products": ["64f0c1a2b3d4e5f601234567"],
  "order": 0, "isActive": true, "startsAt": "2027-01-01T00:00:00.000Z",
  "endsAt": "2027-01-31T20:00:00.000Z"
}
```

**პასუხი** 201

```json
{
  "title": "...", "titleEn": "...", "slug": "...", "type": "...", "description": "...",
  "descriptionEn": "...", "image": "...", "products": ["64f0c1a2b3d4e5f601234567"], "order": 1,
  "isActive": true, "startsAt": null, "endsAt": "2027-01-01T10:00:00.000Z",
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.11 `PUT /api/campaign-update/:id`

კამპანია: შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `campaigns.update`, `campaigns.activate`, `campaigns.deactivate`
- **მისამართში:** `id`
- **შემოწმება:** გაგზავნილი ველები იცვლება, დანარჩენი უცვლელია

**მოთხოვნა**

```json
{
  "title": "...", "titleEn": "...", "type": "flash", "description": "", "descriptionEn": "",
  "image": "/api/image/64f0c1a2b3d4e5f601234567", "products": ["64f0c1a2b3d4e5f601234567"],
  "order": 0, "isActive": true, "startsAt": "2027-01-01T00:00:00.000Z",
  "endsAt": "2027-01-31T20:00:00.000Z"
}
```

**პასუხი** 200

```json
{
  "title": "...", "titleEn": "...", "slug": "...", "type": "...", "description": "...",
  "descriptionEn": "...", "image": "...", "products": ["64f0c1a2b3d4e5f601234567"], "order": 1,
  "isActive": true, "startsAt": null, "endsAt": "2027-01-01T10:00:00.000Z",
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.12 `DELETE /api/campaign-delete/:id`

კამპანია: წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `campaigns.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**პასუხი** 200

```json
{"message": "..."}
```

### 21.13 `GET /api/promo-code-admin-list`

პრომოკოდები: სია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `promo-codes.view`
- **პარამეტრები:** `search`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "code": "...", "description": "", "type": "fixed",
      "value": 1, "minOrderTotal": 1, "maxDiscount": null, "usageLimit": null,
      "usageLimitPerCustomer": null, "usedCount": 1, "isActive": true, "startsAt": null,
      "endsAt": null, "kind": "code", "title": "...", "titleEn": "...", "descriptionEn": "",
      "automatic": true, "products": [], "categories": [], "brands": [], "minQuantity": 1,
      "firstOrderOnly": false, "customers": [], "segments": [], "stackable": false, "priority": 1,
      "combineWithBundles": true, "createdAt": "2027-01-01T10:00:00.000Z",
      "updatedAt": "2027-01-01T10:00:00.000Z"
    }
  ],
  "total": 1, "page": 1, "pages": 1
}
```

### 21.14 `POST /api/promo-code-create`

პრომოკოდი: დამატება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `promo-codes.create`

**მოთხოვნა** (სავალდებულო: `code`, `type`)

```json
{
  "code": "SAMPLE10", "description": "", "type": "percent", "value": 10, "minOrderTotal": 0,
  "maxDiscount": null, "usageLimit": null, "usageLimitPerCustomer": 1, "isActive": true,
  "startsAt": "2027-01-01T00:00:00.000Z", "endsAt": "2027-01-31T20:00:00.000Z", "title": "",
  "titleEn": "", "automatic": false, "products": [], "categories": [], "brands": [],
  "minQuantity": 0, "firstOrderOnly": false, "customers": [], "segments": [], "stackable": false,
  "priority": 0, "combineWithBundles": true
}
```

**პასუხი** 201

```json
{
  "code": "...", "description": "...", "type": "...", "value": 1, "minOrderTotal": 1,
  "maxDiscount": null, "usageLimit": 1, "usageLimitPerCustomer": 1, "usedCount": 1, "isActive": true,
  "startsAt": null, "endsAt": null, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.15 `PUT /api/promo-code-update/:id`

პრომოკოდი: შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `promo-codes.update`, `promo-codes.activate`, `promo-codes.deactivate`
- **მისამართში:** `id`
- **შემოწმება:** გაგზავნილი ველები იცვლება, დანარჩენი უცვლელია

**მოთხოვნა**

```json
{
  "code": "SAMPLE10", "description": "", "type": "percent", "value": 10, "minOrderTotal": 0,
  "maxDiscount": null, "usageLimit": null, "usageLimitPerCustomer": 1, "isActive": true,
  "startsAt": "2027-01-01T00:00:00.000Z", "endsAt": "2027-01-31T20:00:00.000Z", "title": "",
  "titleEn": "", "automatic": false, "products": [], "categories": [], "brands": [],
  "minQuantity": 0, "firstOrderOnly": false, "customers": [], "segments": [], "stackable": false,
  "priority": 0, "combineWithBundles": true
}
```

**პასუხი** 200

```json
{
  "code": "...", "description": "...", "type": "...", "value": 1, "minOrderTotal": 1,
  "maxDiscount": null, "usageLimit": null, "usageLimitPerCustomer": null, "usedCount": 1,
  "isActive": true, "startsAt": null, "endsAt": null, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.16 `DELETE /api/promo-code-delete/:id`

პრომოკოდი: წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `promo-codes.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**პასუხი** 200

```json
{"message": "..."}
```

### 21.17 `GET /api/bundle-admin-list`

კომპლექტები: სია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `bundles.view`
- **პარამეტრები:** `search`, `page`, `limit`

**პასუხი** 200

```json
{"items": [], "total": 1, "page": 1, "pages": 1}
```

### 21.18 `POST /api/bundle-create`

კომპლექტი: დამატება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `bundles.create`

**მოთხოვნა** (სავალდებულო: `products`, `discountPercent`)

```json
{
  "title": "...", "titleEn": "...",
  "products": ["64f0c1a2b3d4e5f601234567", "64f0c1a2b3d4e5f601234567"], "discountPercent": 10,
  "isActive": true, "startsAt": "2027-01-01T00:00:00.000Z", "endsAt": "2027-01-31T20:00:00.000Z"
}
```

**პასუხი** 201

```json
{
  "title": "...", "titleEn": "...", "products": ["64f0c1a2b3d4e5f601234567"], "discountPercent": 1,
  "isActive": true, "startsAt": null, "endsAt": null, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.19 `PUT /api/bundle-update/:id`

კომპლექტი: შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `bundles.update`, `bundles.activate`, `bundles.deactivate`
- **მისამართში:** `id`
- **შემოწმება:** გაგზავნილი ველები იცვლება, დანარჩენი უცვლელია

**მოთხოვნა**

```json
{
  "title": "...", "titleEn": "...",
  "products": ["64f0c1a2b3d4e5f601234567", "64f0c1a2b3d4e5f601234567"], "discountPercent": 10,
  "isActive": true, "startsAt": "2027-01-01T00:00:00.000Z", "endsAt": "2027-01-31T20:00:00.000Z"
}
```

**პასუხი** 200

```json
{
  "title": "...", "titleEn": "...", "products": ["64f0c1a2b3d4e5f601234567"], "discountPercent": 1,
  "isActive": true, "startsAt": null, "endsAt": null, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.20 `DELETE /api/bundle-delete/:id`

კომპლექტი: წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `bundles.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**პასუხი** 200

```json
{"message": "..."}
```

### 21.21 `GET /api/shipping-method-admin-list`

მიწოდების მეთოდები: სია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `shipping-methods.view`, `payment-methods.view`
- **პარამეტრები:** `search`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "code": "...", "type": "...", "name": "...", "nameEn": "...",
      "description": "...", "descriptionEn": "...", "instructions": "...", "instructionsEn": "...",
      "fee": 1, "freeFrom": 1, "minTime": 1, "maxTime": 1, "timeUnit": "...", "minOrder": null,
      "maxOrder": 1, "paymentMethods": [], "locations": ["64f0c1a2b3d4e5f601234567"], "order": 1,
      "isActive": true, "rates": ["{…}"], "__v": 1, "createdAt": "2027-01-01T10:00:00.000Z",
      "updatedAt": "2027-01-01T10:00:00.000Z"
    }],
  "total": 1, "page": 1, "pages": 1
}
```

### 21.22 `POST /api/shipping-method-create`

მიწოდების მეთოდი: დამატება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `shipping-methods.create`
- **შემოწმება:** code შექმნის შემდეგ აღარ იცვლება (CODE_LOCKED). მიგრაციამდე შექმნა უარყოფილია (CONFIG_NOT_MIGRATED)
- **შეცდომები:** 409 `CONFIG_NOT_MIGRATED`

**მოთხოვნა** (სავალდებულო: `code`, `name`)

```json
{
  "code": "standard", "type": "delivery", "name": "სტანდარტული", "nameEn": "Standard",
  "description": "", "descriptionEn": "", "instructions": "", "instructionsEn": "", "fee": 12,
  "freeFrom": 200, "minTime": 2, "maxTime": 4, "timeUnit": "business_days", "minOrder": null,
  "maxOrder": null, "paymentMethods": [], "locations": ["64f0c1a2b3d4e5f601234567"],
  "rates": [{
      "location": "64f0c1a2b3d4e5f601234567", "fee": 15, "freeFrom": null, "noFree": false,
      "minTime": 3, "maxTime": 5, "isActive": true
    }],
  "order": 0, "isActive": true
}
```

**პასუხი** 201

```json
{
  "code": "...", "type": "...", "name": "...", "nameEn": "...", "description": "...",
  "descriptionEn": "...", "instructions": "...", "instructionsEn": "...", "fee": 1, "freeFrom": null,
  "minTime": 1, "maxTime": 1, "timeUnit": "...", "minOrder": null, "maxOrder": 1,
  "paymentMethods": [], "locations": ["64f0c1a2b3d4e5f601234567"], "order": 1, "isActive": true,
  "_id": "64f0c1a2b3d4e5f601234567", "rates": [], "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.23 `PUT /api/shipping-method-update/:id`

მიწოდების მეთოდი: შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `shipping-methods.update`, `shipping-methods.activate`, `shipping-methods.deactivate`
- **მისამართში:** `id`
- **შემოწმება:** გაგზავნილი ველები იცვლება, დანარჩენი უცვლელია. code შექმნის შემდეგ აღარ იცვლება (CODE_LOCKED). მიგრაციამდე შექმნა უარყოფილია (CONFIG_NOT_MIGRATED)
- **შეცდომები:** 400 `RATE_CONFLICT`, 400 `RATE_OUTSIDE_AREA`, 400 `DELIVERY_METHOD_INVALID`, 400 `CODE_LOCKED`, 409 `LAST_ACTIVE_METHOD`

**მოთხოვნა**

```json
{
  "code": "standard", "type": "delivery", "name": "სტანდარტული", "nameEn": "Standard",
  "description": "", "descriptionEn": "", "instructions": "", "instructionsEn": "", "fee": 12,
  "freeFrom": 200, "minTime": 2, "maxTime": 4, "timeUnit": "business_days", "minOrder": null,
  "maxOrder": null, "paymentMethods": [], "locations": ["64f0c1a2b3d4e5f601234567"],
  "rates": [{
      "location": "64f0c1a2b3d4e5f601234567", "fee": 15, "freeFrom": null, "noFree": false,
      "minTime": 3, "maxTime": 5, "isActive": true
    }],
  "order": 0, "isActive": true
}
```

**პასუხი** 200

```json
{
  "code": "...", "type": "...", "name": "...", "nameEn": "...", "description": "...",
  "descriptionEn": "...", "instructions": "...", "instructionsEn": "...", "fee": 1, "freeFrom": 1,
  "minTime": 1, "maxTime": 1, "timeUnit": "...", "minOrder": null, "maxOrder": null,
  "paymentMethods": [], "locations": ["64f0c1a2b3d4e5f601234567"],
  "rates": [{
      "location": "64f0c1a2b3d4e5f601234567", "fee": 1, "freeFrom": 1, "noFree": true, "minTime": 1,
      "maxTime": 1, "isActive": true
    }],
  "order": 1, "isActive": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.24 `DELETE /api/shipping-method-delete/:id`

მიწოდების მეთოდი: წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `shipping-methods.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 409 `METHOD_ACTIVE`

**პასუხი** 200

```json
{"message": "..."}
```

### 21.25 `GET /api/shipping-location-admin-list`

ლოკაციები: სია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `shipping-locations.view`, `shipping-methods.view`, `pickup-locations.view`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "code": "...", "type": "...", "name": "...", "nameEn": "...",
      "parent": "64f0c1a2b3d4e5f601234567", "order": 1, "isActive": true, "deliveryAvailable": true,
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
    }],
  "total": 1, "page": 1, "pages": 1, "migrated": true
}
```

### 21.26 `POST /api/shipping-location-create`

ლოკაცია: დამატება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `shipping-locations.create`
- **შემოწმება:** type: country, region, city ან area
- **შეცდომები:** 400 `LOCATION_PARENT_INVALID`

**მოთხოვნა** (სავალდებულო: `type`, `name`)

```json
{
  "code": "tbilisi", "type": "city", "name": "თბილისი", "nameEn": "Tbilisi",
  "parent": "64f0c1a2b3d4e5f601234567", "order": 0, "isActive": true, "deliveryAvailable": true
}
```

**პასუხი** 201

```json
{
  "code": "...", "type": "...", "name": "...", "nameEn": "...", "parent": "64f0c1a2b3d4e5f601234567",
  "order": 1, "isActive": true, "deliveryAvailable": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.27 `PUT /api/shipping-location-update/:id`

ლოკაცია: შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `shipping-locations.update`, `shipping-locations.activate`, `shipping-locations.deactivate`
- **მისამართში:** `id`
- **შემოწმება:** გაგზავნილი ველები იცვლება, დანარჩენი უცვლელია. type: country, region, city ან area
- **შეცდომები:** 409 `LOCATION_HAS_CHILDREN`

**მოთხოვნა**

```json
{
  "code": "tbilisi", "type": "city", "name": "თბილისი", "nameEn": "Tbilisi",
  "parent": "64f0c1a2b3d4e5f601234567", "order": 0, "isActive": true, "deliveryAvailable": true
}
```

**პასუხი** 200

```json
{
  "code": "...", "type": "...", "name": "...", "nameEn": "...", "parent": "64f0c1a2b3d4e5f601234567",
  "order": 1, "isActive": true, "deliveryAvailable": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.28 `DELETE /api/shipping-location-delete/:id`

ლოკაცია: წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `shipping-locations.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 409 `LOCATION_IN_USE`

**პასუხი** 200

```json
{"message": "..."}
```

### 21.29 `GET /api/pickup-location-admin-list`

გატანის ადგილები: სია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `pickup-locations.view`
- **პარამეტრები:** `search`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "address": "...",
      "addressEn": "...", "city": "64f0c1a2b3d4e5f601234567", "phone": "...",
      "email": "user@example.com", "workingHours": "...", "workingHoursEn": "...",
      "instructions": "...", "instructionsEn": "...", "order": 1, "isActive": true,
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
    }],
  "total": 1, "page": 1, "pages": 1
}
```

### 21.30 `POST /api/pickup-location-create`

გატანის ადგილი: დამატება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `pickup-locations.create`

**მოთხოვნა** (სავალდებულო: `name`, `address`)

```json
{
  "name": "ფილიალი", "nameEn": "Branch", "address": "...", "addressEn": "...",
  "city": "64f0c1a2b3d4e5f601234567", "phone": "+995320000000", "email": "",
  "workingHours": "10:00-19:00", "workingHoursEn": "10:00-19:00", "instructions": "",
  "instructionsEn": "", "order": 0, "isActive": true
}
```

**პასუხი** 201

```json
{
  "name": "...", "nameEn": "...", "address": "...", "addressEn": "...",
  "city": "64f0c1a2b3d4e5f601234567", "phone": "...", "email": "user@example.com",
  "workingHours": "...", "workingHoursEn": "...", "instructions": "...", "instructionsEn": "...",
  "order": 1, "isActive": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.31 `PUT /api/pickup-location-update/:id`

გატანის ადგილი: შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `pickup-locations.update`, `pickup-locations.activate`, `pickup-locations.deactivate`
- **მისამართში:** `id`
- **შემოწმება:** გაგზავნილი ველები იცვლება, დანარჩენი უცვლელია

**მოთხოვნა**

```json
{
  "name": "ფილიალი", "nameEn": "Branch", "address": "...", "addressEn": "...",
  "city": "64f0c1a2b3d4e5f601234567", "phone": "+995320000000", "email": "",
  "workingHours": "10:00-19:00", "workingHoursEn": "10:00-19:00", "instructions": "",
  "instructionsEn": "", "order": 0, "isActive": true
}
```

**პასუხი** 200

```json
{
  "name": "...", "nameEn": "...", "address": "...", "addressEn": "...",
  "city": "64f0c1a2b3d4e5f601234567", "phone": "...", "email": "user@example.com",
  "workingHours": "...", "workingHoursEn": "...", "instructions": "...", "instructionsEn": "...",
  "order": 1, "isActive": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.32 `DELETE /api/pickup-location-delete/:id`

გატანის ადგილი: წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `pickup-locations.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**პასუხი** 200

```json
{"message": "..."}
```

### 21.33 `GET /api/return-reason-admin-list`

დაბრუნების მიზეზები: სია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `return-reasons.view`
- **პარამეტრები:** `search`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "requiresComment": true,
      "order": 1, "isActive": true, "__v": 1, "createdAt": "2027-01-01T10:00:00.000Z",
      "updatedAt": "2027-01-01T10:00:00.000Z"
    }],
  "total": 1, "page": 1, "pages": 1
}
```

### 21.34 `POST /api/return-reason-create`

დაბრუნების მიზეზი: დამატება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `return-reasons.create`

**მოთხოვნა** (სავალდებულო: `name`)

```json
{"name": "დეფექტი", "nameEn": "Defect", "requiresComment": true, "order": 0, "isActive": true}
```

**პასუხი** 201

```json
{
  "name": "...", "nameEn": "...", "requiresComment": true, "order": 1, "isActive": true,
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.35 `PUT /api/return-reason-update/:id`

დაბრუნების მიზეზი: შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `return-reasons.update`, `return-reasons.activate`, `return-reasons.deactivate`
- **მისამართში:** `id`
- **შემოწმება:** გაგზავნილი ველები იცვლება, დანარჩენი უცვლელია

**მოთხოვნა**

```json
{"name": "დეფექტი", "nameEn": "Defect", "requiresComment": true, "order": 0, "isActive": true}
```

**პასუხი** 200

```json
{
  "name": "...", "nameEn": "...", "requiresComment": true, "order": 1, "isActive": true,
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.36 `DELETE /api/return-reason-delete/:id`

დაბრუნების მიზეზი: წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `return-reasons.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**პასუხი** 200

```json
{"message": "..."}
```

### 21.37 `GET /api/faq-admin-list`

ხშირი კითხვები: სია.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `faq.view`
- **პარამეტრები:** `search`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [{
      "_id": "64f0c1a2b3d4e5f601234567", "question": "...", "questionEn": "...", "answer": "...",
      "answerEn": "...", "category": "...", "categoryEn": "...", "order": 1, "isActive": true,
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1,
      "translationStatus": "..."
    }],
  "total": 1, "page": 1, "pages": 1
}
```

### 21.38 `POST /api/faq-create`

კითხვა: დამატება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `faq.create`

**მოთხოვნა** (სავალდებულო: `question`, `answer`)

```json
{
  "question": "...", "questionEn": "...", "answer": "...", "answerEn": "...", "category": "მიწოდება",
  "categoryEn": "Delivery", "order": 0, "isActive": true
}
```

**პასუხი** 201

```json
{
  "question": "...", "questionEn": "...", "answer": "...", "answerEn": "...", "category": "...",
  "categoryEn": "...", "order": 1, "isActive": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.39 `PUT /api/faq-update/:id`

კითხვა: შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** ერთ-ერთი `faq.update`, `faq.activate`, `faq.deactivate`
- **მისამართში:** `id`
- **შემოწმება:** გაგზავნილი ველები იცვლება, დანარჩენი უცვლელია

**მოთხოვნა**

```json
{
  "question": "...", "questionEn": "...", "answer": "...", "answerEn": "...", "category": "მიწოდება",
  "categoryEn": "Delivery", "order": 0, "isActive": true
}
```

**პასუხი** 200

```json
{
  "question": "...", "questionEn": "...", "answer": "...", "answerEn": "...", "category": "...",
  "categoryEn": "...", "order": 1, "isActive": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.40 `DELETE /api/faq-delete/:id`

კითხვა: წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `faq.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**პასუხი** 200

```json
{"message": "..."}
```

## 22. ანალიტიკა

### 22.1 `GET /api/analytics-overview`

პერიოდის მთავარი მაჩვენებლები შედარებით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `analytics.view`
- **პარამეტრები:** `range`, `from`, `to`, `unit`

**პასუხი** 200

```json
{
  "range": {
    "key": "...", "unit": "day", "days": 1, "timezone": "...", "currency": "...",
    "from": "2027-01-01", "to": "2027-01-01", "previous": {"from": "2027-01-01", "to": "2027-01-01"}
  },
  "sales": {
    "totals": {
      "orders": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
      "orderValue": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
      "completed": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
      "pending": {"value": 1, "previous": 1, "difference": 1, "percent": null},
      "processing": {"value": 1, "previous": 1, "difference": 1, "percent": null},
      "cancelled": {"value": 1, "previous": 1, "difference": 1, "percent": null},
      "cancelledValue": {"value": 1, "previous": 1, "difference": 1, "percent": null},
      "returned": {"value": 1, "previous": 1, "difference": 1, "percent": null},
      "sold": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
      "soldValue": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
      "gross": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
      "discounts": {"value": 1, "previous": 1, "difference": 1, "percent": null},
      "exchangeCredit": {"value": 1, "previous": 1, "difference": 1, "percent": null},
      "refundedGoods": {"value": 1, "previous": 1, "difference": 1, "percent": null},
      "shipping": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
      "awaiting": {"value": 1, "previous": 1, "difference": 1, "percent": null},
      "awaitingValue": {"value": 1, "previous": 1, "difference": 1, "percent": null},
      "received": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
      "refunded": {"value": 1, "previous": 1, "difference": 1, "percent": null},
      "net": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
      "averageOrder": {"value": 1, "previous": 1, "difference": 1, "percent": 1}
    },
    "points": [
      {
        "date": "2027-01-01", "orders": 1, "orderValue": 1, "completed": 1, "pending": 1,
        "processing": 1, "cancelled": 1, "cancelledValue": 1, "returned": 1, "sold": 1,
        "soldValue": 1, "gross": 1, "discounts": 1, "exchangeCredit": 1, "refundedGoods": 1,
        "shipping": 1, "awaiting": 1, "awaitingValue": 1, "received": 1, "refunded": 1, "net": 1,
        "averageOrder": 1
      }
    ],
    "previousPoints": [{"date": "2027-01-01", "net": 1, "orders": 1, "received": 1}]
  },
  "customers": {
    "registered": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "new": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "suspended": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "active": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
    "firstTime": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
    "returning": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "repeatRate": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
    "averageValue": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
    "frequency": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
    "returningShare": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "lifetimeValue": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
    "withoutPurchases": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "inactive": {"value": 1, "previous": 1, "difference": 1, "percent": null}
  },
  "products": {"active": 1, "outOfStock": 1, "lowStock": 1}, "limitations": []
}
```

### 22.2 `GET /api/analytics-sales`

გაყიდვები, ფასდაკლებები, დაბრუნებები, მიწოდების შემოსავალი და საშუალო შეკვეთა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `analytics.sales.view`
- **პარამეტრები:** `range`, `from`, `to`, `unit`

**პასუხი** 200

```json
{
  "range": {
    "key": "...", "unit": "day", "days": 1, "timezone": "...", "currency": "...",
    "from": "2027-01-01", "to": "2027-01-01", "previous": {"from": "2027-01-01", "to": "2027-01-01"}
  },
  "totals": {
    "orders": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "orderValue": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "completed": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "pending": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "processing": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "cancelled": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "cancelledValue": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "returned": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "sold": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "soldValue": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "gross": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "discounts": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "exchangeCredit": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "refundedGoods": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "shipping": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "awaiting": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "awaitingValue": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "received": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "refunded": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "net": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "averageOrder": {"value": 1, "previous": 1, "difference": 1, "percent": null}
  },
  "points": [
    {
      "date": "2027-01-01", "orders": 1, "orderValue": 1, "completed": 1, "pending": 1,
      "processing": 1, "cancelled": 1, "cancelledValue": 1, "returned": 1, "sold": 1, "soldValue": 1,
      "gross": 1, "discounts": 1, "exchangeCredit": 1, "refundedGoods": 1, "shipping": 1,
      "awaiting": 1, "awaitingValue": 1, "received": 1, "refunded": 1, "net": 1, "averageOrder": 1
    }
  ],
  "previousPoints": [{"date": "2027-01-01", "net": 1, "orders": 1, "received": 1}],
  "limitations": []
}
```

### 22.3 `GET /api/analytics-orders`

შეკვეთები დროის, საათის, სტატუსისა და გაუქმების მიზეზის მიხედვით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `analytics.sales.view`
- **პარამეტრები:** `range`, `from`, `to`, `unit`

**პასუხი** 200

```json
{
  "range": {
    "key": "...", "unit": "day", "days": 1, "timezone": "...", "currency": "...",
    "from": "2027-01-01", "to": "2027-01-01", "previous": {"from": "2027-01-01", "to": "2027-01-01"}
  },
  "totals": {
    "orders": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
    "sold": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
    "completed": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
    "pending": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "processing": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "cancelled": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "returned": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "awaiting": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "averageOrder": {"value": 1, "previous": 1, "difference": 1, "percent": 1}
  },
  "points": [{"date": "2027-01-01", "orders": 1, "completed": 1, "cancelled": 1, "averageOrder": 1}],
  "byStatus": [{"key": "...", "count": 1, "value": 1}],
  "byPayment": [{"key": "...", "count": 1, "value": 1}], "byHour": [{"hour": 1, "count": 1}],
  "cancelledBy": [], "averageLines": 1, "averageUnits": 1
}
```

### 22.4 `GET /api/analytics-products`

პროდუქტების, ვარიანტების, კატეგორიების ან ბრენდების გაყიდვები; view=unsold აჩვენებს გაუყიდავს.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `analytics.products.view`
- **პარამეტრები:** `range`, `from`, `to`, `unit`, `dimension`, `view`, `category`, `brand`, `search`, `sort`, `page`, `limit`

**პასუხი** 200

```json
{
  "range": {
    "key": "...", "unit": "day", "days": 1, "timezone": "...", "currency": "...",
    "from": "2027-01-01", "to": "2027-01-01", "previous": {"from": "2027-01-01", "to": "2027-01-01"}
  },
  "items": [
    {
      "id": "64f0c1a2b3d4e5f601234567", "variantId": null, "name": "...", "nameEn": "",
      "variantLabel": "", "variantLabelEn": "", "sku": "", "quantity": 1, "gross": 1, "discount": 1,
      "refundedQuantity": 1, "refunded": 1, "cancelledQuantity": 1, "orders": 1, "net": 1,
      "share": 1, "averagePrice": 1, "stock": {"status": "available", "available": 1}
    }
  ],
  "total": 1, "page": 1, "pages": 1, "dimension": "...", "sort": "...",
  "totals": {
    "quantity": 1, "gross": 1, "discount": 1, "refundedQuantity": 1, "refunded": 1,
    "cancelledQuantity": 1, "net": 1
  }
}
```

### 22.5 `GET /api/analytics-customers`

პერიოდის მყიდველები. სახელი და ელ. ფოსტა მხოლოდ customers.view უფლებით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `analytics.customers.view`
- **პარამეტრები:** `range`, `from`, `to`, `unit`, `sort`, `page`, `limit`

**პასუხი** 200

```json
{
  "range": {
    "key": "...", "unit": "day", "days": 1, "timezone": "...", "currency": "...",
    "from": "2027-01-01", "to": "2027-01-01", "previous": {"from": "2027-01-01", "to": "2027-01-01"}
  },
  "totals": {
    "registered": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "new": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "suspended": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "active": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
    "firstTime": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
    "returning": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "repeatRate": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
    "averageValue": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
    "frequency": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
    "returningShare": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "lifetimeValue": {"value": 1, "previous": 1, "difference": 1, "percent": 1},
    "withoutPurchases": {"value": 1, "previous": 1, "difference": 1, "percent": null},
    "inactive": {"value": 1, "previous": 1, "difference": 1, "percent": null}
  },
  "points": [{"date": "2027-01-01", "new": 1, "firstTime": 1, "returning": 1}], "named": true,
  "top": {
    "items": [
      {
        "id": "64f0c1a2b3d4e5f601234567", "last": "2027-01-01T10:00:00.000Z", "orders": 1,
        "value": 1, "lifetimeOrders": 1, "lifetimeValue": 1, "name": "...",
        "email": "user@example.com"
      }
    ],
    "total": 1, "page": 1, "pages": 1
  }
}
```

### 22.6 `GET /api/analytics-payments`

გადახდის მცდელობები, წარმატების წილი, მეთოდები და დაბრუნებები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `analytics.payments.view`
- **პარამეტრები:** `range`, `from`, `to`, `unit`

**პასუხი** 200

```json
{
  "range": {
    "key": "...", "unit": "day", "days": 1, "timezone": "...", "currency": "...",
    "from": "2027-01-01", "to": "2027-01-01", "previous": {"from": "2027-01-01", "to": "2027-01-01"}
  },
  "totals": {
    "attempts": 1, "paid": 1, "pending": 1, "failed": 1, "cancelled": 1, "expired": 1,
    "paidAmount": 1, "pendingAmount": 1, "successRate": 1, "openExceptions": 1
  },
  "methods": [
    {
      "method": "cod", "provider": null, "label": "...", "attempts": 1, "paid": 1, "pending": 1,
      "failed": 1, "cancelled": 1, "expired": 1, "paidAmount": 1, "pendingAmount": 1,
      "successRate": 1
    }
  ],
  "points": [{"date": "2027-01-01", "received": 1, "refunded": 1}], "refunds": [], "failures": []
}
```

### 22.7 `GET /api/analytics-delivery`

მიწოდების მეთოდები, ლოკაციები და დრო.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `analytics.delivery.view`
- **პარამეტრები:** `range`, `from`, `to`, `unit`

**პასუხი** 200

```json
{
  "range": {
    "key": "...", "unit": "day", "days": 1, "timezone": "...", "currency": "...",
    "from": "2027-01-01", "to": "2027-01-01", "previous": {"from": "2027-01-01", "to": "2027-01-01"}
  },
  "totals": {
    "key": "", "name": "", "orders": 1, "value": 1, "fees": 1, "free": 1, "delivered": 1,
    "fulfillmentSample": 1, "deliverySample": 1, "pickup": 1, "fulfillmentHours": 1,
    "deliveryHours": 1
  },
  "methods": [
    {
      "key": "...", "name": "...", "orders": 1, "value": 1, "fees": 1, "free": 1, "delivered": 1,
      "fulfillmentSample": 1, "deliverySample": 1, "nameEn": null, "type": "delivery",
      "fulfillmentHours": 1, "deliveryHours": 1
    }
  ],
  "cities": [
    {
      "key": "...", "name": "...", "orders": 1, "value": 1, "fees": 1, "free": 1, "delivered": 1,
      "fulfillmentSample": 1, "deliverySample": 1, "nameEn": "", "fulfillmentHours": 1,
      "deliveryHours": 1
    }
  ],
  "regions": [
    {
      "key": "", "name": "", "orders": 1, "value": 1, "fees": 1, "free": 1, "delivered": 1,
      "fulfillmentSample": 1, "deliverySample": 1, "nameEn": "", "fulfillmentHours": 1,
      "deliveryHours": 1
    }
  ],
  "pickups": []
}
```

### 22.8 `GET /api/analytics-returns`

დაბრუნების მოთხოვნები, მიზეზები და პროდუქტები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `analytics.returns.view`
- **პარამეტრები:** `range`, `from`, `to`, `unit`

**პასუხი** 200

```json
{
  "range": {
    "key": "...", "unit": "day", "days": 1, "timezone": "...", "currency": "...",
    "from": "2027-01-01", "to": "2027-01-01", "previous": {"from": "2027-01-01", "to": "2027-01-01"}
  },
  "totals": {
    "requests": 1, "exchanges": 1, "completed": 1, "rejected": 1, "units": 1, "value": 1,
    "refunds": 1, "refunded": 1, "rate": 1
  },
  "points": [{"date": "2027-01-01", "requests": 1}], "byStatus": [], "reasons": [], "products": [],
  "categories": []
}
```

### 22.9 `GET /api/analytics-export`

ანგარიშის ფაილი, CSV ან XLSX, მაქსიმუმ 20 000 სტრიქონი. საჭიროა ანგარიშის განყოფილების უფლებაც.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `analytics.export`
- **პარამეტრები:** `report*`, `format`, `lang`, `range`, `from`, `to`, `unit`, `dimension`, `category`, `brand`, `search`, `sort`
- **ლიმიტი:** 20 მოთხოვნა 5 წუთში
- **შეცდომები:** 400 `RANGE_INVALID`

**პასუხი** 200: `text/csv`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`

## 23. CRM

### 23.1 `GET /api/crm-customer-details/:id`

კლიენტის ბარათი: შესყიდვები, ჭდეები, სეგმენტები, თანხმობა, დაბრუნებები, შეტყობინებები. ნაწილები უფლების მიხედვით ჩანს.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.customers.details.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z", "lastActiveAt": null,
  "cart": {"lines": 1, "updatedAt": null},
  "metrics": {
    "orders": 1, "value": 1, "average": 1, "first": "2027-01-01T10:00:00.000Z",
    "last": "2027-01-01T10:00:00.000Z", "interval": 1, "inactive": false
  },
  "tags": [], "segments": [{"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": ""}],
  "consent": {
    "inApp": {"granted": false, "at": null}, "email": {"granted": false, "at": null},
    "sms": {"granted": false, "at": null}, "promotional": {"granted": false, "at": null},
    "availability": {"granted": false, "at": null}, "priceDrop": {"granted": false, "at": null}
  },
  "consentHistory": [], "returns": [], "refunds": [], "offers": [], "deliveries": []
}
```

### 23.2 `GET /api/crm-customer-search`

კლიენტის პოვნა არჩევისთვის, მაქსიმუმ 10.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `customers.view`
- **პარამეტრები:** `search`, `ids`

**პასუხი** 200

```json
{
  "items": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
      "email": "user@example.com"
    }
  ]
}
```

### 23.3 `GET /api/crm-tag-list`

ჭდეები და კლიენტების რაოდენობა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.view`

**პასუხი** 200

```json
{
  "items": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "description": "...",
      "color": "red", "isActive": true, "createdAt": "2027-01-01T10:00:00.000Z",
      "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0, "customers": 1
    }
  ]
}
```

### 23.4 `POST /api/crm-tag-create`

ჭდის დამატება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.tags.manage`

**მოთხოვნა** (სავალდებულო: `name`)

```json
{"name": "VIP", "nameEn": "VIP", "description": "", "color": "orange", "isActive": true}
```

**პასუხი** 201

```json
{
  "name": "...", "nameEn": "...", "description": "", "color": "gray", "isActive": true,
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 23.5 `PUT /api/crm-tag-update/:id`

ჭდის შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.tags.manage`
- **მისამართში:** `id`

**მოთხოვნა**

```json
{"name": "VIP", "nameEn": "VIP", "color": "orange", "isActive": true}
```

**პასუხი** 200

```json
{
  "name": "...", "nameEn": "...", "description": "", "color": "orange", "isActive": false,
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 23.6 `DELETE /api/crm-tag-delete/:id`

გამოუყენებელი ჭდის წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.tags.manage`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 409 `TAG_IN_USE`

**პასუხი** 200

```json
{"message": "..."}
```

### 23.7 `PUT /api/crm-tag-assign/:id`

ერთი კლიენტის ჭდეების დამატება და მოხსნა (:id კლიენტია).

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.tags.assign`
- **მისამართში:** `id`

**მოთხოვნა**

```json
{"add": ["64f0c1a2b3d4e5f601234567"], "remove": []}
```

**პასუხი** 200

```json
{
  "tags": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "color": "orange",
      "isActive": true
    }
  ]
}
```

### 23.8 `POST /api/crm-tag-bulk-assign`

ჭდე რამდენიმე კლიენტზე. ჯერ preview, შემდეგ expected რაოდენობით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.tags.assign`
- **დადასტურება:** დადასტურების ფანჯარა
- **შეცდომები:** 409 `PREVIEW_CHANGED`

**მოთხოვნა** (სავალდებულო: `tag`, `customers`)

```json
{
  "tag": "64f0c1a2b3d4e5f601234567", "customers": ["64f0c1a2b3d4e5f601234567"], "remove": false,
  "expected": 1
}
```

**პასუხი** 200

```json
{"selected": 1, "affected": 1}
```

### 23.9 `GET /api/crm-segment-list`

სეგმენტები; options=true ამატებს ხელმისაწვდომ წესებს.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.view`
- **პარამეტრები:** `options`

**პასუხი** 200

```json
{
  "items": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "description": "",
      "descriptionEn": "", "kind": "dynamic", "match": "all",
      "rules": [{"field": "lastPurchaseDays", "op": "lte", "value": 1}], "isActive": true,
      "count": 1, "countedAt": "2027-01-01T10:00:00.000Z", "revision": 0,
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0,
      "memberCount": 1
    }
  ],
  "fields": [{"key": "...", "type": "number", "ops": ["..."], "ka": "...", "en": "..."}],
  "values": {
    "category": [{"value": "64f0c1a2b3d4e5f601234567", "ka": "...", "en": "..."}],
    "brand": [{"value": "64f0c1a2b3d4e5f601234567", "ka": "...", "en": "..."}],
    "tag": [{"value": "64f0c1a2b3d4e5f601234567", "ka": "...", "en": "..."}],
    "consent": [{"value": "...", "ka": "...", "en": "..."}],
    "city": [{"value": "...", "ka": "...", "en": "..."}],
    "region": [{"value": "...", "ka": "...", "en": "..."}],
    "status": [{"value": "...", "ka": "...", "en": "..."}]
  }
}
```

### 23.10 `GET /api/crm-segment-details/:id`

ერთი სეგმენტი და მისი წევრები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.segments.manage`
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "description": "",
  "descriptionEn": "", "kind": "dynamic", "match": "all",
  "rules": [{"field": "orderCount", "op": "gte", "value": 1}], "members": [], "isActive": true,
  "count": 1, "countedAt": "2027-01-01T10:00:00.000Z", "revision": 0,
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 23.11 `POST /api/crm-segment-preview`

შესაბამისი კლიენტების დათვლა შენახვის გარეშე.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.segments.manage`
- **შეცდომები:** 400 `SEGMENT_INVALID`

**მოთხოვნა** (სავალდებულო: `rules`)

```json
{"match": "all", "rules": [{"field": "orderCount", "op": "gte", "value": 5}]}
```

**პასუხი** 200

```json
{
  "count": 1,
  "sample": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "",
      "email": "user@example.com", "isActive": true, "createdAt": "2027-01-01T10:00:00.000Z"
    }
  ]
}
```

### 23.12 `POST /api/crm-segment-create`

დინამიკური ან ხელით შედგენილი სეგმენტის შექმნა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.segments.manage`
- **შეცდომები:** 400 `SEGMENT_INVALID`

**მოთხოვნა** (სავალდებულო: `name`)

```json
{
  "name": "...", "nameEn": "...", "kind": "dynamic", "match": "all",
  "rules": [{"field": "totalValue", "op": "gte", "value": 1000}], "members": [], "isActive": true
}
```

**პასუხი** 201

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "description": "",
  "descriptionEn": "", "kind": "dynamic", "match": "all",
  "rules": [{"field": "orderCount", "op": "gte", "value": 1}], "members": [], "isActive": true,
  "count": 1, "countedAt": "2027-01-01T10:00:00.000Z", "revision": 0,
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 23.13 `PUT /api/crm-segment-update/:id`

სეგმენტის შეცვლა. revision პარალელური რედაქტირებისგან იცავს.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.segments.manage`
- **მისამართში:** `id`
- **შეცდომები:** 400 `SEGMENT_INVALID`, 409 `EDIT_CONFLICT`

**მოთხოვნა**

```json
{"name": "...", "rules": [{"field": "totalValue", "op": "gte", "value": 1000}], "revision": 0}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "description": "",
  "descriptionEn": "", "kind": "dynamic", "match": "all",
  "rules": [{"field": "orderCount", "op": "gte", "value": 1}], "members": [], "isActive": true,
  "count": 1, "countedAt": "2027-01-01T10:00:00.000Z", "revision": 0,
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 23.14 `DELETE /api/crm-segment-delete/:id`

სეგმენტის წაშლა, თუ შეთავაზება ან მოქმედი კამპანია მას არ იყენებს.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.segments.manage`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 409 `SEGMENT_IN_USE`

**პასუხი** 200

```json
{"message": "..."}
```

### 23.15 `POST /api/crm-segment-recalculate/:id`

სეგმენტის თავიდან დათვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{"count": 1, "countedAt": "2027-01-01T10:00:00.000Z"}
```

### 23.16 `GET /api/crm-segment-customer-list/:id`

სეგმენტის კლიენტები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.view`, `customers.view`
- **მისამართში:** `id`
- **პარამეტრები:** `page`, `limit`

**პასუხი** 200

```json
{
  "items": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
      "email": "user@example.com", "isActive": true, "createdAt": "2027-01-01T10:00:00.000Z"
    }
  ],
  "total": 1, "page": 1, "pages": 1
}
```

### 23.17 `GET /api/crm-note-list/:id`

კლიენტის შიდა შენიშვნები (:id კლიენტია).

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.notes.view`
- **მისამართში:** `id`
- **პარამეტრები:** `archived`

**პასუხი** 200

```json
{
  "items": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "user": "64f0c1a2b3d4e5f601234567", "text": "...",
      "author": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
      "archivedAt": "2027-01-01T10:00:00.000Z",
      "history": [{"text": "...", "at": "2027-01-01T10:00:00.000Z"}],
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0,
      "editedAt": "2027-01-01T10:00:00.000Z",
      "archivedBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."}, "mine": true
    }
  ]
}
```

### 23.18 `POST /api/crm-note-create/:id`

შიდა შენიშვნის დამატება (:id კლიენტია).

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.notes.create`
- **მისამართში:** `id`

**მოთხოვნა** (სავალდებულო: `text`)

```json
{"text": "..."}
```

**პასუხი** 201

```json
{
  "user": "64f0c1a2b3d4e5f601234567", "text": "...",
  "author": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."}, "archivedAt": null,
  "_id": "64f0c1a2b3d4e5f601234567", "history": [], "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 23.19 `PUT /api/crm-note-update/:id`

საკუთარი შენიშვნის შეცვლა; წინა ტექსტი ისტორიაში რჩება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.notes.update`
- **მისამართში:** `id`
- **შეცდომები:** 403 `NOT_AUTHOR`

**მოთხოვნა** (სავალდებულო: `text`)

```json
{"text": "..."}
```

**პასუხი** 200

```json
{
  "user": "64f0c1a2b3d4e5f601234567", "text": "...",
  "author": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "history": [{"text": "...", "at": "2027-01-01T10:00:00.000Z"}],
  "editedAt": "2027-01-01T10:00:00.000Z", "archivedAt": null, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 23.20 `DELETE /api/crm-note-delete/:id`

შენიშვნის არქივში გადატანა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `crm.notes.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**პასუხი** 200

```json
{"message": "..."}
```

## 24. მარკეტინგი

### 24.1 `GET /api/marketing-consent-details`

შესული კლიენტის მარკეტინგული თანხმობა.

- **წვდომა:** კლიენტის სესია

**პასუხი** 200

```json
{
  "consent": {
    "inApp": {"granted": false, "at": null},
    "email": {"granted": false, "at": "2027-01-01T10:00:00.000Z"},
    "sms": {"granted": false, "at": null},
    "promotional": {"granted": true, "at": "2027-01-01T10:00:00.000Z"},
    "availability": {"granted": false, "at": null}, "priceDrop": {"granted": false, "at": null}
  },
  "channels": {
    "inApp": {"ka": "...", "en": "..."}, "email": {"ka": "...", "en": "..."},
    "sms": {"ka": "...", "en": "..."}
  },
  "topics": {
    "promotional": {"ka": "...", "en": "..."}, "availability": {"ka": "...", "en": "..."},
    "priceDrop": {"ka": "...", "en": "..."}
  }
}
```

### 24.2 `PUT /api/marketing-consent-update`

თანხმობის შეცვლა. გასაღებები: inApp, email, sms, promotional, availability, priceDrop.

- **წვდომა:** კლიენტის სესია
- **შეცდომები:** 400 `CONSENT_INVALID`

**მოთხოვნა** (სავალდებულო: `changes`)

```json
{"changes": {"email": true, "promotional": true}, "language": "ka"}
```

**პასუხი** 200

```json
{
  "consent": {
    "inApp": {"granted": false, "at": null},
    "email": {"granted": false, "at": "2027-01-01T10:00:00.000Z"},
    "sms": {"granted": false, "at": null},
    "promotional": {"granted": true, "at": "2027-01-01T10:00:00.000Z"},
    "availability": {"granted": false, "at": null}, "priceDrop": {"granted": false, "at": null}
  },
  "channels": {
    "inApp": {"ka": "...", "en": "..."}, "email": {"ka": "...", "en": "..."},
    "sms": {"ka": "...", "en": "..."}
  },
  "topics": {
    "promotional": {"ka": "...", "en": "..."}, "availability": {"ka": "...", "en": "..."},
    "priceDrop": {"ka": "...", "en": "..."}
  }
}
```

### 24.3 `POST /api/marketing-unsubscribe`

ერთი არხის გამორთვა შეტყობინების ხელმოწერილი ბმულით, შესვლის გარეშე.

- **წვდომა:** საჯარო
- **შეცდომები:** 400 `UNSUBSCRIBE_INVALID`

**მოთხოვნა** (სავალდებულო: `token`)

```json
{"token": "..."}
```

**პასუხი** 200

```json
{"channel": "email"}
```

### 24.4 `GET /api/offer-list`

შესული კლიენტის პირადი შეთავაზებები.

- **წვდომა:** კლიენტის სესია

**პასუხი** 200

```json
{
  "items": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "code": "...", "description": "", "type": "percent",
      "value": 1, "minOrderTotal": 1, "maxDiscount": null, "startsAt": null, "endsAt": null,
      "title": "...", "titleEn": "...", "descriptionEn": "", "automatic": false, "minQuantity": 1,
      "firstOrderOnly": false, "products": [], "categories": [], "brands": []
    }
  ]
}
```

### 24.5 `GET /api/product-alert-list`

კლიენტის მოქმედი შეხსენებები.

- **წვდომა:** კლიენტის სესია

**პასუხი** 200

```json
{
  "items": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "kind": "back_in_stock", "variantId": null, "basePrice": 1,
      "createdAt": "2027-01-01T10:00:00.000Z",
      "product": {
        "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "", "slug": "...", "image": "",
        "price": 1
      }
    }
  ]
}
```

### 24.6 `POST /api/product-alert-create`

მარაგში დაბრუნების ან ფასის შემცირების შეხსენება. consent: კლიენტის ახლახან მონიშნული არხები.

- **წვდომა:** კლიენტის სესია
- **შეცდომები:** 409 `CONSENT_REQUIRED`, 409 `ALREADY_AVAILABLE`, 409 `ALERT_LIMIT`

**მოთხოვნა** (სავალდებულო: `productId`, `kind`)

```json
{
  "productId": "64f0c1a2b3d4e5f601234567", "variantId": null, "kind": "back_in_stock",
  "consent": {"inApp": true}, "language": "ka"
}
```

**პასუხი** 201

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "kind": "back_in_stock", "variantId": null,
  "product": "64f0c1a2b3d4e5f601234567"
}
```

### 24.7 `DELETE /api/product-alert-delete/:id`

საკუთარი შეხსენების გაუქმება.

- **წვდომა:** კლიენტის სესია
- **მისამართში:** `id`

**პასუხი** 200

```json
{"items": []}
```

### 24.8 `GET /api/marketing-overview`

თანხმობების რაოდენობა, მოქმედი კამპანიები, კალათები, შეხსენებები და არხების მდგომარეობა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.view`

**პასუხი** 200

```json
{
  "consents": {
    "total": 1, "inApp": 1, "email": 1, "sms": 1, "promotional": 1, "availability": 1,
    "priceDrop": 1
  },
  "campaigns": {
    "paused": {"n": 1}, "scheduled": {"n": 1}, "completed": {"n": 1}, "draft": {"n": 1},
    "cancelled": {"n": 1}
  },
  "carts": {"open": {"n": 1, "value": 1, "recovered": 1}},
  "alerts": {"back_in_stock": {"n": 1}, "price_drop": {"n": 1}}, "offers": 1,
  "delivery": {"external": true, "setting": true, "server": true, "inApp": true, "email": true, "sms": true},
  "automations": {"abandonedCart": true, "backInStock": true, "priceDrop": true}
}
```

### 24.9 `GET /api/marketing-offer-list`

პირადი შეთავაზებები და მათი გამოყენება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.view`
- **პარამეტრები:** `customer`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "code": "...", "description": "", "type": "percent",
      "value": 1, "minOrderTotal": 1, "maxDiscount": null, "usageLimit": null,
      "usageLimitPerCustomer": 1, "usedCount": 1, "isActive": true, "startsAt": null, "endsAt": null,
      "kind": "offer", "title": "...", "titleEn": "...", "descriptionEn": "", "automatic": false,
      "products": [], "categories": [], "brands": [], "minQuantity": 1, "firstOrderOnly": false,
      "customers": [
        {
          "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "",
          "email": "user@example.com"
        }
      ],
      "segments": [], "stackable": false, "priority": 1, "combineWithBundles": true,
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z"
    }
  ],
  "total": 1, "page": 1, "pages": 1
}
```

### 24.10 `POST /api/marketing-offer-create`

პირადი შეთავაზების შექმნა კლიენტებისთვის ან სეგმენტებისთვის.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.offers.manage`

**მოთხოვნა** (სავალდებულო: `title`, `type`)

```json
{
  "title": "...", "titleEn": "...", "type": "percent", "value": 15, "minOrderTotal": 0,
  "maxDiscount": null, "usageLimitPerCustomer": 1, "customers": ["64f0c1a2b3d4e5f601234567"],
  "segments": [], "startsAt": null, "endsAt": "2027-01-31T20:00:00.000Z", "isActive": true
}
```

**პასუხი** 201

```json
{
  "code": "...", "description": "", "type": "percent", "value": 1, "minOrderTotal": 1,
  "maxDiscount": null, "usageLimit": null, "usageLimitPerCustomer": 1, "usedCount": 1,
  "isActive": true, "startsAt": null, "endsAt": "2027-01-01T10:00:00.000Z", "kind": "offer",
  "title": "...", "titleEn": "...", "descriptionEn": "", "automatic": false, "products": [],
  "categories": [], "brands": [], "minQuantity": 1, "firstOrderOnly": false,
  "customers": ["64f0c1a2b3d4e5f601234567"], "segments": [], "stackable": false, "priority": 1,
  "combineWithBundles": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z"
}
```

### 24.11 `PUT /api/marketing-offer-update/:id`

შეთავაზების შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.offers.manage`
- **მისამართში:** `id`

**მოთხოვნა**

```json
{"value": 10, "isActive": true}
```

**პასუხი** 200

```json
{
  "code": "...", "description": "", "type": "percent", "value": 1, "minOrderTotal": 1,
  "maxDiscount": null, "usageLimit": null, "usageLimitPerCustomer": 1, "usedCount": 1,
  "isActive": true, "startsAt": null, "endsAt": "2027-01-01T10:00:00.000Z", "kind": "offer",
  "title": "...", "titleEn": "...", "descriptionEn": "", "automatic": false, "products": [],
  "categories": [], "brands": [], "minQuantity": 1, "firstOrderOnly": false,
  "customers": ["64f0c1a2b3d4e5f601234567"], "segments": [], "stackable": false, "priority": 1,
  "combineWithBundles": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z"
}
```

### 24.12 `DELETE /api/marketing-offer-delete/:id`

გამოუყენებელი შეთავაზების წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.offers.manage`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 409 `OFFER_USED`

**პასუხი** 200

```json
{"message": "..."}
```

### 24.13 `GET /api/marketing-template-list`

შეტყობინების შაბლონები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.view`

**პასუხი** 200

```json
{
  "items": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "channel": "email", "subject": "...",
      "subjectEn": "...", "body": "...", "bodyEn": "...", "isActive": true,
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
    }
  ]
}
```

### 24.14 `POST /api/marketing-template-create`

შაბლონის შექმნა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.templates.manage`

**მოთხოვნა** (სავალდებულო: `name`)

```json
{
  "name": "...", "channel": "email", "subject": "...", "subjectEn": "...", "body": "<p>...</p>",
  "bodyEn": "<p>...</p>", "isActive": true
}
```

**პასუხი** 201

```json
{
  "name": "...", "channel": "email", "subject": "...", "subjectEn": "...", "body": "...",
  "bodyEn": "...", "isActive": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 24.15 `PUT /api/marketing-template-update/:id`

შაბლონის შეცვლა; არსებულ კამპანიას საკუთარი ტექსტი რჩება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.templates.manage`
- **მისამართში:** `id`

**მოთხოვნა** (სავალდებულო: `name`)

```json
{"name": "...", "channel": "email", "subject": "...", "body": "<p>...</p>"}
```

**პასუხი** 200

```json
{
  "name": "...", "channel": "email", "subject": "...", "subjectEn": "...", "body": "...",
  "bodyEn": "...", "isActive": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 24.16 `DELETE /api/marketing-template-delete/:id`

შაბლონის წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.templates.manage`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`

**პასუხი** 200

```json
{"message": "..."}
```

### 24.17 `GET /api/marketing-campaign-list`

კამპანიები.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.view`
- **პარამეტრები:** `status`, `archived`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "description": "", "channel": "email",
      "audience": "segment",
      "segment": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "..."},
      "template": null, "promoCode": null, "subject": "...", "subjectEn": "...", "link": "...",
      "status": "completed", "archivedAt": null, "scheduledAt": null,
      "cursor": "64f0c1a2b3d4e5f601234567", "eligible": 1, "error": "", "revision": 0,
      "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
      "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0,
      "startedAt": "2027-01-01T10:00:00.000Z", "completedAt": "2027-01-01T10:00:00.000Z",
      "accepted": 1
    }
  ],
  "total": 1, "page": 1, "pages": 1
}
```

### 24.18 `GET /api/marketing-campaign-details/:id`

ერთი კამპანია და მისი შედეგი.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "description": "", "channel": "in_app",
  "audience": "segment", "segment": "64f0c1a2b3d4e5f601234567", "template": null, "promoCode": null,
  "subject": "...", "subjectEn": "", "body": "...", "bodyEn": "", "link": "...",
  "status": "completed", "archivedAt": null, "scheduledAt": null,
  "cursor": "64f0c1a2b3d4e5f601234567", "eligible": 1, "error": "",
  "history": [{"status": "completed", "name": "...", "at": "2027-01-01T10:00:00.000Z"}],
  "revision": 0, "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "__v": 0, "startedAt": "2027-01-01T10:00:00.000Z", "completedAt": "2027-01-01T10:00:00.000Z",
  "segmentName": {"_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": ""},
  "stats": {
    "eligible": 1, "skipped": 1, "reasons": {}, "queued": 1, "accepted": 1, "captured": 1,
    "failed": 1, "redeemed": null,
    "conversions": {"customers": 1, "orders": 1, "value": 1, "days": 1}
  }
}
```

### 24.19 `GET /api/marketing-campaign-recipient-list/:id`

კამპანიის მიმღებები და გაგზავნის მდგომარეობა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `customers.view`, `marketing.view`
- **მისამართში:** `id`
- **პარამეტრები:** `page`, `limit`

**პასუხი** 200

```json
{
  "items": [
    {
      "user": {
        "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
        "email": "user@example.com"
      },
      "status": "sent", "reason": "", "sentAt": "2027-01-01T10:00:00.000Z"
    }
  ],
  "total": 1, "page": 1, "pages": 1
}
```

### 24.20 `POST /api/marketing-campaign-create`

მონახაზის შექმნა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.campaigns.create`

**მოთხოვნა** (სავალდებულო: `name`)

```json
{
  "name": "...", "channel": "in_app", "audience": "segment", "segment": "64f0c1a2b3d4e5f601234567",
  "subject": "...", "subjectEn": "...", "body": "...", "bodyEn": "...", "link": "/shop",
  "promoCode": ""
}
```

**პასუხი** 201

```json
{
  "name": "...", "description": "", "channel": "in_app", "audience": "consented", "segment": null,
  "template": null, "promoCode": null, "subject": "...", "subjectEn": "...", "body": "...",
  "bodyEn": "...", "link": "...", "status": "draft", "archivedAt": null, "scheduledAt": null,
  "cursor": null, "eligible": 1, "error": "",
  "history": [{"status": "draft", "name": "...", "at": "2027-01-01T10:00:00.000Z"}], "revision": 0,
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 24.21 `PUT /api/marketing-campaign-update/:id`

მონახაზის შეცვლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.campaigns.update`
- **მისამართში:** `id`
- **შეცდომები:** 409 `CAMPAIGN_CONFLICT`

**მოთხოვნა**

```json
{"name": "...", "subject": "...", "body": "...", "revision": 0}
```

**პასუხი** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "description": "", "channel": "in_app",
  "audience": "consented", "segment": null, "template": null, "promoCode": null, "subject": "...",
  "subjectEn": "...", "body": "...", "bodyEn": "...", "link": "...", "status": "draft",
  "archivedAt": null, "scheduledAt": null, "cursor": null, "eligible": 1, "error": "",
  "history": [{"status": "draft", "name": "...", "at": "2027-01-01T10:00:00.000Z"}], "revision": 0,
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 24.22 `POST /api/marketing-campaign-preview/:id`

თანხმობის მქონე მიმღებების დათვლა და არხის დაკეტვის მიზეზი.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.view`
- **მისამართში:** `id`

**პასუხი** 200

```json
{"total": 1, "eligible": 1, "withoutConsent": 1, "issue": null}
```

### 24.23 `POST /api/marketing-campaign-send/:id`

გაგზავნის დაწყება. expected გადახედვის რაოდენობას უნდა ემთხვეოდეს.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.campaigns.send`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 409 `PREVIEW_CHANGED`, 409 `CAMPAIGN_CONFLICT`, 409 `AUDIENCE_EMPTY`, 409 `SEGMENT_UNAVAILABLE`, 409 `CHANNEL_DISABLED`, 409 `MARKETING_DELIVERY_DISABLED`, 409 `SMS_NOT_CONFIGURED`

**მოთხოვნა** (სავალდებულო: `expected`)

```json
{"expected": 120}
```

**პასუხი** 200

```json
{
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "description": "", "channel": "in_app",
  "audience": "segment", "segment": "64f0c1a2b3d4e5f601234567", "template": null, "promoCode": null,
  "subject": "...", "subjectEn": "", "body": "...", "bodyEn": "", "link": "...",
  "status": "processing", "archivedAt": null, "scheduledAt": null, "cursor": null, "eligible": 1,
  "error": "",
  "history": [{"status": "processing", "name": "...", "at": "2027-01-01T10:00:00.000Z"}],
  "revision": 0, "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "__v": 0, "startedAt": "2027-01-01T10:00:00.000Z"
}
```

### 24.24 `POST /api/marketing-campaign-schedule/:id`

გაგზავნის დაგეგმვა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.campaigns.schedule`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 409 `PREVIEW_CHANGED`, 409 `CAMPAIGN_CONFLICT`, 409 `AUDIENCE_EMPTY`, 409 `CHANNEL_DISABLED`, 409 `MARKETING_DELIVERY_DISABLED`

**მოთხოვნა** (სავალდებულო: `expected`, `scheduledAt`)

```json
{"expected": 120, "scheduledAt": "2027-01-10T08:00:00.000Z"}
```

**პასუხი** 200

```json
{
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "description": "", "channel": "in_app",
  "audience": "segment", "segment": "64f0c1a2b3d4e5f601234567", "template": null, "promoCode": null,
  "subject": "...", "subjectEn": "", "body": "...", "bodyEn": "", "link": "...",
  "status": "scheduled", "archivedAt": null, "scheduledAt": "2027-01-01T10:00:00.000Z",
  "cursor": null, "eligible": 1, "error": "",
  "history": [{"status": "scheduled", "name": "...", "at": "2027-01-01T10:00:00.000Z"}],
  "revision": 0, "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "__v": 0
}
```

### 24.25 `POST /api/marketing-campaign-pause/:id`

დაგეგმილი ან მიმდინარე კამპანიის შეჩერება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.campaigns.cancel`
- **მისამართში:** `id`
- **შეცდომები:** 409 `CAMPAIGN_CONFLICT`

**პასუხი** 200

```json
{
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "description": "", "channel": "in_app",
  "audience": "segment", "segment": "64f0c1a2b3d4e5f601234567", "template": null, "promoCode": null,
  "subject": "...", "subjectEn": "", "body": "...", "bodyEn": "", "link": "...", "status": "paused",
  "archivedAt": null, "scheduledAt": "2027-01-01T10:00:00.000Z", "cursor": null, "eligible": 1,
  "error": "", "history": [{"status": "scheduled", "name": "...", "at": "2027-01-01T10:00:00.000Z"}],
  "revision": 0, "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "__v": 0
}
```

### 24.26 `POST /api/marketing-campaign-resume/:id`

შეჩერებული კამპანიის გაგრძელება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.campaigns.cancel`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 409 `CAMPAIGN_CONFLICT`

**პასუხი** 200

```json
{
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "description": "", "channel": "in_app",
  "audience": "segment", "segment": "64f0c1a2b3d4e5f601234567", "template": null, "promoCode": null,
  "subject": "...", "subjectEn": "", "body": "...", "bodyEn": "", "link": "...",
  "status": "scheduled", "archivedAt": null, "scheduledAt": "2027-01-01T10:00:00.000Z",
  "cursor": null, "eligible": 1, "error": "",
  "history": [{"status": "scheduled", "name": "...", "at": "2027-01-01T10:00:00.000Z"}],
  "revision": 0, "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "__v": 0
}
```

### 24.27 `POST /api/marketing-campaign-cancel/:id`

კამპანიის გაუქმება; რიგში მყოფი შეტყობინებები აღარ იგზავნება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.campaigns.cancel`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 409 `CAMPAIGN_CONFLICT`

**პასუხი** 200

```json
{
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "description": "", "channel": "in_app",
  "audience": "segment", "segment": "64f0c1a2b3d4e5f601234567", "template": null, "promoCode": null,
  "subject": "...", "subjectEn": "", "body": "...", "bodyEn": "", "link": "...",
  "status": "cancelled", "archivedAt": null, "scheduledAt": "2027-01-01T10:00:00.000Z",
  "cursor": null, "eligible": 1, "error": "",
  "history": [{"status": "scheduled", "name": "...", "at": "2027-01-01T10:00:00.000Z"}],
  "revision": 0, "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "__v": 0
}
```

### 24.28 `POST /api/marketing-campaign-archive/:id`

დასრულებული კამპანიის არქივში გადატანა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.campaigns.update`
- **მისამართში:** `id`
- **შეცდომები:** 409 `CAMPAIGN_CONFLICT`

**პასუხი** 200

```json
{
  "createdBy": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."},
  "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "description": "", "channel": "in_app",
  "audience": "consented", "segment": null, "template": null, "promoCode": null, "subject": "...",
  "subjectEn": "", "body": "...", "bodyEn": "", "link": "", "status": "completed",
  "archivedAt": "2027-01-01T10:00:00.000Z", "scheduledAt": null,
  "cursor": "64f0c1a2b3d4e5f601234567", "eligible": 1, "error": "",
  "history": [{"status": "processing", "name": "...", "at": "2027-01-01T10:00:00.000Z"}],
  "revision": 0, "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z",
  "__v": 0, "startedAt": "2027-01-01T10:00:00.000Z", "completedAt": "2027-01-01T10:00:00.000Z"
}
```

### 24.29 `DELETE /api/marketing-campaign-delete/:id`

მონახაზის წაშლა.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.campaigns.delete`
- **დადასტურება:** დადასტურების ფანჯარა
- **მისამართში:** `id`
- **შეცდომები:** 409 `CAMPAIGN_CONFLICT`

**პასუხი** 200

```json
{"message": "..."}
```

### 24.30 `GET /api/marketing-cart-list`

მიტოვებული კალათები და შეჯამება.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.view`
- **პარამეტრები:** `status`, `page`, `limit`

**პასუხი** 200

```json
{
  "items": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "cartUpdatedAt": "2027-01-01T10:00:00.000Z", "__v": 0,
      "createdAt": "2027-01-01T10:00:00.000Z",
      "items": [
        {
          "product": "64f0c1a2b3d4e5f601234567", "variantId": null, "name": "...", "nameEn": "...",
          "quantity": 1, "price": 1
        }
      ],
      "lastReminderAt": "2027-01-01T10:00:00.000Z", "recoveredValue": 1, "reminders": 1,
      "status": "open", "updatedAt": "2027-01-01T10:00:00.000Z", "value": 1,
      "customer": {
        "_id": "64f0c1a2b3d4e5f601234567", "firstName": "...", "lastName": "...",
        "email": "user@example.com", "lastActiveAt": "2027-01-01T10:00:00.000Z", "consent": true
      }
    }
  ],
  "total": 1, "page": 1, "pages": 1,
  "summary": {
    "total": 1, "open": 1, "openValue": 1, "recovered": 1, "recoveredValue": 1,
    "recoveredAfterReminder": 1, "rate": 1
  }
}
```

### 24.31 `GET /api/marketing-alert-list`

შეხსენებები პროდუქტების მიხედვით.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.view`
- **პარამეტრები:** `page`, `limit`

**პასუხი** 200

```json
{
  "items": [
    {
      "product": "64f0c1a2b3d4e5f601234567", "variantId": null, "kind": "back_in_stock", "active": 1,
      "triggered": 1,
      "item": {
        "_id": "64f0c1a2b3d4e5f601234567", "nameEn": "...", "inStock": false, "name": "...",
        "price": 1, "sku": "..."
      }
    }
  ],
  "total": 1, "page": 1, "pages": 1
}
```

### 24.32 `GET /api/marketing-report`

პერიოდში დაწყებული კამპანიების შედეგი.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.reports.view`
- **პარამეტრები:** `range`, `from`, `to`, `unit`

**პასუხი** 200

```json
{
  "range": {
    "key": "...", "unit": "day", "days": 1, "timezone": "...", "currency": "...",
    "from": "2027-01-01", "to": "2027-01-01", "previous": {"from": "2027-01-01", "to": "2027-01-01"}
  },
  "items": [
    {
      "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "channel": "in_app", "status": "completed",
      "startedAt": "2027-01-01T10:00:00.000Z", "eligible": 1, "skipped": 1, "accepted": 1,
      "failed": 1, "redeemed": null, "conversions": 1, "orders": 1, "value": 1
    }
  ],
  "promotions": {"orders": 1, "discount": 1, "value": 1}, "attributionDays": 1
}
```

### 24.33 `GET /api/marketing-report-export`

იგივე შედეგი ფაილად.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `marketing.reports.export`
- **პარამეტრები:** `range`, `from`, `to`, `unit`, `format`, `lang`
- **ლიმიტი:** 20 მოთხოვნა 5 წუთში

**პასუხი** 200: `text/csv`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`

## 25. სისტემის მდგომარეობა

### 25.1 `GET /api/system-health`

ბაზა, ფონური სამუშაოები, შეტყობინებები, გადახდები, პროქსი და ვერსია. საიდუმლო მნიშვნელობებს არ აბრუნებს.

- **წვდომა:** თანამშრომლის სესია და უფლება
- **უფლება:** `system.view`

**პასუხი** 200

```json
{
  "checkedAt": "2027-01-01T10:00:00.000Z", "status": "ok",
  "build": {"version": "...", "commit": null, "node": "...", "environment": "..."},
  "server": {
    "uptimeSeconds": 1, "memoryMb": 1, "windowMinutes": 1, "requests": 1, "errors": 1, "slow": 1,
    "averageMs": 1
  },
  "database": {"ok": true, "ms": 1},
  "jobs": [
    {
      "name": "...", "everyMs": 1, "status": "ok", "lastStartedAt": "2027-01-01T10:00:00.000Z",
      "lastSuccessAt": "2027-01-01T10:00:00.000Z", "durationMs": 1,
      "lastResult": {"started": 1, "queued": 1, "completed": 1, "failed": 1}, "lastError": "",
      "runs": 1, "failures": 1
    }
  ],
  "queue": {
    "status": {"failed": 1, "sent": 1}, "errors": {"EMAIL_RECIPIENT_INVALID": 1, "EMAIL_TIMEOUT": 1},
    "oldestWaiting": null, "events": {}
  },
  "orders": {"unpaidWithoutDeadline": 1, "overdue": 1},
  "payments": {
    "banks": [{"id": "...", "name": "...", "latin": "...", "mode": "..."}], "openExceptions": 1,
    "lastPaidAt": "2027-01-01T10:00:00.000Z", "lastCallbackAt": "2027-01-01T10:00:00.000Z"
  },
  "messaging": {
    "email": {"provider": "...", "consoleOnly": true, "configured": true},
    "sms": {"configured": true, "test": true}, "marketingExternal": true
  },
  "notifications": {"days": 1, "total": 1, "expired": 1, "legacy": 1, "legacyTtlFrom": null},
  "proxy": {
    "configured": "...", "hops": null, "error": null, "forwardedCount": 1, "detectedIp": "...",
    "detectedIsPrivate": true, "needsReview": false, "candidates": []
  }
}
```

## 26. სხვა მისამართები

| მისამართი | დანიშნულება |
|---|---|
| `GET /api/health` | სერვერი მუშაობს: `{ "status": "ok" }` |
| `POST /api/payments/callback/:bank` | ბანკის შეტყობინება (`bog`, `tbc`). შინაარსი მხოლოდ მინიშნებაა: სტატუსი ბანკის API-ით მოწმდება |
| `GET, POST /api/payments/sandbox/:sessionId` | სატესტო გადახდის გვერდი. მხოლოდ მაშინ, როცა ბანკი გამართული არ არის და გარემო production არ არის |
| `GET /robots.txt, GET /sitemap.xml` | საძიებო სისტემებისთვის |
| `/api/auth, /api/categories, /api/products, /api/orders` | ძველი მისამართები. მუშაობს და აბრუნებს ჰედერს `Deprecation: true`; ახალ კოდში არ გამოიყენება |

## 27. შეცდომის კოდები

| კოდი | მნიშვნელობა |
|---|---|
| `ACCESS_CODE_INVALID` | წვდომის კოდი არასწორია |
| `ACCESS_GATE_REQUIRED` | ჯერ წვდომის კოდია საჭირო |
| `ACCESS_GATE_UNAVAILABLE` | წვდომის კოდი ჩართულია, მაგრამ ჰეში გამართული არ არის |
| `ALERT_LIMIT` | კლიენტს ძალიან ბევრი მოქმედი შეხსენება აქვს |
| `ALREADY_AVAILABLE` | პროდუქტი უკვე მარაგშია |
| `ALREADY_ROLLED_BACK` | იმპორტი უკვე გაუქმებულია |
| `AMOUNT_INVALID` | თანხის ფორმატი არასწორია |
| `AMOUNT_REQUIRED` | დასაბრუნებელი თანხა არ არის მითითებული |
| `ASSIGNEE_INVALID` | თანამშრომელი ვერ დაინიშნება |
| `ATTRIBUTE_CONFLICT` | მახასიათებელი ეწინააღმდეგება მშობელ ან შვილ კატეგორიას |
| `ATTRIBUTE_DUPLICATE` | მახასიათებლის გასაღები მეორდება |
| `ATTRIBUTE_IMPACT` | ცვლილება პროდუქტების მნიშვნელობებს ეხება და დადასტურება სჭირდება |
| `ATTRIBUTE_INVALID` | მახასიათებლის აღწერა არასწორია |
| `ATTRIBUTES_INVALID` | პროდუქტის მახასიათებლები კატეგორიის წესს არ შეესაბამება |
| `AUDIENCE_EMPTY` | კამპანიას მიმღები არ ჰყავს |
| `BULK_EMPTY` | შეკვეთები არ არის არჩეული |
| `BULK_LIMIT` | ერთ მოთხოვნაში ძალიან ბევრი შეკვეთაა |
| `BULK_STATUS_INVALID` | ეს სტატუსი ჯგუფურად არ ინიშნება |
| `CAMPAIGN_CONFLICT` | კამპანიის სტატუსი ან ტექსტი უკვე სხვაა |
| `CANCELLATION_NOT_ALLOWED` | კლიენტი ამ შეკვეთას ვეღარ აუქმებს |
| `CARD_DISABLED_BY_SERVER` | ბარათით გადახდა სერვერზე გამორთულია |
| `CART_CHANGED` | კალათა შეიცვალა; პასუხში ახალი გაანგარიშებაა |
| `CATEGORY_ORDER_CHANGED` | რიგი ამასობაში სხვამ შეცვალა |
| `CHANNEL_DISABLED` | მარკეტინგული არხი პარამეტრებში გამორთულია |
| `CODE_EXPIRED` | კოდის ვადა ამოიწურა |
| `CODE_FORMAT` | კოდი 6 ციფრი უნდა იყოს |
| `CODE_INVALID` | კოდი არასწორია |
| `CODE_LOCKED` | კოდი შექმნის შემდეგ აღარ იცვლება |
| `CODE_NOT_FOUND` | აქტიური კოდი ვერ მოიძებნა |
| `COLUMNS_MISSING` | ფაილს სავალდებულო სვეტები აკლია |
| `COLUMNS_UNKNOWN` | ფაილში უცნობი სვეტებია |
| `CONFIG_NOT_MIGRATED` | ჯერ მიგრაცია უნდა შესრულდეს (npm run migrate:commerce) |
| `CONSENT_INVALID` | თანხმობის არჩევანი არასწორია |
| `CONSENT_REQUIRED` | ჯერ კლიენტის თანხმობაა საჭირო |
| `CREDIT_EXCEEDS` | გაცვლის კრედიტი ნაშთზე მეტია |
| `DATE_INVALID` | თარიღი არასწორია |
| `DELIVERY_METHOD_INVALID` | მიწოდების მეთოდის პარამეტრები არასწორია |
| `DELIVERY_NOT_FAILED` | ხელახლა მხოლოდ წარუმატებელი შეტყობინება იგზავნება |
| `DELIVERY_UNAVAILABLE` | არჩეულ მისამართზე მიწოდება მიუწვდომელია |
| `DISPOSITION_REQUIRED` | ყოველ ნივთს მდგომარეობა უნდა ჰქონდეს |
| `EDIT_CONFLICT` | ჩანაწერი ამასობაში სხვამ შეცვალა |
| `EMAIL_FAILED` | წერილი ვერ გაიგზავნა |
| `EMAIL_TAKEN` | ელ. ფოსტა უკვე გამოიყენება |
| `EMAIL_UNAVAILABLE` | ელ. ფოსტა გამართული არ არის |
| `EXCEPTION_CLOSED` | გამონაკლისი უკვე დახურულია |
| `EXCHANGE_DISABLED` | გაცვლა გამორთულია |
| `EXCHANGE_ITEMS_REQUIRED` | ჩანაცვლების პროდუქტი არ არის არჩეული |
| `EXCHANGE_NOT_AVAILABLE` | ამ მდგომარეობაში გაცვლა შეუძლებელია |
| `EXPORT_EMPTY` | საექსპორტო ჩანაწერი არ არის |
| `EXPORT_TOO_LARGE` | საექსპორტო სია ლიმიტს აჭარბებს |
| `FEATURE_DISABLED` | ფუნქცია პარამეტრებში გამორთულია |
| `FILE_EMPTY` | ფაილი ცარიელია |
| `FILE_INVALID` | ფაილი ვერ იკითხება |
| `FILE_TOO_LARGE` | ფაილი ძალიან დიდია |
| `FILE_TYPE` | ფაილის ტიპი დაუშვებელია |
| `FORBIDDEN` | საჭირო უფლება არ არის |
| `HOMEPAGE_EMPTY` | აქტიური სექცია არ არის |
| `IDEMPOTENCY_KEY_REQUIRED` | idempotencyKey სავალდებულოა |
| `IDEMPOTENCY_KEY_USED` | ეს გასაღები სხვა მოთხოვნისთვის უკვე გამოყენებულია |
| `IMAGE_DIMENSIONS` | სურათის ზომა დაუშვებელია |
| `IMAGE_FORMAT` | ფორმატი დაუშვებელია |
| `IMAGE_INVALID` | ფაილი სურათი არ არის ან დაზიანებულია |
| `IMPORT_RUNNING` | სხვა იმპორტი სრულდება |
| `INSTRUCTIONS_REQUIRED` | გადარიცხვის ინსტრუქცია სავალდებულოა |
| `INSUFFICIENT_STOCK` | საკმარისი მარაგი არ არის |
| `INVALID_FULFILLMENT_TRANSITION` | მიწოდების ეს გადასვლა დაუშვებელია |
| `INVALID_RETURN_TRANSITION` | მოთხოვნის ეს გადასვლა დაუშვებელია |
| `INVALID_STATUS_TRANSITION` | შეკვეთის ეს გადასვლა დაუშვებელია |
| `LAST_ACTIVE_METHOD` | ბოლო აქტიური მეთოდი ვერ გამოირთვება |
| `LAST_ADMIN` | ბოლო ადმინისტრატორი დაცულია |
| `LEDGER_MISMATCH` | ტრანზაქციის თანხა შეკვეთას არ ემთხვევა |
| `LOCATION_HAS_CHILDREN` | ლოკაციას შვილობილი ჩანაწერები აქვს |
| `LOCATION_IN_USE` | ლოკაცია მეთოდში ან წერტილში გამოიყენება |
| `LOCATION_NOT_FOUND` | ლოკაცია ვერ მოიძებნა |
| `LOCATION_PARENT_INVALID` | ლოკაციის მშობელი არასწორია |
| `LOGIN_REQUIRED` | საჭიროა კლიენტის ანგარიში |
| `MAINTENANCE` | მაღაზია დროებით დახურულია |
| `MANUAL_NOT_ALLOWED` | ეს გადახდა ხელით არ დასტურდება |
| `MARKETING_DELIVERY_DISABLED` | ამ სერვერზე მარკეტინგული ელ. ფოსტა და SMS ჩაკეტილია |
| `MEDIA_IN_USE` | სურათი გამოიყენება; პასუხში ადგილებია |
| `METHOD_ACTIVE` | ჯერ მეთოდი უნდა გამოირთოს |
| `MFA_CHALLENGE_EXPIRED` | შესვლის ეტაპი ამოიწურა |
| `MFA_CODE_INVALID` | Authenticator-ის კოდი არასწორია |
| `MFA_IDENTITY_REQUIRED` | ჯერ ელ. ფოსტის კოდია საჭირო |
| `MFA_LOCKED` | ბევრი მცდელობის გამო დროებით დაბლოკილია |
| `MFA_UNAVAILABLE` | 2FA-ს გასაღები გამართული არ არის |
| `MIN_ORDER_AMOUNT` | ჯამი შეკვეთის მინიმუმზე ნაკლებია |
| `MODE_REQUIRED` | იმპორტის რეჟიმი არ არის მითითებული |
| `MOVED_TO_MODULE` | ეს ველი ცალკე მოდულში იმართება |
| `NOT_AUTHOR` | შენიშვნას მხოლოდ ავტორი ცვლის |
| `NOT_EXCHANGE` | მოთხოვნა გაცვლა არ არის |
| `OFFER_USED` | შეთავაზება უკვე გამოყენებულია; გამორთეთ |
| `ORDER_CANCELLED` | შეკვეთა გაუქმებულია |
| `ORDER_NOT_PAYABLE` | ამ შეკვეთის გადახდა შეუძლებელია |
| `ORDER_STATUS_CONFLICT` | შეკვეთის სტატუსი ამასობაში შეიცვალა |
| `ORIGIN_FORBIDDEN` | მოთხოვნა დაუშვებელი მისამართიდანაა |
| `OUT_OF_STOCK` | პროდუქტი აღარ არის მარაგში |
| `OWN_ACCOUNT` | საკუთარ ანგარიშზე ეს მოქმედება დაუშვებელია |
| `PAGE_EMPTY` | ცარიელი გვერდი ვერ გამოქვეყნდება |
| `PAGE_IN_USE` | გვერდს მყიდველები შეკვეთისას ეთანხმებიან |
| `PASSWORD_CHANGE_REQUIRED` | ჯერ დროებითი პაროლი უნდა შეიცვალოს |
| `PASSWORD_INVALID` | პაროლი არასწორია |
| `PAYMENT_REQUIRED` | შეკვეთა ჯერ გადახდილი არ არის |
| `PERMISSION_DEPENDENCY` | უფლებას სხვა უფლებაც სჭირდება |
| `PERMISSION_NOT_DELEGABLE` | უფლება მხოლოდ ადმინისტრატორს ეკუთვნის |
| `PERMISSION_UNKNOWN` | უცნობი უფლება |
| `PERMISSIONS_INVALID` | უფლებების სია არასწორია |
| `PHONE_INVALID` | ტელეფონის ნომერი არასწორია |
| `PHONE_UNCHANGED` | ეს ნომერი უკვე დადასტურებულია |
| `PHONE_VERIFICATION_REQUIRED` | საჭიროა დადასტურებული ტელეფონი |
| `PLACEHOLDER_INVALID` | შაბლონის ცვლადის ჩანაწერი არასწორია |
| `PLACEHOLDER_UNKNOWN` | შაბლონში უცნობი ცვლადია |
| `PLAN_EXPIRED` | შემოწმებული იმპორტის ვადა გავიდა |
| `PLAN_INVALID` | იმპორტის გეგმა არასწორია |
| `PLAN_STALE` | კატალოგი შემოწმების შემდეგ შეიცვალა |
| `PLAN_USED` | იმპორტის გეგმა უკვე გამოყენებულია |
| `PREVIEW_CHANGED` | კლიენტების რაოდენობა გადახედვის შემდეგ შეიცვალა |
| `PRICE_CHANGED` | ფასი ამასობაში შეიცვალა |
| `PROMO_INVALID` | პრომოკოდი არ მოქმედებს |
| `PROVIDER_UNAVAILABLE` | ბანკის სერვისი მიუწვდომელია |
| `QUANTITY_LIMIT` | რაოდენობა ლიმიტს აჭარბებს |
| `RANGE_INVALID` | ანგარიშის პერიოდი არასწორია |
| `RATE_CONFLICT` | ერთ ლოკაციას ორი ტარიფი აქვს |
| `RATE_LIMITED` | ძალიან ბევრი მოთხოვნა |
| `RATE_OUTSIDE_AREA` | ტარიფი მეთოდის ზონის გარეთაა |
| `REASON_IN_USE` | მიზეზი გამოყენებულია; გამორთეთ |
| `REASON_REQUIRED` | მიზეზი სავალდებულოა |
| `REFERENCE_REQUIRED` | ბანკის ნომერი სავალდებულოა |
| `REFUND_DELIVERY` | მიწოდების დასაბრუნებელი თანხა გადახდილზე მეტია |
| `REFUND_EXCEEDS` | თანხა დასაბრუნებელ ნაშთს აჭარბებს |
| `REFUND_ITEMS_INVALID` | ნივთების სია არასწორია |
| `REFUND_PENDING` | დაუსრულებელი თანხის დაბრუნება არსებობს |
| `REFUND_QUANTITY` | რაოდენობა დარჩენილზე მეტია |
| `REFUND_STATUS_CONFLICT` | დაბრუნების სტატუსი უკვე სხვაა |
| `RESEND_COOLDOWN` | კოდი ცოტა ხანში გაიგზავნება ხელახლა |
| `RETURN_EXPIRED` | დაბრუნების ვადა გავიდა |
| `RETURN_ITEMS_INVALID` | დასაბრუნებელი ნივთები არასწორია |
| `RETURN_NOT_INSPECTED` | საქონელი ჯერ შემოწმებული არ არის |
| `RETURN_NOTHING_LEFT` | დასაბრუნებელი ნივთი აღარ დარჩა |
| `RETURN_QUANTITY` | დასაბრუნებელი რაოდენობა დარჩენილზე მეტია |
| `RETURN_STATUS` | ამ მდგომარეობაში შეკვეთა ვერ ბრუნდება |
| `RETURN_STATUS_CONFLICT` | მოთხოვნის სტატუსი უკვე სხვაა |
| `ROLE_ASSIGNED` | როლი თანამშრომელს აქვს |
| `ROLE_CONFLICT` | როლი ამასობაში სხვამ შეცვალა |
| `ROLE_INACTIVE` | როლი გამორთულია |
| `ROLE_INVALID` | როლი ვერ მოიძებნა |
| `ROLE_KEY_IMMUTABLE` | როლის იდენტიფიკატორი არ იცვლება |
| `ROLE_KEY_INVALID` | როლის იდენტიფიკატორი არასწორია |
| `ROLE_KEY_RESERVED` | როლის იდენტიფიკატორი დაცულია |
| `ROLE_KEY_TAKEN` | როლის იდენტიფიკატორი დაკავებულია |
| `ROLE_NAME_REQUIRED` | როლის სახელი სავალდებულოა |
| `ROLE_NAME_TAKEN` | როლის სახელი დაკავებულია |
| `ROLE_PROTECTED` | დაცული როლი არ იცვლება |
| `ROLE_UNCHANGED` | თანამშრომელს ეს როლი უკვე აქვს |
| `ROLE_VERSION_REQUIRED` | როლის ვერსია აკლია |
| `ROLLBACK_CONFLICT` | იმპორტის შემდეგ ჩანაწერები შეიცვალა |
| `ROLLBACK_EXPIRED` | იმპორტის გაუქმების ვადა გავიდა |
| `SECTION_DUPLICATE` | სექციის გასაღები მეორდება |
| `SECTION_INVALID` | სექციის მონაცემი არასწორია |
| `SECTION_REFERENCE` | სექციაში მითითებული ჩანაწერი არ არსებობს |
| `SECTION_TYPE` | სექციის ტიპი უცნობია |
| `SEGMENT_IN_USE` | სეგმენტს შეთავაზება ან კამპანია იყენებს |
| `SEGMENT_INVALID` | სეგმენტის პირობები არასწორია |
| `SEGMENT_UNAVAILABLE` | სეგმენტი გამორთულია ან წაშლილია |
| `SEND_LIMIT` | კოდების საათობრივი ლიმიტი ამოიწურა |
| `SETTINGS_INVALID` | პარამეტრის მნიშვნელობა არასწორია |
| `SIGNATURE_INVALID` | ბანკის შეტყობინების ხელმოწერა არასწორია |
| `SKU_DUPLICATE` | SKU უკვე გამოიყენება |
| `SKU_INVALID` | SKU-ს ფორმატი არასწორია |
| `SKU_REQUIRED` | SKU სავალდებულოა |
| `SLUG_LOCKED` | გვერდის მისამართი აღარ იცვლება |
| `SLUG_RESERVED` | მისამართი საიტს სჭირდება |
| `SMS_FAILED` | SMS ვერ გაიგზავნა |
| `SMS_NOT_CONFIGURED` | მარკეტინგისთვის SMS პროვაიდერი გამართული არ არის |
| `SMS_UNAVAILABLE` | SMS პროვაიდერი გამართული არ არის |
| `STAFF_PROTECTED` | ანგარიში დაცულია |
| `STEP_UP_REQUIRED` | საჭიროა პაროლი ან პაროლი და კოდი (level) |
| `STOCK_CHANGED` | მარაგი ამასობაში შეიცვალა |
| `STOCK_INVALID` | მარაგის მონაცემი არასწორია |
| `STOCK_NEGATIVE` | მარაგი უარყოფითი ვერ იქნება |
| `STOCK_NOT_TRACKED` | რაოდენობა არ აღირიცხება |
| `STOCK_RESERVED` | დაჯავშნილზე ნაკლები მარაგი ვერ დარჩება |
| `STOCK_TRACKED` | აღრიცხვა უკვე ჩართულია |
| `TAG_IN_USE` | ჭდეს კლიენტი ან სეგმენტი იყენებს |
| `TEMPLATE_CONFLICT` | შაბლონი ამასობაში სხვამ შეცვალა |
| `TEMPLATE_EMPTY` | შაბლონის ტექსტი ცარიელია |
| `TEMPLATE_VERSION` | შაბლონის ფაილი სხვა ვერსიისაა |
| `TOO_MANY_ATTEMPTS` | ძალიან ბევრი მცდელობა |
| `TRACKING_URL_INVALID` | თვალყურის ბმული არასწორია |
| `TRANSACTION_STATUS_CONFLICT` | ტრანზაქციის სტატუსი უკვე სხვაა |
| `UNAUTHORIZED` | სესია არ არის აქტიური |
| `UNAVAILABLE` | პროდუქტი ხელმისაწვდომი აღარ არის |
| `UNSUBSCRIBE_INVALID` | გამოწერის გაუქმების ბმული არასწორია |
| `VARIANT_REQUIRED` | ვარიანტი არ არის არჩეული |
| `VARIANT_UNAVAILABLE` | ვარიანტი ხელმისაწვდომი აღარ არის |
| `VERIFICATION_REQUIRED` | ელ. ფოსტის დადასტურებაა საჭირო |

