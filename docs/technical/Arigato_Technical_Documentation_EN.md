# Arigato technical documentation

| Document version | Last updated | Language |
|---|---|---|
| 1.1 | 2026-12-31 | English ([ქართული](Arigato_Technical_Documentation_KA.md)) |

This document describes the whole platform: the store, the administration panel, the shared API and the database. It is for developers and system administrators. The details of every endpoint are in separate files: the [API reference](Arigato_API_Reference_EN.md) and [openapi.json](openapi.json). User guides: [documentation index](../README.md). Analytics, CRM, marketing and background jobs are described in more detail in [Business management release](Arigato_Business_Release_EN.md).

## Contents

- [1. Project overview](#1-project-overview)
- [2. System architecture](#2-system-architecture)
- [3. Technology stack](#3-technology-stack)
- [4. Repository and project structure](#4-repository-and-project-structure)
- [5. Environment configuration](#5-environment-configuration)
- [6. Authentication and security](#6-authentication-and-security)
- [7. Database architecture](#7-database-architecture)
- [8. Catalog architecture](#8-catalog-architecture)
- [9. Commerce architecture](#9-commerce-architecture)
- [10. Communication architecture](#10-communication-architecture)
- [11. Content management](#11-content-management)
- [12. API documentation](#12-api-documentation)
- [13. Business rules](#13-business-rules)
- [14. State machines](#14-state-machines)
- [15. External integrations](#15-external-integrations)
- [16. Local development setup](#16-local-development-setup)
- [17. Testing](#17-testing)
- [18. Database migrations](#18-database-migrations)
- [19. Backup and recovery](#19-backup-and-recovery)
- [20. Development deployment](#20-development-deployment)
- [21. Troubleshooting](#21-troubleshooting)
- [22. Known limitations](#22-known-limitations)
- [23. Future improvements](#23-future-improvements)
- [24. Architecture decision records](#24-architecture-decision-records)

## 1. Project overview
Arigato is an online store for electronics, accessories, clothing and other goods. The interface and the content are in Georgian and English, prices are in GEL.

| Part | For whom | What it does |
|---|---|---|
| Store (`frontend`) | Shoppers | Catalogue, search, cart, checkout, payment, account, returns |
| Panel (`admin-frontend`) | Staff | Orders, payments, catalogue, stock, content, settings, roles |
| API (`backend`) | Both applications | All rules, calculations, permissions and external services |

Main principles:

- Only the server calculates prices, stock, discounts and delivery fees.
- Order stage, payment, delivery and return are four independent states.
- An order keeps a snapshot of the moment of purchase: names, prices, address and terms. Later changes do not alter old orders.
- Permissions are checked on the server for every request; the panel only hides what is not available.

## 2. System architecture

```mermaid
flowchart LR
  C["Shopper browser"] --> F["frontend<br/>React SPA"]
  S["Staff browser"] --> A["admin-frontend<br/>React SPA"]
  F -- "HTTPS, JSON" --> B["backend<br/>Node.js, Express"]
  A -- "HTTPS, JSON" --> B
  B -- "Mongoose" --> D[("MongoDB<br/>replica set")]
  B --> E["Email: Resend / SMTP"]
  B --> P["Banks: BOG, TBC"]
  P -- "callback" --> B
  B -.-> M["SMS adapter"]
  C -. "Google" .-> G["Google Identity"]
  B --> G
```

### 2.1 Customer storefront
A React single page application. State lives in React contexts (`frontend/src/context`) and requests go through `frontend/src/api`. Without an account the cart stays in the browser; at sign-in it is merged with the account cart.

### 2.2 Administration portal
A separate React application on its own address with its own staff accounts. The menu and routes are described in one file: `admin-frontend/src/modules.jsx`.

### 2.3 Backend
An Express application in one process. Besides HTTP requests it runs periodic jobs from one place, `services/jobs.js`: expired unpaid orders, the message queue, campaigns, abandoned carts, product alerts, segment counts and retention. Their schedule, lock and last result are in the database, so a restart loses nothing and two processes do not do the same work.

### 2.4 MongoDB
A replica set is required because orders, stock, payments and returns are written in transactions. Images are stored in the database too.

### 2.5 Communication and dependencies

| Connection | Protocol | When it is unavailable |
|---|---|---|
| Application and API | HTTPS, JSON | The page shows an error and a retry button |
| API and MongoDB | MongoDB wire protocol, TLS | Requests fail |
| API and email | HTTPS (Resend) or SMTP | The message stays in the queue and is retried; orders continue |
| API and bank | HTTPS | The order stays unpaid until its deadline |

## 3. Technology stack
The versions come from the `package-lock.json` files.

| Application | Package | Version | Purpose |
| --- | --- | --- | --- |
| `backend` | `bcryptjs` | 2.4.3 | Password and access code hashes |
| `backend` | `compression` | 1.8.2 | Response compression |
| `backend` | `cookie-parser` | 1.4.7 | Gate and device cookies |
| `backend` | `cors` | 2.8.6 | Allowed origins |
| `backend` | `dejavu-fonts-ttf` | 2.37.3 | Georgian font for the PDF |
| `backend` | `dotenv` | 16.6.1 | Environment variables |
| `backend` | `express` | 4.22.3 | HTTP server |
| `backend` | `express-async-handler` | 1.2.0 | Async error handling |
| `backend` | `express-rate-limit` | 7.5.1 | Rate limits |
| `backend` | `google-auth-library` | 9.15.1 | Google sign-in |
| `backend` | `helmet` | 8.3.1 | Security headers |
| `backend` | `htmlparser2` | 12.0.0 | Reading XLSX XML |
| `backend` | `jsonwebtoken` | 9.0.3 | Customer and staff tokens |
| `backend` | `mongoose` | 9.13.6 | MongoDB models and transactions |
| `backend` | `morgan` | 1.12.1 | Request log (development) |
| `backend` | `nodemailer` | 11.4.1 | SMTP |
| `backend` | `otpauth` | 9.6.0 | TOTP codes |
| `backend` | `pdfkit` | 0.21.0 | Order PDF |
| `backend` | `qrcode-generator` | 2.0.4 | 2FA QR code |
| `backend` | `sanitize-html` | 2.19.0 | HTML cleaning |
| `backend` | `sharp` | 0.35.6 | Image processing |
| `backend` | `mongodb-memory-server` | 12.1.0 | Test database |
| `backend` | `nodemon` | 3.1.15 | Restart in development |
| `frontend` | `@react-oauth/google` | 0.12.2 | Google button |
| `frontend` | `axios` | 1.23.0 | API requests |
| `frontend` | `react` | 18.3.1 | User interface |
| `frontend` | `react-dom` | 18.3.1 | User interface |
| `frontend` | `react-router-dom` | 7.18.7 | Routing |
| `frontend` | `@vitejs/plugin-react` | 4.7.0 | React support |
| `frontend` | `vite` | 6.4.6 | Build and dev server |
| `admin-frontend` | `axios` | 1.23.0 | API requests |
| `admin-frontend` | `react` | 18.3.1 | User interface |
| `admin-frontend` | `react-dom` | 18.3.1 | User interface |
| `admin-frontend` | `react-router-dom` | 7.18.7 | Routing |
| `admin-frontend` | `@vitejs/plugin-react` | 4.7.0 | React support |
| `admin-frontend` | `vite` | 6.4.6 | Build and dev server |

| Requirement | Value |
|---|---|
| Node.js | 20.19 or newer, below 25 (`engines`) |
| MongoDB | A replica set (Atlas or local) with transaction support |
| Browser | Current Chrome, Edge, Firefox or Safari; cookie limits of the access gate are described in [access-and-mfa.md](../access-and-mfa.md) (in Georgian) |

## 4. Repository and project structure

```text
backend/
  app.js, server.js        application, start-up and periodic jobs
  routes/apiRoutes.js      every current address and its permission
  controllers/             request handling
  services/                business rules
  models/                  MongoDB schemas
  middleware/              authentication, access gate, limits, errors
  constants/               permissions, statuses, events, language fields
  utils/                   helpers and commands (npm run ...)
  test/                    automated tests
frontend/src/              store
admin-frontend/src/        panel
docs/                      documentation
testing/                   isolated test environment and browser tests
```

### 4.1 Major services

| File (`backend/services`) | Responsibility |
|---|---|
| `pricing.js` | Cart prices, bundles, promo codes, delivery, total |
| `checkout.js` | Validates an order and creates it in one transaction |
| `delivery.js` | Locations, methods, choice of the rate |
| `inventory.js`, `orderInventory.js` | Reservation, deduction, restock, history |
| `ledger.js`, `orderPayments.js`, `payments/` | Transactions, bank synchronisation, deadlines |
| `refunds.js`, `returns.js` | Refunds, return requests, exchanges |
| `orderStatus.js`, `orderDocuments.js` | Stages, delivery state, PDF |
| `notifications/` | Event queue, templates, sending |
| `attributes.js`, `categoryAttributes.js`, `categoryTree.js`, `search.js` | Attributes, inheritance, search |
| `transfer/` | Import, export, import rollback |
| `pages.js`, `homepage.js`, `storeSettings.js`, `mediaUsage.js` | Content and settings |
| `confirmation.js`, `staffMfa.js`, `trustedDevices.js`, `accessGate.js` | Confirmation, 2FA, devices, access gate |
| `analytics/` | Figures, periods, exports |
| `crm/` | Segment rules, customer card |
| `marketing/` | Consent, campaigns, carts, product alerts |
| `jobs.js` | Background jobs |

### 4.2 Controllers
A controller reads the request, calls a service and returns the answer. They are grouped by module: authentication (`auth`, `staffAuth`, `staffMfa`, `phone`, `accessGate`), catalogue (`product`, `category`, `inventory`, `productTransfer`, `review`, `storefront`), sales (`order`, `orderAdmin`, `payment`, `commerceAdmin`, `return`), content (`content`, `config`, `media`, `image`), people (`account`, `customer`, `staff`, `role`, `audit`, `notification`, `dashboard`), business (`analytics`, `crm`, `marketing`, `system`).

### 4.3 Middleware
| File | What it does |
|---|---|
| `accessGate.js` | Access code, and maintenance mode for the store |
| `auth.js` | Customer and staff sessions, permissions, audit entries |
| `security.js` | Allowed origins, rate limits, removal of `$` keys |
| `errorHandler.js` | One error format |

### 4.4 Frontend modules
- `frontend/src/pages`: store pages; `pages/account`: account tabs; `components/checkout`, `catalog`, `product`, `home`.
- `admin-frontend/src/pages`: panel pages; `components`: shared elements; `hooks/useList.js`: filtered and paged lists; `utils/i18n.js`: bilingual texts.

## 5. Environment configuration
Real values are kept only in the server environment or in a local `.env` file that is not in git. Samples: `.env.example` in all three applications.

> A `VITE_` variable is written into the browser code at build time and is visible to everyone. Never put a secret there.

### 5.1 Backend

| Variable | Required | Purpose | Example |
|---|---|---|---|
| `NODE_ENV` | yes | `development` or `production` | `production` |
| `PORT` | no | Port, 5000 by default | `5000` |
| `MONGO_URI` | yes | Database address | `<database address>` |
| `JWT_SECRET` | yes | Key of customer sessions | `<random 48 bytes>` |
| `JWT_EXPIRES_IN` | no | Customer session length | `7d` |
| `STAFF_JWT_SECRET` | recommended | Key of panel sessions; must differ from `JWT_SECRET` | `<random 48 bytes>` |
| `STAFF_JWT_EXPIRES_IN` | no | Panel session length | `12h` |
| `STAFF_MFA_ENCRYPTION_KEY` | yes | Encrypts 2FA data; without it panel sign-in is closed | `npm run mfa:key` |
| `STAFF_TRUSTED_DEVICE_TTL_DAYS` | no | Trusted device length, 1-30 | `30` |
| `STAFF_MFA_TOTP_WINDOW`, `STAFF_MFA_MAX_ATTEMPTS`, `STAFF_MFA_CHALLENGE_TTL_MINUTES` | no | Clock tolerance, attempts, step length | `1`, `5`, `5` |
| `CUSTOMER_ACCESS_GATE_ENABLED`, `ADMIN_ACCESS_GATE_ENABLED` | no | Access gate for the store and the panel | `false` |
| `APP_ACCESS_CODE_HASH` | when a gate is on | bcrypt hash of the code | `npm run access:hash` |
| `ACCESS_GATE_SESSION_TTL_HOURS` | no | How long an entered code lasts | `12` |
| `GOOGLE_CLIENT_ID` | for Google sign-in | OAuth client ID (public) | `<client id>` |
| `CLIENT_URL`, `ADMIN_URL` | yes | Store and panel addresses: CORS and links in emails | `https://store.example.com` |
| `PUBLIC_API_URL` | in production | Public API address: bank callback, images | `https://api.example.com` |
| `SERVE_FRONTEND` | no | The backend serves `frontend/dist` and SEO data | `false` |
| `TRUST_PROXY` | behind a proxy | Exact number of trusted proxies, or their addresses. `true` is refused. The right number is shown in System health | `1` |
| `MARKETING_DELIVERY` | no | `enabled` allows marketing email and SMS; the settings must allow it too | `enabled` |
| `EMAIL_PROVIDER` | no | `smtp` or `resend` | `resend` |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME` | for Resend | Key and sender | `<api key>` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | for SMTP | SMTP server | `smtp.example.com`, `587` |
| `EMAIL_REPLY_TO` | no | Reply address | `support@example.com` |
| `EMAIL_DELIVERY` | no | `log`: emails go to the console; outside production only | `log` |
| `SMS_PROVIDER` | for phone verification | Provider name; `test` works outside production only | `test` |
| `OTP_TEST_MODE` | no | Fixed test code; only in `development` and `test` | `false` |
| `SKU_PREFIX` | no | Prefix of generated codes | `ARG` |
| `RESERVATION_MINUTES` | no | Deadline of an unpaid card order when the panel has no value | `60` |
| `CARD_PAYMENTS_ENABLED` | no | Main switch of card payments | `false` |
| `BOG_CLIENT_ID`, `BOG_CLIENT_SECRET`, `TBC_CLIENT_ID`, `TBC_CLIENT_SECRET`, `TBC_API_KEY` | for a live bank | Bank credentials | `<from the bank>` |
| `BOG_CALLBACK_PUBLIC_KEY` | no | Public key for the BOG callback signature | `<PEM>` |
| `BOG_API_URL`, `BOG_AUTH_URL`, `TBC_API_URL` | no | Another bank address | `https://bank.example.com` |

### 5.2 Applications

| Application | Variable | Required | Purpose |
|---|---|---|---|
| `frontend` | `VITE_API_URL` | yes | API address with `/api` |
| `frontend` | `VITE_GOOGLE_CLIENT_ID` | for Google sign-in | The same client ID |
| `admin-frontend` | `VITE_API_URL` | yes | API address with `/api` |
| `admin-frontend` | `VITE_STORE_URL` | no | Links to the store |

For different environments:

- In development, without bank credentials, the built-in sandbox payment page is used; in production the bank is simply unavailable.
- Changing `JWT_SECRET` signs out every customer; changing `STAFF_MFA_ENCRYPTION_KEY` invalidates every authenticator.
- Two backends that share a database must use the same `STAFF_MFA_ENCRYPTION_KEY`.
- Secrets are not managed in the panel: keys exist only in the environment.

## 6. Authentication and security

```mermaid
sequenceDiagram
  participant U as Staff member
  participant A as Panel
  participant B as API
  U->>A: Email and password
  A->>B: admin-auth-login
  alt Trusted device
    B-->>A: Session
  else 2FA is on
    B-->>A: challenge (verify)
    U->>A: Authenticator code
    A->>B: admin-auth-mfa-verify
    B-->>A: Session and, if chosen, a trusted device
  else First sign-in
    B-->>A: challenge (enroll)
    A->>B: admin-auth-mfa-identity-send
    B-->>U: Code by email
    A->>B: admin-auth-mfa-setup (identityCode)
    B-->>A: QR
    A->>B: admin-auth-mfa-enable (code)
    B-->>A: Session and recovery codes
  end
```

### 6.1 Customer authentication
- Registration: a 4-digit email code (3 minutes, 5 attempts), then a name and password; or Google.
- Password: at least 8 characters with an upper case letter, a lower case letter and a digit. A bcrypt hash is stored.
- Recovery: a one-time link valid for 30 minutes. The answer does not reveal whether the account exists.
- Phone: a 6-digit SMS code (3 minutes, 5 attempts). No order is created without a verified number.
- Email change: the current password (if there is one) and a code sent to the new address (10 minutes).

### 6.2 Staff authentication
Panel sign-in needs a password and a second factor. At the first sign-in identity is confirmed with an email code or a one-time code from an administrator, then a QR code is scanned.

### 6.3 JWT and session architecture

| | Customer | Staff |
|---|---|---|
| Key | `JWT_SECRET` | `STAFF_JWT_SECRET` |
| Length | 7 days | 12 hours |
| What is checked | Signature, active account, last password change | Signature, active account and a record in `staff_sessions` |
| Revocation | Password change or account deactivation | Sign-out, ending sessions, deactivation - at once |

A token of one application gives `401` in the other.

### 6.4 MFA enrolment and recovery
- The TOTP secret is encrypted in the database (AES-256-GCM); the 10 recovery codes are stored only as hashes and are shown once.
- A used code is not accepted again. After 10 attempts the account is locked for 15 minutes.
- Lost authenticator: a recovery code; or another administrator (2FA reset); for the last administrator `npm run staff:mfa-reset` with direct database access. There is no bypass on the web.

### 6.5 Trusted devices
A staff member can have a device remembered for up to 30 days. The cookie holds a random token and the database holds its hash. It replaces only the sign-in code and is cancelled when the password, authenticator or account changes.

### 6.6 Access gates
One shared code for a whole application while the store is not public. The store and the panel are switched separately. The server has only the hash; the browser gets a signed HttpOnly cookie. If the gate is on and the hash is missing, access stays closed.

### 6.7 RBAC
The permission list is in code (`backend/constants/permissions.js`), roles are in the database. Administrator is a protected role with every permission. A new permission is never given to another role automatically. Granting a sensitive permission asks for a password.

| Module | Permission | Meaning | Level |
| --- | --- | --- | --- |
| Dashboard | `dashboard.view` | View: Order, product and review blocks appear only with the matching view permission | normal |
| Products | `products.view` | View: Product list and details, including inactive products | normal |
| Products | `products.create` | Create: New product with its initial price. The SKU is assigned automatically; stock, images, variants and publishing need their own permissions | normal |
| Products | `products.update` | Edit: Description, category, specifications, English translations and other fields, but not SKU, price, stock, images, variants or status | normal |
| Products | `products.delete` | Delete: Permanent deletion together with reviews | normal |
| Products | `products.activate` | Activate: Make visible in the store | normal |
| Products | `products.deactivate` | Deactivate: Hide from the store | normal |
| Products | `products.price.update` | Change price: Price, old price and discount, including variants | normal |
| Products | `products.stock.update` | Change stock: Quantity and availability, including variants | normal |
| Products | `products.images.manage` | Manage images: Upload, removal and the main image | normal |
| Products | `products.variants.manage` | Manage variants: Add, remove and edit variants. A new variant also needs the price permission | normal |
| Products | `products.attributes.manage` | Manage attribute values: Values of category attributes on a product, including by import | normal |
| Products | `products.sku.manage` | Manage SKU: Enter, change and generate product and variant codes | normal |
| Products | `products.import` | Import: CSV and XLSX files. Every change also needs its own permission: price, SKU, stock adjustment and so on | normal |
| Products | `products.export` | Export: Download the catalogue as CSV or XLSX | normal |
| Products | `products.import.history.view` | Import history: Imports of all employees, results and error reports | normal |
| Products | `products.import.rollback` | Roll back an import: Only when the imported records have not changed since | normal |
| Inventory | `inventory.view` | View: On-hand, reserved and available quantities | normal |
| Inventory | `inventory.adjust` | Adjust stock: Increase, decrease or set the quantity with a reason | normal |
| Inventory | `inventory.tracking.manage` | Manage tracking: Turn quantity tracking on with an opening stock, or off | normal |
| Inventory | `inventory.threshold.manage` | Manage thresholds: Store-wide threshold and overrides | normal |
| Inventory | `inventory.history.view` | View history: All stock movements | normal |
| Inventory | `inventory.export` | Export (CSV): Filtered list with quantities | normal |
| Categories | `categories.view` | View: List and details, including inactive records | normal |
| Categories | `categories.create` | Create: Without the activate permission the record is created inactive | normal |
| Categories | `categories.update` | Edit: Text, parent, icon, image and search synonyms | normal |
| Categories | `categories.delete` | Delete: Empty categories only | normal |
| Categories | `categories.activate` | Activate: Make visible in the store | normal |
| Categories | `categories.deactivate` | Deactivate: Hide from the store | normal |
| Categories | `categories.navigation.manage` | Manage navigation: Visibility and order in the catalogue menu and on the homepage | normal |
| Categories | `categories.attributes.view` | View attributes: Category attributes, filter and product card settings | normal |
| Categories | `categories.attributes.manage` | Manage attributes: Add, edit, delete and reorder | normal |
| Categories | `categories.attributes.activate` | Activate and deactivate attributes: An inactive attribute is not shown in the store; product values are kept | normal |
| Categories | `categories.filters.manage` | Manage filters: Which attributes are filters, their order and whether they are searchable | normal |
| Categories | `categories.cards.manage` | Manage product cards: Which attributes appear on product cards, their order and number | normal |
| Brands | `brands.view` | View: List and details, including inactive records | normal |
| Brands | `brands.create` | Create: Without the activate permission the record is created inactive | normal |
| Brands | `brands.update` | Edit: Every field except the status | normal |
| Brands | `brands.delete` | Delete: Only without products | normal |
| Brands | `brands.activate` | Activate: Make visible in the store | normal |
| Brands | `brands.deactivate` | Deactivate: Hide from the store | normal |
| Orders | `orders.view` | View: List, filters and revenue totals | normal |
| Orders | `orders.details.view` | View details: Customer data, address, payment and history | normal |
| Orders | `orders.status.processing` | Status: processing: Pending → processing | normal |
| Orders | `orders.status.shipped` | Status: shipped: Processing → shipped | normal |
| Orders | `orders.status.completed` | Status: completed: Shipped → completed | normal |
| Orders | `orders.status.ready` | Status: ready: Processing → ready (for handover or pickup) | normal |
| Orders | `orders.shipping.manage` | Manage shipping details: Courier, tracking number, dates and delivery state | normal |
| Orders | `orders.assign` | Assign staff: The employee responsible for an order | normal |
| Orders | `orders.notes.manage` | Add notes: Internal notes or messages visible to the customer | normal |
| Orders | `orders.bulk.update` | Bulk actions: Assign or change the status of several orders; each action also needs its own permission | normal |
| Orders | `orders.cancel` | Cancel: Irreversible; stock is released, and for shipped goods only after the return is confirmed | normal |
| Orders | `orders.export` | Export (CSV): All filtered orders with customer data | sensitive |
| Transactions | `transactions.view` | View: Payment list and details; full card data is never stored | normal |
| Transactions | `transactions.export` | Export (CSV, XLSX): All filtered transactions | sensitive |
| Transactions | `transactions.confirm` | Manual confirmation: Bank transfers only; needs a basis and a password | sensitive |
| Transactions | `transactions.sync` | Refresh bank status: Ask the bank for the current status | normal |
| Transactions | `transactions.exceptions.resolve` | Resolve exceptions: Late, duplicate or mismatched payments | normal |
| Refunds | `refunds.view` | View: Refund records | normal |
| Refunds | `refunds.create` | Create: Full or partial refund; confirmed with a password | sensitive |
| Refunds | `refunds.confirm` | Confirm completion: A manual transfer with its bank reference; confirmed with a password | sensitive |
| Refunds | `refunds.cancel` | Cancel: Cancel an unfinished refund | normal |
| Returns & exchanges | `returns.view` | View: Requests, reasons and customer photos | normal |
| Returns & exchanges | `returns.review` | Review: Take a request into review or cancel it | normal |
| Returns & exchanges | `returns.approve` | Approve: Changes neither stock nor money | normal |
| Returns & exchanges | `returns.reject` | Reject: With a reason | normal |
| Returns & exchanges | `returns.receive` | Receive and inspect: Receive the goods and assess their condition | normal |
| Returns & exchanges | `returns.restock` | Restock: Put inspected items back into sellable stock | normal |
| Returns & exchanges | `returns.complete` | Complete: Close the request | normal |
| Returns & exchanges | `returns.exchange` | Create exchange: Replacement order; confirmed with a password | normal |
| Returns & exchanges | `returns.notes.manage` | Notes: Internal or visible to the customer | normal |
| Return reasons | `return-reasons.view` | View: List and details, including inactive records | normal |
| Return reasons | `return-reasons.create` | Create: Without the activate permission the record is created inactive | normal |
| Return reasons | `return-reasons.update` | Edit: Name and comment requirement | normal |
| Return reasons | `return-reasons.delete` | Delete: Unused reasons only | normal |
| Return reasons | `return-reasons.activate` | Activate: Make visible in the store | normal |
| Return reasons | `return-reasons.deactivate` | Deactivate: Hide from the store | normal |
| Delivery methods | `shipping-methods.view` | View: List and details, including inactive records | normal |
| Delivery methods | `shipping-methods.create` | Create: Without the activate permission the record is created inactive | normal |
| Delivery methods | `shipping-methods.update` | Edit: Fee, estimate, areas and rates | normal |
| Delivery methods | `shipping-methods.delete` | Delete: Inactive methods only | normal |
| Delivery methods | `shipping-methods.activate` | Activate: Make visible in the store | normal |
| Delivery methods | `shipping-methods.deactivate` | Deactivate: Hide from the store | normal |
| Delivery locations | `shipping-locations.view` | View: List and details, including inactive records | normal |
| Delivery locations | `shipping-locations.create` | Create: Without the activate permission the record is created inactive | normal |
| Delivery locations | `shipping-locations.update` | Edit: Region, city and delivery availability | normal |
| Delivery locations | `shipping-locations.delete` | Delete: Unused locations only | normal |
| Delivery locations | `shipping-locations.activate` | Activate: Make visible in the store | normal |
| Delivery locations | `shipping-locations.deactivate` | Deactivate: Hide from the store | normal |
| Pickup locations | `pickup-locations.view` | View: List and details, including inactive records | normal |
| Pickup locations | `pickup-locations.create` | Create: Without the activate permission the record is created inactive | normal |
| Pickup locations | `pickup-locations.update` | Edit: Every field except the status | normal |
| Pickup locations | `pickup-locations.delete` | Delete: Permanent deletion | normal |
| Pickup locations | `pickup-locations.activate` | Activate: Make visible in the store | normal |
| Pickup locations | `pickup-locations.deactivate` | Deactivate: Hide from the store | normal |
| Payment methods | `payment-methods.view` | View: Methods and their technical state; keys are never shown | normal |
| Payment methods | `payment-methods.update` | Edit: Name, instructions, limits and order | normal |
| Payment methods | `payment-methods.activate` | Activate: Configured methods only | normal |
| Payment methods | `payment-methods.deactivate` | Deactivate: The method disappears from checkout | normal |
| Customers | `customers.view` | View: Customer list with contact data | normal |
| Customers | `customers.details.view` | View details: Addresses; orders only with the order view permission | normal |
| Customers | `customers.activate` | Activate: Enable the account | normal |
| Customers | `customers.deactivate` | Deactivate: The customer can no longer sign in | normal |
| Customers | `customers.export` | Export (CSV): All filtered customers | sensitive |
| Reviews | `reviews.view` | View: All reviews, including unpublished ones | normal |
| Reviews | `reviews.approve` | Approve: Publish in the store | normal |
| Reviews | `reviews.reject` | Reject: Remove from the store | normal |
| Reviews | `reviews.delete` | Delete: Permanent deletion | normal |
| Banners | `banners.view` | View: List and details, including inactive records | normal |
| Banners | `banners.create` | Create: Without the activate permission the record is created inactive | normal |
| Banners | `banners.update` | Edit: Every field except the status | normal |
| Banners | `banners.delete` | Delete: Permanent deletion | normal |
| Banners | `banners.activate` | Activate: Make visible in the store | normal |
| Banners | `banners.deactivate` | Deactivate: Hide from the store | normal |
| Campaigns | `campaigns.view` | View: List and details, including inactive records | normal |
| Campaigns | `campaigns.create` | Create: Without the activate permission the record is created inactive | normal |
| Campaigns | `campaigns.update` | Edit: Every field except the status | normal |
| Campaigns | `campaigns.delete` | Delete: Permanent deletion | normal |
| Campaigns | `campaigns.activate` | Activate: Make visible in the store | normal |
| Campaigns | `campaigns.deactivate` | Deactivate: Hide from the store | normal |
| Promo codes | `promo-codes.view` | View: List and details, including inactive records | normal |
| Promo codes | `promo-codes.create` | Create: Without the activate permission the record is created inactive | normal |
| Promo codes | `promo-codes.update` | Edit: Every field except the status | normal |
| Promo codes | `promo-codes.delete` | Delete: Permanent deletion | normal |
| Promo codes | `promo-codes.activate` | Activate: Make visible in the store | normal |
| Promo codes | `promo-codes.deactivate` | Deactivate: Hide from the store | normal |
| Bundles | `bundles.view` | View: List and details, including inactive records | normal |
| Bundles | `bundles.create` | Create: Without the activate permission the record is created inactive | normal |
| Bundles | `bundles.update` | Edit: Every field except the status | normal |
| Bundles | `bundles.delete` | Delete: Permanent deletion | normal |
| Bundles | `bundles.activate` | Activate: Make visible in the store | normal |
| Bundles | `bundles.deactivate` | Deactivate: Hide from the store | normal |
| Pages | `pages.view` | View: Pages, drafts and version history | normal |
| Pages | `pages.create` | Create: A new page as a draft | normal |
| Pages | `pages.update` | Edit: The draft and restoring an old version; the site does not change | normal |
| Pages | `pages.publish` | Publish: Publish, unpublish and the checkout acknowledgement mark | normal |
| Pages | `pages.archive` | Archive: Take off the site and keep the history | normal |
| FAQ | `faq.view` | View: List and details, including inactive records | normal |
| FAQ | `faq.create` | Create: Without the activate permission the record is created inactive | normal |
| FAQ | `faq.update` | Edit: Every field except the status | normal |
| FAQ | `faq.delete` | Delete: Permanent deletion | normal |
| FAQ | `faq.activate` | Activate: Make visible in the store | normal |
| FAQ | `faq.deactivate` | Deactivate: Hide from the store | normal |
| Homepage | `homepage.view` | View: Sections, draft and preview | normal |
| Homepage | `homepage.update` | Edit: The draft; the site does not change | normal |
| Homepage | `homepage.publish` | Publish: Make the draft live | normal |
| Media library | `media.view` | View: Public images and where they are used | normal |
| Media library | `media.upload` | Upload: JPG, PNG, WebP, GIF, AVIF | normal |
| Media library | `media.update` | Edit: Alternative text, name and folder | normal |
| Media library | `media.archive` | Archive: Hidden from the picker; existing links keep working | normal |
| Media library | `media.delete` | Delete: Unused images only, permanently | normal |
| Notifications | `notifications.view` | View templates: Texts, channels and placeholders | normal |
| Notifications | `notifications.templates.update` | Edit templates: Text and channel state; security emails are protected | normal |
| Notifications | `notifications.history.view` | Delivery history: Masked recipient, state and error | normal |
| Notifications | `notifications.history.retry` | Retry sending: Failed notifications only | normal |
| Store settings | `settings.view` | View: All store settings, read-only | normal |
| Store settings | `settings.update` | Edit: Contacts, social networks and the top bar text | normal |
| Store settings | `settings.general.update` | General settings: Name, logo, favicon, support contact and default language | normal |
| Store settings | `settings.commerce.update` | Commerce rules: Minimum order, quantity, expiry periods and cancellation | normal |
| Store settings | `settings.returns.update` | Return rules: Period, exclusions and exchanges | normal |
| Store settings | `settings.features.manage` | Manage features: Wishlist, reviews, promotions and others | normal |
| Store settings | `settings.maintenance.manage` | Maintenance mode: Close the store temporarily; the panel keeps working | normal |
| Store settings | `settings.communications.manage` | Message delivery: Retry limits, rate and retention period | normal |
| Store settings | `settings.marketing.manage` | CRM and marketing: Channels, automations, frequency and external delivery | normal |
| Staff | `staff.view` | View: Staff list, role and status | normal |
| Staff | `staff.details.view` | View details: Sessions and trusted devices; activity needs the audit permission | sensitive |
| Staff | `staff.create` | Create: A new account comes with a role, so only an Administrator can create it | administrator only |
| Staff | `staff.update` | Edit: Name and email | security |
| Staff | `staff.activate` | Activate: Enable the account | security |
| Staff | `staff.deactivate` | Deactivate: Access ends immediately | security |
| Staff | `staff.delete` | Delete: Delete the account | security |
| Staff | `staff.password.reset` | Reset password: Temporary password or a forced password change | security |
| Staff | `staff.mfa.reset` | Reset 2FA: Requires your own password and code | security |
| Staff | `staff.sessions.revoke` | End sessions: Signs the employee out everywhere | security |
| Staff | `staff.role.assign` | Assign role: Administrator only | administrator only |
| Roles & permissions | `roles.view` | View: Roles and their permissions, read-only | normal |
| Roles & permissions | `roles.create` | Create: Including duplication | administrator only |
| Roles & permissions | `roles.update` | Edit: Name and description | administrator only |
| Roles & permissions | `roles.permissions.manage` | Manage permissions: Change a role's permissions | administrator only |
| Roles & permissions | `roles.activate` | Activate: Enable the role | administrator only |
| Roles & permissions | `roles.deactivate` | Deactivate: Employees lose access immediately | administrator only |
| Roles & permissions | `roles.delete` | Delete: Only when no employee has it | administrator only |
| Audit log | `audit.view` | View: Who did what and when | sensitive |
| Audit log | `audit.details.view` | View details: IP address, previous and new values | sensitive |
| Audit log | `audit.export` | Export (CSV): All filtered records with details | sensitive |
| Analytics | `analytics.view` | Overview: Key sales, customer and stock indicators | normal |
| Analytics | `analytics.sales.view` | Sales and orders: Revenue, discounts and order trends | normal |
| Analytics | `analytics.products.view` | Products, categories, brands: Sales by product | normal |
| Analytics | `analytics.customers.view` | Customers: Names and emails appear only with the customers permission | normal |
| Analytics | `analytics.payments.view` | Payments: Methods, success rate and refunds | normal |
| Analytics | `analytics.delivery.view` | Delivery: Methods, regions and times | normal |
| Analytics | `analytics.returns.view` | Returns: Reasons, products and amounts | normal |
| Analytics | `analytics.export` | Export: CSV and XLSX. The permission of the section is needed too | sensitive |
| CRM | `crm.view` | View: Tags and segments | normal |
| CRM | `crm.customers.details.view` | Full customer profile: Purchase summary, consent and segments. Orders, returns and refunds need their own permission too | sensitive |
| CRM | `crm.tags.manage` | Manage tags: Create, edit, disable and delete | normal |
| CRM | `crm.tags.assign` | Assign tags: To one or several customers | normal |
| CRM | `crm.segments.manage` | Manage segments: Rules, manual lists and preview | normal |
| CRM | `crm.notes.view` | View notes: Internal customer notes | normal |
| CRM | `crm.notes.create` | Add notes: Customers never see notes | normal |
| CRM | `crm.notes.update` | Edit notes: Own notes only | normal |
| CRM | `crm.notes.delete` | Delete notes: Of any author; the record stays in the archive | normal |
| Marketing | `marketing.view` | View: Campaigns, offers, templates and abandoned carts | normal |
| Marketing | `marketing.campaigns.create` | Create campaigns: A draft; nothing is sent | normal |
| Marketing | `marketing.campaigns.update` | Edit campaigns: Drafts only, and the archive | normal |
| Marketing | `marketing.campaigns.schedule` | Schedule campaigns: Sending at a set time | sensitive |
| Marketing | `marketing.campaigns.send` | Send campaigns: Immediately, to customers who agreed | sensitive |
| Marketing | `marketing.campaigns.cancel` | Pause and cancel: Pause, resume and cancel | normal |
| Marketing | `marketing.campaigns.delete` | Delete campaigns: Drafts only | normal |
| Marketing | `marketing.offers.manage` | Personalised offers: For a customer or a segment | normal |
| Marketing | `marketing.templates.manage` | Manage templates: Text templates for campaigns | normal |
| Marketing | `marketing.reports.view` | View results: Campaign results and redemption | normal |
| Marketing | `marketing.reports.export` | Export results: CSV and XLSX | sensitive |
| System | `system.view` | View health: Database, background jobs, queue, payment integration and version | sensitive |

### 6.8 Confirmation policy
The only source is `backend/services/confirmation.js`. The level is decided on the server. The password travels with the same request and does not cover later ones. A dialog is a warning in the panel, not a protection.

| Operation | Confirmation |
| --- | --- |
| `admin-user-mfa-reset` | Password and authenticator code |
| `admin-auth-mfa-replace` | Password and authenticator code |
| `admin-auth-mfa-recovery-codes` | Password and authenticator code |
| `admin-user-password-reset` | Password |
| `admin-auth-password-change` | Password |
| `transaction-confirm` | Password |
| `refund-create` | Password |
| `refund-confirm` | Password |
| `return-exchange-create` | Password |
| `role-create` | Password when a sensitive permission is added |
| `role-update` | Password when a sensitive permission is added or removed |
| `role-duplicate` | Password when the role is sensitive |
| `role-status-update` | Activation: password for a sensitive role. Deactivation: password for a privileged role, otherwise a dialog |
| `role-delete` | Password for a privileged role, otherwise a dialog |
| `admin-user-create` | Password when the assigned role is sensitive |
| `admin-user-role-update` | Password when the old or new role is sensitive, otherwise a dialog |
| `admin-user-update` | Password when the email of a privileged account changes |
| `admin-user-status-update` | Password for a privileged account; a dialog when another account is turned off |
| `admin-user-delete` | Password for a privileged account, otherwise a dialog |
| `admin-user-sessions-revoke` | Password for a privileged account, otherwise a dialog |
| `order-status-update` | Dialog when cancelling |
| `return-status-update` | Dialog when rejecting or cancelling |
| `payment-method-update` | Dialog when turning off |
| `store-settings-section-update` | Dialog for features, maintenance and marketing |
| `customer-status-update` | Dialog when deactivating |
| `admin-user-password-expire` | Confirmation dialog |
| `admin-auth-device-revoke` | Confirmation dialog |
| `admin-auth-device-revoke-all` | Confirmation dialog |
| `product-delete` | Confirmation dialog |
| `category-delete` | Confirmation dialog |
| `brand-delete` | Confirmation dialog |
| `banner-delete` | Confirmation dialog |
| `campaign-delete` | Confirmation dialog |
| `promo-code-delete` | Confirmation dialog |
| `bundle-delete` | Confirmation dialog |
| `shipping-method-delete` | Confirmation dialog |
| `shipping-location-delete` | Confirmation dialog |
| `pickup-location-delete` | Confirmation dialog |
| `return-reason-delete` | Confirmation dialog |
| `faq-delete` | Confirmation dialog |
| `inventory-adjust` | Confirmation dialog |
| `inventory-tracking-update` | Confirmation dialog |
| `product-import-execute` | Confirmation dialog |
| `product-import-rollback` | Confirmation dialog |
| `review-delete` | Confirmation dialog |
| `order-bulk-status` | Confirmation dialog |
| `transaction-exception-resolve` | Confirmation dialog |
| `refund-cancel` | Confirmation dialog |
| `return-inspect` | Confirmation dialog |
| `notification-template-reset` | Confirmation dialog |
| `page-publish` | Confirmation dialog |
| `page-unpublish` | Confirmation dialog |
| `page-archive` | Confirmation dialog |
| `page-revision-restore` | Confirmation dialog |
| `homepage-publish` | Confirmation dialog |
| `homepage-restore` | Confirmation dialog |
| `media-delete` | Confirmation dialog |
| `crm-tag-delete` | Confirmation dialog |
| `crm-segment-delete` | Confirmation dialog |
| `crm-note-delete` | Confirmation dialog |
| `marketing-offer-delete` | Confirmation dialog |
| `marketing-template-delete` | Confirmation dialog |
| `marketing-campaign-delete` | Confirmation dialog |
| `crm-tag-bulk-assign` | Confirmation dialog |
| `marketing-campaign-send` | Confirmation dialog |
| `marketing-campaign-schedule` | Confirmation dialog |
| `marketing-campaign-resume` | Confirmation dialog |
| `marketing-campaign-cancel` | Confirmation dialog |

No confirmation: `admin-auth-logout`, `product-create`, `product-update`, `category-create`, `category-update`, `brand-create`, `brand-update`, `banner-create`, `banner-update`, `campaign-create`, `campaign-update`, `promo-code-create`, `promo-code-update`, `bundle-create`, `bundle-update`, `shipping-method-create`, `shipping-method-update`, `shipping-location-create`, `shipping-location-update`, `pickup-location-create`, `pickup-location-update`, `return-reason-create`, `return-reason-update`, `faq-create`, `faq-update`, `product-sku-generate`, `inventory-threshold-update`, `inventory-settings-update`, `product-import-validate`, `category-reorder`, `image-upload`, `review-moderate`, `order-shipping-update`, `order-assign`, `order-note-create`, `order-bulk-assign`, `transaction-sync`, `return-note-create`, `return-exchange-quote`, `admin-notification-read`, `notification-template-update`, `notification-template-preview`, `notification-delivery-retry`, `page-create`, `page-update`, `homepage-update`, `media-upload`, `media-update`, `media-status-update`, `store-settings-update`, `crm-tag-create`, `crm-tag-update`, `crm-segment-create`, `crm-segment-update`, `crm-note-create`, `crm-note-update`, `marketing-offer-create`, `marketing-offer-update`, `marketing-template-create`, `marketing-template-update`, `marketing-campaign-create`, `marketing-campaign-update`, `crm-tag-assign`, `crm-segment-preview`, `crm-segment-recalculate`, `marketing-campaign-preview`, `marketing-campaign-pause`, `marketing-campaign-archive`.

A role is sensitive when it has at least one sensitive or security permission; it is privileged when it is the administrator or manages staff accounts.

### 6.9 Audit logging
`staff_audit` records who did what and when, the result and which values changed. Entries are never changed or deleted. Sign-ins, every successful change, exports and denied attempts of sensitive actions are recorded. Passwords, codes and tokens are never written.

## 7. Database architecture

Catalogue and stock:

```mermaid
erDiagram
  CATEGORY ||--o{ CATEGORY : "child"
  CATEGORY ||--o{ PRODUCT : "contains"
  BRAND ||--o{ PRODUCT : "has"
  PRODUCT ||--o{ INVENTORY_MOVEMENT : "history"
  PRODUCT ||--o{ REVIEW : "has"
  IMPORT_BATCH ||--o{ IMPORT_RECORD : "contains"
  IMPORT_RECORD }o--|| PRODUCT : "describes"
```

Orders, payments and returns:

```mermaid
erDiagram
  USER ||--o{ ORDER : "places"
  ORDER ||--|{ ORDER_ITEM : "contains"
  ORDER ||--o{ PAYMENT_TRANSACTION : "attempt"
  ORDER ||--o{ RETURN_REQUEST : "request"
  PAYMENT_TRANSACTION ||--o{ REFUND : "refunded by"
  RETURN_REQUEST |o--o{ REFUND : "money"
```

`ORDER_ITEM` is a snapshot inside the order, not a separate collection. For an exchange `RETURN_REQUEST` refers to the replacement order.

Delivery, staff, notifications:

```mermaid
erDiagram
  LOCATION ||--o{ LOCATION : "child"
  LOCATION ||--o{ PICKUP_LOCATION : "city"
  LOCATION }o--o{ DELIVERY_METHOD : "area"
  ROLE ||--o{ STAFF_USER : "assigned to"
  STAFF_USER ||--o{ STAFF_SESSION : "session"
  STAFF_USER ||--o{ STAFF_AUDIT : "action"
  NOTIFICATION_EVENT ||--o{ NOTIFICATION_DELIVERY : "message"
```

### 7.1 Collections, models and indexes
TTL means the record is removed automatically after its period. ↓ is descending order.

| Collection | Model | Holds | Indexes |
| --- | --- | --- | --- |
| `users` | `User` | Customer: account, addresses, cart, preferences | `email` unique; `googleId` unique |
| `wishlists` | `Wishlist` | Wishlist | `user` unique |
| `otps` | `Otp` | Email code before registration | `email` unique; `purgeAt` TTL |
| `phoneverifications` | `PhoneVerification` | Phone SMS code | `user` unique; `purgeAt` TTL |
| `email_changes` | `EmailChange` | Email change code | `user` unique; `purgeAt` TTL |
| `staff_users` | `StaffUser` | Staff account, encrypted 2FA data | `email` unique |
| `staff_sessions` | `StaffSession` | Active panel session | `staff`; `expiresAt` TTL |
| `staff_mfa_challenges` | `StaffMfaChallenge` | Unfinished sign-in step | `staff`; `expiresAt` TTL |
| `staff_trusted_devices` | `StaffTrustedDevice` | Trusted device | `staff`; `tokenHash` unique; `expiresAt` TTL |
| `staff_audit` | `StaffAudit` | Append-only action log | `staff`; `target`; `createdAt ↓` |
| `roles` | `Role` | Role and its permissions | `key` unique; `nameKey` unique |
| `products` | `Product` | Product, variants, stock, search fields | `slug` unique; `name (text) + description (text)`; `isActive + createdAt ↓`; `isActive + category + price`; `isActive + brand`; `isActive + salesCount ↓`; `facets.k + facets.v`; `variants.sku`; `sku` unique |
| `categories` | `Category` | Category tree, attributes, navigation | `slug` unique; `parentId`; `parentId + name` unique |
| `brands` | `Brand` | Brand | `name` unique; `slug` unique |
| `sku_registry` | `SkuEntry` | SKU uniqueness (`_id` is the code) | `product` |
| `counters` | `Counter` | Number counter | - |
| `inventory_movements` | `InventoryMovement` | Append-only stock history | `createdAt ↓`; `product + variant + createdAt ↓`; `order`; `importBatch`; `sku + createdAt ↓`; `idempotencyKey` unique |
| `import_plans` | `ImportPlan` | Validated import before execution | `expiresAt` TTL |
| `import_batches` | `ImportBatch` | Executed import | `plan` unique; `fileHash`; `staff`; `createdAt ↓`; `expiresAt` TTL |
| `import_records` | `ImportRecord` | State before the import (for rollback) | `batch + product` unique; `expiresAt` TTL |
| `reviews` | `Review` | Review | `status`; `product + user` unique |
| `orders` | `Order` | Order and its snapshots | `orderNumber` unique; `user`; `idempotencyKey` unique; `payment.sessionId`; `createdAt ↓`; `user + createdAt ↓`; `assignee.staff + status`; `discounts.promoCode`; `reservationExpiresAt` |
| `payment_transactions` | `PaymentTransaction` | Payment ledger | `number` unique; `order`; `sessionId` unique; `createdAt ↓`; `status + createdAt ↓`; `exception.at` |
| `payment_events` | `PaymentEvent` | Trace of bank callbacks (hash) | `sessionId`; `lastAt` TTL |
| `refunds` | `Refund` | Refund | `number` unique; `idempotencyKey` unique; `order`; `transaction`; `returnRequest`; `status + createdAt ↓` |
| `return_requests` | `ReturnRequest` | Return or exchange request | `number` unique; `idempotencyKey` unique; `order`; `user + createdAt ↓`; `status + createdAt ↓` |
| `return_reasons` | `ReturnReason` | Return reason | - |
| `delivery_methods` | `DeliveryMethod` | Delivery method and rates | `code` unique |
| `delivery_locations` | `Location` | Country, region, city, area | `code` unique; `parent + name` unique |
| `pickup_locations` | `PickupLocation` | Pickup location | - |
| `payment_methods` | `PaymentMethod` | Payment method settings | `code` unique |
| `promocodes` | `PromoCode` | Promo code | `code` unique |
| `promotions` | `Promotion` | Campaign | `slug` unique |
| `bundles` | `Bundle` | Bundle | `products` |
| `notification_events` | `NotificationEvent` | Queued event (outbox) | `key` unique; `status + nextAttemptAt`; `updatedAt` TTL |
| `notification_deliveries` | `NotificationDelivery` | Email and SMS delivery | `key` unique; `status + nextAttemptAt`; `createdAt ↓`; `order` |
| `notifications` | `Notification` | In-app notification | `key` unique; `audience + createdAt`; `user + createdAt ↓`; `user + readAt`; `audience + permission + createdAt ↓` |
| `notification_templates` | `NotificationTemplate` | Edited template | `event + channel` unique |
| `storesettings` | `StoreSettings` | Store settings (one record) | `key` unique |
| `pages` | `Page` | Page: draft and published | `slug` unique |
| `page_revisions` | `PageRevision` | Published page versions | `page + version ↓` unique |
| `faq_items` | `FaqItem` | FAQ item | - |
| `homepage` | `Homepage` | Homepage sections and history | `key` unique |
| `banners` | `Banner` | Banner | - |
| `images` | `Image` | WebP copies of an image | `hash` unique; `visibility + status + createdAt ↓`; `expiresAt` TTL |
| `image_originals` | `ImageOriginal` | Uploaded original | - |
| `customer_tags` | `CustomerTag` | Tag | `name` unique |
| `customer_segments` | `CustomerSegment` | Segment and its rules | `name` unique; `key` unique |
| `customer_notes` | `CustomerNote` | Internal note | `user + archivedAt + createdAt ↓` |
| `consent_records` | `ConsentRecord` | Consent history | `user + at ↓` |
| `cart_recoveries` | `CartRecovery` | Abandoned cart | `user + cartUpdatedAt` unique; `status + createdAt ↓` |
| `product_alerts` | `ProductAlert` | Product alert | `user + product + variantId + kind` unique while active; `status + kind + product` |
| `marketing_campaigns` | `MarketingCampaign` | Campaign | `status + scheduledAt`; `archivedAt + createdAt ↓` |
| `campaign_recipients` | `CampaignRecipient` | Campaign recipient | `campaign + user` unique; `user + createdAt ↓` |
| `marketing_templates` | `MarketingTemplate` | Campaign template | `name` unique |
| `promo_claims` | `PromoClaim` | Lock of a code limited per customer | - |
| `job_states` | `JobState` | State of a background job | - |

### 7.2 Important fields

| Model | Fields | Note |
|---|---|---|
| `Product` | `price`, `oldPrice`, `onSale`, `stockQuantity`, `reservedQuantity`, `variants[]`, `attributes[]`, `facets`, `search` | `stockQuantity: null` means the quantity is not tracked; `facets` and `search` are derived |
| `Order` | `status`, `payment`, `fulfillment`, `returnStatus`, `inventory`, `items[]`, `customerInfo`, `delivery`, `discounts`, `returnPolicy`, `statusHistory[]` | `payment` is the current summary; the full history is in the transactions |
| `PaymentTransaction` | `expectedMinor`, `paidMinor`, `refundedMinor`, `refundPendingMinor`, `creditedMinor`, `status`, `exception`, `origin` | Amounts in tetri |
| `ReturnRequest` | `type`, `items[]` (`line`, `quantity`, `disposition`), `status`, `policy`, `exchange` | `policy` is the rule at the time of the order |
| `Category` | `parentId`, `filterConfiguration[]`, `cardSpecLimit`, `searchAliases[]`, `showInCatalog`, `homeOrder` | Attributes are inherited |
| `StoreSettings` | `general`, `commerce`, `returns`, `features`, `maintenance`, `revision` | `revision` protects against simultaneous edits |

### 7.3 Data lifecycle

| Data | Kept for |
|---|---|
| Orders, transactions, refunds, requests, audit, stock history | No limit |
| Codes, sign-in steps, sessions | Until they expire (TTL) |
| In-app notifications | 365 days, changed in the settings; a daily job deletes older ones. Notifications of the previous version are never deleted |
| Consent history, internal notes, campaign results | No limit |
| Processed events | 180 days |
| Traces of bank callbacks | 90 days |
| Import rollback data | 30 days after the import |
| Unused private images | Until the date in `expiresAt` |

### 7.4 Historical snapshots
An order stores the product name in two languages, SKU, price, image, variant, address with location names, delivery method and fee, pickup location, payment instructions, discounts, the return rule and the versions of the pages the shopper accepted.

## 8. Catalog architecture

### 8.1 Products and variants
A variant has its own price, old price, stock, SKU and images. A product with variants cannot be bought without choosing one. SKU uniqueness is guaranteed by `sku_registry`; a generated code looks like `ARG-000001`, a variant code like `ARG-000001-01`.

### 8.2 Categories
The tree can have any depth. An inactive category hides its children too. Visibility in the catalogue menu and on the homepage are managed separately: [mega-menu-category-navigation.md](../mega-menu-category-navigation.md) (in Georgian).

### 8.3 Attributes and inheritance
- Types: `text`, `number`, `boolean`, `single`, `multi`, `range`.
- A subcategory receives the attributes of its parents and adds its own. An override changes visibility only.
- If a change affects product values, the server asks for a separate confirmation (`ATTRIBUTE_IMPACT`).

### 8.4 Search
Both languages are searched together. Order: exact SKU, exact name, part of the name, brand and category, other text. Search fields are derived; `npm run reindex:search` recalculates all of them.

### 8.5 Filtering
`product-facets` returns the values and counts of the current result. Several values of one attribute mean "or", different attributes mean "and".

### 8.6 Product card configuration
A category decides which attributes appear on the card, in which order and how many (1-5; empty uses the parent value, finally 3). Details: [category-attributes-search.md](../category-attributes-search.md) (in Georgian).

## 9. Commerce architecture

### 9.1 Cart
The client sends only the product, variant and quantity. `cart-quote` returns prices, discounts, stock problems and delivery options. A cart has at most 60 lines.

### 9.2 Checkout
```mermaid
flowchart TD
  A["Cart"] --> B{"Account and verified phone?"}
  B -- "no" --> C["Sign in, SMS code"] --> B
  B -- "yes" --> D["Details, delivery, payment"]
  D --> E["order-create"]
  E --> F{"Same price, stock, delivery?"}
  F -- "no" --> G["409: new quote"] --> D
  F -- "yes" --> H["One transaction: reservation, promo code, order, payment record"]
  H --> I{"Payment method"}
  I -- "cash on delivery" --> J["Confirmed"]
  I -- "card" --> K["Bank page"] --> L["Status from the bank API"] --> J
  I -- "bank transfer" --> M["Staff confirms"] --> J
```

The same `idempotencyKey` never creates a second order. The cart is emptied only after a successful order.

### 9.3 Delivery pricing
1. A method applies when its area covers the chosen location and delivery is open for the location up to the country.
2. The rate comes from the closest location: area, city, region, country; finally the general fee of the method.
3. The free-delivery threshold is compared with the goods total after discounts. A promo code can also make delivery free.
4. While the new collections are empty, the previous configuration from the settings applies.

### 9.4 Order calculation
Product price → bundle discount → promo code on the remaining amount → delivery. The calculation is in whole tetri and rounding remainders are distributed so that the lines always add up exactly.

### 9.5 Order lifecycle
Stages and transitions: [14. State machines](#14-state-machines). Only staff change the status; an unpaid order is cancelled by the customer or the deadline. An unpaid card or bank transfer order cannot be processed.

### 9.6 Inventory reservations
```mermaid
stateDiagram-v2
  [*] --> reserved: order created
  reserved --> deducted: paid or processing
  reserved --> released: cancelled or expired
  deducted --> restocked: cancelled before dispatch or goods came back
  deducted --> not_returned: cancelled after dispatch, goods not back
  released --> [*]
  restocked --> [*]
  not_returned --> [*]
```

Available = on hand - reserved. An order is reserved completely or not at all. Every change is written to `inventory_movements`.

### 9.7 Payments and transactions
Every attempt is a separate record. The status of a card payment comes only from the bank API: the callback and the browser return are hints. Amount, currency and order number are compared with the order. A late, duplicate or mismatched payment is kept as an exception and staff are notified.

### 9.8 Refunds
The amount is first reserved on the transaction, so parallel requests cannot refund more than was received. In sandbox mode the bank adapter refunds; with a live bank a staff member refunds in the bank portal and enters the bank reference in the panel.

### 9.9 Returns
```mermaid
flowchart TD
  A["Request"] --> B{"Review"}
  B -- "reject" --> X["Closed"]
  B -- "approve" --> C["Goods received"]
  C --> D["Inspection: condition"]
  D -- "sellable" --> E["Back to stock"]
  D --> F{"Outcome"}
  F -- "refund" --> G["Refund"]
  F -- "exchange" --> H["New order with credit"]
  G --> Z["Completed"]
  H --> Z
```

Request, stock and money are three independent events. Approval changes neither stock nor money.

### 9.10 Exchanges
A replacement order with free delivery is created from an inspected request. The value of the returned items is a credit; a higher price is paid on delivery or by bank transfer, a lower one is refunded. Cancelling the replacement order releases the credit.

## 10. Communication architecture

```mermaid
flowchart TD
  A["Business transaction"] -->|"same transaction"| B[("notification_events")]
  B --> C["processOutbox"]
  C --> D["In-app notification"]
  C --> E[("notification_deliveries")]
  E --> F{"Send"}
  F -- "success" --> G["sent"]
  F -- "temporary error" --> H["1, 5, 30, 120 minutes"] --> F
  F -- "5 attempts or permanent error" --> I["failed"] --> J["Staff notification"]
```

### 10.1 Notifications
An event is written in the same transaction that changes the order: a rolled-back transaction leaves no message, and a sending error does not harm the order.

| Event | Meaning | Channels | Customer can turn off email |
| --- | --- | --- | --- |
| `customer.registered` | Customer registration | in-app, email | no |
| `order.confirmed` | Order confirmation | in-app, email | no |
| `payment.succeeded` | Payment success | in-app, email | no |
| `payment.failed` | Payment failure | in-app, email | no |
| `order.processing` | Order processing | in-app, email | yes |
| `order.ready` | Ready for pickup | in-app, email, SMS | yes |
| `order.shipped` | Order dispatched | in-app, email, SMS | yes |
| `order.delivered` | Order delivered | in-app, email | yes |
| `order.completed` | Order completed | in-app, email | yes |
| `order.cancelled` | Order cancellation | in-app, email | no |
| `return.requested` | Return request submission | in-app, email | no |
| `return.approved` | Return approval | in-app, email | no |
| `return.rejected` | Return rejection | in-app, email | no |
| `return.completed` | Return completed | in-app, email | no |
| `refund.completed` | Refund completion | in-app, email | no |
| `exchange.created` | Exchange update | in-app, email | no |

Staff notifications appear only in the panel:

| Event | Meaning | Who sees it |
| --- | --- | --- |
| `staff.order_new` | New order | `orders.view` |
| `staff.payment_exception` | Payment exception | `transactions.view` |
| `staff.payment_failed` | Failed payment | `transactions.view` |
| `staff.return_requested` | Return request | `returns.view` |
| `staff.refund_failed` | Refund failure | `refunds.view` |
| `staff.delivery_issue` | Delivery needs attention | `orders.view` |
| `staff.low_stock` | Low inventory | `inventory.view` |
| `staff.delivery_failed` | Failed notification | `notifications.history.view` |

### 10.2 Templates
The default text is in code; the version edited in the panel is stored in `notification_templates` with the last 20 versions. Only the variables of the event are allowed. Security emails (codes, password reset, 2FA) cannot be edited in the panel.

### 10.3 Resend
`EMAIL_PROVIDER=resend` sends through the HTTPS API. Changing the provider needs no code change. Details: [resend-email-integration.md](../resend-email-integration.md) (in Georgian).

### 10.4 SMS adapter
No real provider is connected. `SMS_PROVIDER=test` keeps messages in memory only and does not work in production. A new provider is a file in `backend/services/sms` with a `send({ to, text })` function.

### 10.5 Delivery history, idempotency, retries
- Every event and delivery has a unique key: the same message is not created twice.
- Only one worker takes a record at a time (2 minutes).
- At most 5 attempts by default (1-10 in the settings) with a growing pause. An invalid address or a provider that is not configured is not retried. A manual retry needs its own permission and is limited.
- The recipient is masked in the history and the text is not stored.

## 11. Content management

### 11.1 Static pages and content revisions
A page has a draft and a published version. Publishing creates a permanent record in `page_revisions`; an old version returns to the draft. HTML is cleaned on the server: scripts, styles and foreign elements are removed.

### 11.2 Homepage configuration
Sections are edited as a draft and published together. Types: banners, categories, products, campaigns, brands, image, benefits, information. Until the first publication the site shows the previous layout.

### 11.3 System settings
Sections: contact, store, ordering, returns, features, maintenance, message delivery, CRM, marketing. Each has its own permission. A change applies at once in the running process and within 15 seconds in another one.

### 11.4 Media library
- The format is detected from the content: JPG, PNG, WebP, GIF, AVIF; up to 12 MB, sides of 16-12,000 pixels. SVG is not accepted.
- Two WebP sizes (1600 and 480 pixels) and the original up to 10 MB are stored. EXIF does not reach the public copies.
- An image in use is not deleted: the server returns the list of places (`MEDIA_IN_USE`).
- Return photos of customers are private: only the customer and permitted staff can see them.
- To move to external storage, add an implementation to `backend/services/mediaStorage.js`; the address `/api/image/<id>` does not change.

## 12. API documentation
All current addresses are listed below. The parameters, sample request and response, validation and errors of each one are in the [API reference](Arigato_API_Reference_EN.md); the machine-readable description is [openapi.json](openapi.json). The test `backend/test/docs.test.js` compares that description with the routes and permissions registered in the code.

**Access gate**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /access-gate-status` | Which application needs the access code and whether this browser has access | open | - | - |
| `POST /access-gate-verify` | Checks the code and issues the access cookie | open | - | - |
| `POST /access-gate-logout` | Clears the access cookie | open | - | - |

**Customer authentication**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `POST /auth-google-login` | Signs in or registers with a Google account | store | - | - |
| `POST /auth-register` | Registers with the code sent by email | store | - | - |
| `POST /auth-login` | Signs in with email and password | store | - | - |
| `POST /auth-verification-code-send` | Sends the email verification code | store | - | - |
| `GET /auth-verification-code-status` | Time left until the code expires and can be resent | store | - | - |
| `POST /auth-verification-code-verify` | Checks the code | store | - | - |
| `GET /auth-profile` | Profile of the signed-in customer | store | customer | - |
| `PUT /auth-profile-update` | Changes the name, language and notification preferences | store | customer | - |
| `POST /auth-password-forgot` | Sends a password reset link | store | - | - |
| `POST /auth-password-reset` | Sets a new password from the link | store | - | - |
| `PUT /auth-password-change` | Changes the password | store | customer | - |
| `POST /auth-email-change-send` | Sends a code to the new email address | store | customer | - |
| `POST /auth-email-change-verify` | Changes the email with the code | store | customer | - |
| `GET /account-overview` | Account overview: recent orders, returns, wishlist, unread notifications | store | customer | - |

**Staff authentication**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `POST /admin-auth-login` | Checks the password. Returns a session (trusted device) or the 2FA step | panel | - | - |
| `POST /admin-auth-mfa-verify` | Verifies the Authenticator code and opens the session | panel | - | - |
| `POST /admin-auth-mfa-recovery` | Signs in with a recovery code | panel | - | - |
| `POST /admin-auth-mfa-identity-send` | Emails the identity code for the first 2FA setup | panel | - | - |
| `POST /admin-auth-mfa-setup` | Returns the QR code and key | panel | - | - |
| `POST /admin-auth-mfa-enable` | Enables 2FA and issues recovery codes | panel | - | - |
| `POST /admin-auth-mfa-replace` | Starts replacing the Authenticator | panel | staff | - |
| `POST /admin-auth-mfa-recovery-codes` | Issues new recovery codes and cancels the old ones | panel | staff | - |
| `GET /admin-auth-device-list` | Own trusted devices | panel | staff | - |
| `DELETE /admin-auth-device-revoke/:id` | Removes one trusted device | panel | staff | - |
| `DELETE /admin-auth-device-revoke-all` | Removes all trusted devices | panel | staff | - |
| `POST /admin-auth-logout` | Ends the session | panel | staff | - |
| `GET /admin-auth-profile` | Staff profile, role and permissions | panel | staff | - |
| `POST /admin-auth-password-change` | Changes own password | panel | staff | - |
| `GET /admin-dashboard` | Dashboard figures, limited by permissions | panel | staff | `dashboard.view` |

**Phone verification**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `POST /phone-verification-send` | Sends a code to the number | store | customer | - |
| `POST /phone-verification-verify` | Verifies the number with the code | store | customer | - |
| `POST /phone-verification-cancel` | Cancels a verification in progress | store | customer | - |

**Catalogue**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /category-list` | Tree of active categories | store | - | - |
| `GET /category-admin-list` | All categories including inactive ones | panel | staff | `categories.view` or `products.view` |
| `GET /category-details/:id` | One category | store | - | - |
| `POST /category-create` | Creates a category | panel | staff | `categories.create` |
| `PUT /category-reorder` | Changes the order in the catalogue or on the homepage | panel | staff | `categories.navigation.manage` |
| `GET /category-attribute-details` | Own and inherited attributes of a category | panel | staff | `categories.attributes.view` or `products.attributes.manage` |
| `PUT /category-update/:id` | Updates a category. The changed field decides which permission is needed | panel | staff | `categories.update` or `categories.activate` or `categories.deactivate` or `categories.navigation.manage` or `categories.attributes.manage` or `categories.attributes.activate` or `categories.filters.manage` or `categories.cards.manage` |
| `DELETE /category-delete/:id` | Deletes an unused category | panel | staff | `categories.delete` |
| `GET /product-list` | Product list with search, filters and sorting | store | - | - |
| `GET /product-admin-list` | Product list for the admin panel | panel | staff | `products.view` |
| `GET /product-admin-details/:id` | Full product record | panel | staff | `products.view` |
| `GET /product-facets` | Filters available for the current list | both | - | - |
| `GET /product-suggestions` | Search suggestions | store | - | - |
| `GET /product-by-ids` | Products by ID (up to 100) | both | - | - |
| `GET /product-related/:id` | Related products | store | - | - |
| `GET /product-best-sellers` | Best sellers | store | - | - |
| `GET /product-recommended` | Recommended products | store | optional customer | - |
| `GET /product-details/:id` | Product by ID or slug | store | - | - |
| `POST /product-create` | Creates a product | panel | staff | `products.create` |
| `PUT /product-update/:id` | Updates a product. The changed field decides which permission is needed | panel | staff | `products.update` or `products.attributes.manage` or `products.price.update` or `products.stock.update` or `products.images.manage` or `products.variants.manage` or `products.sku.manage` or `products.activate` or `products.deactivate` |
| `POST /product-sku-generate` | Generates a free SKU | panel | staff | `products.sku.manage` |
| `DELETE /product-delete/:id` | Deletes a product | panel | staff | `products.delete` |

**Import and export**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /product-export` | Product file (CSV or XLSX) | panel | staff | `products.export` |
| `GET /product-import-template` | Import template | panel | staff | `products.import` or `products.export` |
| `POST /product-import-validate` | Checks the file and stores a plan; products do not change | panel | staff | `products.import` |
| `POST /product-import-execute/:id` | Runs a validated plan | panel | staff | `products.import` |
| `GET /product-import-list` | Import history | panel | staff | `products.import` or `products.import.history.view` |
| `GET /product-import-details/:id` | One import and its progress | panel | staff | `products.import` or `products.import.history.view` |
| `GET /product-import-report/:id` | Error report | panel | staff | `products.import` or `products.import.history.view` |
| `POST /product-import-rollback/:id` | Rolls an import back if its products have not changed since | panel | staff | `products.import.rollback` |

**Inventory**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /inventory-list` | Stock list | panel | staff | `inventory.view` |
| `GET /inventory-export` | Stock CSV | panel | staff | `inventory.export` |
| `GET /inventory-movement-list` | Stock movement history | panel | staff | `inventory.history.view` |
| `POST /inventory-adjust/:id` | Adjusts stock with a reason | panel | staff | `inventory.adjust` |
| `PUT /inventory-tracking-update/:id` | Turns quantity tracking on or off | panel | staff | `inventory.tracking.manage` |
| `PUT /inventory-threshold-update/:id` | Low-stock threshold of one item | panel | staff | `inventory.threshold.manage` |
| `PUT /inventory-settings-update` | Default low-stock threshold | panel | staff | `inventory.threshold.manage` |

**Cart and checkout**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `POST /cart-quote` | Prices, discounts, delivery and problems from current data | store | optional customer | - |
| `PUT /cart-save` | Saves the account cart | store | customer | - |
| `POST /cart-merge` | Merges the guest cart into the account cart at sign-in | store | customer | - |
| `GET /order-checkout-options` | Delivery, pickup, payment methods, locations and ordering rules | store | - | - |
| `POST /order-create` | Creates an order. Repeating the idempotencyKey does not create a second one | store | customer | - |

**Customer orders**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /order-details/:id` | Own order, or a guest order with its access token | store | optional customer | - |
| `GET /order-my-list` | Own orders | store | customer | - |
| `POST /order-cancel/:id` | Cancels an order when the rules allow it | store | optional customer | - |
| `GET /order-reorder/:id` | Items of an old order at current prices | store | customer | - |
| `GET /order-document/:id` | Order summary PDF (lang=ka or en) | store | optional customer | - |

**Order management**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /order-list` | Orders with filters | panel | staff | `orders.view` |
| `GET /order-export` | Order CSV, filtered or selected | panel | staff | `orders.export` |
| `GET /order-admin-details/:id` | Full order with the allowed actions | panel | staff | `orders.details.view` |
| `GET /order-admin-document/:id` | Order PDF from the panel | panel | staff | `orders.details.view` |
| `PUT /order-status-update/:id` | Moves the order to an allowed next status | panel | staff | `orders.status.processing` or `orders.status.ready` or `orders.status.shipped` or `orders.status.completed` or `orders.cancel` |
| `PUT /order-shipping-update/:id` | Courier, tracking, dates and delivery state | panel | staff | `orders.shipping.manage` |
| `GET /order-assignee-list` | Staff an order can be assigned to | panel | staff | `orders.assign` |
| `PUT /order-assign/:id` | Assigns a staff member | panel | staff | `orders.assign` |
| `POST /order-note-create/:id` | Adds an internal or customer-visible note | panel | staff | `orders.notes.manage` |
| `POST /order-bulk-assign` | Assigns several orders | panel | staff | `orders.bulk.update`, `orders.assign` |
| `POST /order-bulk-status` | Changes the status of several orders; each has its own result | panel | staff | `orders.bulk.update` |

**Payments and refunds**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `POST /payment-init/:orderId` | Starts or retries a card payment | store | customer | - |
| `GET /payment-status/:orderId` | Payment state after returning from the bank | store | optional customer | - |
| `GET /payment-method-admin-list` | Payment methods and whether they are ready | panel | staff | `payment-methods.view` |
| `PUT /payment-method-update/:id` | Texts, conditions and activation of a method | panel | staff | `payment-methods.update` or `payment-methods.activate` or `payment-methods.deactivate` |
| `GET /transaction-list` | Transactions with filters | panel | staff | `transactions.view` |
| `GET /transaction-details/:id` | A transaction with history and refunds | panel | staff | `transactions.view` |
| `GET /transaction-export` | Transactions as CSV or XLSX | panel | staff | `transactions.export` |
| `POST /transaction-confirm/:id` | Confirms that a bank transfer arrived | panel | staff | `transactions.confirm` |
| `POST /transaction-sync/:id` | Checks the status with the provider | panel | staff | `transactions.sync` |
| `POST /transaction-exception-resolve/:id` | Closes an exception with a reason | panel | staff | `transactions.exceptions.resolve` |
| `GET /refund-list` | Refunds | panel | staff | `refunds.view` |
| `GET /refund-details/:id` | One refund | panel | staff | `refunds.view` |
| `GET /refund-options/:orderId` | What and how much can be refunded for an order | panel | staff | `refunds.create` |
| `POST /refund-create/:orderId` | Creates a full or partial refund | panel | staff | `refunds.create` |
| `POST /refund-confirm/:id` | Confirms money returned manually | panel | staff | `refunds.confirm` |
| `POST /refund-cancel/:id` | Cancels an unfinished refund | panel | staff | `refunds.cancel` |

**Returns and exchanges**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /return-options/:orderId` | What can be returned from an order, and why not | store | customer | - |
| `POST /return-create/:orderId` | Creates a return or exchange request | store | customer | - |
| `GET /return-list` | Own requests | store | customer | - |
| `GET /return-details/:id` | One request | store | customer | - |
| `POST /return-cancel/:id` | Cancels a request before it is processed | store | customer | - |
| `POST /return-image-upload` | Uploads a private photo | store | customer | - |
| `GET /return-image/:id` | Own private photo | store | customer | - |
| `GET /return-admin-list` | Requests in the panel | panel | staff | `returns.view` |
| `GET /return-admin-details/:id` | A request with the allowed actions | panel | staff | `returns.view` |
| `GET /return-admin-image/:id` | Customer photo for staff | panel | staff | `returns.view` |
| `PUT /return-status-update/:id` | Moves a request to another stage | panel | staff | `returns.review` or `returns.approve` or `returns.reject` or `returns.receive` or `returns.complete` |
| `POST /return-inspect/:id` | Records the condition and restocks sellable items | panel | staff | `returns.receive` |
| `POST /return-note-create/:id` | Adds a note to a request | panel | staff | `returns.notes.manage` |
| `POST /return-exchange-quote/:id` | Calculates the exchange difference | panel | staff | `returns.exchange` |
| `POST /return-exchange-create/:id` | Creates the replacement order | panel | staff | `returns.exchange` |

**Notifications**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /notification-list` | Own notifications | store | customer | - |
| `GET /notification-count` | Unread count | store | customer | - |
| `POST /notification-read/:id` | Marks one as read | store | customer | - |
| `POST /notification-read-all` | Marks all as read | store | customer | - |
| `GET /admin-notification-list` | Staff notifications, limited by permissions | panel | staff | `orders.view` or `transactions.view` or `returns.view` or `refunds.view` or `inventory.view` or `notifications.history.view` |
| `POST /admin-notification-read` | Marks one or all as read | panel | staff | `orders.view` or `transactions.view` or `returns.view` or `refunds.view` or `inventory.view` or `notifications.history.view` |
| `GET /notification-template-list` | Events, channels and template state | panel | staff | `notifications.view` |
| `GET /notification-template-details` | A template with placeholders and history | panel | staff | `notifications.view` |
| `PUT /notification-template-update` | Updates a template | panel | staff | `notifications.templates.update` |
| `POST /notification-template-reset` | Restores the default text | panel | staff | `notifications.templates.update` |
| `POST /notification-template-preview` | Preview with sample data | panel | staff | `notifications.view` |
| `GET /notification-delivery-list` | Email and SMS delivery history | panel | staff | `notifications.history.view` |
| `POST /notification-delivery-retry/:id` | Retries a failed delivery | panel | staff | `notifications.history.retry` |

**Customers**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /customer-list` | Customers | panel | staff | `customers.view` |
| `GET /customer-export` | Customer CSV | panel | staff | `customers.export` |
| `GET /customer-details/:id` | A customer with orders | panel | staff | `customers.details.view` |
| `PUT /customer-status-update/:id` | Activates or blocks an account | panel | staff | `customers.activate` or `customers.deactivate` |

**Staff, roles and audit**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /admin-user-list` | Staff list | panel | staff | `staff.view` |
| `GET /admin-user-details/:id` | A staff member with sessions | panel | staff | `staff.details.view` |
| `POST /admin-user-create` | Creates an account with a temporary password | panel | staff | `staff.create`, `staff.role.assign` |
| `PUT /admin-user-update/:id` | Name and email | panel | staff | `staff.update` |
| `PUT /admin-user-role-update/:id` | Changes the role | panel | staff | `staff.role.assign` |
| `PUT /admin-user-status-update/:id` | Activates or deactivates an account | panel | staff | `staff.activate` or `staff.deactivate` |
| `POST /admin-user-password-reset/:id` | Issues a new temporary password | panel | staff | `staff.password.reset` |
| `PUT /admin-user-password-expire/:id` | Requires a password change at next sign-in | panel | staff | `staff.password.reset` |
| `POST /admin-user-sessions-revoke/:id` | Ends all sessions | panel | staff | `staff.sessions.revoke` |
| `POST /admin-user-mfa-reset/:id` | Resets another staff member's 2FA | panel | staff | `staff.mfa.reset` |
| `DELETE /admin-user-delete/:id` | Deletes an account | panel | staff | `staff.delete` |
| `GET /permission-list` | Permission registry | panel | staff | `roles.view` |
| `GET /role-list` | Roles | panel | staff | `roles.view` |
| `GET /role-details/:id` | A role with permissions and staff | panel | staff | `roles.view` |
| `POST /role-create` | Creates a role | panel | staff | `roles.create` |
| `PUT /role-update/:id` | Role name, description and permissions | panel | staff | `roles.update` |
| `PUT /role-status-update/:id` | Activates or deactivates a role | panel | staff | `roles.activate` or `roles.deactivate` |
| `POST /role-duplicate/:id` | Copies a role | panel | staff | `roles.create` |
| `DELETE /role-delete/:id` | Deletes a role | panel | staff | `roles.delete` |
| `GET /audit-list` | Audit entries | panel | staff | `audit.view` |
| `GET /audit-export` | Audit CSV | panel | staff | `audit.export` |
| `GET /audit-details/:id` | One entry with old and new values | panel | staff | `audit.details.view` |

**Customer data**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /review-list/:productId` | Approved reviews of a product | store | optional customer | - |
| `POST /review-create/:productId` | Adds or changes a review | store | customer | - |
| `GET /review-admin-list` | Reviews for moderation | panel | staff | `reviews.view` |
| `PUT /review-moderate/:id` | Approves or rejects a review | panel | staff | `reviews.approve` or `reviews.reject` |
| `DELETE /review-delete/:id` | Deletes a review | panel | staff | `reviews.delete` |
| `GET /wishlist-list` | Wishlist | store | customer | - |
| `POST /wishlist-add` | Adds to the wishlist | store | customer | - |
| `DELETE /wishlist-remove/:id` | Removes from the wishlist | store | customer | - |
| `POST /viewed-sync` | Stores viewed products in the account | store | customer | - |
| `GET /address-list` | Addresses | store | customer | - |
| `POST /address-create` | Adds an address | store | customer | - |
| `PUT /address-update/:id` | Updates an address | store | customer | - |
| `DELETE /address-delete/:id` | Deletes an address | store | customer | - |

**Content and settings**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /brand-list` | Active brands | store | - | - |
| `GET /brand-details/:slug` | Brand by slug | store | - | - |
| `GET /banner-list` | Current banners | store | - | - |
| `GET /campaign-list` | Running campaigns | store | - | - |
| `GET /store-settings` | Public settings | store | - | - |
| `GET /store-page/:page` | A published page | store | - | - |
| `GET /page-list` | Published pages | store | - | - |
| `GET /homepage` | Published homepage sections | store | - | - |
| `GET /homepage-products/:key` | Products of one section | store | - | - |
| `GET /store-settings-full` | Full settings record | panel | staff | `settings.view` |
| `PUT /store-settings-update` | Contact details and social networks | panel | staff | `settings.update` |
| `PUT /store-settings-section-update/:section` | One section: general, commerce, returns, features or maintenance | panel | staff | `settings.general.update` or `settings.commerce.update` or `settings.returns.update` or `settings.features.manage` or `settings.maintenance.manage` |
| `GET /store-settings-history` | Last 50 settings changes | panel | staff | `settings.view` |
| `GET /page-admin-list` | Pages in the panel | panel | staff | `pages.view` |
| `GET /page-admin-details/:id` | Page draft and versions | panel | staff | `pages.view` |
| `GET /page-revision-details/:id` | Text of one version | panel | staff | `pages.view` |
| `POST /page-create` | Creates a page as a draft | panel | staff | `pages.create` |
| `PUT /page-update/:id` | Updates the draft | panel | staff | `pages.update` |
| `POST /page-publish/:id` | Publishes the draft as a new version | panel | staff | `pages.publish` |
| `POST /page-unpublish/:id` | Removes the page from the store | panel | staff | `pages.publish` |
| `POST /page-archive/:id` | Archives the page | panel | staff | `pages.archive` |
| `POST /page-revision-restore/:id` | Restores an old version as the draft | panel | staff | `pages.update` |
| `GET /homepage-admin` | Draft, versions and section types | panel | staff | `homepage.view` |
| `GET /homepage-preview` | Draft with current data | panel | staff | `homepage.view` |
| `PUT /homepage-update` | Saves the draft | panel | staff | `homepage.update` |
| `POST /homepage-publish` | Publishes the homepage | panel | staff | `homepage.publish` |
| `POST /homepage-restore` | Restores a version or the default layout as the draft | panel | staff | `homepage.update` |

**Media**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /media-list` | Images with filters | panel | staff | `media.view` |
| `GET /media-details/:id` | An image and where it is used | panel | staff | `media.view` |
| `POST /media-upload` | Uploads an image to the library | panel | staff | `media.upload` |
| `PUT /media-update/:id` | Description, folder and file name | panel | staff | `media.update` |
| `PUT /media-status-update/:id` | Archives or restores | panel | staff | `media.archive` |
| `DELETE /media-delete/:id` | Deletes an unused image | panel | staff | `media.delete` |
| `POST /image-upload` | Uploads an image from an editor | panel | staff | `products.images.manage` or `categories.create` or `categories.update` or `brands.create` or `brands.update` or `banners.create` or `banners.update` or `campaigns.create` or `campaigns.update` |
| `GET /image/:id` | A public image (w - width) | open | - | - |

**Configuration records**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /brand-admin-list` | List of brands | panel | staff | `brands.view` or `products.view` |
| `POST /brand-create` | Creates a brand | panel | staff | `brands.create` |
| `PUT /brand-update/:id` | Updates a brand | panel | staff | `brands.update` or `brands.activate` or `brands.deactivate` |
| `DELETE /brand-delete/:id` | Deletes a brand | panel | staff | `brands.delete` |
| `GET /banner-admin-list` | List of banners | panel | staff | `banners.view` |
| `POST /banner-create` | Creates a banner | panel | staff | `banners.create` |
| `PUT /banner-update/:id` | Updates a banner | panel | staff | `banners.update` or `banners.activate` or `banners.deactivate` |
| `DELETE /banner-delete/:id` | Deletes a banner | panel | staff | `banners.delete` |
| `GET /campaign-admin-list` | List of campaigns | panel | staff | `campaigns.view` |
| `POST /campaign-create` | Creates a campaign | panel | staff | `campaigns.create` |
| `PUT /campaign-update/:id` | Updates a campaign | panel | staff | `campaigns.update` or `campaigns.activate` or `campaigns.deactivate` |
| `DELETE /campaign-delete/:id` | Deletes a campaign | panel | staff | `campaigns.delete` |
| `GET /promo-code-admin-list` | List of promo codes | panel | staff | `promo-codes.view` |
| `POST /promo-code-create` | Creates a promo code | panel | staff | `promo-codes.create` |
| `PUT /promo-code-update/:id` | Updates a promo code | panel | staff | `promo-codes.update` or `promo-codes.activate` or `promo-codes.deactivate` |
| `DELETE /promo-code-delete/:id` | Deletes a promo code | panel | staff | `promo-codes.delete` |
| `GET /bundle-admin-list` | List of bundles | panel | staff | `bundles.view` |
| `POST /bundle-create` | Creates a bundle | panel | staff | `bundles.create` |
| `PUT /bundle-update/:id` | Updates a bundle | panel | staff | `bundles.update` or `bundles.activate` or `bundles.deactivate` |
| `DELETE /bundle-delete/:id` | Deletes a bundle | panel | staff | `bundles.delete` |
| `GET /shipping-method-admin-list` | List of delivery methods | panel | staff | `shipping-methods.view` or `payment-methods.view` |
| `POST /shipping-method-create` | Creates a delivery method | panel | staff | `shipping-methods.create` |
| `PUT /shipping-method-update/:id` | Updates a delivery method | panel | staff | `shipping-methods.update` or `shipping-methods.activate` or `shipping-methods.deactivate` |
| `DELETE /shipping-method-delete/:id` | Deletes a delivery method | panel | staff | `shipping-methods.delete` |
| `GET /shipping-location-admin-list` | List of delivery locations | panel | staff | `shipping-locations.view` or `shipping-methods.view` or `pickup-locations.view` |
| `POST /shipping-location-create` | Creates a delivery location | panel | staff | `shipping-locations.create` |
| `PUT /shipping-location-update/:id` | Updates a delivery location | panel | staff | `shipping-locations.update` or `shipping-locations.activate` or `shipping-locations.deactivate` |
| `DELETE /shipping-location-delete/:id` | Deletes a delivery location | panel | staff | `shipping-locations.delete` |
| `GET /pickup-location-admin-list` | List of pickup locations | panel | staff | `pickup-locations.view` |
| `POST /pickup-location-create` | Creates a pickup location | panel | staff | `pickup-locations.create` |
| `PUT /pickup-location-update/:id` | Updates a pickup location | panel | staff | `pickup-locations.update` or `pickup-locations.activate` or `pickup-locations.deactivate` |
| `DELETE /pickup-location-delete/:id` | Deletes a pickup location | panel | staff | `pickup-locations.delete` |
| `GET /return-reason-admin-list` | List of return reasons | panel | staff | `return-reasons.view` |
| `POST /return-reason-create` | Creates a return reason | panel | staff | `return-reasons.create` |
| `PUT /return-reason-update/:id` | Updates a return reason | panel | staff | `return-reasons.update` or `return-reasons.activate` or `return-reasons.deactivate` |
| `DELETE /return-reason-delete/:id` | Deletes a return reason | panel | staff | `return-reasons.delete` |
| `GET /faq-admin-list` | List of FAQ entries | panel | staff | `faq.view` |
| `POST /faq-create` | Creates an FAQ entry | panel | staff | `faq.create` |
| `PUT /faq-update/:id` | Updates an FAQ entry | panel | staff | `faq.update` or `faq.activate` or `faq.deactivate` |
| `DELETE /faq-delete/:id` | Deletes an FAQ entry | panel | staff | `faq.delete` |

**Analytics**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /analytics-overview` | Main figures of the period with a comparison | panel | staff | `analytics.view` |
| `GET /analytics-sales` | Sales, discounts, refunds, delivery income and average order | panel | staff | `analytics.sales.view` |
| `GET /analytics-orders` | Orders by time, hour, status and reason of cancellation | panel | staff | `analytics.sales.view` |
| `GET /analytics-products` | Sales of products, variants, categories or brands; view=unsold lists products without sales | panel | staff | `analytics.products.view` |
| `GET /analytics-customers` | Buyers of the period. Names and emails only with customers.view | panel | staff | `analytics.customers.view` |
| `GET /analytics-payments` | Payment attempts, success rate, methods and refunds | panel | staff | `analytics.payments.view` |
| `GET /analytics-delivery` | Delivery methods, locations and times | panel | staff | `analytics.delivery.view` |
| `GET /analytics-returns` | Return requests, reasons and products | panel | staff | `analytics.returns.view` |
| `GET /analytics-export` | Report file, CSV or XLSX, at most 20,000 rows. The permission of the report section is also required | panel | staff | `analytics.export` |

**CRM**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /crm-customer-details/:id` | Customer card: purchases, tags, segments, consent, returns, messages. Parts appear by permission | panel | staff | `crm.customers.details.view` |
| `GET /crm-customer-search` | Finds customers for a picker, at most 10 | panel | staff | `customers.view` |
| `GET /crm-tag-list` | Tags with the number of customers | panel | staff | `crm.view` |
| `POST /crm-tag-create` | Creates a tag | panel | staff | `crm.tags.manage` |
| `PUT /crm-tag-update/:id` | Changes a tag | panel | staff | `crm.tags.manage` |
| `DELETE /crm-tag-delete/:id` | Deletes an unused tag | panel | staff | `crm.tags.manage` |
| `PUT /crm-tag-assign/:id` | Adds and removes tags of one customer (:id is the customer) | panel | staff | `crm.tags.assign` |
| `POST /crm-tag-bulk-assign` | Adds or removes a tag for several customers. First with preview, then with the expected number | panel | staff | `crm.tags.assign` |
| `GET /crm-segment-list` | Segments; options=true adds the available rules | panel | staff | `crm.view` |
| `GET /crm-segment-details/:id` | One segment with its members | panel | staff | `crm.segments.manage` |
| `POST /crm-segment-preview` | Counts matching customers without saving | panel | staff | `crm.segments.manage` |
| `POST /crm-segment-create` | Creates a dynamic or manual segment | panel | staff | `crm.segments.manage` |
| `PUT /crm-segment-update/:id` | Changes a segment. revision protects from parallel editing | panel | staff | `crm.segments.manage` |
| `DELETE /crm-segment-delete/:id` | Deletes a segment that no offer or active campaign uses | panel | staff | `crm.segments.manage` |
| `POST /crm-segment-recalculate/:id` | Counts the segment again | panel | staff | `crm.view` |
| `GET /crm-segment-customer-list/:id` | Customers of a segment | panel | staff | `crm.view`, `customers.view` |
| `GET /crm-note-list/:id` | Internal notes of a customer (:id is the customer) | panel | staff | `crm.notes.view` |
| `POST /crm-note-create/:id` | Adds an internal note (:id is the customer) | panel | staff | `crm.notes.create` |
| `PUT /crm-note-update/:id` | Changes an own note; the previous text stays in its history | panel | staff | `crm.notes.update` |
| `DELETE /crm-note-delete/:id` | Moves a note to the archive | panel | staff | `crm.notes.delete` |

**Marketing**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /marketing-consent-details` | Marketing consent of the signed-in customer | store | customer | - |
| `PUT /marketing-consent-update` | Changes consent. Keys: inApp, email, sms, promotional, availability, priceDrop | store | customer | - |
| `POST /marketing-unsubscribe` | Turns one channel off by the signed link of a message, without signing in | store | - | - |
| `GET /offer-list` | Personal offers of the signed-in customer | store | customer | - |
| `GET /product-alert-list` | Active product alerts of the customer | store | customer | - |
| `POST /product-alert-create` | Asks for a back-in-stock or price-drop alert. consent holds the channels the customer has just ticked | store | customer | - |
| `DELETE /product-alert-delete/:id` | Cancels an own alert | store | customer | - |
| `GET /marketing-overview` | Consent numbers, active campaigns, carts, alerts and channel states | panel | staff | `marketing.view` |
| `GET /marketing-offer-list` | Personal offers with their use | panel | staff | `marketing.view` |
| `POST /marketing-offer-create` | Creates a personal offer for customers or segments | panel | staff | `marketing.offers.manage` |
| `PUT /marketing-offer-update/:id` | Changes an offer | panel | staff | `marketing.offers.manage` |
| `DELETE /marketing-offer-delete/:id` | Deletes an offer that was never used | panel | staff | `marketing.offers.manage` |
| `GET /marketing-template-list` | Message templates | panel | staff | `marketing.view` |
| `POST /marketing-template-create` | Creates a template | panel | staff | `marketing.templates.manage` |
| `PUT /marketing-template-update/:id` | Changes a template; existing campaigns keep their own text | panel | staff | `marketing.templates.manage` |
| `DELETE /marketing-template-delete/:id` | Deletes a template | panel | staff | `marketing.templates.manage` |
| `GET /marketing-campaign-list` | Campaigns | panel | staff | `marketing.view` |
| `GET /marketing-campaign-details/:id` | One campaign with its results | panel | staff | `marketing.view` |
| `GET /marketing-campaign-recipient-list/:id` | Recipients and delivery states of a campaign | panel | staff | `customers.view`, `marketing.view` |
| `POST /marketing-campaign-create` | Creates a draft | panel | staff | `marketing.campaigns.create` |
| `PUT /marketing-campaign-update/:id` | Changes a draft | panel | staff | `marketing.campaigns.update` |
| `POST /marketing-campaign-preview/:id` | Counts recipients who agreed and says why a channel is closed | panel | staff | `marketing.view` |
| `POST /marketing-campaign-send/:id` | Starts sending. expected must equal the previewed number | panel | staff | `marketing.campaigns.send` |
| `POST /marketing-campaign-schedule/:id` | Schedules sending | panel | staff | `marketing.campaigns.schedule` |
| `POST /marketing-campaign-pause/:id` | Pauses a scheduled or running campaign | panel | staff | `marketing.campaigns.cancel` |
| `POST /marketing-campaign-resume/:id` | Continues a paused campaign | panel | staff | `marketing.campaigns.cancel` |
| `POST /marketing-campaign-cancel/:id` | Cancels a campaign; queued messages are not sent | panel | staff | `marketing.campaigns.cancel` |
| `POST /marketing-campaign-archive/:id` | Moves a finished campaign to the archive | panel | staff | `marketing.campaigns.update` |
| `DELETE /marketing-campaign-delete/:id` | Deletes a draft | panel | staff | `marketing.campaigns.delete` |
| `GET /marketing-cart-list` | Abandoned carts and a summary | panel | staff | `marketing.view` |
| `GET /marketing-alert-list` | Product alerts, grouped by product | panel | staff | `marketing.view` |
| `GET /marketing-report` | Results of the campaigns started in the period | panel | staff | `marketing.reports.view` |
| `GET /marketing-report-export` | The same results as a file | panel | staff | `marketing.reports.export` |

**System health**

| Method and address | Purpose | Application | Session | Permission |
| --- | --- | --- | --- | --- |
| `GET /system-health` | Database, background jobs, messages, payments, proxy and version. Never returns secret values | panel | staff | `system.view` |

## 13. Business rules

### 13.1 Pricing and discounts
- A discount is written into the product price: `price` is current and `oldPrice` is the previous one. A campaign does not change prices.
- A bundle discount applies when all its products are in the cart; one unit counts in one bundle and the higher percentage goes first.
- Promo code: percentage, amount or free delivery; minimum total, maximum discount, overall and per-customer limits, period.
- A promotion can be limited to products, categories, brands, a minimum quantity, the first order, customers or segments, and can apply without a code. One code per order; several rules act together only when all of them allow it, by priority. A personal offer is a promotion bound to an account.
- If "Promo codes, campaigns and bundles" is off in the settings, none of them applies.

### 13.2 Delivery
- A method that is unavailable for the chosen place is shown disabled with the reason; the shopper chooses another one.
- For pickup no delivery address is asked; a pickup location is required.
- At least one method must always be active.

### 13.3 Inventory
- On-hand stock cannot be set below the reserved quantity.
- The maximum quantity of one product in an order is in the settings.
- Every change has a reason, an author and a source.

### 13.4 Payment

| Method | When it is confirmed | Deadline |
|---|---|---|
| Card (`card`) | When the bank confirms | "Card payment deadline" (60 minutes by default) |
| On delivery (`cod`) | The order at once; the money when it is completed | None |
| Bank transfer (`bank_transfer`) | A staff member confirms with a password | "Bank transfer deadline", 1-720 hours |

Cancelling a paid order does not refund it automatically: the order is marked as needing attention.

### 13.5 Order transitions
A customer can cancel an order only before processing starts. When a shipped order is cancelled, staff state whether the goods came back. A completed order cannot be cancelled: use a return.

### 13.6 Return eligibility
A request is possible when the feature is on, the order is at an allowed stage and paid, the period has not ended and there is something left to return. The period starts at delivery. Excluded products and categories are in the settings. One unit cannot be in two open requests.

### 13.7 Refund calculations
The amount for an item is its price minus its share of the order discounts. When all units are returned the sum equals exactly what was paid. The delivery fee is added separately and cannot exceed the delivery fee of the order.

## 14. State machines

### 14.1 Orders
```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> processing
  processing --> ready
  processing --> shipped: delivery
  ready --> shipped: delivery
  ready --> completed: pickup
  shipped --> completed
  pending --> cancelled
  processing --> cancelled
  ready --> cancelled
  shipped --> cancelled
  completed --> [*]
  cancelled --> [*]
```

`ready` is optional for delivery and required for pickup.

### 14.2 Payments
```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> processing
  pending --> paid
  processing --> paid
  pending --> failed
  processing --> failed
  pending --> cancelled
  processing --> cancelled
  pending --> expired
  processing --> expired
  failed --> paid: bank confirmation only
  cancelled --> paid: bank confirmation only
  expired --> paid: bank confirmation only
  paid --> partially_refunded
  partially_refunded --> refunded
  paid --> refunded
```

### 14.3 Delivery
```mermaid
stateDiagram-v2
  [*] --> not_started
  not_started --> preparing: order processing
  preparing --> ready
  preparing --> dispatched
  ready --> dispatched
  dispatched --> in_transit
  dispatched --> out_for_delivery
  in_transit --> out_for_delivery
  dispatched --> delivered
  in_transit --> delivered
  out_for_delivery --> delivered
  dispatched --> failed
  in_transit --> failed
  out_for_delivery --> failed
  failed --> in_transit
  failed --> out_for_delivery
  failed --> delivered
  failed --> returned
```

Until `dispatched` the state follows the order stage, later staff change it. `delivered` does not complete the order by itself. For pickup `ready` goes directly to `delivered`; a cancelled order has `cancelled`.

### 14.4 Returns
```mermaid
stateDiagram-v2
  [*] --> requested
  requested --> under_review
  requested --> approved
  requested --> rejected
  under_review --> approved
  under_review --> rejected
  approved --> awaiting_goods
  approved --> received
  awaiting_goods --> received
  received --> inspected
  inspected --> refund_pending
  inspected --> completed
  refund_pending --> completed
  requested --> cancelled
  under_review --> cancelled
  approved --> cancelled
  awaiting_goods --> cancelled
```

Order summary: `requested`, `in_progress`, `partially_returned`, `returned`, `rejected`.

### 14.5 Refunds
```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> processing: bank is processing or the answer is unknown
  pending --> completed
  processing --> completed
  pending --> failed
  processing --> failed
  pending --> cancelled
  completed --> [*]
```

`failed` and `cancelled` release the reserved amount.

### 14.6 Exchanges
```mermaid
stateDiagram-v2
  inspected --> replacement: replacement order
  replacement --> completed: request completed
  replacement --> credit_released: replacement cancelled
```

The replacement order goes through the usual stages; the customer cannot cancel it.

### 14.7 Notification processing
```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> sent
  queued --> captured: test channel
  queued --> skipped: turned off by the customer or channel disabled
  queued --> queued: temporary error
  queued --> failed
  failed --> queued: manual retry
```

## 15. External integrations

### 15.1 BOG and TBC sandbox
When there are no bank credentials and the environment is not production, `backend/services/payments/sandbox.js` shows a local payment page: success, decline, cancel. No request goes to a bank. `CARD_PAYMENTS_ENABLED=true` is required.

The live BOG and TBC adapters are in the code but have not been checked against a live or bank test environment: compare the addresses and fields with the bank documentation before enabling them.

### 15.2 Callback security
- Only the session number is taken from the callback; the status is checked through the bank API.
- The BOG signature is checked when `BOG_CALLBACK_PUBLIC_KEY` is set; a wrong one is rejected.
- A sandbox callback is accepted only when no live bank is configured and the environment is not production.
- A repeated callback does not apply the result twice. Only a hash and the result are stored.

### 15.3 Email, SMS and media

| Service | State | On failure |
|---|---|---|
| Resend / SMTP | Implemented; one provider at a time | Retried from the queue; no automatic switch to another provider |
| SMS | Test adapter only | The message is `skipped` or `failed`; phone verification is unavailable in production |
| Media | MongoDB | The upload returns an error, existing images are not affected |
| Google | Implemented | Email sign-in still works |

## 16. Local development setup

### 16.1 Prerequisites
- Node.js 20.19-24 and npm.
- A MongoDB replica set. Locally: `mongod --replSet rs0`, then `rs.initiate()` once.

### 16.2 Installation and start
```bash
cd backend && cp .env.example .env && npm ci && npm run dev          # http://localhost:5000
cd frontend && cp .env.example .env && npm ci && npm run dev         # http://localhost:5173
cd admin-frontend && cp .env.example .env && npm ci && npm run dev   # http://localhost:5174
```

Fill in `MONGO_URI`, `JWT_SECRET`, `STAFF_JWT_SECRET` and `STAFF_MFA_ENCRYPTION_KEY` in `.env`. The first administrator of an empty database is created like this:

```bash
cd backend
npm run migrate:roles -- --apply --confirm-db=<database>
STAFF_ADMIN_EMAIL=you@example.com STAFF_ADMIN_PASSWORD='<password>' npm run staff:provision -- --confirm-db=<database>
npm run migrate:commerce -- --apply --confirm-db=<database>
```

### 16.3 Isolated test environment
The full instructions for moving to a new computer are in [Development setup](../setup/Development_Setup_EN.md). For manual checks and browser tests there is a separate environment in the `testing/` folder. It creates a temporary database, fills it with invented data and starts all three applications on their own ports. It does not read the `.env` files, and `mongoose` opens only the database `arigato_local_test` on `127.0.0.1`, so it cannot connect to the shared database. The data disappears when it stops.

```bash
cd testing && npm ci
npm start
```

| What | Address |
|---|---|
| Store | `http://127.0.0.1:5183` |
| Panel | `http://127.0.0.1:5184` |
| Captured emails | `http://127.0.0.1:5101` |
| API | `http://127.0.0.1:5100/api` |

### 16.4 Test accounts, mailbox and sandbox payment
- Accounts use the `arigato.test` domain (administrator, manager, warehouse, content, customers). The password is printed in the terminal at start and works only in this environment.
- No email is sent: the text and codes appear on the mailbox page.
- Card payment opens the built-in sandbox page where the result is chosen.

## 17. Testing

### 17.1 Automated tests
```bash
cd backend && npm test                         # all tests
node --test test/returns.test.js               # one file
cd ../frontend && npm run build
cd ../admin-frontend && npm run build
```

Tests use the real Express application over HTTP and a temporary MongoDB (`mongodb-memory-server`). They cover authentication, 2FA, roles, confirmation, catalogue, search, stock, import, delivery, payments, returns, notifications, content, migrations, backup and the consistency of this documentation.

### 17.2 Browser tests
```bash
cd testing
npm run browser:install    # Chromium
npm test
```

The scenarios (`testing/browser`) run with Playwright in the isolated environment: every page in both languages and on different screens, checkout, sandbox payment, returns, refunds, exchange, content, settings and roles. The groups are described in [Development setup](../setup/Development_Setup_EN.md). The manual checklist is in the [release document](Arigato_Commerce_Core_Release_EN.md).

### 17.3 Test isolation and data
`backend/test/helpers.js` does not read `.env`, captures email in the console and gives every file its own database. Data is created inside the tests.

## 18. Database migrations
By default every command only prints a report (dry run), except `npm run migrate`, which needs `--dry-run`. Writing needs `--apply` and the database name in `--confirm-db`; a different database name stops the command.

| Command | What it does | Rollback |
|---|---|---|
| `npm run migrate:commerce` | Locations, delivery and payment methods, pages, questions, return reasons - only into empty collections | Clear the new collections |
| `npm run migrate:business` | Indexes and settings of analytics, CRM and marketing; replaces the automatic deletion of notifications | `--rollback`; see [Business management release](Arigato_Business_Release_EN.md#13-migration) |
| `npm run migrate:roles` | Initial roles and `roleId` | A backup |
| `npm run migrate:catalog` | SKU registry, search fields | A backup |
| `npm run migrate:legacy` | Fields of the old schema | `--rollback` |
| `npm run migrate:staff` | Old staff accounts to `staff_users` | `--rollback` |
| `npm run seed:categories`, `seed:attributes` | Initial categories and attributes | In the panel or from a backup |
| `npm run reindex:search` | Derived search fields | Not needed |

```bash
cd backend
npm run migrate:commerce                                    # report
npm run migrate:commerce -- --apply --confirm-db=<database> # write
npm run migrate:commerce -- --verify                        # check
```

Compatibility: new fields are optional and old records are read without a migration. Before `migrate:commerce` the store works with the previous configuration. The command does not change products, categories, orders or customers, so the ability to roll back an import stays.

## 19. Backup and recovery
```bash
cd backend
npm run db:backup -- --out=<folder outside git>                          # copy, check, trial restore
npm run db:backup -- --verify=<backup>                                   # check a copy
npm run db:backup -- --restore=<backup> --db=<new db> --confirm-db=<new db>
```

> A backup contains customer data and password hashes. Do not put it in git or in public storage.

- The source is only read. A restore is possible only into an empty database: it cannot overwrite existing data.
- To switch to a restored database, change `MONGO_URI`.

### 19.1 Import rollback limitations
An import can be rolled back for 30 days and only when the imported products have not changed since. Editing a product by hand or a later import removes this possibility. A stock change caused by an order is a conflict too.

### 19.2 Recovery scenarios

| Situation | What to do |
|---|---|
| A wrong import | Panel → Import History → roll back |
| A wrong page or homepage | Restore the previous version and publish |
| The new configuration is wrong | Correct it in the panel; if needed, clear the new collections to return to the old configuration |
| The database is damaged | Restore the latest backup into a new database, check it, change `MONGO_URI` |
| The new version does not work | Deploy the previous version of all three services; old code ignores the new fields |

## 20. Development deployment

```mermaid
sequenceDiagram
  participant D as Developer
  participant G as GitHub
  participant R as Render
  participant M as MongoDB
  D->>M: backup and check
  D->>M: migrate:commerce (dry-run)
  D->>G: push arigato
  D->>R: arigato-backend: Manual Deploy
  R-->>D: /api/health
  D->>R: arigato-frontend: Manual Deploy
  D->>R: arigato-admin: Manual Deploy
  D->>M: migrate:commerce --apply, --verify
  D->>R: verification
```

### 20.1 Branch strategy and GitHub
The development branch is `arigato`. `main` and `develop` are not touched. History is not rewritten (no force push). Before a commit: tests, both builds, a check for secrets.

### 20.2 Render manual deployment
1. Back up the database and run the migration dry run.
2. Make sure Auto-Deploy is off and push.
3. Deploy `arigato-backend` and wait for `/api/health`.
4. Deploy `arigato-frontend` and `arigato-admin` right after it.
5. Run `migrate:commerce -- --apply` and `--verify`. Until then a new delivery method or location cannot be added.
6. Add new permissions to roles in the panel if needed.

Order: backend first, because the new applications need the new endpoints. This release has no new required variable.

### 20.3 Post-deployment verification
- `/api/health`, the store homepage, a category, a product, cart prices.
- Panel sign-in with 2FA, the order list, settings.
- Delivery methods and locations are visible and fees match the previous ones.
- The delivery history has no new failed entries.

### 20.4 Rollback strategy
Deploy the previous commit of all three services. The database does not have to be restored: old code does not read the new collections. Exception: the old panel does not know the `ready` status, so such orders should be shipped or completed first.

## 21. Troubleshooting

| Problem | Possible reason | What to do |
|---|---|---|
| Sign-in gives `401` | Session ended, password or `JWT_SECRET` changed | Sign in again |
| `403 ACCESS_GATE_REQUIRED` | Code not entered or the browser blocks cookies | Enter the code; allow cookies |
| `503 MFA_UNAVAILABLE` | `STAFF_MFA_ENCRYPTION_KEY` is missing or wrong | Set the variable and restart |
| The 2FA code is refused | The phone clock is wrong or the code was already used | Automatic clock, next code |
| CORS error in the browser | `CLIENT_URL` or `ADMIN_URL` does not match the address exactly | Correct the variable |
| `429 RATE_LIMITED` for everyone, or private addresses in the audit log | `TRUST_PROXY` is not set or too small | The exact number is shown in System health |
| A campaign cannot be sent by email | `MARKETING_DELIVERY` or the setting is off | Both must be on; without them only in-app campaigns work |
| `Transaction numbers are only allowed on a replica set` | MongoDB is not a replica set | `rs.initiate()` or Atlas |
| No database connection | Wrong `MONGO_URI` or the IP is not allowed in Atlas | Check the address and Network Access |
| Card payment is not offered | `CARD_PAYMENTS_ENABLED`, bank credentials or the method is off | The reason is shown on the Payment methods page |
| Paid, but the order is unpaid | The callback did not arrive | Transaction → refresh bank status |
| Stock is reserved without a visible order | An unpaid order is waiting for its deadline | It is released after the deadline; checked every 5 minutes |
| `409 CONFIG_NOT_MIGRATED` | `migrate:commerce` has not run | Run the migration |
| An email did not arrive | Provider error | Delivery history: error code and retry; `npm run email:test` |
| An image did not upload | Format, size or a damaged file | JPG, PNG, WebP, GIF or AVIF up to 12 MB |
| Refreshing a page gives 404 | No Rewrite on Render | `/*` → `/index.html`, Rewrite |
| The build uses an old API | `VITE_API_URL` changed after the build | Build again |

## 22. Known limitations
- No SMS provider is connected: in production a new number cannot be verified and a new customer cannot order.
- The live bank adapters have not been checked in a bank environment; automatic refunds exist only in sandbox mode.
- Some column names of export files and some details of audit entries are only in Georgian.
- Product cost is not stored, so the panel shows no margin or profit.
- Images are stored in the database and increase its size.
- The notification queue and deadline check run inside the backend process: when a free server sleeps, the work continues after it wakes up.
- Rate limits are in the memory of one process.
- There is no courier integration: tracking numbers are entered by hand. The PDF is an order summary, not a tax document.

## 23. Future improvements

### 23.1 Scaling notes

| When | Step |
|---|---|
| Two or more backend processes | A shared store for limits and cache (for example Redis); the queue and deadlines are already safe through database locks |
| Many images | Object storage and a CDN through `mediaStorage.js` |
| Hundreds of thousands of orders | Daily totals saved in advance for analytics |
| Tens of thousands of products | A separate search service or Atlas Search |
| More email | A separate sending process on the same collections |

### 23.2 Features
- An SMS provider; live banks and automatic refunds; a courier API.
- Running the tests automatically on every push (CI).

## 24. Architecture decision records

| No. | Decision | Reason | Consequence |
|---|---|---|---|
| 1 | Extend existing models; an empty new collection means the old configuration | The site must not change before the migration | The first new record is refused before the migration |
| 2 | Money in whole tetri | Decimal errors are not acceptable | The API returns GEL, calculations use tetri |
| 3 | A separate payment ledger with a summary in the order | Several attempts and exceptions do not fit in one field | Late money is not lost |
| 4 | A callback is only a hint | A request can be forged | The status is always checked with the bank |
| 5 | Refunds with a reservation and manual confirmation | Live banks have no automatic refund here yet | Parallel requests cannot exceed the limit |
| 6 | Unpaid card and transfer orders are not processed | Goods must not leave before payment | Stock is released at the deadline |
| 7 | Return exclusions in the settings, not on the product | Changing products would make the import rollback impossible | The product schema is unchanged |
| 8 | A completed order cannot be cancelled | Cancellation hid the reason and the money of a return | The return process is used |
| 9 | An exchange is a new order with a credit | Stock, delivery and history work by one rule | The customer cannot cancel such an order |
| 10 | The notification queue is in the database, without a separate service | No extra infrastructure is needed | A delay of up to 30 seconds |
| 11 | Stock returns only at inspection | Approval does not mean the goods arrived | Stock changes once |
| 12 | Original images in a separate collection | Fast reading of public copies | Originals of private images are not kept |
| 13 | Maintenance mode only for the store | Staff must be able to work | The panel and bank callbacks keep working |
| 14 | The method does not change silently with the address | The shopper must see a price change | The unavailable method stays visible and a new one is chosen |
| 15 | The migration is idempotent and runs in one transaction | A half-applied configuration is dangerous | Running it again creates no duplicates |
| 16 | Image addresses in formatted text are relative | The API address can change | The application builds the full address when showing it |
| 17 | Analytics is calculated from orders and transactions on request | A second store of figures would disagree with the ledger | Long periods are slower; the period is limited |
| 18 | A personal offer is a kind of promo code | One place calculates every discount | The offer appears automatically and has no code to share |
| 19 | Marketing delivery is locked in the environment and in the settings | One wrong click must not send thousands of emails | Both must be turned on |
| 20 | New permissions are given to nobody but the administrator | Roles in use must not widen silently | An administrator grants them by hand |
