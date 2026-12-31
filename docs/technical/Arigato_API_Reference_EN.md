# Arigato API reference

| Document version | Last updated | Language |
|---|---|---|
| 1.1 | 2026-12-31 | English |

This reference covers all 314 endpoints of the current API. It was generated from the registered routes, their permission checks and the confirmation policy. Response examples keep the structure recorded from the running server during the automated tests and in the isolated environment; the values are replaced with samples. The machine-readable version is [openapi.json](openapi.json). Architecture and business rules: [technical documentation](Arigato_Technical_Documentation_EN.md).

## Contents

- [1. General rules](#1-general-rules)
- [2. Common errors](#2-common-errors)
- [3. Access gate](#3-access-gate)
- [4. Customer authentication](#4-customer-authentication)
- [5. Staff authentication](#5-staff-authentication)
- [6. Phone verification](#6-phone-verification)
- [7. Catalogue](#7-catalogue)
- [8. Import and export](#8-import-and-export)
- [9. Inventory](#9-inventory)
- [10. Cart and checkout](#10-cart-and-checkout)
- [11. Customer orders](#11-customer-orders)
- [12. Order management](#12-order-management)
- [13. Payments and refunds](#13-payments-and-refunds)
- [14. Returns and exchanges](#14-returns-and-exchanges)
- [15. Notifications](#15-notifications)
- [16. Customers](#16-customers)
- [17. Staff, roles and audit](#17-staff-roles-and-audit)
- [18. Customer data](#18-customer-data)
- [19. Content and settings](#19-content-and-settings)
- [20. Media](#20-media)
- [21. Configuration records](#21-configuration-records)
- [22. Analytics](#22-analytics)
- [23. CRM](#23-crm)
- [24. Marketing](#24-marketing)
- [25. System health](#25-system-health)
- [26. Addresses outside the list](#26-addresses-outside-the-list)
- [27. Error codes](#27-error-codes)

## 1. General rules

- Addresses have the form `/api/<resource>-<action>`. Bodies and answers are JSON unless a file is named.
- Sessions use `Authorization: Bearer <token>`. Customer and staff tokens are signed with different keys and are not interchangeable.
- When an access gate is enabled, the browser also needs the gate cookie, otherwise the answer is `403 ACCESS_GATE_REQUIRED`.
- An error looks like this: `{ "message": "...", "code": "...", "fields": { "field": "..." } }`. `message` is Georgian text for people; `code` is stable and is meant for programs. `code` and `fields` are present only when they apply.
- When a password or code is needed, the answer is `403 STEP_UP_REQUIRED` with `level`. Repeat the same request with `stepUp: { password }`.
- Paged lists return `total`, `page` and `pages`; dates in filters are `YYYY-MM-DD` in Tbilisi time.
- Amounts are in GEL. On the server they are calculated in whole tetri.
- `*` after a name means the parameter is required. An unknown body field is ignored.

## 2. Common errors

These can come from any endpoint and are not repeated below.

| Status | Code | Meaning |
|---|---|---|
| 400 | - | The request is not valid |
| 401 | `UNAUTHORIZED` | The session is not active |
| 403 | `FORBIDDEN` | A required permission is missing |
| 403 | `ACCESS_GATE_REQUIRED` | The access code is needed first |
| 403 | `STEP_UP_REQUIRED` | A password, or a password and code, is needed (level) |
| 404 | - | The record was not found |
| 429 | `RATE_LIMITED` | Too many requests |
| 503 | `MAINTENANCE` | The store is in maintenance; store endpoints only |
| 500 | - | Server error |

## 3. Access gate

### 3.1 `GET /api/access-gate-status`

Which application needs the access code and whether this browser has access.

- **Access:** Public
- **Query:** `app*`

**Response** 200

```json
{"enabled": true, "granted": true, "expiresAt": "2027-01-01T10:00:00.000Z"}
```

### 3.2 `POST /api/access-gate-verify`

Checks the code and issues the access cookie.

- **Access:** Public
- **Rate limit:** 10 requests in 15 minutes
- **Validation:** app: customer or admin
- **Errors:** 400 `ACCESS_CODE_INVALID`

**Request** (required: `app`, `code`)

```json
{"app": "customer", "code": "<access code>"}
```

**Response** 200

```json
{"enabled": true, "granted": true, "expiresAt": "2027-01-01T10:00:00.000Z", "token": "<token>"}
```

### 3.3 `POST /api/access-gate-logout`

Clears the access cookie.

- **Access:** Public

**Request** (required: `app`)

```json
{"app": "customer"}
```

**Response** 200

```json
{"message": "..."}
```

## 4. Customer authentication

### 4.1 `POST /api/auth-google-login`

Signs in or registers with a Google account.

- **Access:** Public (access code when enabled)
- **Rate limit:** 20 requests in 15 minutes

**Request** (required: `credential`)

```json
{"credential": "<Google ID token>", "language": "ka"}
```

**Response:** No success sample was recorded.

### 4.2 `POST /api/auth-register`

Registers with the code sent by email.

- **Access:** Public (access code when enabled)
- **Rate limit:** 20 requests in 15 minutes
- **Validation:** Sending a phone is rejected: a number is added only with an SMS code. The password rule is the same as for a password change
- **Errors:** 400 `VERIFICATION_REQUIRED`

**Request** (required: `firstName`, `email`, `password`, `code`)

```json
{
  "firstName": "Nino", "lastName": "Example", "email": "user@example.com", "password": "<password>",
  "code": "<4 digits>", "city": "Tbilisi", "street": "1 Example St", "language": "ka"
}
```

**Response** 201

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

Signs in with email and password.

- **Access:** Public (access code when enabled)
- **Rate limit:** 10 requests in 15 minutes

**Request** (required: `email`, `password`)

```json
{"email": "user@example.com", "password": "<password>"}
```

**Response** 200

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

Sends the email verification code.

- **Access:** Public (access code when enabled)
- **Rate limit:** 10 requests in 60 minutes
- **Errors:** 502 `EMAIL_FAILED`, 429 `RESEND_COOLDOWN`

**Request** (required: `email`)

```json
{"email": "user@example.com"}
```

**Response** 200

```json
{"message": "...", "codeValiditySeconds": 1, "expiresInSeconds": 1, "resendAvailableInSeconds": 1}
```

### 4.5 `GET /api/auth-verification-code-status`

Time left until the code expires and can be resent.

- **Access:** Public (access code when enabled)
- **Query:** `email*`

**Response** 200

```json
{"active": true, "resendAvailableInSeconds": 1}
```

### 4.6 `POST /api/auth-verification-code-verify`

Checks the code.

- **Access:** Public (access code when enabled)
- **Rate limit:** 20 requests in 15 minutes
- **Errors:** 400 `CODE_INVALID`

**Request** (required: `email`, `code`)

```json
{"email": "user@example.com", "code": "<4 digits>"}
```

**Response** 200

```json
{"success": true, "message": "..."}
```

### 4.7 `GET /api/auth-profile`

Profile of the signed-in customer.

- **Access:** Customer session

**Response** 200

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

Changes the name, language and notification preferences.

- **Access:** Customer session
- **Validation:** phone cannot be changed here (PHONE_VERIFICATION_REQUIRED). role and phoneVerified are ignored
- **Errors:** 400 `PHONE_VERIFICATION_REQUIRED`

**Request**

```json
{
  "firstName": "Nino", "lastName": "Example",
  "address": {"city": "Tbilisi", "street": "1 Example St", "postalCode": "0100"},
  "notificationPreferences": {"orderUpdates": true, "promotions": false, "sms": false}
}
```

**Response** 200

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

Sends a password reset link.

- **Access:** Public (access code when enabled)
- **Rate limit:** 10 requests in 60 minutes
- **Validation:** The answer is always the same so that account existence is not revealed

**Request** (required: `email`)

```json
{"email": "user@example.com"}
```

**Response** 200

```json
{"message": "..."}
```

### 4.10 `POST /api/auth-password-reset`

Sets a new password from the link.

- **Access:** Public (access code when enabled)
- **Rate limit:** 20 requests in 15 minutes
- **Validation:** The link is valid for 30 minutes and works once

**Request** (required: `token`, `password`)

```json
{"token": "<token from the link>", "password": "<new password>"}
```

**Response** 200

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

Changes the password.

- **Access:** Customer session
- **Rate limit:** 20 requests in 15 minutes
- **Validation:** currentPassword is required when the account has a password. Other sessions end

**Request** (required: `newPassword`)

```json
{"currentPassword": "<password>", "newPassword": "<new password>"}
```

**Response** 200

```json
{"token": "<token>", "message": "..."}
```

### 4.12 `POST /api/auth-email-change-send`

Sends a code to the new email address.

- **Access:** Customer session
- **Rate limit:** 10 requests in 60 minutes
- **Validation:** password is required when the account has one
- **Errors:** 400 `PASSWORD_INVALID`, 429 `RESEND_COOLDOWN`

**Request** (required: `email`)

```json
{"email": "new@example.com", "password": "<password>"}
```

**Response** 200

```json
{"email": "user@example.com", "expiresInSeconds": 1, "resendAvailableInSeconds": 1}
```

### 4.13 `POST /api/auth-email-change-verify`

Changes the email with the code.

- **Access:** Customer session
- **Rate limit:** 20 requests in 15 minutes
- **Errors:** 400 `CODE_INVALID`, 400 `CODE_EXPIRED`, 409 `EMAIL_TAKEN`

**Request** (required: `code`)

```json
{"code": "<6 digits>"}
```

**Response** 200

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

Account overview: recent orders, returns, wishlist, unread notifications.

- **Access:** Customer session

**Response** 200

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

## 5. Staff authentication

### 5.1 `POST /api/admin-auth-login`

Checks the password. Returns a session (trusted device) or the 2FA step.

- **Access:** Staff sign-in step (no session)
- **Rate limit:** 10 requests in 15 minutes
- **Errors:** 403 `ROLE_INACTIVE`, 503 `MFA_UNAVAILABLE`

**Request** (required: `email`, `password`)

```json
{"email": "staff@example.com", "password": "<password>"}
```

**Response** 200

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

Verifies the Authenticator code and opens the session.

- **Access:** Staff sign-in step (no session)
- **Rate limit:** 30 requests in 15 minutes
- **Errors:** 400 `MFA_CHALLENGE_EXPIRED`, 400 `MFA_CODE_INVALID`, 429 `MFA_LOCKED`

**Request** (required: `challenge`, `code`)

```json
{"challenge": "<challenge>", "code": "<6 digits>", "rememberDevice": false}
```

**Response** 200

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

Signs in with a recovery code.

- **Access:** Staff sign-in step (no session)
- **Rate limit:** 30 requests in 15 minutes
- **Validation:** A recovery code sign-in never marks the device as trusted
- **Errors:** 400 `MFA_CODE_INVALID`

**Request** (required: `challenge`, `recoveryCode`)

```json
{"challenge": "<challenge>", "recoveryCode": "<recovery code>"}
```

**Response** 200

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

Emails the identity code for the first 2FA setup.

- **Access:** Staff sign-in step (no session)
- **Rate limit:** 10 requests in 60 minutes
- **Errors:** 429 `RESEND_COOLDOWN`, 503 `EMAIL_UNAVAILABLE`, 502 `EMAIL_FAILED`

**Request** (required: `challenge`)

```json
{"challenge": "<challenge>"}
```

**Response** 200

```json
{"resendAvailableInSeconds": 1, "expiresInMinutes": 1}
```

### 5.5 `POST /api/admin-auth-mfa-setup`

Returns the QR code and key.

- **Access:** Staff sign-in step (no session)
- **Rate limit:** 30 requests in 15 minutes
- **Errors:** 400 `MFA_CODE_INVALID`

**Request** (required: `challenge`, `identityCode`)

```json
{"challenge": "<challenge>", "identityCode": "<6 digits>"}
```

**Response** 200

```json
{"secret": "<secret>", "qr": "<qr>", "account": "...", "issuer": "..."}
```

### 5.6 `POST /api/admin-auth-mfa-enable`

Enables 2FA and issues recovery codes.

- **Access:** Staff sign-in step (no session)
- **Rate limit:** 30 requests in 15 minutes
- **Errors:** 409 `MFA_IDENTITY_REQUIRED`, 400 `MFA_CODE_INVALID`, 400 `MFA_CHALLENGE_EXPIRED`

**Request** (required: `challenge`, `code`)

```json
{"challenge": "<challenge>", "code": "<6 digits>"}
```

**Response** 200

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

Starts replacing the Authenticator.

- **Access:** Staff session, no permission
- **Confirmation:** Password and authenticator code
- **Rate limit:** 10 requests in 15 minutes
- **Validation:** A recovery code is also accepted instead of the code
- **Errors:** 400 `MFA_CODE_INVALID`

**Request** (required: `password`, `code`)

```json
{"password": "<password>", "code": "<6 digits>"}
```

**Response** 200

```json
{"challenge": "<challenge>", "expiresInSeconds": 1}
```

### 5.8 `POST /api/admin-auth-mfa-recovery-codes`

Issues new recovery codes and cancels the old ones.

- **Access:** Staff session, no permission
- **Confirmation:** Password and authenticator code
- **Rate limit:** 10 requests in 15 minutes
- **Errors:** 400 `MFA_CODE_INVALID`, 400 `PASSWORD_INVALID`

**Request** (required: `password`, `code`)

```json
{"password": "<password>", "code": "<6 digits>"}
```

**Response** 200

```json
{"recoveryCodes": ["<recoveryCodes>"]}
```

### 5.9 `GET /api/admin-auth-device-list`

Own trusted devices.

- **Access:** Staff session, no permission

**Response** 200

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

Removes one trusted device.

- **Access:** Staff session, no permission
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Response** 200

```json
{"revoked": 1}
```

### 5.11 `DELETE /api/admin-auth-device-revoke-all`

Removes all trusted devices.

- **Access:** Staff session, no permission
- **Confirmation:** Confirmation dialog

**Response** 200

```json
{"revoked": 1}
```

### 5.12 `POST /api/admin-auth-logout`

Ends the session.

- **Access:** Staff session, no permission

**Request**

```json
{"forgetDevice": false}
```

**Response** 200

```json
{"message": "..."}
```

### 5.13 `GET /api/admin-auth-profile`

Staff profile, role and permissions.

- **Access:** Staff session, no permission

**Response** 200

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

Changes own password.

- **Access:** Staff session, no permission
- **Confirmation:** Password
- **Rate limit:** 10 requests in 15 minutes

**Request** (required: `currentPassword`, `newPassword`)

```json
{"currentPassword": "<password>", "newPassword": "<new password>"}
```

**Response** 200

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

Dashboard figures, limited by permissions.

- **Access:** Staff session and permission
- **Permission:** `dashboard.view`

**Response** 200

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

## 6. Phone verification

### 6.1 `POST /api/phone-verification-send`

Sends a code to the number.

- **Access:** Customer session
- **Rate limit:** 15 requests in 60 minutes
- **Errors:** 400 `PHONE_UNCHANGED`, 400 `PHONE_INVALID`, 429 `RESEND_COOLDOWN`, 429 `SEND_LIMIT`, 503 `SMS_UNAVAILABLE`

**Request** (required: `phone`)

```json
{"phone": "+995500000000"}
```

**Response** 200

```json
{
  "message": "...", "requestId": "...", "phone": "...", "codeValiditySeconds": 1,
  "expiresInSeconds": 1, "resendAvailableInSeconds": 1
}
```

### 6.2 `POST /api/phone-verification-verify`

Verifies the number with the code.

- **Access:** Customer session
- **Rate limit:** 20 requests in 15 minutes
- **Errors:** 400 `CODE_NOT_FOUND`, 400 `CODE_INVALID`, 400 `CODE_FORMAT`, 429 `TOO_MANY_ATTEMPTS`, 400 `CODE_EXPIRED`

**Request** (required: `phone`, `requestId`, `code`)

```json
{"phone": "+995500000000", "requestId": "<request id>", "code": "<6 digits>"}
```

**Response** 200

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

Cancels a verification in progress.

- **Access:** Customer session

**Request** (required: `requestId`)

```json
{"requestId": "<request id>"}
```

**Response** 200

```json
{"cancelled": true}
```

## 7. Catalogue

### 7.1 `GET /api/category-list`

Tree of active categories.

- **Access:** Public (access code when enabled)
- **Query:** `withStats`

**Response** 200

```json
[{
    "_id": "64f0c1a2b3d4e5f601234567", "parentId": "64f0c1a2b3d4e5f601234567", "name": "...",
    "nameEn": "...", "slug": "...", "description": "...", "descriptionEn": "...", "icon": "...",
    "image": "...", "order": 1, "isActive": true, "isFeatured": true, "homeOrder": 1,
    "inCatalog": true, "productCount": 1, "previewImage": "..."
  }]
```

### 7.2 `GET /api/category-admin-list`

All categories including inactive ones.

- **Access:** Staff session and permission
- **Permission:** any of `categories.view`, `products.view`

**Response** 200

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

One category.

- **Access:** Public (access code when enabled)
- **Path:** `id`

**Response** 200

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

Creates a category.

- **Access:** Staff session and permission
- **Permission:** `categories.create`
- **Validation:** Navigation fields (showInCatalog, isFeatured, order, homeOrder) need categories.navigation.manage; attributes need the matching categories.attributes / filters / cards permission

**Request** (required: `name`)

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

**Response** 201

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

Changes the order in the catalogue or on the homepage.

- **Access:** Staff session and permission
- **Permission:** `categories.navigation.manage`
- **Validation:** scope: catalog or home. expected is the order the panel saw; 409 when it differs
- **Errors:** 409 `CATEGORY_ORDER_CHANGED`

**Request** (required: `ids`)

```json
{"ids": ["64f0c1a2b3d4e5f601234567"], "scope": "catalog", "expected": ["64f0c1a2b3d4e5f601234567"]}
```

**Response** 200

```json
{"message": "..."}
```

### 7.6 `GET /api/category-attribute-details`

Own and inherited attributes of a category.

- **Access:** Staff session and permission
- **Permission:** any of `categories.attributes.view`, `products.attributes.manage`
- **Query:** `category`, `parent`

**Response** 200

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

Updates a category. The changed field decides which permission is needed.

- **Access:** Staff session and permission
- **Permission:** any of `categories.update`, `categories.activate`, `categories.deactivate`, `categories.navigation.manage`, `categories.attributes.manage`, `categories.attributes.activate`, `categories.filters.manage`, `categories.cards.manage`
- **Path:** `id`
- **Validation:** If the change affects product values, the server answers 409 until confirmAttributeImpact: true is sent
- **Errors:** 400 `ATTRIBUTE_INVALID`, 400 `ATTRIBUTE_DUPLICATE`, 409 `ATTRIBUTE_DUPLICATE`, 409 `ATTRIBUTE_CONFLICT`, 409 `ATTRIBUTE_IMPACT`

**Request**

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

**Response** 200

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

Deletes an unused category.

- **Access:** Staff session and permission
- **Permission:** `categories.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Response** 200

```json
{"message": "..."}
```

### 7.9 `GET /api/product-list`

Product list with search, filters and sorting.

- **Access:** Public (access code when enabled)
- **Query:** `category`, `brand`, `search`, `minPrice`, `maxPrice`, `inStock`, `discounted`, `minDiscount`, `newOnly`, `featured`, `minRating`, `condition`, `campaign`, `attr.<key>`, `attr.<key>.min`, `attr.<key>.max`, `sort`, `page`, `limit`, `lang`

**Response** 200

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

Product list for the admin panel.

- **Access:** Staff session and permission
- **Permission:** `products.view`
- **Query:** `category`, `brand`, `search`, `minPrice`, `maxPrice`, `inStock`, `discounted`, `minDiscount`, `newOnly`, `featured`, `minRating`, `condition`, `campaign`, `attr.<key>`, `attr.<key>.min`, `attr.<key>.max`, `sku`, `active`, `translation`, `sort`, `page`, `limit`

**Response** 200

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

Full product record.

- **Access:** Staff session and permission
- **Permission:** `products.view`
- **Path:** `id`

**Response** 200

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

Filters available for the current list.

- **Access:** Public for both applications (access code when enabled)
- **Query:** `category`, `brand`, `search`, `minPrice`, `maxPrice`, `inStock`, `discounted`, `minDiscount`, `newOnly`, `featured`, `minRating`, `condition`, `campaign`, `attr.<key>`, `attr.<key>.min`, `attr.<key>.max`, `within`

**Response** 200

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

Search suggestions.

- **Access:** Public (access code when enabled)
- **Query:** `q*`

**Response** 200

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

Products by ID (up to 100).

- **Access:** Public for both applications (access code when enabled)
- **Query:** `ids*`

**Response** 200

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

Related products.

- **Access:** Public (access code when enabled)
- **Path:** `id`

**Response** 200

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

Best sellers.

- **Access:** Public (access code when enabled)
- **Query:** `limit`

**Response** 200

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

Recommended products.

- **Access:** Public; customer session optional
- **Query:** `viewed`, `cart`, `limit`

**Response** 200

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

Product by ID or slug.

- **Access:** Public (access code when enabled)
- **Path:** `id`

**Response** 200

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

Creates a product.

- **Access:** Staff session and permission
- **Permission:** `products.create`
- **Validation:** price is required when there are no variants. An empty SKU is generated. Permissions are checked per field
- **Errors:** 400 `ATTRIBUTES_INVALID`, 400 `SKU_INVALID`, 409 `SKU_DUPLICATE`

**Request** (required: `name`, `category`, `price`)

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

**Response** 201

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

Updates a product. The changed field decides which permission is needed.

- **Access:** Staff session and permission
- **Permission:** any of `products.update`, `products.attributes.manage`, `products.price.update`, `products.stock.update`, `products.images.manage`, `products.variants.manage`, `products.sku.manage`, `products.activate`, `products.deactivate`
- **Path:** `id`
- **Validation:** Only the sent fields change. Send stockQuantityBefore together with a quantity: when stock changed meanwhile the answer is 409
- **Errors:** 409 `STOCK_RESERVED`, 400 `SKU_REQUIRED`

**Request**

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

**Response** 200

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

Generates a free SKU.

- **Access:** Staff session and permission
- **Permission:** `products.sku.manage`

**Request**

```json
{"count": 1, "parent": "ARG-000001", "exclude": ["ARG-000001-01"]}
```

**Response** 200

```json
{"skus": ["..."]}
```

### 7.22 `DELETE /api/product-delete/:id`

Deletes a product.

- **Access:** Staff session and permission
- **Permission:** `products.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 409 `STOCK_RESERVED`

**Response** 200

```json
{"message": "..."}
```

## 8. Import and export

### 8.1 `GET /api/product-export`

Product file (CSV or XLSX).

- **Access:** Staff session and permission
- **Permission:** `products.export`
- **Rate limit:** 20 requests in 5 minutes
- **Query:** `category`, `brand`, `search`, `minPrice`, `maxPrice`, `inStock`, `discounted`, `minDiscount`, `newOnly`, `featured`, `minRating`, `condition`, `campaign`, `attr.<key>`, `attr.<key>.min`, `attr.<key>.max`, `ids`, `stock`, `format`
- **Errors:** 404 `EXPORT_EMPTY`

**Response** 200: `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`

### 8.2 `GET /api/product-import-template`

Import template.

- **Access:** Staff session and permission
- **Permission:** any of `products.import`, `products.export`
- **Query:** `format`

**Response** 200: `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`

### 8.3 `POST /api/product-import-validate`

Checks the file and stores a plan; products do not change.

- **Access:** Staff session and permission
- **Permission:** `products.import`
- **Rate limit:** 30 requests in 5 minutes
- **Query:** `mode*`
- **Validation:** mode: create, update or upsert. The body is the CSV or XLSX bytes (up to 6 MB), the name goes in the X-File-Name header (encodeURIComponent)
- **Request:** Body: file bytes
- **Errors:** 400 `FILE_TYPE`, 400 `COLUMNS_UNKNOWN`, 400 `COLUMNS_MISSING`, 400 `TEMPLATE_VERSION`, 400 `FILE_EMPTY`, 413 `FILE_TOO_LARGE`, 400 `MODE_REQUIRED`

**Response** 200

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

Runs a validated plan.

- **Access:** Staff session and permission
- **Permission:** `products.import`
- **Confirmation:** Confirmation dialog
- **Rate limit:** 30 requests in 5 minutes
- **Path:** `id`
- **Errors:** 409 `PLAN_USED`, 409 `PLAN_INVALID`, 410 `PLAN_EXPIRED`, 409 `PLAN_STALE`

**Response** 202

```json
{"batch": "64f0c1a2b3d4e5f601234567"}
```

### 8.5 `GET /api/product-import-list`

Import history.

- **Access:** Staff session and permission
- **Permission:** any of `products.import`, `products.import.history.view`
- **Query:** `status`, `page`

**Response** 200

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

One import and its progress.

- **Access:** Staff session and permission
- **Permission:** any of `products.import`, `products.import.history.view`
- **Path:** `id`

**Response** 200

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

Error report.

- **Access:** Staff session and permission
- **Permission:** any of `products.import`, `products.import.history.view`
- **Path:** `id`

**Response** 200: `text/csv`

### 8.8 `POST /api/product-import-rollback/:id`

Rolls an import back if its products have not changed since.

- **Access:** Staff session and permission
- **Permission:** `products.import.rollback`
- **Confirmation:** Confirmation dialog
- **Rate limit:** 30 requests in 5 minutes
- **Path:** `id`
- **Errors:** 409 `ALREADY_ROLLED_BACK`, 409 `ROLLBACK_CONFLICT`

**Response** 200

```json
{"message": "...", "products": 1}
```

## 9. Inventory

### 9.1 `GET /api/inventory-list`

Stock list.

- **Access:** Staff session and permission
- **Permission:** `inventory.view`
- **Query:** `category`, `brand`, `product`, `search`, `sku`, `status`, `sort`, `page`, `limit`

**Response** 200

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

Stock CSV.

- **Access:** Staff session and permission
- **Permission:** `inventory.export`
- **Rate limit:** 20 requests in 5 minutes
- **Query:** `category`, `brand`, `product`, `search`, `sku`, `status`

**Response** 200: `text/csv`

### 9.3 `GET /api/inventory-movement-list`

Stock movement history.

- **Access:** Staff session and permission
- **Permission:** `inventory.history.view`
- **Query:** `product`, `variant`, `staff`, `batch`, `type`, `search`, `sku`, `order`, `from`, `to`, `page`, `limit`

**Response** 200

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

Adjusts stock with a reason.

- **Access:** Staff session and permission
- **Permission:** `inventory.adjust`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Validation:** type: increase, decrease or set. expected is the quantity that was seen
- **Errors:** 409 `STOCK_NEGATIVE`, 400 `STOCK_INVALID`, 400 `REASON_REQUIRED`, 409 `STOCK_TRACKED`, 409 `STOCK_CHANGED`, 400 `VARIANT_REQUIRED`, 409 `STOCK_NOT_TRACKED`

**Request** (required: `type`, `quantity`, `reason`)

```json
{
  "variantId": "64f0c1a2b3d4e5f601234567", "type": "increase", "quantity": 5,
  "reason": "ინვენტარიზაცია", "comment": "", "expected": 10,
  "idempotencyKey": "3f1c9a52-7b1e-4c0d-9d55-0a1b2c3d4e5f"
}
```

**Response** 200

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

Turns quantity tracking on or off.

- **Access:** Staff session and permission
- **Permission:** `inventory.tracking.manage`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 400 `STOCK_INVALID`, 409 `STOCK_RESERVED`

**Request** (required: `enabled`)

```json
{
  "variantId": "64f0c1a2b3d4e5f601234567", "enabled": true, "quantity": 10, "reason": "",
  "idempotencyKey": "3f1c9a52-7b1e-4c0d-9d55-0a1b2c3d4e5f"
}
```

**Response** 200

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

Low-stock threshold of one item.

- **Access:** Staff session and permission
- **Permission:** `inventory.threshold.manage`
- **Path:** `id`
- **Errors:** 400 `STOCK_INVALID`

**Request** (required: `lowStockThreshold`)

```json
{"variantId": "64f0c1a2b3d4e5f601234567", "lowStockThreshold": 3}
```

**Response** 200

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

Default low-stock threshold.

- **Access:** Staff session and permission
- **Permission:** `inventory.threshold.manage`

**Request** (required: `lowStockThreshold`)

```json
{"lowStockThreshold": 3}
```

**Response** 200

```json
{"lowStockThreshold": 1}
```

## 10. Cart and checkout

### 10.1 `POST /api/cart-quote`

Prices, discounts, delivery and problems from current data.

- **Access:** Public; customer session optional
- **Rate limit:** 60 requests in 5 minutes
- **Validation:** Prices from the client are not used
- **Errors:** 401 `LOGIN_REQUIRED`

**Request** (required: `items`)

```json
{
  "items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567", "quantity": 1}],
  "promoCode": "SAMPLE10", "deliveryMethod": "standard",
  "destination": {"locationId": "64f0c1a2b3d4e5f601234567"},
  "pickupLocationId": "64f0c1a2b3d4e5f601234567"
}
```

**Response** 200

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

Saves the account cart.

- **Access:** Customer session

**Request** (required: `items`)

```json
{
  "items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567", "quantity": 1}]
}
```

**Response** 200

```json
{
  "items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567", "quantity": 1}]
}
```

### 10.3 `POST /api/cart-merge`

Merges the guest cart into the account cart at sign-in.

- **Access:** Customer session

**Request** (required: `items`)

```json
{
  "items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567", "quantity": 1}]
}
```

**Response** 200

```json
{"items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": null, "quantity": 1}]}
```

### 10.4 `GET /api/order-checkout-options`

Delivery, pickup, payment methods, locations and ordering rules.

- **Access:** Public (access code when enabled)

**Response** 200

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

Creates an order. Repeating the idempotencyKey does not create a second one.

- **Access:** Customer session
- **Rate limit:** 30 requests in 15 minutes
- **Validation:** The phone comes from the verified number of the account. Price, delivery and discounts are calculated on the server; when expectedTotal differs the answer is 409 with a new quote. The same idempotencyKey returns the same order (200)
- **Errors:** 409 `CART_CHANGED`, 400 `PHONE_VERIFICATION_REQUIRED`, 409 `PRICE_CHANGED`, 409 `PROMO_INVALID`, 409 `MIN_ORDER_AMOUNT`, 409 `DELIVERY_UNAVAILABLE`

**Request** (required: `items`, `customerInfo`, `paymentMethod`, `termsAccepted`)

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

**Response** 201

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

## 11. Customer orders

### 11.1 `GET /api/order-details/:id`

Own order, or a guest order with its access token.

- **Access:** Public; customer session optional
- **Path:** `id`

**Response** 200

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

Own orders.

- **Access:** Customer session
- **Query:** `status`, `page`, `limit`

**Response** 200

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

Cancels an order when the rules allow it.

- **Access:** Public; customer session optional
- **Path:** `id`
- **Errors:** 409 `CANCELLATION_NOT_ALLOWED`

**Request**

```json
{"reason": "cart_changed"}
```

**Response** 200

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

Items of an old order at current prices.

- **Access:** Customer session
- **Path:** `id`

**Response** 200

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

Order summary PDF (lang=ka or en).

- **Access:** Public; customer session optional
- **Rate limit:** 40 requests in 5 minutes
- **Path:** `id`
- **Query:** `lang`

**Response** 200: `application/pdf`

## 12. Order management

### 12.1 `GET /api/order-list`

Orders with filters.

- **Access:** Staff session and permission
- **Permission:** `orders.view`
- **Query:** `orderNumber`, `phone`, `customer`, `status`, `paymentMethod`, `paymentStatus`, `fulfillment`, `deliveryType`, `returnStatus`, `assignee`, `attention`, `minPrice`, `maxPrice`, `from`, `to`, `page`, `limit`, `stale`
- **Errors:** 403 `PASSWORD_CHANGE_REQUIRED`

**Response** 200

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

Order CSV, filtered or selected.

- **Access:** Staff session and permission
- **Permission:** `orders.export`
- **Rate limit:** 20 requests in 5 minutes
- **Query:** `ids`, `orderNumber`, `phone`, `customer`, `status`, `paymentMethod`, `paymentStatus`, `from`, `to`
- **Errors:** 404 `EXPORT_EMPTY`

**Response** 200: `text/csv`

### 12.3 `GET /api/order-admin-details/:id`

Full order with the allowed actions.

- **Access:** Staff session and permission
- **Permission:** `orders.details.view`
- **Path:** `id`

**Response** 200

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

Order PDF from the panel.

- **Access:** Staff session and permission
- **Permission:** `orders.details.view`
- **Rate limit:** 40 requests in 5 minutes
- **Path:** `id`
- **Query:** `lang`

**Response** 200: `application/pdf`

### 12.5 `PUT /api/order-status-update/:id`

Moves the order to an allowed next status.

- **Access:** Staff session and permission
- **Permission:** any of `orders.status.processing`, `orders.status.ready`, `orders.status.shipped`, `orders.status.completed`, `orders.cancel`
- **Confirmation:** Dialog when cancelling
- **Path:** `id`
- **Validation:** Allowed transitions: section 14. stockReturned is needed when a shipped order is cancelled
- **Errors:** 409 `INVALID_STATUS_TRANSITION`, 409 `ORDER_STATUS_CONFLICT`, 409 `ORDER_CANCELLED`, 409 `PAYMENT_REQUIRED`

**Request** (required: `status`)

```json
{"status": "processing", "currentStatus": "pending", "stockReturned": false}
```

**Response** 200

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

Courier, tracking, dates and delivery state.

- **Access:** Staff session and permission
- **Permission:** `orders.shipping.manage`
- **Path:** `id`
- **Validation:** trackingUrl: http/https only
- **Errors:** 409 `INVALID_FULFILLMENT_TRANSITION`, 400 `TRACKING_URL_INVALID`

**Request**

```json
{
  "status": "in_transit", "courier": "Example Courier", "trackingNumber": "EX123",
  "trackingUrl": "https://courier.example.com/EX123", "dispatchedAt": null,
  "estimatedAt": "2027-01-31", "deliveredAt": null, "internalNote": "", "customerNote": ""
}
```

**Response** 200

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

Staff an order can be assigned to.

- **Access:** Staff session and permission
- **Permission:** `orders.assign`

**Response** 200

```json
[{"id": "64f0c1a2b3d4e5f601234567", "name": "..."}]
```

### 12.8 `PUT /api/order-assign/:id`

Assigns a staff member.

- **Access:** Staff session and permission
- **Permission:** `orders.assign`
- **Path:** `id`
- **Validation:** staffId: null removes the assignee

**Request**

```json
{"staffId": "64f0c1a2b3d4e5f601234567"}
```

**Response** 200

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

Adds an internal or customer-visible note.

- **Access:** Staff session and permission
- **Permission:** `orders.notes.manage`
- **Path:** `id`
- **Validation:** visibility: internal or customer

**Request** (required: `text`, `visibility`)

```json
{"text": "...", "visibility": "internal"}
```

**Response** 200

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

Assigns several orders.

- **Access:** Staff session and permission
- **Permission:** `orders.bulk.update`, `orders.assign`
- **Errors:** 400 `ASSIGNEE_INVALID`

**Request** (required: `ids`)

```json
{"ids": ["64f0c1a2b3d4e5f601234567"], "staffId": "64f0c1a2b3d4e5f601234567"}
```

**Response** 200

```json
{
  "total": 1, "succeeded": 1, "failed": 1,
  "results": [{"id": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "ok": true}]
}
```

### 12.11 `POST /api/order-bulk-status`

Changes the status of several orders; each has its own result.

- **Access:** Staff session and permission
- **Permission:** `orders.bulk.update`
- **Confirmation:** Confirmation dialog
- **Errors:** 400 `BULK_STATUS_INVALID`

**Request** (required: `ids`, `status`)

```json
{"ids": ["64f0c1a2b3d4e5f601234567"], "status": "processing"}
```

**Response** 200

```json
{
  "total": 1, "succeeded": 1, "failed": 1,
  "results": [{"id": "64f0c1a2b3d4e5f601234567", "orderNumber": "...", "ok": true, "code": "...", "message": "..."}]
}
```

## 13. Payments and refunds

### 13.1 `POST /api/payment-init/:orderId`

Starts or retries a card payment.

- **Access:** Customer session
- **Rate limit:** 30 requests in 15 minutes
- **Path:** `orderId`
- **Validation:** bank: BOG or TBC. When empty, the bank chosen in the order

**Request**

```json
{"bank": "BOG"}
```

**Response** 200

```json
{"sessionId": "...", "paymentUrl": "...", "provider": "...", "mode": "..."}
```

### 13.2 `GET /api/payment-status/:orderId`

Payment state after returning from the bank.

- **Access:** Public; customer session optional
- **Path:** `orderId`

**Response** 200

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

Payment methods and whether they are ready.

- **Access:** Staff session and permission
- **Permission:** `payment-methods.view`

**Response** 200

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

Texts, conditions and activation of a method.

- **Access:** Staff session and permission
- **Permission:** any of `payment-methods.update`, `payment-methods.activate`, `payment-methods.deactivate`
- **Confirmation:** Dialog when turning off
- **Path:** `id`
- **Validation:** :id is the code: card, cod or bank_transfer
- **Errors:** 409 `CARD_DISABLED_BY_SERVER`, 409 `INSTRUCTIONS_REQUIRED`

**Request**

```json
{
  "name": "ბარათით", "nameEn": "Card", "description": "", "descriptionEn": "", "instructions": "",
  "instructionsEn": "", "banks": ["BOG", "TBC"], "deliveryMethods": [], "minAmount": null,
  "maxAmount": null, "order": 0, "isActive": true
}
```

**Response** 200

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

Transactions with filters.

- **Access:** Staff session and permission
- **Permission:** `transactions.view`
- **Query:** `search`, `status`, `method`, `provider`, `exceptions`, `from`, `to`, `page`, `limit`

**Response** 200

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

A transaction with history and refunds.

- **Access:** Staff session and permission
- **Permission:** `transactions.view`
- **Path:** `id`

**Response** 200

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

Transactions as CSV or XLSX.

- **Access:** Staff session and permission
- **Permission:** `transactions.export`
- **Rate limit:** 20 requests in 5 minutes
- **Query:** `search`, `status`, `method`, `provider`, `exceptions`, `from`, `to`, `format`

**Response** 200: `text/csv`

### 13.8 `POST /api/transaction-confirm/:id`

Confirms that a bank transfer arrived.

- **Access:** Staff session and permission
- **Permission:** `transactions.confirm`
- **Confirmation:** Password
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `id`
- **Errors:** 400 `REASON_REQUIRED`, 409 `TRANSACTION_STATUS_CONFLICT`, 409 `MANUAL_NOT_ALLOWED`

**Request** (required: `reason`, `stepUp`)

```json
{"reason": "ამონაწერი ნანახია", "stepUp": {"password": "<staff password>"}}
```

**Response** 200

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

Checks the status with the provider.

- **Access:** Staff session and permission
- **Permission:** `transactions.sync`
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `id`

**Response** 200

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

Closes an exception with a reason.

- **Access:** Staff session and permission
- **Permission:** `transactions.exceptions.resolve`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 409 `EXCEPTION_CLOSED`

**Request** (required: `resolution`)

```json
{"resolution": "..."}
```

**Response** 200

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

Refunds.

- **Access:** Staff session and permission
- **Permission:** `refunds.view`
- **Query:** `search`, `status`, `from`, `to`, `page`, `limit`

**Response** 200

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

One refund.

- **Access:** Staff session and permission
- **Permission:** `refunds.view`
- **Path:** `id`

**Response** 200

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

What and how much can be refunded for an order.

- **Access:** Staff session and permission
- **Permission:** `refunds.create`
- **Path:** `orderId`

**Response** 200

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

Creates a full or partial refund.

- **Access:** Staff session and permission
- **Permission:** `refunds.create`
- **Confirmation:** Password
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `orderId`
- **Validation:** At least one amount is needed: items, delivery or other. More than the remaining amount is rejected (REFUND_EXCEEDS)
- **Errors:** 409 `RETURN_NOT_INSPECTED`, 409 `REFUND_EXCEEDS`, 409 `REFUND_DELIVERY`, 400 `AMOUNT_INVALID`

**Request** (required: `transactionId`, `reason`, `idempotencyKey`, `stepUp`)

```json
{
  "transactionId": "64f0c1a2b3d4e5f601234567", "items": [{"line": 0, "quantity": 1}], "delivery": 0,
  "other": 0, "reason": "...", "returnId": "64f0c1a2b3d4e5f601234567",
  "idempotencyKey": "3f1c9a52-7b1e-4c0d-9d55-0a1b2c3d4e5f",
  "stepUp": {"password": "<staff password>"}
}
```

**Response** 201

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

Confirms money returned manually.

- **Access:** Staff session and permission
- **Permission:** `refunds.confirm`
- **Confirmation:** Password
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `id`
- **Errors:** 400 `REFERENCE_REQUIRED`, 409 `REFUND_STATUS_CONFLICT`

**Request** (required: `reference`, `stepUp`)

```json
{"reference": "<bank reference>", "stepUp": {"password": "<staff password>"}}
```

**Response** 200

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

Cancels an unfinished refund.

- **Access:** Staff session and permission
- **Permission:** `refunds.cancel`
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Request** (required: `reason`)

```json
{"reason": "..."}
```

**Response** 200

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

## 14. Returns and exchanges

### 14.1 `GET /api/return-options/:orderId`

What can be returned from an order, and why not.

- **Access:** Customer session
- **Path:** `orderId`

**Response** 200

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

Creates a return or exchange request.

- **Access:** Customer session
- **Rate limit:** 20 requests in 60 minutes
- **Path:** `orderId`
- **Validation:** type: return or exchange. comment is required when the reason asks for it
- **Errors:** 409 `RETURN_STATUS`, 409 `RETURN_QUANTITY`, 400 `RETURN_ITEMS_INVALID`, 409 `RETURN_EXPIRED`, 409 `RETURN_NOTHING_LEFT`, 403 `FEATURE_DISABLED`

**Request** (required: `type`, `reasonId`, `items`)

```json
{
  "type": "return", "reasonId": "64f0c1a2b3d4e5f601234567", "comment": "",
  "items": [{"line": 0, "quantity": 1}], "images": ["64f0c1a2b3d4e5f601234567"],
  "idempotencyKey": "3f1c9a52-7b1e-4c0d-9d55-0a1b2c3d4e5f"
}
```

**Response** 201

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

Own requests.

- **Access:** Customer session
- **Query:** `status`, `page`

**Response** 200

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

One request.

- **Access:** Customer session
- **Path:** `id`

**Response** 200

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

Cancels a request before it is processed.

- **Access:** Customer session
- **Path:** `id`

**Response** 200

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

Uploads a private photo.

- **Access:** Customer session
- **Rate limit:** 20 requests in 60 minutes
- **Request:** Body: image bytes (Content-Type: image/*)
- **Errors:** 400 `IMAGE_INVALID`

**Response** 201

```json
{"id": "64f0c1a2b3d4e5f601234567"}
```

### 14.7 `GET /api/return-image/:id`

Own private photo.

- **Access:** Customer session
- **Path:** `id`

**Response** 200: `image/webp`

### 14.8 `GET /api/return-admin-list`

Requests in the panel.

- **Access:** Staff session and permission
- **Permission:** `returns.view`
- **Query:** `search`, `status`, `type`, `from`, `to`, `page`, `limit`

**Response** 200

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

A request with the allowed actions.

- **Access:** Staff session and permission
- **Permission:** `returns.view`
- **Path:** `id`

**Response** 200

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

Customer photo for staff.

- **Access:** Staff session and permission
- **Permission:** `returns.view`
- **Path:** `id`

**Response** 200: `image/webp`

### 14.11 `PUT /api/return-status-update/:id`

Moves a request to another stage.

- **Access:** Staff session and permission
- **Permission:** any of `returns.review`, `returns.approve`, `returns.reject`, `returns.receive`, `returns.complete`
- **Confirmation:** Dialog when rejecting or cancelling
- **Path:** `id`
- **Validation:** reason is required when rejecting
- **Errors:** 400 `REASON_REQUIRED`, 409 `INVALID_RETURN_TRANSITION`

**Request** (required: `status`)

```json
{"status": "approved", "reason": ""}
```

**Response** 200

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

Records the condition and restocks sellable items.

- **Access:** Staff session and permission
- **Permission:** `returns.receive`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Validation:** disposition: sellable, damaged or none, for every line. sellable needs returns.restock
- **Errors:** 400 `DISPOSITION_REQUIRED`, 409 `RETURN_STATUS_CONFLICT`

**Request** (required: `items`)

```json
{"items": [{"line": 0, "disposition": "sellable", "note": ""}]}
```

**Response** 200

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

Adds a note to a request.

- **Access:** Staff session and permission
- **Permission:** `returns.notes.manage`
- **Path:** `id`

**Request** (required: `text`, `visibility`)

```json
{"text": "...", "visibility": "internal"}
```

**Response** 200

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

Calculates the exchange difference.

- **Access:** Staff session and permission
- **Permission:** `returns.exchange`
- **Path:** `id`

**Request** (required: `items`)

```json
{
  "items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567", "quantity": 1}]
}
```

**Response** 200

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

Creates the replacement order.

- **Access:** Staff session and permission
- **Permission:** `returns.exchange`
- **Confirmation:** Password
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `id`
- **Validation:** paymentMethod is needed only when there is an amount to pay
- **Errors:** 409 `PRICE_CHANGED`, 409 `CREDIT_EXCEEDS`

**Request** (required: `items`, `stepUp`)

```json
{
  "items": [{"productId": "64f0c1a2b3d4e5f601234567", "variantId": "64f0c1a2b3d4e5f601234567", "quantity": 1}],
  "paymentMethod": "cod", "expectedDifference": 0, "stepUp": {"password": "<staff password>"}
}
```

**Response** 201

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

## 15. Notifications

### 15.1 `GET /api/notification-list`

Own notifications.

- **Access:** Customer session
- **Query:** `unread`, `page`, `limit`, `archive`

**Response** 200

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

Unread count.

- **Access:** Customer session

**Response** 200

```json
{"unread": 1}
```

### 15.3 `POST /api/notification-read/:id`

Marks one as read.

- **Access:** Customer session
- **Path:** `id`

**Response** 200

```json
{"unread": 1}
```

### 15.4 `POST /api/notification-read-all`

Marks all as read.

- **Access:** Customer session

**Response** 200

```json
{"unread": 1}
```

### 15.5 `GET /api/admin-notification-list`

Staff notifications, limited by permissions.

- **Access:** Staff session and permission
- **Permission:** any of `orders.view`, `transactions.view`, `returns.view`, `refunds.view`, `inventory.view`, `notifications.history.view`
- **Query:** `unread`, `page`, `limit`

**Response** 200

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

Marks one or all as read.

- **Access:** Staff session and permission
- **Permission:** any of `orders.view`, `transactions.view`, `returns.view`, `refunds.view`, `inventory.view`, `notifications.history.view`
- **Validation:** Without id every visible notification is marked

**Request**

```json
{"id": "64f0c1a2b3d4e5f601234567"}
```

**Response** 200

```json
{"unread": 1}
```

### 15.7 `GET /api/notification-template-list`

Events, channels and template state.

- **Access:** Staff session and permission
- **Permission:** `notifications.view`

**Response** 200

```json
{
  "channels": {"in_app": {"ka": "...", "en": "..."}, "email": {"ka": "...", "en": "..."}, "sms": {"ka": "...", "en": "..."}},
  "smsAvailable": true,
  "events": [{"event": "...", "ka": "...", "en": "...", "category": "...", "channels": ["{…}"]}],
  "protected": [{"event": "...", "ka": "...", "en": "..."}]
}
```

### 15.8 `GET /api/notification-template-details`

A template with placeholders and history.

- **Access:** Staff session and permission
- **Permission:** `notifications.view`
- **Query:** `event*`, `channel*`

**Response** 200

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

Updates a template.

- **Access:** Staff session and permission
- **Permission:** `notifications.templates.update`
- **Validation:** An unknown {variable} is rejected; SMS has no subject
- **Errors:** 400 `PLACEHOLDER_UNKNOWN`, 400 `PLACEHOLDER_INVALID`, 409 `TEMPLATE_CONFLICT`

**Request** (required: `event`, `channel`, `body`)

```json
{
  "event": "order.shipped", "channel": "email", "subject": "...", "subjectEn": "...", "body": "...",
  "bodyEn": "...", "isActive": true, "version": 1
}
```

**Response** 200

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

Restores the default text.

- **Access:** Staff session and permission
- **Permission:** `notifications.templates.update`
- **Confirmation:** Confirmation dialog

**Request** (required: `event`, `channel`)

```json
{"event": "order.shipped", "channel": "email", "version": 1}
```

**Response** 200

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

Preview with sample data.

- **Access:** Staff session and permission
- **Permission:** `notifications.view`

**Request** (required: `event`, `channel`, `body`)

```json
{"event": "order.shipped", "channel": "email", "subject": "...", "body": "...", "language": "en"}
```

**Response** 200

```json
{"subject": "...", "body": "...", "html": "..."}
```

### 15.12 `GET /api/notification-delivery-list`

Email and SMS delivery history.

- **Access:** Staff session and permission
- **Permission:** `notifications.history.view`
- **Query:** `search`, `status`, `channel`, `event`, `page`, `limit`, `category`

**Response** 200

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

Retries a failed delivery.

- **Access:** Staff session and permission
- **Permission:** `notifications.history.retry`
- **Path:** `id`
- **Errors:** 409 `DELIVERY_NOT_FAILED`

**Response** 200

```json
{"status": "..."}
```

## 16. Customers

### 16.1 `GET /api/customer-list`

Customers by page. Without `page` the answer is the full list in the earlier format, an array. Tag and segment need `crm.view`; order figures appear with `orders.view`.

- **Access:** Staff session and permission
- **Permission:** `customers.view`
- **Query:** `page`, `limit`, `search`, `status`, `from`, `to`, `tag`, `segment`, `sort`

**Response** 200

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

Customer CSV.

- **Access:** Staff session and permission
- **Permission:** `customers.export`
- **Rate limit:** 20 requests in 5 minutes
- **Query:** `search`, `status`, `from`, `to`
- **Errors:** 404 `EXPORT_EMPTY`

**Response** 200: `text/csv`

### 16.3 `GET /api/customer-details/:id`

A customer with orders.

- **Access:** Staff session and permission
- **Permission:** `customers.details.view`
- **Path:** `id`

**Response** 200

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

Activates or blocks an account.

- **Access:** Staff session and permission
- **Permission:** any of `customers.activate`, `customers.deactivate`
- **Confirmation:** Dialog when deactivating
- **Path:** `id`

**Request** (required: `isActive`)

```json
{"isActive": false}
```

**Response** 200

```json
{"_id": "64f0c1a2b3d4e5f601234567", "isActive": true}
```

## 17. Staff, roles and audit

### 17.1 `GET /api/admin-user-list`

Staff list.

- **Access:** Staff session and permission
- **Permission:** `staff.view`

**Response** 200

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

A staff member with sessions.

- **Access:** Staff session and permission
- **Permission:** `staff.details.view`
- **Path:** `id`

**Response** 200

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

Creates an account with a temporary password.

- **Access:** Staff session and permission
- **Permission:** `staff.create`, `staff.role.assign`
- **Confirmation:** Password when the assigned role is sensitive
- **Rate limit:** 60 requests in 15 minutes
- **Errors:** 400 `ROLE_INVALID`, 409 `ROLE_INACTIVE`

**Request** (required: `firstName`, `email`, `password`, `roleId`)

```json
{
  "firstName": "Example", "lastName": "Staff", "email": "staff@example.com",
  "password": "<temporary password>", "roleId": "64f0c1a2b3d4e5f601234567", "isActive": true,
  "stepUp": {"password": "<staff password>"}
}
```

**Response** 201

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

Name and email.

- **Access:** Staff session and permission
- **Permission:** `staff.update`
- **Confirmation:** Password when the email of a privileged account changes
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `id`
- **Errors:** 403 `STAFF_PROTECTED`

**Request**

```json
{
  "firstName": "Example", "lastName": "Staff", "email": "staff@example.com",
  "stepUp": {"password": "<staff password>"}
}
```

**Response** 200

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

Changes the role.

- **Access:** Staff session and permission
- **Permission:** `staff.role.assign`
- **Confirmation:** Password when the old or new role is sensitive, otherwise a dialog
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `id`
- **Errors:** 400 `ROLE_INVALID`, 409 `LAST_ADMIN`, 409 `OWN_ACCOUNT`, 409 `ROLE_INACTIVE`

**Request** (required: `roleId`)

```json
{"roleId": "64f0c1a2b3d4e5f601234567", "stepUp": {"password": "<staff password>"}}
```

**Response** 200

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

Activates or deactivates an account.

- **Access:** Staff session and permission
- **Permission:** any of `staff.activate`, `staff.deactivate`
- **Confirmation:** Password for a privileged account; a dialog when another account is turned off
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `id`
- **Errors:** 409 `OWN_ACCOUNT`, 409 `LAST_ADMIN`, 403 `STAFF_PROTECTED`

**Request** (required: `isActive`)

```json
{"isActive": false, "stepUp": {"password": "<staff password>"}}
```

**Response** 200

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

Issues a new temporary password.

- **Access:** Staff session and permission
- **Permission:** `staff.password.reset`
- **Confirmation:** Password
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `id`
- **Errors:** 400 `PASSWORD_INVALID`, 429 `MFA_LOCKED`, 403 `STAFF_PROTECTED`

**Request** (required: `stepUp`)

```json
{"stepUp": {"password": "<staff password>"}}
```

**Response** 200

```json
{"temporaryPassword": "..."}
```

### 17.8 `PUT /api/admin-user-password-expire/:id`

Requires a password change at next sign-in.

- **Access:** Staff session and permission
- **Permission:** `staff.password.reset`
- **Confirmation:** Confirmation dialog
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `id`
- **Errors:** 403 `STAFF_PROTECTED`

**Response** 200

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

Ends all sessions.

- **Access:** Staff session and permission
- **Permission:** `staff.sessions.revoke`
- **Confirmation:** Password for a privileged account, otherwise a dialog
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `id`
- **Errors:** 403 `STAFF_PROTECTED`

**Request**

```json
{"stepUp": {"password": "<staff password>"}}
```

**Response** 200

```json
{"revoked": 1}
```

### 17.10 `POST /api/admin-user-mfa-reset/:id`

Resets another staff member's 2FA.

- **Access:** Staff session and permission
- **Permission:** `staff.mfa.reset`
- **Confirmation:** Password and authenticator code
- **Rate limit:** 10 requests in 15 minutes
- **Path:** `id`
- **Errors:** 400 `MFA_CODE_INVALID`, 409 `OWN_ACCOUNT`, 400 `PASSWORD_INVALID`, 403 `STAFF_PROTECTED`

**Request** (required: `reason`, `password`, `code`)

```json
{"reason": "...", "password": "<password>", "code": "<6 digits>"}
```

**Response** 200

```json
{"enrollmentCode": "...", "expiresAt": "2027-01-01T10:00:00.000Z"}
```

### 17.11 `DELETE /api/admin-user-delete/:id`

Deletes an account.

- **Access:** Staff session and permission
- **Permission:** `staff.delete`
- **Confirmation:** Password for a privileged account, otherwise a dialog
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `id`
- **Errors:** 409 `LAST_ADMIN`, 400 `PASSWORD_INVALID`, 403 `STAFF_PROTECTED`

**Request**

```json
{"stepUp": {"password": "<staff password>"}}
```

**Response** 200

```json
{"message": "..."}
```

### 17.12 `GET /api/permission-list`

Permission registry.

- **Access:** Staff session and permission
- **Permission:** `roles.view`

**Response** 200

```json
{"total": 1, "modules": [{"key": "...", "ka": "...", "en": "...", "permissions": ["{…}"]}]}
```

### 17.13 `GET /api/role-list`

Roles.

- **Access:** Staff session and permission
- **Permission:** `roles.view`
- **Query:** `search`, `status`, `type`, `page`, `limit`

**Response** 200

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

A role with permissions and staff.

- **Access:** Staff session and permission
- **Permission:** `roles.view`
- **Path:** `id`

**Response** 200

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

Creates a role.

- **Access:** Staff session and permission
- **Permission:** `roles.create`
- **Confirmation:** Password when a sensitive permission is added
- **Rate limit:** 60 requests in 15 minutes
- **Errors:** 409 `ROLE_NAME_TAKEN`, 400 `ROLE_NAME_REQUIRED`, 409 `ROLE_KEY_TAKEN`, 400 `ROLE_KEY_INVALID`, 400 `ROLE_KEY_RESERVED`, 400 `PERMISSION_UNKNOWN`, 400 `PERMISSION_DEPENDENCY`, 400 `PERMISSION_NOT_DELEGABLE`, 400 `PERMISSIONS_INVALID`

**Request** (required: `name`)

```json
{
  "name": "საწყობი", "nameEn": "Warehouse", "description": "", "permissions": ["inventory.view"],
  "isActive": true, "stepUp": {"password": "<staff password>"}
}
```

**Response** 201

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

Role name, description and permissions.

- **Access:** Staff session and permission
- **Permission:** `roles.update`
- **Confirmation:** Password when a sensitive permission is added or removed
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `id`
- **Errors:** 400 `PASSWORD_INVALID`, 409 `ROLE_CONFLICT`, 400 `ROLE_VERSION_REQUIRED`, 400 `ROLE_KEY_IMMUTABLE`, 403 `ROLE_PROTECTED`

**Request** (required: `version`)

```json
{
  "version": 1, "name": "საწყობი", "nameEn": "Warehouse", "description": "",
  "permissions": ["inventory.view"], "stepUp": {"password": "<staff password>"}
}
```

**Response** 200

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

Activates or deactivates a role.

- **Access:** Staff session and permission
- **Permission:** any of `roles.activate`, `roles.deactivate`
- **Confirmation:** Activation: password for a sensitive role. Deactivation: password for a privileged role, otherwise a dialog
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `id`
- **Errors:** 403 `ROLE_PROTECTED`

**Request** (required: `isActive`)

```json
{"isActive": true, "stepUp": {"password": "<staff password>"}}
```

**Response** 200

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

Copies a role.

- **Access:** Staff session and permission
- **Permission:** `roles.create`
- **Confirmation:** Password when the role is sensitive
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `id`
- **Errors:** 409 `ROLE_NAME_TAKEN`

**Request**

```json
{"name": "საწყობი 2", "stepUp": {"password": "<staff password>"}}
```

**Response** 201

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

Deletes a role.

- **Access:** Staff session and permission
- **Permission:** `roles.delete`
- **Confirmation:** Password for a privileged role, otherwise a dialog
- **Rate limit:** 60 requests in 15 minutes
- **Path:** `id`
- **Errors:** 409 `ROLE_ASSIGNED`, 403 `ROLE_PROTECTED`

**Request**

```json
{"stepUp": {"password": "<staff password>"}}
```

**Response** 200

```json
{"message": "..."}
```

### 17.20 `GET /api/audit-list`

Audit entries.

- **Access:** Staff session and permission
- **Permission:** `audit.view`
- **Query:** `search`, `action`, `result`, `from`, `to`, `page`

**Response** 200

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

Audit CSV.

- **Access:** Staff session and permission
- **Permission:** `audit.export`
- **Rate limit:** 20 requests in 5 minutes
- **Query:** `search`, `action`, `result`, `from`, `to`

**Response** 200: `text/csv`

### 17.22 `GET /api/audit-details/:id`

One entry with old and new values.

- **Access:** Staff session and permission
- **Permission:** `audit.details.view`
- **Path:** `id`

**Response** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567",
  "staff": {"_id": "64f0c1a2b3d4e5f601234567", "email": "user@example.com"}, "staffName": "...",
  "action": "...", "target": "64f0c1a2b3d4e5f601234567", "details": "...", "ip": "...",
  "result": "...", "requestId": "...", "role": "64f0c1a2b3d4e5f601234567", "next": ["..."],
  "createdAt": "2027-01-01T10:00:00.000Z"
}
```

## 18. Customer data

### 18.1 `GET /api/review-list/:productId`

Approved reviews of a product.

- **Access:** Public; customer session optional
- **Path:** `productId`
- **Query:** `page`
- **Errors:** 403 `FEATURE_DISABLED`

**Response** 200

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

Adds or changes a review.

- **Access:** Customer session
- **Rate limit:** 20 requests in 60 minutes
- **Path:** `productId`

**Request** (required: `rating`)

```json
{"rating": 5, "text": "...", "displayName": "Nino"}
```

**Response** 201

```json
{"rating": 1, "text": "...", "status": "...", "displayName": "..."}
```

### 18.3 `GET /api/review-admin-list`

Reviews for moderation.

- **Access:** Staff session and permission
- **Permission:** `reviews.view`
- **Query:** `status`, `page`

**Response** 200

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

Approves or rejects a review.

- **Access:** Staff session and permission
- **Permission:** any of `reviews.approve`, `reviews.reject`
- **Path:** `id`

**Request** (required: `status`)

```json
{"status": "approved"}
```

**Response** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "user": "64f0c1a2b3d4e5f601234567",
  "product": "64f0c1a2b3d4e5f601234567", "__v": 1, "createdAt": "2027-01-01T10:00:00.000Z",
  "displayName": "...", "isVerifiedPurchase": true, "rating": 1, "status": "...", "text": "...",
  "updatedAt": "2027-01-01T10:00:00.000Z"
}
```

### 18.5 `DELETE /api/review-delete/:id`

Deletes a review.

- **Access:** Staff session and permission
- **Permission:** `reviews.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Response:** No success sample was recorded.

### 18.6 `GET /api/wishlist-list`

Wishlist.

- **Access:** Customer session
- **Errors:** 403 `FEATURE_DISABLED`

**Response** 200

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

Adds to the wishlist.

- **Access:** Customer session

**Request** (required: `ids`)

```json
{"ids": ["64f0c1a2b3d4e5f601234567"]}
```

**Response** 200

```json
{"ids": ["64f0c1a2b3d4e5f601234567"]}
```

### 18.8 `DELETE /api/wishlist-remove/:id`

Removes from the wishlist.

- **Access:** Customer session
- **Path:** `id`

**Response** 200

```json
{"ids": ["64f0c1a2b3d4e5f601234567"]}
```

### 18.9 `POST /api/viewed-sync`

Stores viewed products in the account.

- **Access:** Customer session

**Request** (required: `ids`)

```json
{"ids": ["64f0c1a2b3d4e5f601234567"]}
```

**Response** 200

```json
{"ids": ["64f0c1a2b3d4e5f601234567"]}
```

### 18.10 `GET /api/address-list`

Addresses.

- **Access:** Customer session

**Response** 200

```json
[{
    "label": "...", "firstName": "...", "lastName": "...", "phone": "...", "city": "...",
    "street": "...", "details": "...", "postalCode": "...", "country": "...", "region": "...",
    "locationId": "64f0c1a2b3d4e5f601234567", "building": "...", "apartment": "...", "floor": "...",
    "instructions": "...", "isDefault": true, "_id": "64f0c1a2b3d4e5f601234567"
  }]
```

### 18.11 `POST /api/address-create`

Adds an address.

- **Access:** Customer session
- **Validation:** Required fields depend on the configured locations

**Request** (required: `locationId`, `street`)

```json
{
  "label": "სახლი", "firstName": "Nino", "lastName": "Example", "phone": "+995500000000",
  "locationId": "64f0c1a2b3d4e5f601234567", "street": "1 Example St", "building": "1",
  "apartment": "2", "floor": "3", "details": "", "postalCode": "0100", "instructions": "",
  "isDefault": true
}
```

**Response** 201

```json
[{
    "label": "...", "firstName": "...", "lastName": "...", "phone": "...", "city": "...",
    "street": "...", "details": "...", "postalCode": "...", "country": "...", "region": "...",
    "locationId": "64f0c1a2b3d4e5f601234567", "building": "...", "apartment": "...", "floor": "...",
    "instructions": "...", "isDefault": true, "_id": "64f0c1a2b3d4e5f601234567"
  }]
```

### 18.12 `PUT /api/address-update/:id`

Updates an address.

- **Access:** Customer session
- **Path:** `id`

**Request**

```json
{
  "label": "სახლი", "firstName": "Nino", "lastName": "Example", "phone": "+995500000000",
  "locationId": "64f0c1a2b3d4e5f601234567", "street": "1 Example St", "building": "1",
  "apartment": "2", "floor": "3", "details": "", "postalCode": "0100", "instructions": "",
  "isDefault": true
}
```

**Response** 200

```json
[{
    "label": "...", "firstName": "...", "lastName": "...", "phone": "...", "city": "...",
    "street": "...", "details": "...", "postalCode": "...", "country": "...", "region": "...",
    "locationId": "64f0c1a2b3d4e5f601234567", "building": "...", "apartment": "...", "floor": "...",
    "instructions": "...", "isDefault": true, "_id": "64f0c1a2b3d4e5f601234567"
  }]
```

### 18.13 `DELETE /api/address-delete/:id`

Deletes an address.

- **Access:** Customer session
- **Path:** `id`

**Response** 200

```json
[{
    "label": "...", "firstName": "...", "lastName": "...", "phone": "...", "city": "...",
    "street": "...", "details": "...", "postalCode": "...", "country": "...", "region": "...",
    "locationId": "...", "building": "...", "apartment": "...", "floor": "...", "instructions": "...",
    "isDefault": true, "_id": "64f0c1a2b3d4e5f601234567"
  }]
```

## 19. Content and settings

### 19.1 `GET /api/brand-list`

Active brands.

- **Access:** Public (access code when enabled)

**Response** 200

```json
[{
    "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "logo": "...",
    "description": "...", "descriptionEn": "...", "order": 1, "isFeatured": true, "isActive": true,
    "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1,
    "productCount": 1
  }]
```

### 19.2 `GET /api/brand-details/:slug`

Brand by slug.

- **Access:** Public (access code when enabled)
- **Path:** `slug`

**Response** 200

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "name": "...", "nameEn": "...", "slug": "...", "logo": "...",
  "description": "...", "descriptionEn": "...", "order": 1, "isFeatured": true, "isActive": true,
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 19.3 `GET /api/banner-list`

Current banners.

- **Access:** Public (access code when enabled)

**Response** 200

```json
[{
    "_id": "64f0c1a2b3d4e5f601234567", "title": "...", "titleEn": "...", "subtitle": "...",
    "subtitleEn": "...", "imageDesktop": "...", "imageMobile": "...", "ctaText": "...",
    "ctaTextEn": "...", "targetUrl": "...", "order": 1, "showCountdown": true, "startsAt": null,
    "endsAt": "2027-01-01T10:00:00.000Z"
  }]
```

### 19.4 `GET /api/campaign-list`

Running campaigns.

- **Access:** Public (access code when enabled)

**Response** 200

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

Public settings.

- **Access:** Public (access code when enabled)

**Response** 200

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

A published page.

- **Access:** Public (access code when enabled)
- **Path:** `page`

**Response** 200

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

Published pages.

- **Access:** Public (access code when enabled)

**Response** 200

```json
[{
    "slug": "...", "order": 1, "inFooter": true, "inHeader": true, "checkoutAcknowledgement": true,
    "updatedAt": "2027-01-01T10:00:00.000Z", "title": "...", "titleEn": "..."
  }]
```

### 19.8 `GET /api/homepage`

Published homepage sections.

- **Access:** Public (access code when enabled)

**Response** 200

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

Products of one section.

- **Access:** Public (access code when enabled)
- **Path:** `key`

**Response** 200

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

Full settings record.

- **Access:** Staff session and permission
- **Permission:** `settings.view`

**Response** 200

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

Contact details and social networks.

- **Access:** Staff session and permission
- **Permission:** `settings.update`

**Request**

```json
{
  "contact": {
    "phone": "+995320000000", "email": "support@example.com", "address": "...", "addressEn": "...",
    "workingHours": "...", "workingHoursEn": "...", "mapUrl": ""
  },
  "social": {"facebook": "", "instagram": ""}, "topBarText": "", "topBarTextEn": "", "revision": 3
}
```

**Response** 200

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

One section: general, commerce, returns, features, maintenance, communications, crm or marketing.

- **Access:** Staff session and permission
- **Permission:** any of `settings.general.update`, `settings.commerce.update`, `settings.returns.update`, `settings.features.manage`, `settings.maintenance.manage`, `settings.communications.manage`, `settings.marketing.manage`
- **Confirmation:** Dialog for features, maintenance and marketing
- **Path:** `section`
- **Validation:** section: general, commerce, returns, features, maintenance, communications, crm, marketing. A stale revision gives 409 EDIT_CONFLICT
- **Errors:** 409 `EDIT_CONFLICT`, 400 `SETTINGS_INVALID`

**Request** (required: `values`, `revision`)

```json
{"values": {"minOrderAmount": 10}, "revision": 3}
```

**Response** 200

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

Last 50 settings changes.

- **Access:** Staff session and permission
- **Permission:** `settings.view`
- **Query:** `section`

**Response** 200

```json
[{
    "_id": "64f0c1a2b3d4e5f601234567", "staffName": "...", "target": "...",
    "previous": {"minOrderAmount": 1}, "next": {"minOrderAmount": 1},
    "createdAt": "2027-01-01T10:00:00.000Z"
  }]
```

### 19.14 `GET /api/page-admin-list`

Pages in the panel.

- **Access:** Staff session and permission
- **Permission:** `pages.view`

**Response** 200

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

Page draft and versions.

- **Access:** Staff session and permission
- **Permission:** `pages.view`
- **Path:** `id`

**Response** 200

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

Text of one version.

- **Access:** Staff session and permission
- **Permission:** `pages.view`
- **Path:** `id`
- **Query:** `version*`
- **Validation:** :id is the page id

**Response:** No success sample was recorded.

### 19.17 `POST /api/page-create`

Creates a page as a draft.

- **Access:** Staff session and permission
- **Permission:** `pages.create`
- **Errors:** 400 `SLUG_RESERVED`

**Request** (required: `slug`, `title`)

```json
{
  "slug": "size-guide", "title": "ზომები", "titleEn": "Size guide", "content": "<p>...</p>",
  "contentEn": "<p>...</p>", "metaTitle": "", "metaTitleEn": "", "metaDescription": "",
  "metaDescriptionEn": "", "order": 1, "inFooter": true, "inHeader": false,
  "checkoutAcknowledgement": false
}
```

**Response** 201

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

Updates the draft.

- **Access:** Staff session and permission
- **Permission:** `pages.update`
- **Path:** `id`
- **Validation:** Only the draft changes. updatedAt detects conflicts
- **Errors:** 409 `SLUG_LOCKED`, 409 `EDIT_CONFLICT`

**Request**

```json
{
  "slug": "size-guide", "title": "ზომები", "titleEn": "Size guide", "content": "<p>...</p>",
  "contentEn": "<p>...</p>", "metaTitle": "", "metaTitleEn": "", "metaDescription": "",
  "metaDescriptionEn": "", "order": 1, "inFooter": true, "inHeader": false,
  "checkoutAcknowledgement": false, "updatedAt": "2027-01-01T10:00:00.000Z"
}
```

**Response** 200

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

Publishes the draft as a new version.

- **Access:** Staff session and permission
- **Permission:** `pages.publish`
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Request**

```json
{"updatedAt": "2027-01-01T10:00:00.000Z"}
```

**Response** 200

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

Removes the page from the store.

- **Access:** Staff session and permission
- **Permission:** `pages.publish`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 409 `PAGE_IN_USE`

**Response** 200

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

Archives the page.

- **Access:** Staff session and permission
- **Permission:** `pages.archive`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 409 `PAGE_IN_USE`

**Response** 200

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

Restores an old version as the draft.

- **Access:** Staff session and permission
- **Permission:** `pages.update`
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Request** (required: `version`)

```json
{"version": 1}
```

**Response** 200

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

Draft, versions and section types.

- **Access:** Staff session and permission
- **Permission:** `homepage.view`

**Response** 200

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

Draft with current data.

- **Access:** Staff session and permission
- **Permission:** `homepage.view`

**Response** 200

```json
[{
    "key": "...", "type": "...", "title": "...", "titleEn": "...", "text": "...", "textEn": "...",
    "content": "...", "contentEn": "...", "image": "...", "imageMobile": "...", "imageAlt": "...",
    "imageAltEn": "...", "link": "...", "limit": 1, "campaignType": "...", "isActive": true,
    "startsAt": null, "endsAt": null, "banners": []
  }]
```

### 19.25 `PUT /api/homepage-update`

Saves the draft.

- **Access:** Staff session and permission
- **Permission:** `homepage.update`
- **Errors:** 409 `EDIT_CONFLICT`, 400 `SECTION_TYPE`, 400 `SECTION_INVALID`

**Request** (required: `sections`, `revision`)

```json
{
  "sections": [{
      "key": "featured", "type": "products", "title": "რჩეული", "titleEn": "Featured", "limit": 10,
      "isActive": true, "source": {"kind": "featured"}
    }],
  "revision": 4
}
```

**Response** 200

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

Publishes the homepage.

- **Access:** Staff session and permission
- **Permission:** `homepage.publish`
- **Confirmation:** Confirmation dialog

**Request** (required: `revision`)

```json
{"revision": 4}
```

**Response** 200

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

Restores a version or the default layout as the draft.

- **Access:** Staff session and permission
- **Permission:** `homepage.update`
- **Confirmation:** Confirmation dialog

**Request** (required: `version`, `revision`)

```json
{"version": 1, "revision": 4}
```

**Response** 200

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

## 20. Media

### 20.1 `GET /api/media-list`

Images with filters.

- **Access:** Staff session and permission
- **Permission:** `media.view`
- **Query:** `search`, `type`, `folder`, `status`, `from`, `to`, `sort`, `page`, `limit`

**Response** 200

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

An image and where it is used.

- **Access:** Staff session and permission
- **Permission:** `media.view`
- **Path:** `id`

**Response** 200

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

Uploads an image to the library.

- **Access:** Staff session and permission
- **Permission:** `media.upload`
- **Rate limit:** 120 requests in 5 minutes
- **Query:** `name`, `folder`
- **Request:** Body: image bytes (Content-Type: image/*)
- **Errors:** 400 `IMAGE_INVALID`, 400 `IMAGE_DIMENSIONS`

**Response** 200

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

Description, folder and file name.

- **Access:** Staff session and permission
- **Permission:** `media.update`
- **Path:** `id`

**Request**

```json
{"alt": "...", "altEn": "...", "folder": "catalog", "originalName": "photo.jpg"}
```

**Response** 200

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

Archives or restores.

- **Access:** Staff session and permission
- **Permission:** `media.archive`
- **Path:** `id`

**Request** (required: `archived`)

```json
{"archived": true}
```

**Response** 200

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

Deletes an unused image.

- **Access:** Staff session and permission
- **Permission:** `media.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 409 `MEDIA_IN_USE`

**Response** 200

```json
{"message": "..."}
```

### 20.7 `POST /api/image-upload`

Uploads an image from an editor.

- **Access:** Staff session and permission
- **Permission:** any of `products.images.manage`, `categories.create`, `categories.update`, `brands.create`, `brands.update`, `banners.create`, `banners.update`, `campaigns.create`, `campaigns.update`
- **Rate limit:** 120 requests in 5 minutes
- **Query:** `name`, `folder`
- **Request:** Body: image bytes (Content-Type: image/*)
- **Errors:** 400 `IMAGE_INVALID`

**Response** 201

```json
{"url": "..."}
```

### 20.8 `GET /api/image/:id`

A public image (w - width).

- **Access:** Public (images open by address)
- **Path:** `id`
- **Query:** `w`
- **Validation:** A small width returns the small size, otherwise the large one

**Response** 200: `image/webp`

## 21. Configuration records

### 21.1 `GET /api/brand-admin-list`

List of brands.

- **Access:** Staff session and permission
- **Permission:** any of `brands.view`, `products.view`
- **Query:** `search`, `page`, `limit`

**Response** 200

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

Creates a brand.

- **Access:** Staff session and permission
- **Permission:** `brands.create`

**Request** (required: `name`)

```json
{
  "name": "Example", "nameEn": "Example", "logo": "/api/image/64f0c1a2b3d4e5f601234567",
  "description": "", "descriptionEn": "", "order": 0, "isFeatured": false, "isActive": true
}
```

**Response** 201

```json
{
  "name": "...", "nameEn": "...", "slug": "...", "logo": "...", "description": "...",
  "descriptionEn": "...", "order": 1, "isFeatured": true, "isActive": true,
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.3 `PUT /api/brand-update/:id`

Updates a brand.

- **Access:** Staff session and permission
- **Permission:** any of `brands.update`, `brands.activate`, `brands.deactivate`
- **Path:** `id`
- **Validation:** Only the sent fields change

**Request**

```json
{
  "name": "Example", "nameEn": "Example", "logo": "/api/image/64f0c1a2b3d4e5f601234567",
  "description": "", "descriptionEn": "", "order": 0, "isFeatured": false, "isActive": true
}
```

**Response** 200

```json
{
  "name": "...", "nameEn": "...", "slug": "...", "logo": "...", "description": "...",
  "descriptionEn": "...", "order": 1, "isFeatured": true, "isActive": true,
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.4 `DELETE /api/brand-delete/:id`

Deletes a brand.

- **Access:** Staff session and permission
- **Permission:** `brands.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Response** 200

```json
{"message": "..."}
```

### 21.5 `GET /api/banner-admin-list`

List of banners.

- **Access:** Staff session and permission
- **Permission:** `banners.view`
- **Query:** `search`, `page`, `limit`

**Response** 200

```json
{"items": [], "total": 1, "page": 1, "pages": 1}
```

### 21.6 `POST /api/banner-create`

Creates a banner.

- **Access:** Staff session and permission
- **Permission:** `banners.create`

**Request** (required: `title`)

```json
{
  "title": "...", "titleEn": "...", "subtitle": "", "subtitleEn": "",
  "imageDesktop": "/api/image/64f0c1a2b3d4e5f601234567",
  "imageMobile": "/api/image/64f0c1a2b3d4e5f601234567", "ctaText": "", "ctaTextEn": "",
  "targetUrl": "/catalog", "order": 0, "showCountdown": false, "isActive": true,
  "startsAt": "2027-01-01T00:00:00.000Z", "endsAt": "2027-01-31T20:00:00.000Z"
}
```

**Response** 201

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

Updates a banner.

- **Access:** Staff session and permission
- **Permission:** any of `banners.update`, `banners.activate`, `banners.deactivate`
- **Path:** `id`
- **Validation:** Only the sent fields change

**Request**

```json
{
  "title": "...", "titleEn": "...", "subtitle": "", "subtitleEn": "",
  "imageDesktop": "/api/image/64f0c1a2b3d4e5f601234567",
  "imageMobile": "/api/image/64f0c1a2b3d4e5f601234567", "ctaText": "", "ctaTextEn": "",
  "targetUrl": "/catalog", "order": 0, "showCountdown": false, "isActive": true,
  "startsAt": "2027-01-01T00:00:00.000Z", "endsAt": "2027-01-31T20:00:00.000Z"
}
```

**Response** 200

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

Deletes a banner.

- **Access:** Staff session and permission
- **Permission:** `banners.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Response** 200

```json
{"message": "..."}
```

### 21.9 `GET /api/campaign-admin-list`

List of campaigns.

- **Access:** Staff session and permission
- **Permission:** `campaigns.view`
- **Query:** `search`, `page`, `limit`

**Response** 200

```json
{"items": [], "total": 1, "page": 1, "pages": 1}
```

### 21.10 `POST /api/campaign-create`

Creates a campaign.

- **Access:** Staff session and permission
- **Permission:** `campaigns.create`

**Request** (required: `title`)

```json
{
  "title": "...", "titleEn": "...", "type": "flash", "description": "", "descriptionEn": "",
  "image": "/api/image/64f0c1a2b3d4e5f601234567", "products": ["64f0c1a2b3d4e5f601234567"],
  "order": 0, "isActive": true, "startsAt": "2027-01-01T00:00:00.000Z",
  "endsAt": "2027-01-31T20:00:00.000Z"
}
```

**Response** 201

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

Updates a campaign.

- **Access:** Staff session and permission
- **Permission:** any of `campaigns.update`, `campaigns.activate`, `campaigns.deactivate`
- **Path:** `id`
- **Validation:** Only the sent fields change

**Request**

```json
{
  "title": "...", "titleEn": "...", "type": "flash", "description": "", "descriptionEn": "",
  "image": "/api/image/64f0c1a2b3d4e5f601234567", "products": ["64f0c1a2b3d4e5f601234567"],
  "order": 0, "isActive": true, "startsAt": "2027-01-01T00:00:00.000Z",
  "endsAt": "2027-01-31T20:00:00.000Z"
}
```

**Response** 200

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

Deletes a campaign.

- **Access:** Staff session and permission
- **Permission:** `campaigns.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Response** 200

```json
{"message": "..."}
```

### 21.13 `GET /api/promo-code-admin-list`

List of promo codes.

- **Access:** Staff session and permission
- **Permission:** `promo-codes.view`
- **Query:** `search`, `page`, `limit`

**Response** 200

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

Creates a promo code.

- **Access:** Staff session and permission
- **Permission:** `promo-codes.create`

**Request** (required: `code`, `type`)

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

**Response** 201

```json
{
  "code": "...", "description": "...", "type": "...", "value": 1, "minOrderTotal": 1,
  "maxDiscount": null, "usageLimit": 1, "usageLimitPerCustomer": 1, "usedCount": 1, "isActive": true,
  "startsAt": null, "endsAt": null, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.15 `PUT /api/promo-code-update/:id`

Updates a promo code.

- **Access:** Staff session and permission
- **Permission:** any of `promo-codes.update`, `promo-codes.activate`, `promo-codes.deactivate`
- **Path:** `id`
- **Validation:** Only the sent fields change

**Request**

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

**Response** 200

```json
{
  "code": "...", "description": "...", "type": "...", "value": 1, "minOrderTotal": 1,
  "maxDiscount": null, "usageLimit": null, "usageLimitPerCustomer": null, "usedCount": 1,
  "isActive": true, "startsAt": null, "endsAt": null, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.16 `DELETE /api/promo-code-delete/:id`

Deletes a promo code.

- **Access:** Staff session and permission
- **Permission:** `promo-codes.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Response** 200

```json
{"message": "..."}
```

### 21.17 `GET /api/bundle-admin-list`

List of bundles.

- **Access:** Staff session and permission
- **Permission:** `bundles.view`
- **Query:** `search`, `page`, `limit`

**Response** 200

```json
{"items": [], "total": 1, "page": 1, "pages": 1}
```

### 21.18 `POST /api/bundle-create`

Creates a bundle.

- **Access:** Staff session and permission
- **Permission:** `bundles.create`

**Request** (required: `products`, `discountPercent`)

```json
{
  "title": "...", "titleEn": "...",
  "products": ["64f0c1a2b3d4e5f601234567", "64f0c1a2b3d4e5f601234567"], "discountPercent": 10,
  "isActive": true, "startsAt": "2027-01-01T00:00:00.000Z", "endsAt": "2027-01-31T20:00:00.000Z"
}
```

**Response** 201

```json
{
  "title": "...", "titleEn": "...", "products": ["64f0c1a2b3d4e5f601234567"], "discountPercent": 1,
  "isActive": true, "startsAt": null, "endsAt": null, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.19 `PUT /api/bundle-update/:id`

Updates a bundle.

- **Access:** Staff session and permission
- **Permission:** any of `bundles.update`, `bundles.activate`, `bundles.deactivate`
- **Path:** `id`
- **Validation:** Only the sent fields change

**Request**

```json
{
  "title": "...", "titleEn": "...",
  "products": ["64f0c1a2b3d4e5f601234567", "64f0c1a2b3d4e5f601234567"], "discountPercent": 10,
  "isActive": true, "startsAt": "2027-01-01T00:00:00.000Z", "endsAt": "2027-01-31T20:00:00.000Z"
}
```

**Response** 200

```json
{
  "title": "...", "titleEn": "...", "products": ["64f0c1a2b3d4e5f601234567"], "discountPercent": 1,
  "isActive": true, "startsAt": null, "endsAt": null, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.20 `DELETE /api/bundle-delete/:id`

Deletes a bundle.

- **Access:** Staff session and permission
- **Permission:** `bundles.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Response** 200

```json
{"message": "..."}
```

### 21.21 `GET /api/shipping-method-admin-list`

List of delivery methods.

- **Access:** Staff session and permission
- **Permission:** any of `shipping-methods.view`, `payment-methods.view`
- **Query:** `search`, `page`, `limit`

**Response** 200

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

Creates a delivery method.

- **Access:** Staff session and permission
- **Permission:** `shipping-methods.create`
- **Validation:** code is locked after creation (CODE_LOCKED). Creation is refused before the migration (CONFIG_NOT_MIGRATED)
- **Errors:** 409 `CONFIG_NOT_MIGRATED`

**Request** (required: `code`, `name`)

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

**Response** 201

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

Updates a delivery method.

- **Access:** Staff session and permission
- **Permission:** any of `shipping-methods.update`, `shipping-methods.activate`, `shipping-methods.deactivate`
- **Path:** `id`
- **Validation:** Only the sent fields change. code is locked after creation (CODE_LOCKED). Creation is refused before the migration (CONFIG_NOT_MIGRATED)
- **Errors:** 400 `RATE_CONFLICT`, 400 `RATE_OUTSIDE_AREA`, 400 `DELIVERY_METHOD_INVALID`, 400 `CODE_LOCKED`, 409 `LAST_ACTIVE_METHOD`

**Request**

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

**Response** 200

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

Deletes a delivery method.

- **Access:** Staff session and permission
- **Permission:** `shipping-methods.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 409 `METHOD_ACTIVE`

**Response** 200

```json
{"message": "..."}
```

### 21.25 `GET /api/shipping-location-admin-list`

List of delivery locations.

- **Access:** Staff session and permission
- **Permission:** any of `shipping-locations.view`, `shipping-methods.view`, `pickup-locations.view`

**Response** 200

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

Creates a delivery location.

- **Access:** Staff session and permission
- **Permission:** `shipping-locations.create`
- **Validation:** type: country, region, city or area
- **Errors:** 400 `LOCATION_PARENT_INVALID`

**Request** (required: `type`, `name`)

```json
{
  "code": "tbilisi", "type": "city", "name": "თბილისი", "nameEn": "Tbilisi",
  "parent": "64f0c1a2b3d4e5f601234567", "order": 0, "isActive": true, "deliveryAvailable": true
}
```

**Response** 201

```json
{
  "code": "...", "type": "...", "name": "...", "nameEn": "...", "parent": "64f0c1a2b3d4e5f601234567",
  "order": 1, "isActive": true, "deliveryAvailable": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.27 `PUT /api/shipping-location-update/:id`

Updates a delivery location.

- **Access:** Staff session and permission
- **Permission:** any of `shipping-locations.update`, `shipping-locations.activate`, `shipping-locations.deactivate`
- **Path:** `id`
- **Validation:** Only the sent fields change. type: country, region, city or area
- **Errors:** 409 `LOCATION_HAS_CHILDREN`

**Request**

```json
{
  "code": "tbilisi", "type": "city", "name": "თბილისი", "nameEn": "Tbilisi",
  "parent": "64f0c1a2b3d4e5f601234567", "order": 0, "isActive": true, "deliveryAvailable": true
}
```

**Response** 200

```json
{
  "code": "...", "type": "...", "name": "...", "nameEn": "...", "parent": "64f0c1a2b3d4e5f601234567",
  "order": 1, "isActive": true, "deliveryAvailable": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.28 `DELETE /api/shipping-location-delete/:id`

Deletes a delivery location.

- **Access:** Staff session and permission
- **Permission:** `shipping-locations.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 409 `LOCATION_IN_USE`

**Response** 200

```json
{"message": "..."}
```

### 21.29 `GET /api/pickup-location-admin-list`

List of pickup locations.

- **Access:** Staff session and permission
- **Permission:** `pickup-locations.view`
- **Query:** `search`, `page`, `limit`

**Response** 200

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

Creates a pickup location.

- **Access:** Staff session and permission
- **Permission:** `pickup-locations.create`

**Request** (required: `name`, `address`)

```json
{
  "name": "ფილიალი", "nameEn": "Branch", "address": "...", "addressEn": "...",
  "city": "64f0c1a2b3d4e5f601234567", "phone": "+995320000000", "email": "",
  "workingHours": "10:00-19:00", "workingHoursEn": "10:00-19:00", "instructions": "",
  "instructionsEn": "", "order": 0, "isActive": true
}
```

**Response** 201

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

Updates a pickup location.

- **Access:** Staff session and permission
- **Permission:** any of `pickup-locations.update`, `pickup-locations.activate`, `pickup-locations.deactivate`
- **Path:** `id`
- **Validation:** Only the sent fields change

**Request**

```json
{
  "name": "ფილიალი", "nameEn": "Branch", "address": "...", "addressEn": "...",
  "city": "64f0c1a2b3d4e5f601234567", "phone": "+995320000000", "email": "",
  "workingHours": "10:00-19:00", "workingHoursEn": "10:00-19:00", "instructions": "",
  "instructionsEn": "", "order": 0, "isActive": true
}
```

**Response** 200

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

Deletes a pickup location.

- **Access:** Staff session and permission
- **Permission:** `pickup-locations.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Response** 200

```json
{"message": "..."}
```

### 21.33 `GET /api/return-reason-admin-list`

List of return reasons.

- **Access:** Staff session and permission
- **Permission:** `return-reasons.view`
- **Query:** `search`, `page`, `limit`

**Response** 200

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

Creates a return reason.

- **Access:** Staff session and permission
- **Permission:** `return-reasons.create`

**Request** (required: `name`)

```json
{"name": "დეფექტი", "nameEn": "Defect", "requiresComment": true, "order": 0, "isActive": true}
```

**Response** 201

```json
{
  "name": "...", "nameEn": "...", "requiresComment": true, "order": 1, "isActive": true,
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.35 `PUT /api/return-reason-update/:id`

Updates a return reason.

- **Access:** Staff session and permission
- **Permission:** any of `return-reasons.update`, `return-reasons.activate`, `return-reasons.deactivate`
- **Path:** `id`
- **Validation:** Only the sent fields change

**Request**

```json
{"name": "დეფექტი", "nameEn": "Defect", "requiresComment": true, "order": 0, "isActive": true}
```

**Response** 200

```json
{
  "name": "...", "nameEn": "...", "requiresComment": true, "order": 1, "isActive": true,
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.36 `DELETE /api/return-reason-delete/:id`

Deletes a return reason.

- **Access:** Staff session and permission
- **Permission:** `return-reasons.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Response** 200

```json
{"message": "..."}
```

### 21.37 `GET /api/faq-admin-list`

List of FAQ entries.

- **Access:** Staff session and permission
- **Permission:** `faq.view`
- **Query:** `search`, `page`, `limit`

**Response** 200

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

Creates an FAQ entry.

- **Access:** Staff session and permission
- **Permission:** `faq.create`

**Request** (required: `question`, `answer`)

```json
{
  "question": "...", "questionEn": "...", "answer": "...", "answerEn": "...", "category": "მიწოდება",
  "categoryEn": "Delivery", "order": 0, "isActive": true
}
```

**Response** 201

```json
{
  "question": "...", "questionEn": "...", "answer": "...", "answerEn": "...", "category": "...",
  "categoryEn": "...", "order": 1, "isActive": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.39 `PUT /api/faq-update/:id`

Updates an FAQ entry.

- **Access:** Staff session and permission
- **Permission:** any of `faq.update`, `faq.activate`, `faq.deactivate`
- **Path:** `id`
- **Validation:** Only the sent fields change

**Request**

```json
{
  "question": "...", "questionEn": "...", "answer": "...", "answerEn": "...", "category": "მიწოდება",
  "categoryEn": "Delivery", "order": 0, "isActive": true
}
```

**Response** 200

```json
{
  "question": "...", "questionEn": "...", "answer": "...", "answerEn": "...", "category": "...",
  "categoryEn": "...", "order": 1, "isActive": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 1
}
```

### 21.40 `DELETE /api/faq-delete/:id`

Deletes an FAQ entry.

- **Access:** Staff session and permission
- **Permission:** `faq.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Response** 200

```json
{"message": "..."}
```

## 22. Analytics

### 22.1 `GET /api/analytics-overview`

Main figures of the period with a comparison.

- **Access:** Staff session and permission
- **Permission:** `analytics.view`
- **Query:** `range`, `from`, `to`, `unit`

**Response** 200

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

Sales, discounts, refunds, delivery income and average order.

- **Access:** Staff session and permission
- **Permission:** `analytics.sales.view`
- **Query:** `range`, `from`, `to`, `unit`

**Response** 200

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

Orders by time, hour, status and reason of cancellation.

- **Access:** Staff session and permission
- **Permission:** `analytics.sales.view`
- **Query:** `range`, `from`, `to`, `unit`

**Response** 200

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

Sales of products, variants, categories or brands; view=unsold lists products without sales.

- **Access:** Staff session and permission
- **Permission:** `analytics.products.view`
- **Query:** `range`, `from`, `to`, `unit`, `dimension`, `view`, `category`, `brand`, `search`, `sort`, `page`, `limit`

**Response** 200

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

Buyers of the period. Names and emails only with customers.view.

- **Access:** Staff session and permission
- **Permission:** `analytics.customers.view`
- **Query:** `range`, `from`, `to`, `unit`, `sort`, `page`, `limit`

**Response** 200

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

Payment attempts, success rate, methods and refunds.

- **Access:** Staff session and permission
- **Permission:** `analytics.payments.view`
- **Query:** `range`, `from`, `to`, `unit`

**Response** 200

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

Delivery methods, locations and times.

- **Access:** Staff session and permission
- **Permission:** `analytics.delivery.view`
- **Query:** `range`, `from`, `to`, `unit`

**Response** 200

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

Return requests, reasons and products.

- **Access:** Staff session and permission
- **Permission:** `analytics.returns.view`
- **Query:** `range`, `from`, `to`, `unit`

**Response** 200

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

Report file, CSV or XLSX, at most 20,000 rows. The permission of the report section is also required.

- **Access:** Staff session and permission
- **Permission:** `analytics.export`
- **Query:** `report*`, `format`, `lang`, `range`, `from`, `to`, `unit`, `dimension`, `category`, `brand`, `search`, `sort`
- **Rate limit:** 20 requests in 5 minutes
- **Errors:** 400 `RANGE_INVALID`

**Response** 200: `text/csv`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`

## 23. CRM

### 23.1 `GET /api/crm-customer-details/:id`

Customer card: purchases, tags, segments, consent, returns, messages. Parts appear by permission.

- **Access:** Staff session and permission
- **Permission:** `crm.customers.details.view`
- **Path:** `id`

**Response** 200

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

Finds customers for a picker, at most 10.

- **Access:** Staff session and permission
- **Permission:** `customers.view`
- **Query:** `search`, `ids`

**Response** 200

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

Tags with the number of customers.

- **Access:** Staff session and permission
- **Permission:** `crm.view`

**Response** 200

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

Creates a tag.

- **Access:** Staff session and permission
- **Permission:** `crm.tags.manage`

**Request** (required: `name`)

```json
{"name": "VIP", "nameEn": "VIP", "description": "", "color": "orange", "isActive": true}
```

**Response** 201

```json
{
  "name": "...", "nameEn": "...", "description": "", "color": "gray", "isActive": true,
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 23.5 `PUT /api/crm-tag-update/:id`

Changes a tag.

- **Access:** Staff session and permission
- **Permission:** `crm.tags.manage`
- **Path:** `id`

**Request**

```json
{"name": "VIP", "nameEn": "VIP", "color": "orange", "isActive": true}
```

**Response** 200

```json
{
  "name": "...", "nameEn": "...", "description": "", "color": "orange", "isActive": false,
  "_id": "64f0c1a2b3d4e5f601234567", "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 23.6 `DELETE /api/crm-tag-delete/:id`

Deletes an unused tag.

- **Access:** Staff session and permission
- **Permission:** `crm.tags.manage`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 409 `TAG_IN_USE`

**Response** 200

```json
{"message": "..."}
```

### 23.7 `PUT /api/crm-tag-assign/:id`

Adds and removes tags of one customer (:id is the customer).

- **Access:** Staff session and permission
- **Permission:** `crm.tags.assign`
- **Path:** `id`

**Request**

```json
{"add": ["64f0c1a2b3d4e5f601234567"], "remove": []}
```

**Response** 200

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

Adds or removes a tag for several customers. First with preview, then with the expected number.

- **Access:** Staff session and permission
- **Permission:** `crm.tags.assign`
- **Confirmation:** Confirmation dialog
- **Errors:** 409 `PREVIEW_CHANGED`

**Request** (required: `tag`, `customers`)

```json
{
  "tag": "64f0c1a2b3d4e5f601234567", "customers": ["64f0c1a2b3d4e5f601234567"], "remove": false,
  "expected": 1
}
```

**Response** 200

```json
{"selected": 1, "affected": 1}
```

### 23.9 `GET /api/crm-segment-list`

Segments; options=true adds the available rules.

- **Access:** Staff session and permission
- **Permission:** `crm.view`
- **Query:** `options`

**Response** 200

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

One segment with its members.

- **Access:** Staff session and permission
- **Permission:** `crm.segments.manage`
- **Path:** `id`

**Response** 200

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

Counts matching customers without saving.

- **Access:** Staff session and permission
- **Permission:** `crm.segments.manage`
- **Errors:** 400 `SEGMENT_INVALID`

**Request** (required: `rules`)

```json
{"match": "all", "rules": [{"field": "orderCount", "op": "gte", "value": 5}]}
```

**Response** 200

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

Creates a dynamic or manual segment.

- **Access:** Staff session and permission
- **Permission:** `crm.segments.manage`
- **Errors:** 400 `SEGMENT_INVALID`

**Request** (required: `name`)

```json
{
  "name": "...", "nameEn": "...", "kind": "dynamic", "match": "all",
  "rules": [{"field": "totalValue", "op": "gte", "value": 1000}], "members": [], "isActive": true
}
```

**Response** 201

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

Changes a segment. revision protects from parallel editing.

- **Access:** Staff session and permission
- **Permission:** `crm.segments.manage`
- **Path:** `id`
- **Errors:** 400 `SEGMENT_INVALID`, 409 `EDIT_CONFLICT`

**Request**

```json
{"name": "...", "rules": [{"field": "totalValue", "op": "gte", "value": 1000}], "revision": 0}
```

**Response** 200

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

Deletes a segment that no offer or active campaign uses.

- **Access:** Staff session and permission
- **Permission:** `crm.segments.manage`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 409 `SEGMENT_IN_USE`

**Response** 200

```json
{"message": "..."}
```

### 23.15 `POST /api/crm-segment-recalculate/:id`

Counts the segment again.

- **Access:** Staff session and permission
- **Permission:** `crm.view`
- **Path:** `id`

**Response** 200

```json
{"count": 1, "countedAt": "2027-01-01T10:00:00.000Z"}
```

### 23.16 `GET /api/crm-segment-customer-list/:id`

Customers of a segment.

- **Access:** Staff session and permission
- **Permission:** `crm.view`, `customers.view`
- **Path:** `id`
- **Query:** `page`, `limit`

**Response** 200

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

Internal notes of a customer (:id is the customer).

- **Access:** Staff session and permission
- **Permission:** `crm.notes.view`
- **Path:** `id`
- **Query:** `archived`

**Response** 200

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

Adds an internal note (:id is the customer).

- **Access:** Staff session and permission
- **Permission:** `crm.notes.create`
- **Path:** `id`

**Request** (required: `text`)

```json
{"text": "..."}
```

**Response** 201

```json
{
  "user": "64f0c1a2b3d4e5f601234567", "text": "...",
  "author": {"staff": "64f0c1a2b3d4e5f601234567", "name": "..."}, "archivedAt": null,
  "_id": "64f0c1a2b3d4e5f601234567", "history": [], "createdAt": "2027-01-01T10:00:00.000Z",
  "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 23.19 `PUT /api/crm-note-update/:id`

Changes an own note; the previous text stays in its history.

- **Access:** Staff session and permission
- **Permission:** `crm.notes.update`
- **Path:** `id`
- **Errors:** 403 `NOT_AUTHOR`

**Request** (required: `text`)

```json
{"text": "..."}
```

**Response** 200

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

Moves a note to the archive.

- **Access:** Staff session and permission
- **Permission:** `crm.notes.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Response** 200

```json
{"message": "..."}
```

## 24. Marketing

### 24.1 `GET /api/marketing-consent-details`

Marketing consent of the signed-in customer.

- **Access:** Customer session

**Response** 200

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

Changes consent. Keys: inApp, email, sms, promotional, availability, priceDrop.

- **Access:** Customer session
- **Errors:** 400 `CONSENT_INVALID`

**Request** (required: `changes`)

```json
{"changes": {"email": true, "promotional": true}, "language": "ka"}
```

**Response** 200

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

Turns one channel off by the signed link of a message, without signing in.

- **Access:** Public
- **Errors:** 400 `UNSUBSCRIBE_INVALID`

**Request** (required: `token`)

```json
{"token": "..."}
```

**Response** 200

```json
{"channel": "email"}
```

### 24.4 `GET /api/offer-list`

Personal offers of the signed-in customer.

- **Access:** Customer session

**Response** 200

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

Active product alerts of the customer.

- **Access:** Customer session

**Response** 200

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

Asks for a back-in-stock or price-drop alert. consent holds the channels the customer has just ticked.

- **Access:** Customer session
- **Errors:** 409 `CONSENT_REQUIRED`, 409 `ALREADY_AVAILABLE`, 409 `ALERT_LIMIT`

**Request** (required: `productId`, `kind`)

```json
{
  "productId": "64f0c1a2b3d4e5f601234567", "variantId": null, "kind": "back_in_stock",
  "consent": {"inApp": true}, "language": "ka"
}
```

**Response** 201

```json
{
  "_id": "64f0c1a2b3d4e5f601234567", "kind": "back_in_stock", "variantId": null,
  "product": "64f0c1a2b3d4e5f601234567"
}
```

### 24.7 `DELETE /api/product-alert-delete/:id`

Cancels an own alert.

- **Access:** Customer session
- **Path:** `id`

**Response** 200

```json
{"items": []}
```

### 24.8 `GET /api/marketing-overview`

Consent numbers, active campaigns, carts, alerts and channel states.

- **Access:** Staff session and permission
- **Permission:** `marketing.view`

**Response** 200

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

Personal offers with their use.

- **Access:** Staff session and permission
- **Permission:** `marketing.view`
- **Query:** `customer`, `page`, `limit`

**Response** 200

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

Creates a personal offer for customers or segments.

- **Access:** Staff session and permission
- **Permission:** `marketing.offers.manage`

**Request** (required: `title`, `type`)

```json
{
  "title": "...", "titleEn": "...", "type": "percent", "value": 15, "minOrderTotal": 0,
  "maxDiscount": null, "usageLimitPerCustomer": 1, "customers": ["64f0c1a2b3d4e5f601234567"],
  "segments": [], "startsAt": null, "endsAt": "2027-01-31T20:00:00.000Z", "isActive": true
}
```

**Response** 201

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

Changes an offer.

- **Access:** Staff session and permission
- **Permission:** `marketing.offers.manage`
- **Path:** `id`

**Request**

```json
{"value": 10, "isActive": true}
```

**Response** 200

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

Deletes an offer that was never used.

- **Access:** Staff session and permission
- **Permission:** `marketing.offers.manage`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 409 `OFFER_USED`

**Response** 200

```json
{"message": "..."}
```

### 24.13 `GET /api/marketing-template-list`

Message templates.

- **Access:** Staff session and permission
- **Permission:** `marketing.view`

**Response** 200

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

Creates a template.

- **Access:** Staff session and permission
- **Permission:** `marketing.templates.manage`

**Request** (required: `name`)

```json
{
  "name": "...", "channel": "email", "subject": "...", "subjectEn": "...", "body": "<p>...</p>",
  "bodyEn": "<p>...</p>", "isActive": true
}
```

**Response** 201

```json
{
  "name": "...", "channel": "email", "subject": "...", "subjectEn": "...", "body": "...",
  "bodyEn": "...", "isActive": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 24.15 `PUT /api/marketing-template-update/:id`

Changes a template; existing campaigns keep their own text.

- **Access:** Staff session and permission
- **Permission:** `marketing.templates.manage`
- **Path:** `id`

**Request** (required: `name`)

```json
{"name": "...", "channel": "email", "subject": "...", "body": "<p>...</p>"}
```

**Response** 200

```json
{
  "name": "...", "channel": "email", "subject": "...", "subjectEn": "...", "body": "...",
  "bodyEn": "...", "isActive": true, "_id": "64f0c1a2b3d4e5f601234567",
  "createdAt": "2027-01-01T10:00:00.000Z", "updatedAt": "2027-01-01T10:00:00.000Z", "__v": 0
}
```

### 24.16 `DELETE /api/marketing-template-delete/:id`

Deletes a template.

- **Access:** Staff session and permission
- **Permission:** `marketing.templates.manage`
- **Confirmation:** Confirmation dialog
- **Path:** `id`

**Response** 200

```json
{"message": "..."}
```

### 24.17 `GET /api/marketing-campaign-list`

Campaigns.

- **Access:** Staff session and permission
- **Permission:** `marketing.view`
- **Query:** `status`, `archived`, `page`, `limit`

**Response** 200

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

One campaign with its results.

- **Access:** Staff session and permission
- **Permission:** `marketing.view`
- **Path:** `id`

**Response** 200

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

Recipients and delivery states of a campaign.

- **Access:** Staff session and permission
- **Permission:** `customers.view`, `marketing.view`
- **Path:** `id`
- **Query:** `page`, `limit`

**Response** 200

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

Creates a draft.

- **Access:** Staff session and permission
- **Permission:** `marketing.campaigns.create`

**Request** (required: `name`)

```json
{
  "name": "...", "channel": "in_app", "audience": "segment", "segment": "64f0c1a2b3d4e5f601234567",
  "subject": "...", "subjectEn": "...", "body": "...", "bodyEn": "...", "link": "/shop",
  "promoCode": ""
}
```

**Response** 201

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

Changes a draft.

- **Access:** Staff session and permission
- **Permission:** `marketing.campaigns.update`
- **Path:** `id`
- **Errors:** 409 `CAMPAIGN_CONFLICT`

**Request**

```json
{"name": "...", "subject": "...", "body": "...", "revision": 0}
```

**Response** 200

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

Counts recipients who agreed and says why a channel is closed.

- **Access:** Staff session and permission
- **Permission:** `marketing.view`
- **Path:** `id`

**Response** 200

```json
{"total": 1, "eligible": 1, "withoutConsent": 1, "issue": null}
```

### 24.23 `POST /api/marketing-campaign-send/:id`

Starts sending. expected must equal the previewed number.

- **Access:** Staff session and permission
- **Permission:** `marketing.campaigns.send`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 409 `PREVIEW_CHANGED`, 409 `CAMPAIGN_CONFLICT`, 409 `AUDIENCE_EMPTY`, 409 `SEGMENT_UNAVAILABLE`, 409 `CHANNEL_DISABLED`, 409 `MARKETING_DELIVERY_DISABLED`, 409 `SMS_NOT_CONFIGURED`

**Request** (required: `expected`)

```json
{"expected": 120}
```

**Response** 200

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

Schedules sending.

- **Access:** Staff session and permission
- **Permission:** `marketing.campaigns.schedule`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 409 `PREVIEW_CHANGED`, 409 `CAMPAIGN_CONFLICT`, 409 `AUDIENCE_EMPTY`, 409 `CHANNEL_DISABLED`, 409 `MARKETING_DELIVERY_DISABLED`

**Request** (required: `expected`, `scheduledAt`)

```json
{"expected": 120, "scheduledAt": "2027-01-10T08:00:00.000Z"}
```

**Response** 200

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

Pauses a scheduled or running campaign.

- **Access:** Staff session and permission
- **Permission:** `marketing.campaigns.cancel`
- **Path:** `id`
- **Errors:** 409 `CAMPAIGN_CONFLICT`

**Response** 200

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

Continues a paused campaign.

- **Access:** Staff session and permission
- **Permission:** `marketing.campaigns.cancel`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 409 `CAMPAIGN_CONFLICT`

**Response** 200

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

Cancels a campaign; queued messages are not sent.

- **Access:** Staff session and permission
- **Permission:** `marketing.campaigns.cancel`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 409 `CAMPAIGN_CONFLICT`

**Response** 200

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

Moves a finished campaign to the archive.

- **Access:** Staff session and permission
- **Permission:** `marketing.campaigns.update`
- **Path:** `id`
- **Errors:** 409 `CAMPAIGN_CONFLICT`

**Response** 200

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

Deletes a draft.

- **Access:** Staff session and permission
- **Permission:** `marketing.campaigns.delete`
- **Confirmation:** Confirmation dialog
- **Path:** `id`
- **Errors:** 409 `CAMPAIGN_CONFLICT`

**Response** 200

```json
{"message": "..."}
```

### 24.30 `GET /api/marketing-cart-list`

Abandoned carts and a summary.

- **Access:** Staff session and permission
- **Permission:** `marketing.view`
- **Query:** `status`, `page`, `limit`

**Response** 200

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

Product alerts, grouped by product.

- **Access:** Staff session and permission
- **Permission:** `marketing.view`
- **Query:** `page`, `limit`

**Response** 200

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

Results of the campaigns started in the period.

- **Access:** Staff session and permission
- **Permission:** `marketing.reports.view`
- **Query:** `range`, `from`, `to`, `unit`

**Response** 200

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

The same results as a file.

- **Access:** Staff session and permission
- **Permission:** `marketing.reports.export`
- **Query:** `range`, `from`, `to`, `unit`, `format`, `lang`
- **Rate limit:** 20 requests in 5 minutes

**Response** 200: `text/csv`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`

## 25. System health

### 25.1 `GET /api/system-health`

Database, background jobs, messages, payments, proxy and version. Never returns secret values.

- **Access:** Staff session and permission
- **Permission:** `system.view`

**Response** 200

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

## 26. Addresses outside the list

| Address | Purpose |
|---|---|
| `GET /api/health` | The server is running: `{ "status": "ok" }` |
| `POST /api/payments/callback/:bank` | Bank notification (`bog`, `tbc`). The content is only a hint: the status is checked through the bank API |
| `GET, POST /api/payments/sandbox/:sessionId` | Sandbox payment page. Only when the bank is not configured and the environment is not production |
| `GET /robots.txt, GET /sitemap.xml` | For search engines |
| `/api/auth, /api/categories, /api/products, /api/orders` | Older addresses. They work and return the header `Deprecation: true`; do not use them in new code |

## 27. Error codes

| Code | Meaning |
|---|---|
| `ACCESS_CODE_INVALID` | The access code is wrong |
| `ACCESS_GATE_REQUIRED` | The access code is needed first |
| `ACCESS_GATE_UNAVAILABLE` | The access gate is on but its hash is not configured |
| `ALERT_LIMIT` | The customer has too many active alerts |
| `ALREADY_AVAILABLE` | The product is already in stock |
| `ALREADY_ROLLED_BACK` | The import was already rolled back |
| `AMOUNT_INVALID` | The amount is not valid |
| `AMOUNT_REQUIRED` | No refund amount was given |
| `ASSIGNEE_INVALID` | This employee cannot be assigned |
| `ATTRIBUTE_CONFLICT` | The attribute conflicts with a parent or child category |
| `ATTRIBUTE_DUPLICATE` | The attribute key is duplicated |
| `ATTRIBUTE_IMPACT` | The change affects product values and needs confirmation |
| `ATTRIBUTE_INVALID` | The attribute definition is not valid |
| `ATTRIBUTES_INVALID` | The product attributes do not match the category rules |
| `AUDIENCE_EMPTY` | Nobody in the audience can receive the campaign |
| `BULK_EMPTY` | No orders were selected |
| `BULK_LIMIT` | Too many orders in one request |
| `BULK_STATUS_INVALID` | This status cannot be set in bulk |
| `CAMPAIGN_CONFLICT` | The campaign state or text changed meanwhile |
| `CANCELLATION_NOT_ALLOWED` | The customer can no longer cancel this order |
| `CARD_DISABLED_BY_SERVER` | Card payment is turned off on the server |
| `CART_CHANGED` | The cart changed; the answer carries a new quote |
| `CATEGORY_ORDER_CHANGED` | Someone else changed the order meanwhile |
| `CHANNEL_DISABLED` | The marketing channel is turned off in the settings |
| `CODE_EXPIRED` | The code has expired |
| `CODE_FORMAT` | The code must have 6 digits |
| `CODE_INVALID` | The code is wrong |
| `CODE_LOCKED` | The code cannot change after creation |
| `CODE_NOT_FOUND` | No active code was found |
| `COLUMNS_MISSING` | Required columns are missing in the file |
| `COLUMNS_UNKNOWN` | The file has unknown columns |
| `CONFIG_NOT_MIGRATED` | The migration must run first (npm run migrate:commerce) |
| `CONSENT_INVALID` | The consent choice is not valid |
| `CONSENT_REQUIRED` | The customer must agree to a channel first |
| `CREDIT_EXCEEDS` | The exchange credit is more than the remaining amount |
| `DATE_INVALID` | The date is not valid |
| `DELIVERY_METHOD_INVALID` | The delivery method settings are not valid |
| `DELIVERY_NOT_FAILED` | Only a failed delivery can be retried |
| `DELIVERY_UNAVAILABLE` | Delivery is not available for this address |
| `DISPOSITION_REQUIRED` | Every item needs a condition |
| `EDIT_CONFLICT` | Someone else changed the record meanwhile |
| `EMAIL_FAILED` | The email could not be sent |
| `EMAIL_TAKEN` | The email is already used |
| `EMAIL_UNAVAILABLE` | Email is not configured |
| `EXCEPTION_CLOSED` | The exception is already closed |
| `EXCHANGE_DISABLED` | Exchanges are turned off |
| `EXCHANGE_ITEMS_REQUIRED` | No replacement product was chosen |
| `EXCHANGE_NOT_AVAILABLE` | An exchange is not possible in this state |
| `EXPORT_EMPTY` | There is nothing to export |
| `EXPORT_TOO_LARGE` | The export is over the limit |
| `FEATURE_DISABLED` | The feature is turned off in the settings |
| `FILE_EMPTY` | The file is empty |
| `FILE_INVALID` | The file cannot be read |
| `FILE_TOO_LARGE` | The file is too large |
| `FILE_TYPE` | The file type is not allowed |
| `FORBIDDEN` | A required permission is missing |
| `HOMEPAGE_EMPTY` | There is no active section |
| `IDEMPOTENCY_KEY_REQUIRED` | idempotencyKey is required |
| `IDEMPOTENCY_KEY_USED` | The key was already used for another request |
| `IMAGE_DIMENSIONS` | The image dimensions are not allowed |
| `IMAGE_FORMAT` | The image format is not allowed |
| `IMAGE_INVALID` | The file is not an image or is damaged |
| `IMPORT_RUNNING` | Another import is running |
| `INSTRUCTIONS_REQUIRED` | Transfer instructions are required |
| `INSUFFICIENT_STOCK` | There is not enough stock |
| `INVALID_FULFILLMENT_TRANSITION` | This delivery transition is not allowed |
| `INVALID_RETURN_TRANSITION` | This return transition is not allowed |
| `INVALID_STATUS_TRANSITION` | This order transition is not allowed |
| `LAST_ACTIVE_METHOD` | The last active method cannot be turned off |
| `LAST_ADMIN` | The last administrator is protected |
| `LEDGER_MISMATCH` | The transaction amount does not match the order |
| `LOCATION_HAS_CHILDREN` | The location has children |
| `LOCATION_IN_USE` | The location is used by a method or pickup point |
| `LOCATION_NOT_FOUND` | The location was not found |
| `LOCATION_PARENT_INVALID` | The parent of the location is not valid |
| `LOGIN_REQUIRED` | A customer account is required |
| `MAINTENANCE` | The store is temporarily closed |
| `MANUAL_NOT_ALLOWED` | This payment cannot be confirmed manually |
| `MARKETING_DELIVERY_DISABLED` | Marketing email and SMS are locked on this server |
| `MEDIA_IN_USE` | The image is in use; the answer lists where |
| `METHOD_ACTIVE` | The method must be turned off first |
| `MFA_CHALLENGE_EXPIRED` | The sign-in step has expired |
| `MFA_CODE_INVALID` | The authenticator code is wrong |
| `MFA_IDENTITY_REQUIRED` | The email code is needed first |
| `MFA_LOCKED` | Temporarily locked after too many attempts |
| `MFA_UNAVAILABLE` | The 2FA key is not configured |
| `MIN_ORDER_AMOUNT` | The total is under the order minimum |
| `MODE_REQUIRED` | The import mode is missing |
| `MOVED_TO_MODULE` | This field is managed in its own module |
| `NOT_AUTHOR` | Only the author can edit the note |
| `NOT_EXCHANGE` | The request is not an exchange |
| `OFFER_USED` | The offer was already used; turn it off instead |
| `ORDER_CANCELLED` | The order is cancelled |
| `ORDER_NOT_PAYABLE` | This order cannot be paid |
| `ORDER_STATUS_CONFLICT` | The order status changed meanwhile |
| `ORIGIN_FORBIDDEN` | The request comes from a forbidden origin |
| `OUT_OF_STOCK` | The product is out of stock |
| `OWN_ACCOUNT` | This action is not allowed on your own account |
| `PAGE_EMPTY` | An empty page cannot be published |
| `PAGE_IN_USE` | Shoppers accept this page at checkout |
| `PASSWORD_CHANGE_REQUIRED` | The temporary password must be changed first |
| `PASSWORD_INVALID` | The password is wrong |
| `PAYMENT_REQUIRED` | The order is not paid yet |
| `PERMISSION_DEPENDENCY` | The permission needs another permission |
| `PERMISSION_NOT_DELEGABLE` | The permission belongs to administrators only |
| `PERMISSION_UNKNOWN` | Unknown permission |
| `PERMISSIONS_INVALID` | The permission list is not valid |
| `PHONE_INVALID` | The phone number is not valid |
| `PHONE_UNCHANGED` | This number is already verified |
| `PHONE_VERIFICATION_REQUIRED` | A verified phone is required |
| `PLACEHOLDER_INVALID` | A template variable is malformed |
| `PLACEHOLDER_UNKNOWN` | The template has an unknown variable |
| `PLAN_EXPIRED` | The validated import has expired |
| `PLAN_INVALID` | The import plan is not valid |
| `PLAN_STALE` | The catalogue changed after validation |
| `PLAN_USED` | The import plan was already used |
| `PREVIEW_CHANGED` | The number of customers changed after the preview |
| `PRICE_CHANGED` | The price changed meanwhile |
| `PROMO_INVALID` | The promo code is not valid |
| `PROVIDER_UNAVAILABLE` | The bank service is not available |
| `QUANTITY_LIMIT` | The quantity is over the limit |
| `RANGE_INVALID` | The reporting period is not valid |
| `RATE_CONFLICT` | One location has two rates |
| `RATE_LIMITED` | Too many requests |
| `RATE_OUTSIDE_AREA` | The rate is outside the area of the method |
| `REASON_IN_USE` | The reason is in use; turn it off instead |
| `REASON_REQUIRED` | A reason is required |
| `REFERENCE_REQUIRED` | A bank reference is required |
| `REFUND_DELIVERY` | The delivery refund is more than was paid |
| `REFUND_EXCEEDS` | The amount is more than what can be refunded |
| `REFUND_ITEMS_INVALID` | The item list is not valid |
| `REFUND_PENDING` | There is an unfinished refund |
| `REFUND_QUANTITY` | The quantity is more than what is left |
| `REFUND_STATUS_CONFLICT` | The refund status is already different |
| `RESEND_COOLDOWN` | The code can be resent shortly |
| `RETURN_EXPIRED` | The return period has ended |
| `RETURN_ITEMS_INVALID` | The return items are not valid |
| `RETURN_NOT_INSPECTED` | The goods are not inspected yet |
| `RETURN_NOTHING_LEFT` | Nothing is left to return |
| `RETURN_QUANTITY` | The return quantity is more than what is left |
| `RETURN_STATUS` | The order cannot be returned in this state |
| `RETURN_STATUS_CONFLICT` | The request status is already different |
| `ROLE_ASSIGNED` | The role is assigned to staff |
| `ROLE_CONFLICT` | Someone else changed the role meanwhile |
| `ROLE_INACTIVE` | The role is inactive |
| `ROLE_INVALID` | The role was not found |
| `ROLE_KEY_IMMUTABLE` | The role key cannot change |
| `ROLE_KEY_INVALID` | The role key is not valid |
| `ROLE_KEY_RESERVED` | The role key is reserved |
| `ROLE_KEY_TAKEN` | The role key is taken |
| `ROLE_NAME_REQUIRED` | A role name is required |
| `ROLE_NAME_TAKEN` | The role name is taken |
| `ROLE_PROTECTED` | A protected role cannot change |
| `ROLE_UNCHANGED` | The employee already has this role |
| `ROLE_VERSION_REQUIRED` | The role version is missing |
| `ROLLBACK_CONFLICT` | Records changed after the import |
| `ROLLBACK_EXPIRED` | The rollback period has ended |
| `SECTION_DUPLICATE` | The section key is duplicated |
| `SECTION_INVALID` | The section data is not valid |
| `SECTION_REFERENCE` | A record used by the section does not exist |
| `SECTION_TYPE` | Unknown section type |
| `SEGMENT_IN_USE` | The segment is used by an offer or campaign |
| `SEGMENT_INVALID` | The segment rules are not valid |
| `SEGMENT_UNAVAILABLE` | The segment is inactive or was deleted |
| `SEND_LIMIT` | The hourly code limit was reached |
| `SETTINGS_INVALID` | The setting value is not valid |
| `SIGNATURE_INVALID` | The bank callback signature is wrong |
| `SKU_DUPLICATE` | The SKU is already used |
| `SKU_INVALID` | The SKU format is not valid |
| `SKU_REQUIRED` | SKU is required |
| `SLUG_LOCKED` | The page address can no longer change |
| `SLUG_RESERVED` | The address is reserved by the site |
| `SMS_FAILED` | The SMS could not be sent |
| `SMS_NOT_CONFIGURED` | No SMS provider is configured for marketing |
| `SMS_UNAVAILABLE` | No SMS provider is configured |
| `STAFF_PROTECTED` | The account is protected |
| `STEP_UP_REQUIRED` | A password, or a password and code, is needed (level) |
| `STOCK_CHANGED` | The stock changed meanwhile |
| `STOCK_INVALID` | The stock data is not valid |
| `STOCK_NEGATIVE` | Stock cannot be negative |
| `STOCK_NOT_TRACKED` | The quantity is not tracked |
| `STOCK_RESERVED` | Stock cannot go under the reserved quantity |
| `STOCK_TRACKED` | Tracking is already on |
| `TAG_IN_USE` | The tag is used by customers, a segment or an offer |
| `TEMPLATE_CONFLICT` | Someone else changed the template meanwhile |
| `TEMPLATE_EMPTY` | The template text is empty |
| `TEMPLATE_VERSION` | The template file has another version |
| `TOO_MANY_ATTEMPTS` | Too many attempts |
| `TRACKING_URL_INVALID` | The tracking link is not valid |
| `TRANSACTION_STATUS_CONFLICT` | The transaction status is already different |
| `UNAUTHORIZED` | The session is not active |
| `UNAVAILABLE` | The product is no longer available |
| `UNSUBSCRIBE_INVALID` | The unsubscribe link is not valid |
| `VARIANT_REQUIRED` | No variant was chosen |
| `VARIANT_UNAVAILABLE` | The variant is no longer available |
| `VERIFICATION_REQUIRED` | The email must be verified |

