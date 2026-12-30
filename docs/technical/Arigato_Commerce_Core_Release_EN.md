# Commerce Core release document

| Document version | Last updated | Language |
|---|---|---|
| 1.0 | 2026-12-30 | English ([ქართული](Arigato_Commerce_Core_Release_KA.md)) |

This document describes the changes, decisions, migration and checks of this release. It is for the people who review and deploy it. Full description: [technical documentation](Arigato_Technical_Documentation_EN.md).

> The release has been checked only in the isolated environment. The shared database has not been changed and nothing has been deployed.

## Contents

- [1. Assessment and changes](#1-assessment-and-changes)
- [2. Implementation checklist](#2-implementation-checklist)
- [3. Confirmation matrix](#3-confirmation-matrix)
- [4. Decisions](#4-decisions)
- [5. Migration](#5-migration)
  - [5.1 Effect on the import rollback](#51-effect-on-the-import-rollback)
  - [5.2 Recovery](#52-recovery)
- [6. Deployment order](#6-deployment-order)
- [7. Manual checklist](#7-manual-checklist)
- [8. Scaling](#8-scaling)

## 1. Assessment and changes

| Module | Before | Now |
|---|---|---|
| Delivery | One list in the settings, cities in code | Location tree, methods, rates by location, pickup points |
| Payment | One record in the order | Transaction ledger, exceptions, bank transfer |
| Orders | Five statuses | `ready` status, separate delivery state, assignment, notes, PDF, bulk actions |
| Returns | None | Requests, inspection, refunds, exchanges |
| Notifications | Email was sent directly | Durable queue, templates, history, in-app messages |
| Content | Pages in the settings | Pages with versions, FAQ, homepage editor |
| Media | Images only from forms | Library, places of use, private images |
| Settings | Contact and rules on one page | Six sections with separate permissions |
| Customer account | Profile and orders | Overview, returns, notifications, email change, order again |

## 2. Implementation checklist

| Part | State | Check |
|---|---|---|
| Delivery configuration | Done | `delivery.test.js`, browser |
| Payment methods and transactions | Done | `commercePayments.test.js`, browser |
| Order lifecycle | Done | `orders.test.js`, browser |
| Returns, refunds, exchanges | Done | `returns.test.js`, browser |
| Notifications | Done | `accountCenter.test.js`, browser |
| Content, settings, media | Done | `content.test.js`, browser |
| Customer account | Done | `accountCenter.test.js`, browser |
| Migration | Done | `migrateCommerce.test.js`; not run on the shared database |
| Documentation | Done | `docs.test.js` |
| Live bank, SMS, courier | Not included | Needs contracts and keys |

## 3. Confirmation matrix
The server decides the level (`backend/services/confirmation.js`).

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
| `store-settings-section-update` | Dialog for features and maintenance |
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

No confirmation: `admin-auth-logout`, `product-create`, `product-update`, `category-create`, `category-update`, `brand-create`, `brand-update`, `banner-create`, `banner-update`, `campaign-create`, `campaign-update`, `promo-code-create`, `promo-code-update`, `bundle-create`, `bundle-update`, `shipping-method-create`, `shipping-method-update`, `shipping-location-create`, `shipping-location-update`, `pickup-location-create`, `pickup-location-update`, `return-reason-create`, `return-reason-update`, `faq-create`, `faq-update`, `product-sku-generate`, `inventory-threshold-update`, `inventory-settings-update`, `product-import-validate`, `category-reorder`, `image-upload`, `review-moderate`, `order-shipping-update`, `order-assign`, `order-note-create`, `order-bulk-assign`, `transaction-sync`, `return-note-create`, `return-exchange-quote`, `admin-notification-read`, `notification-template-update`, `notification-template-preview`, `notification-delivery-retry`, `page-create`, `page-update`, `homepage-update`, `media-upload`, `media-update`, `media-status-update`, `store-settings-update`.

## 4. Decisions
The architecture decision record is kept in one place: [technical documentation, chapter 24](Arigato_Technical_Documentation_EN.md#24-architecture-decision-records).

## 5. Migration
```bash
cd backend
npm run db:backup -- --out=<folder outside git>
npm run migrate:commerce                                    # report, nothing is written
npm run migrate:commerce -- --apply --confirm-db=<database>
npm run migrate:commerce -- --verify
```

- Only empty collections are filled: locations, delivery and payment methods, pages, questions, return reasons. The values come from the current settings.
- Everything is written in one transaction: completely or not at all. Running it again is safe.
- `--with-transactions` creates transactions from the existing payment data of earlier orders and marks their origin. It is optional and does not invent payments.
- Until the migration the site works with the previous configuration.

### 5.1 Effect on the import rollback
The migration does not change products, categories, brands or attributes, so an existing import can still be rolled back until its deadline. For that reason return exclusions are kept in the settings, not on products. The possibility is still lost if an imported product is edited, sold or its stock is changed.

### 5.2 Recovery

| Situation | Step |
|---|---|
| The migration stopped with an error | Nothing was written; fix the reason and repeat |
| The new configuration is wrong | Correct it in the panel |
| You need the previous configuration | Clear the new collections (`delivery_locations`, `delivery_methods`, `payment_methods` and others); make a backup first |
| Roll back the code | Deploy the previous version of all three services; finish `ready` orders first |

## 6. Deployment order
1. Backup and the migration report.
2. Push, then `arigato-backend` and a check of `/api/health`.
3. `arigato-frontend` and `arigato-admin`.
4. Apply and verify the migration.
5. Review the settings and give roles the permissions they need.

> After deployment new customers receive a welcome email at registration. If you do not want it, turn that template off in the panel.

## 7. Manual checklist

| No. | Where | What to check | Expected result |
|---|---|---|---|
| 1 | Store | Registration, phone verification | The account is created, the number is verified |
| 2 | Store | Change the address from Tbilisi to a region | Price and time change |
| 3 | Store | A pickup order paid on receipt | No address is asked, the order is created |
| 4 | Store | Card payment: decline, then success | The order is paid, two attempts are visible |
| 5 | Panel | Confirm a bank transfer with a password | The order is paid, the customer has an email |
| 6 | Panel | An order through all stages | The status and tracking are visible in the store |
| 7 | Both | Return: request, inspection, refund | Stock grows once, money is refunded once |
| 8 | Both | Exchange for a more expensive product | A new order with the difference |
| 9 | Panel | Edit a template and look at the next email | The new text on the mailbox page |
| 10 | Panel | Page draft, publish, restore | The store changes only on publishing |
| 11 | Panel | Move a homepage section | The order changes in the store |
| 12 | Panel | Maintenance mode | The store is closed, the panel works |
| 13 | Panel | Sign in with a limited role | Only permitted sections are visible |
| 14 | Both | Phone width and English | The page fits, texts are translated |

## 8. Scaling
One backend process needs no extra services. Notifications, deadlines and stock are protected by locks in the database, so two processes do not do the same work twice. Before using two processes, rate limits need a shared store. Other steps: [technical documentation, chapter 23](Arigato_Technical_Documentation_EN.md#23-future-improvements).
