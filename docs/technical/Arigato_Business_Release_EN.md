# Business management release document

| Document version | Last updated | Language |
|---|---|---|
| 1.0 | 2026-12-31 | English ([ქართული](Arigato_Business_Release_KA.md)) |

This document describes analytics, customer relationship management (CRM), marketing, background jobs and monitoring: the rules, the formulas, the migration and the checks. It is for the people who develop, review and deploy the release. The rest of the platform: [technical documentation](Arigato_Technical_Documentation_EN.md). For staff: [panel guide](../user/Arigato_Admin_User_Guide_EN.md).

> The release has been checked only in the isolated environment. The shared database has not been changed and nothing has been deployed.

## Contents

- [1. Architecture](#1-architecture)
- [2. Analytics](#2-analytics)
  - [2.1 Definitions](#21-definitions)
  - [2.2 Periods and comparison](#22-periods-and-comparison)
  - [2.3 Export](#23-export)
- [3. CRM](#3-crm)
  - [3.1 Segmentation rules](#31-segmentation-rules)
- [4. Marketing](#4-marketing)
  - [4.1 Consent](#41-consent)
  - [4.2 Promotions and personal offers](#42-promotions-and-personal-offers)
  - [4.3 Abandoned carts and product alerts](#43-abandoned-carts-and-product-alerts)
  - [4.4 Campaigns](#44-campaigns)
  - [4.5 Delivery is locked twice](#45-delivery-is-locked-twice)
- [5. Message delivery](#5-message-delivery)
- [6. Background jobs](#6-background-jobs)
- [7. Monitoring and logs](#7-monitoring-and-logs)
- [8. Unpaid orders without a deadline](#8-unpaid-orders-without-a-deadline)
- [9. Proxy and client address](#9-proxy-and-client-address)
- [10. Data model](#10-data-model)
- [11. Settings](#11-settings)
- [12. Permissions and audit](#12-permissions-and-audit)
- [13. Migration](#13-migration)
  - [13.1 Notifications of the previous version](#131-notifications-of-the-previous-version)
  - [13.2 Rollback and compatibility](#132-rollback-and-compatibility)
- [14. Deployment order](#14-deployment-order)
- [15. Manual checklist](#15-manual-checklist)
- [16. Known limitations](#16-known-limitations)

## 1. Architecture

```mermaid
flowchart LR
  subgraph Apps
    S[Store]
    A[Administration panel]
  end
  subgraph Backend[Backend, one process]
    API[API: permissions, audit, limits]
    AN[Analytics]
    CRM[CRM: tags, segments, notes]
    MK[Marketing: consent, offers, campaigns]
    J[Background jobs]
    Q[Message queue]
  end
  DB[(MongoDB)]
  P[Email and SMS providers]
  S --> API
  A --> API
  API --> AN
  API --> CRM
  API --> MK
  MK --> CRM
  J --> MK
  J --> Q
  MK --> Q
  AN --> DB
  CRM --> DB
  MK --> DB
  Q --> DB
  Q -->|transactional| P
  Q -->|marketing: only when unlocked twice| P
```

- Existing modules were extended, not replaced: personal offers use the promo code model and `services/pricing.js`; campaigns use the same message queue as orders.
- Every figure is calculated in the database when it is asked for. There is no separate analytics store, so figures cannot differ from orders and transactions.
- No new infrastructure is needed.

## 2. Analytics
The code is in `backend/services/analytics`. The definitions are in one file, `definitions.js`; the panel and the export use the same functions.

### 2.1 Definitions
A **sale** is an order that is not cancelled and whose money has been received. An order paid on receipt becomes a sale after delivery.

| Indicator | Formula | Date used |
|---|---|---|
| Orders | All orders | Order date |
| Gross sales | Sum of price × quantity of the sold items, before discounts, without delivery | Order date |
| Discounts | Bundle discounts + promo codes and offers | Order date |
| Refunded goods | Item part of the completed refunds of these orders | Order date |
| Net sales | Gross sales - discounts - exchange credit - refunded goods | Order date |
| Delivery income | Delivery price of the sold orders | Order date |
| Amount received | Paid transactions | Payment date |
| Amount refunded | Completed refunds | Refund date |
| Awaiting payment | Not cancelled orders whose money has not arrived | Order date |
| Average order | Total of the sold orders / number of sold orders | Order date |
| Payment success rate | Successful / finished attempts | Attempt date |
| First-time buyer | The first purchase ever falls in the period | Order date |
| Returning buyer | Bought in the period and also before it | Order date |
| Repeat purchase rate | Buyers with two or more purchases / all buyers, whole history | - |
| Historical lifetime value | Average amount already spent by one buyer. It is not a forecast | - |
| Inactive customer | Bought before, but not within the period from the settings (180 days) | - |
| Return rate | Returned units / sold units | Order date |

- Net sales and the amount received differ on purpose: one follows the order, the other follows the money.
- Profit and margin are not shown, because the platform does not store the cost of goods.
- Sandbox payments are counted in a test environment, and the page says so.
- An order keeps the category and brand of its items from the moment of purchase. Older orders use the current ones of the product.

### 2.2 Periods and comparison
Days are counted in Tbilisi time, amounts are in GEL. Ready periods: today, yesterday, last 7 and 30 days, this month, previous month, this year; a custom period is at most 10 years. The comparison is with the previous period of the same length; a month and a year are compared with the same part of the previous month or year. A change of a percentage is shown in points.

### 2.3 Export
CSV and XLSX, at most 20,000 rows, 20 files in 5 minutes. The file uses the same filters as the page. The export needs `analytics.export` and the permission of that report. Names and emails are included only with `customers.view`. A text that starts like a formula is written as plain text. Every export is recorded in the audit log.

## 3. CRM

| Part | What it does | Protection |
|---|---|---|
| Customer card | Contacts, purchase figures, categories and brands, tags, segments, consent, returns, offers, recent messages, notes | Each part needs its own permission |
| Tags | Colour labels for one or several customers | A used tag is not deleted; bulk assignment asks for the previewed number |
| Segments | A rule or a manual list | A segment in use is not deleted; parallel editing is detected |
| Notes | Internal text about a customer | Only the author edits; the earlier text stays in the history; the text is not written to the audit log |

Customers never see tags, segments or notes: these fields are not returned by any store endpoint.

### 3.1 Segmentation rules
A segment has up to 10 rules joined with AND or OR. It is calculated again each time it is used, so a stored number is only for display. Seven segments are created by the migration: new, first-time, returning, loyal, VIP, inactive and without purchases. Their limits can be changed.

| Rule | Conditions |
|---|---|
| Registration date; days since registration | After, before; at least, at most |
| Number of purchases, purchase value, average order | At least, at most; the number also exactly |
| Days since the last purchase, average days between purchases | At least, at most |
| Purchased category (with subcategories), purchased brand | One of, none of |
| Tag, city, region | One of, none of |
| Account status, marketing consent | Equals; one of, none of |

Only the listed fields and conditions are accepted. A database operator in a rule is refused.

## 4. Marketing

### 4.1 Consent
Sending needs two consents: a channel (account, email, SMS) and a topic (promotions, back in stock, price drops). Nothing is ticked in advance and nothing is concluded from older settings or behaviour. For every change the date, source, language and text version are stored in `consent_records`, which only grows.

- The customer changes consent in the profile. A product alert asks for the missing channel in place.
- Every marketing email has a signed unsubscribe link. It turns off one channel and opens nothing else. The page asks for a click, because mail services open links by themselves.
- Consent is checked twice: when a message is queued and again right before sending.
- Order, payment, return and security messages do not depend on marketing consent.

### 4.2 Promotions and personal offers
A promo code can now also have a title, products, categories, brands, a minimum quantity, first order only, customers and segments, automatic use, priority and combination rules. An existing code works exactly as before.

- One code is entered by the customer. Automatic promotions are added by priority; a promotion that cannot be combined stays alone.
- The discount is shared only between the matching items, so a later refund subtracts it correctly.
- The limit per customer and "first order only" also hold when two orders are placed at the same moment: the record in `promo_claims` makes them wait for each other. A cancelled order gives the use back.
- A personal offer is a hidden code for selected customers or segments. Another person who enters it gets the same answer as for a wrong code.

### 4.3 Abandoned carts and product alerts

| Automation | When | Limits |
|---|---|---|
| Abandoned cart | The cart of a signed-in customer has not changed for 4 hours and there was no order | At most 2 reminders, 24 hours apart |
| Back in stock | The product or variant was unavailable and became available | Once per request |
| Price drop | The price is at least 5% lower than on the day of the request | Once per request |

A guest cart is not stored on the server, so it is not followed. "Recovered" means that the customer ordered after the cart was marked; it does not prove that the reminder was the reason.

### 4.4 Campaigns

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> scheduled
  draft --> processing: send now
  scheduled --> processing: time has come
  scheduled --> paused
  processing --> paused
  paused --> scheduled
  paused --> processing
  processing --> completed
  processing --> failed
  scheduled --> cancelled
  processing --> cancelled
  paused --> cancelled
```

- Before sending, the panel shows how many people will receive the message. If that number changed meanwhile, sending is refused and the preview is repeated.
- Customers are processed in parts and each one is recorded once, so a restart does not send a second message.
- One customer gets at most 3 marketing messages in 7 days from all campaigns and automations together.
- **Accepted** means that the provider took the message. Reading and clicks are not measured. **Conversion** is a paid order within 7 days after the message; it shows a coincidence in time, not a proven cause.

### 4.5 Delivery is locked twice
A marketing email or SMS leaves the server only when both are true: `MARKETING_DELIVERY=enabled` on the server and "External delivery" in the settings. Both are off by default. Messages in the account need the "In account" channel, which is also off by default. Until then campaigns can be prepared but not sent.

## 5. Message delivery
States: queued → processing → accepted, or retry → processing, or failed, or skipped.

- A temporary error (timeout, network, provider limit) is repeated after 1, 4, 16 minutes and so on, at most 6 hours, at most 5 attempts.
- A permanent error (wrong address, rejected sender, missing configuration) is not repeated automatically.
- Staff with the retry permission can repeat a failed message, at most 5 times. Expired codes are never sent again.
- When the provider reports a limit, the whole channel waits. Marketing uses only what is left of the limit per minute after order messages; messages in the account do not use that limit.
- The log and the history hold a masked recipient, never the text or a code.

## 6. Background jobs
Jobs run inside the backend. The schedule and a lock are in the `job_states` collection: two processes cannot run the same job at once, and after a restart or sleep a missed job runs at the first check.

| Job | Every | Work |
|---|---|---|
| `order-expiry` | 5 minutes | Cancels unpaid orders after their deadline and releases stock |
| `notification-outbox` | 30 seconds | Sends queued messages |
| `notification-cleanup` | 24 hours | Deletes in-app notifications older than the setting |
| `cart-recovery` | 10 minutes | Finds abandoned and recovered carts, queues reminders |
| `product-alerts` | 5 minutes | Checks stock and prices for alerts |
| `campaign-dispatch` | 1 minute | Starts scheduled campaigns and queues the next part |

Every job can be repeated safely. While a free server sleeps, nothing runs.

## 7. Monitoring and logs
- `GET /api/health` is public and only says that the server is running.
- The System health page (`system.view`) shows the database, jobs, messages, banks, errors, version and proxy. It never returns secret values.
- The log has one JSON line per event: errors, slow requests (over 2 seconds), failed jobs and campaigns. Each answer has an `X-Request-Id`, which is also in the log. The log has no body, query, token, email or phone.

## 8. Unpaid orders without a deadline
Orders from an older version may have no `reservationExpiresAt`, so the expiry job does not touch them. They are never cancelled automatically.

1. Open Orders and set the filter Payment deadline to "No deadline or overdue".
2. For a card payment open the transaction and refresh the status at the bank.
3. If the money arrived, the order continues normally.
4. If not, contact the customer or cancel the order by hand. Stock returns once, if it was reserved.

## 9. Proxy and client address
The rate limits and the audit log use the client address. Behind a proxy it comes from `X-Forwarded-For`, which a visitor can also write by hand. `TRUST_PROXY` therefore takes a number of trusted proxies (1-10) or their addresses. `true` is refused.

- For Render start with `TRUST_PROXY=1`, open System health and compare "Your address as the server sees it" with your real address.
- If it shows a private address (10.x, 172.16-31.x, 192.168.x), one more proxy is in front: increase the number by one and look again.
- Do not set a number that is higher than needed: then a visitor could choose the address.

## 10. Data model

| Collection | Holds | Important indexes |
|---|---|---|
| `customer_tags` | Tags | `name` unique |
| `customer_segments` | Segments and rules | `name` unique, `key` unique |
| `customer_notes` | Internal notes | `user + archivedAt + createdAt` |
| `consent_records` | Consent history | `user + at` |
| `cart_recoveries` | Abandoned carts | `user + cartUpdatedAt` unique |
| `product_alerts` | Back-in-stock and price alerts | One active alert for a customer, product, variant and kind |
| `marketing_campaigns` | Campaigns | `status + scheduledAt` |
| `campaign_recipients` | Who a campaign was queued for | `campaign + user` unique |
| `marketing_templates` | Campaign templates | `name` unique |
| `promo_claims` | Lock for codes limited per customer | `_id` is the code and the customer |
| `job_states` | Schedule, lock and result of jobs | `_id` is the name of the job |

New optional fields: `users` (`crm.tags`, `marketingConsent`, `cartUpdatedAt`), `orders` (category, brand and discount of an item, `discounts.promotions`), `promocodes` (rules), `notification_deliveries` (category, campaign, attempts), `storesettings` (`communications`, `crm`, `marketing`).

## 11. Settings

| Setting | Default | Limits |
|---|---|---|
| Attempts, first pause, messages per minute | 5, 1 minute, 60 | 1-10, 1-60, 1-600 |
| In-app notifications are kept | 365 days | 30-1825 |
| Customer is inactive after | 180 days | 30-1095 |
| External delivery, account, SMS | Off | - |
| Email channel | On, but external delivery is off | - |
| Abandoned cart, back in stock, price drop | Off | - |
| Cart is abandoned after; reminders; interval | 240 minutes; 2; 24 hours | 30-10080; 1-5; 1-336 |
| Price drop | 5% | 1-90 |
| Messages per customer in 7 days | 3 | 1-20 |
| Conversion window | 7 days | 1-60 |
| Customers in one part | 100 | 10-500 |

## 12. Permissions and audit
There are four new modules: Analytics, CRM, Marketing and System; the settings have two new permissions, for message delivery and for marketing. All are in the [permission matrix](Arigato_Technical_Documentation_EN.md#67-rbac). The administrator has them at once. **No other role receives them automatically**: an administrator adds them by hand.

- Routine work does not ask for a password. Sending, scheduling, resuming and cancelling a campaign, bulk tags and deletion show a confirmation with the number of recipients.
- Exports, sending, scheduling, the customer card and System health are marked as sensitive, so giving them to a role asks for a password.
- Every change and export is in the audit log. The text of a note, codes, tokens and full addresses are not.

## 13. Migration
```bash
cd backend
npm run db:backup -- --out=<folder outside git>
npm run migrate:business                                    # report, nothing is written
npm run migrate:business -- --apply --confirm-db=<database>
npm run migrate:business -- --verify
```

- It creates the new collections and indexes, adds the seven segments and removes the automatic deletion index of notifications.
- It does not change orders, customers, products, promo codes, notifications, roles or settings and gives consent to nobody.
- Before writing it checks duplicates that would prevent a unique index. If there is a problem, nothing is written. Running it again is safe.
- Products are not touched, so an existing import can still be rolled back until its deadline.

### 13.1 Notifications of the previous version
Notifications of the previous version have no `audience` field and stay as they are. A customer sees their own ones under "Older notifications"; they are never sent again.

The previous version has an index that deletes every notification 365 days after creation, including these. The migration removes it. After that a daily job deletes only notifications of the current format, by the period in the settings. System health shows how many records are past the period and, until the migration, the date from which the old index would start deleting.

### 13.2 Rollback and compatibility

| Situation | Step |
|---|---|
| The migration stopped | Correct the reason and run it again |
| Return to the previous code | Deploy the previous version of all three services. New fields and collections do not disturb it |
| Undo the migration | `npm run migrate:business -- --rollback --confirm-db=<database>` removes unchanged initial segments and returns the deletion index. New collections stay |
| Promotions with the new rules | Turn them off before returning to the previous code: it does not know the restrictions |

> The previous code creates the deletion index again when it starts. After such a return run the migration once more, before the date shown in System health.

## 14. Deployment order
1. Make a backup and look at the migration report.
2. Deploy `arigato-backend` and check `/api/health`. At its start it creates the missing indexes itself.
3. Deploy `arigato-frontend` and `arigato-admin`.
4. Apply and verify the migration.
5. Open System health: jobs, proxy, messages.
6. Give roles the permissions they need. Leave `MARKETING_DELIVERY` empty.

## 15. Manual checklist

| No. | Where | What to check | Expected result |
|---|---|---|---|
| 1 | Panel | Analytics → Sales, last 30 days, table view, CSV | The page, table and file have the same figures |
| 2 | Panel | Analytics with an analyst account | No names or emails; other sections are closed |
| 3 | Panel | Customer card: tag and note | No password; the customer does not see them |
| 4 | Panel | New segment, preview, save | The number of customers is shown before saving |
| 5 | Store | Profile → Subscriptions | Nothing is ticked for a new customer |
| 6 | Store | An unavailable product → notify me | A channel must be chosen; the alert is in the profile |
| 7 | Store | Profile → My offers → use in the cart | The discount has its own line |
| 8 | Panel | Campaign: draft, count, send | Only customers who agreed receive it |
| 9 | Panel | Campaign: schedule, pause, resume, cancel | The state changes; nothing is sent after cancelling |
| 10 | Mailbox | "Run marketing jobs" button | A cart reminder appears for a customer who agreed |
| 11 | Panel | Delivery history → retry a failed email | It is sent once |
| 12 | Panel | System health | All jobs are OK |
| 13 | Both | Dark mode, English, phone width | Orange buttons have white text; nothing overflows |

## 16. Known limitations
- Reading of messages, clicks and reasons of a purchase are not measured.
- Profit is not shown without the cost of goods.
- Guest carts are not followed.
- Segments and reports are calculated when they are opened. This suits tens of thousands of orders; for much larger data stored daily totals will be needed.
- Jobs stop while a free server sleeps, so a scheduled campaign can start late.
- Marketing texts, consent wording and policies need a legal review before real use.
