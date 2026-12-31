# Arigato administration panel user guide

| Document version | Last updated | Language |
|---|---|---|
| 1.1 | 2026-12-31 | English ([ქართული](Arigato_Admin_User_Guide_KA.md)) |

This guide is for staff who work in the administration panel. No technical knowledge is needed. The data in the screenshots is invented. Technical details: [technical documentation](../technical/Arigato_Technical_Documentation_EN.md).

Each chapter says where the section is and which permission it needs. If you do not see a button or section, your role does not have that permission. Permission names are given as they appear on the role page.

> The panel is available in both languages. Text that you enter yourself, some columns of export files and some audit details stay in Georgian.

In the field tables "Yes" marks a required field.

## Contents

- [1. Staff login](#1-staff-login)
- [2. MFA enrolment](#2-mfa-enrolment)
- [3. Trusted devices](#3-trusted-devices)
- [4. Recovery codes and account security](#4-recovery-codes-and-account-security)
- [5. Navigating the administration portal](#5-navigating-the-administration-portal)
  - [5.1 Security confirmations](#51-security-confirmations)
- [6. Categories and subcategories](#6-categories-and-subcategories)
- [7. Category attributes and inheritance](#7-category-attributes-and-inheritance)
- [8. Product creation and editing](#8-product-creation-and-editing)
- [9. Variants and SKUs](#9-variants-and-skus)
- [10. Product images and media library](#10-product-images-and-media-library)
- [11. Inventory and stock movements](#11-inventory-and-stock-movements)
- [12. Product import and export](#12-product-import-and-export)
- [13. Import history and rollback restrictions](#13-import-history-and-rollback-restrictions)
- [14. Delivery region configuration](#14-delivery-region-configuration)
- [15. Delivery methods and rates](#15-delivery-methods-and-rates)
- [16. Pickup locations](#16-pickup-locations)
- [17. Payment method configuration](#17-payment-method-configuration)
- [18. Transactions](#18-transactions)
- [19. Orders and status transitions](#19-orders-and-status-transitions)
- [20. Staff order assignment](#20-staff-order-assignment)
- [21. Delivery tracking](#21-delivery-tracking)
- [22. Order documents](#22-order-documents)
- [23. Return requests](#23-return-requests)
- [24. Refund operations](#24-refund-operations)
- [25. Exchanges](#25-exchanges)
- [26. Notifications](#26-notifications)
- [27. Notification templates](#27-notification-templates)
- [28. Delivery history](#28-delivery-history)
- [29. Customers](#29-customers)
  - [29.1 Reviews](#291-reviews)
- [30. Promotions and promo codes](#30-promotions-and-promo-codes)
- [31. Banners](#31-banners)
- [32. Homepage management](#32-homepage-management)
- [33. Static page management](#33-static-page-management)
- [34. FAQ management](#34-faq-management)
- [35. System settings](#35-system-settings)
- [36. Staff management](#36-staff-management)
- [37. Roles and permissions](#37-roles-and-permissions)
- [38. Audit log](#38-audit-log)
- [39. Common errors](#39-common-errors)
- [40. Frequently asked questions](#40-frequently-asked-questions)
- [41. Analytics](#41-analytics)
- [42. Customer card, tags and segments](#42-customer-card-tags-and-segments)
- [43. Marketing](#43-marketing)
  - [43.1 Personal offers](#431-personal-offers)
  - [43.2 Campaigns](#432-campaigns)
  - [43.3 Abandoned carts and product alerts](#433-abandoned-carts-and-product-alerts)
- [44. System health](#44-system-health)

## 1. Staff login
![Panel sign-in page](images/admin-en/login.webp)

**Where:** the panel address you receive from an administrator. **Permission:** an active account with an active role.

1. If the page asks for an access code, enter the shared code. It lasts 12 hours.
2. Enter your email and password and press "Sign in".
3. Enter the 6-digit code from your authenticator application.
4. At the first sign-in or after a password reset, set a new password: at least 8 characters with an upper case letter, a lower case letter and a digit.

**Result:** the panel opens with your permissions. The session lasts 12 hours.

> There is no password recovery page in the panel: ask an administrator if you forget it.

## 2. MFA enrolment
**Where:** it starts at your first sign-in and is mandatory for everyone.

1. Install an authenticator application on your phone (for example Google Authenticator or Microsoft Authenticator).
2. Request a code by email and enter it (valid for 10 minutes), or use the one-time code from an administrator (24 hours).
3. Scan the QR code with the application and enter the 6 digits it shows.
4. Keep the 10 recovery codes in a safe place. They are not shown again.

**Result:** every later sign-in needs the password and a code.

> Do not keep the recovery codes on the same phone and do not send them to anyone.

## 3. Trusted devices
**Where:** tick the option to remember the device when you enter the code; the list is in your profile → "Trusted devices".

- In a remembered browser you need only the password for up to 30 days. The period is not extended.
- To cancel, use the button next to the device or "Revoke all devices".
- The list is cleared automatically when the password or authenticator changes.

> Do not remember a shared computer. Sensitive actions still ask for a password on a remembered device.

## 4. Recovery codes and account security
![Profile and security](images/admin-en/profile.webp)

**Where:** your profile (your name in the menu). **Permission:** none, everyone manages their own profile.

| Action | How | What happens |
|---|---|---|
| Change password | Current password and the new one | Other sessions and trusted devices are cancelled |
| Change authenticator | Password and current code, then a new QR code | The old one works until the new one is confirmed |
| New recovery codes | Password and code | The old codes stop working |

Lost your phone? At sign-in choose "Use a recovery code". Each code works once. If you have lost the codes too, an administrator can reset your 2FA: [36. Staff management](#36-staff-management).

## 5. Navigating the administration portal
![Dashboard](images/admin-en/dashboard.webp)

| Group | Sections |
|---|---|
| Dashboard | Summary numbers and quick links, Analytics |
| Commerce | Orders, Transactions, Returns and refunds, Payment methods, Delivery methods, Delivery locations, Pickup locations |
| Catalog | Products, Categories, Brands, Inventory, Import and export |
| Customers | Customers, Segments and tags, Marketing, Reviews |
| Promotions and content | Homepage, Banners, Campaigns, Promo codes, Bundles, Pages, FAQ, Media library |
| Communications | Notifications, Notification templates, Delivery history |
| Administration | System settings, Staff, Roles and permissions, Audit log, System health |

- Change the language with the "EN" or „ქარ" button in the top bar; the dark theme is next to it.
- The bell shows new notifications: [26. Notifications](#26-notifications).
- List filters are kept in the address: they survive a refresh and the link can be shared.
- On a phone open the menu with the "Menu" button.

### 5.1 Security confirmations
Some actions ask for an additional confirmation.

| What you see | When |
|---|---|
| A warning window | Deleting, cancelling or turning off something that affects the store or a customer |
| A password window | Refunds, manual payment confirmation, exchange orders, resetting a staff password, granting sensitive permissions or roles, changes to an administrator account |
| Password and authenticator code | Changing your authenticator, new recovery codes, resetting the 2FA of another staff member |

The password covers only that one action.

## 6. Categories and subcategories
![Category tree](images/admin-en/categories.webp)

**Where:** Catalog → Categories. **Permission:** Categories: View, Create, Edit, Delete, Activate, Deactivate, Manage navigation.

| Field | Required | Note |
|---|---|---|
| Name (KA) | Yes | Must be unique on its level |
| Name (EN), Description | No | Georgian is shown when there is no translation |
| Parent category | No | Empty means a root category |
| Active | No | An inactive category hides its subcategories too |
| Icon, Image | No | Shown on the homepage card |
| Show in Catalog, sort order | No | The "Catalog" menu of the store |
| Show on Homepage, sort order | No | "Popular Categories"; independent of the menu |
| Search synonyms | No | Words that also find the category; not shown in the store |

1. Press Add, fill in the fields and save.
2. Change the order in the tree by dragging or with the arrows.

**Result:** an active category appears in the store at once.

**Restriction:** a category with products or subcategories cannot be deleted - move them first or make the category inactive.

## 7. Category attributes and inheritance
**Where:** the category form → Attributes and Filters. **Permission:** View attributes, Manage attributes, Activate and deactivate attributes, Manage filters, Manage product cards.

An attribute is a question about a product, for example "Storage" or "Color". A subcategory receives the attributes of its parent automatically.

| Field | Required | Note |
|---|---|---|
| Name (KA) | Yes | EN is optional |
| Identifier | Yes | Used in import files; cannot be changed after saving |
| Data type | Yes | Text, Number, Yes / No, Single selection, Multiple selection, Numeric range |
| Available values | For selections | A list in two languages |
| Measurement unit, Minimum, Maximum | No | For numeric types |
| Shown in filters, Searchable, Shown on the product page, Shown on product cards | No | Where it appears in the store |
| Attributes shown on a card | No | 1-5; empty means same as the parent |

**Result:** the form shows a preview of the filter and the card. The change applies when the category is saved.

**Restriction:** for an inherited attribute only the display settings can be changed here. If a change affects products that are already filled in, the panel shows how many and asks for confirmation; product data is not deleted.

## 8. Product creation and editing
![Product list](images/admin-en/products.webp)

**Where:** Catalog → Products → "New product". **Permission:** Products: Create, Edit, and separately Change price, Change stock, Manage images, Manage variants, Manage SKU, Manage attribute values, Activate.

| Field | Required | Note |
|---|---|---|
| Name (KA) | Yes | EN is optional |
| Category | Yes | Decides which attributes are asked |
| Current price | Yes | In GEL |
| Old price and "On sale" | No | The old price is shown crossed out |
| Quantity in stock | No | Empty means the quantity is not tracked |
| SKU | No | Empty means a code is assigned automatically |
| Brand, condition, warranty, description | No | |
| Category attributes | Depends on the category | Enter only verified information |
| Key benefits, related products | No | |
| Visible in the store | No | Off means the product is hidden |

**Result:** a visible product appears in the catalogue and search at once.

**Impact:** a price change does not affect earlier orders. A shopper who is at checkout is asked to confirm the new price.

> Hide a product that is temporarily not for sale instead of deleting it. Deletion is permanent and removes the reviews too.

## 9. Variants and SKUs
**Where:** the product form → "Variants". **Permission:** Manage variants; a new variant also needs Change price.

1. Turn variants on and add an attribute, for example Color.
2. Give every variant a value, price, stock and, if you like, images.
3. Leave the SKU empty or press "Generate".

**Result:** the shopper chooses a variant before adding the product to the cart. The price and stock of the product come from its variants.

**Restriction:** a SKU is unique in the whole store.

## 10. Product images and media library
![Media library](images/admin-en/media.webp)

**Where:** the product form → "Images"; the library: Marketing and content → Media library. **Permission:** Manage images; Media library: View, Upload, Edit, Archive, Delete.

- Formats: JPG, PNG, WebP, GIF or AVIF up to 12 MB. The system prepares two sizes itself.
- The first image is the main one; change the order by dragging.
- From library chooses an image that is already uploaded.
- In the library you can set the description (ALT), name and folder and see where an image is used.

**Restriction:** an image in use cannot be deleted: first remove it from the places the panel lists. An archived image is no longer offered for selection but stays on existing pages.

## 11. Inventory and stock movements
![Inventory](images/admin-en/inventory.webp)

**Where:** Catalog → Inventory. **Permission:** Inventory: View, Adjust stock, Manage tracking, Manage thresholds, View history, Export (CSV).

| Column | Meaning |
|---|---|
| On hand | How many are in the warehouse |
| Reserved | Held for unpaid or unprocessed orders |
| Available | What can be bought: on hand minus reserved |

1. Find the product and click its row or press Adjust stock. The action buttons stay on the right while you scroll the table sideways.
2. Choose the type (Increase, Decrease, Set exact quantity, Inventory correction, Damaged stock, Other adjustment), the quantity and a reason.
3. Check the new quantity and confirm.

**Result:** the store uses the new quantity at once. History records who, when, why and the change.

**Restriction:** the quantity cannot be below the reserved stock. After Stop tracking, sales are not limited by quantity. The store-wide low stock threshold and the threshold of one product are changed separately.

## 12. Product import and export
![Import and export](images/admin-en/import-export.webp)

**Where:** Catalog → Import and export. **Permission:** Import or Export; every change in the file also needs its own permission (price, SKU, stock).

1. Download the template or an export of the current catalogue.
2. Fill in the file: XLSX with three sheets (Products, Variants, Specifications) or CSV.
3. Upload it, choose the mode and press Check file. Nothing changes at this step.
4. Review the new, updated, unchanged and invalid rows, then press Run import.

| Mode | What it does |
|---|---|
| Create only | An existing product is reported as an error |
| Update only | A new product is reported as an error |
| Create or update | Both |

An empty cell changes nothing; `[CLEAR]` empties a field; stock changes only through the `stock_adjustment` column.

**Restriction:** 5 MB and 2,000 rows. A file with errors is not run. An import never deletes anything.

## 13. Import history and rollback restrictions
**Where:** Import and export → Import History. **Permission:** Import history; Roll back an import. You always see your own imports.

Roll back import restores the previous values and deactivates the products that were added.

> A rollback is possible for 30 days and only if none of the imported products has changed since. Editing a product, adjusting stock, an order or a new import removes this possibility. The panel shows what has changed.

## 14. Delivery region configuration
![Delivery locations](images/admin-en/delivery-locations.webp)

**Where:** Commerce → Delivery locations. **Permission:** Delivery locations: View, Create, Edit, Delete, Activate, Deactivate.

Locations have four levels: country, region, city, district or municipality.

| Field | Required | Note |
|---|---|---|
| Type | Yes | Chosen at creation |
| Belongs to | Except a country | The parent location |
| Name (KA) | Yes | EN is optional |
| Code | No | Empty means automatic; cannot be changed later |
| Delivery is available | No | Off means there is no delivery there |
| Display order, Active | No | An inactive location is not in the address list |

**Impact:** turning delivery off for a region affects all its cities. Addresses in earlier orders do not change.

**Restriction:** a location in use cannot be deleted - make it inactive.

## 15. Delivery methods and rates
![Delivery method form](images/admin-en/delivery-method.webp)

**Where:** Commerce → Delivery methods. **Permission:** Delivery methods: View, Create, Edit, Delete, Activate, Deactivate.

| Field | Required | Note |
|---|---|---|
| Type | Yes | Delivery to an address or pickup from a location |
| Name (KA), Code | Yes | The code uses Latin letters and cannot be changed later |
| General fee | No | Used when the location has no rate of its own |
| Free from | No | Counted after discounts; empty means never |
| Delivery time and unit | No | Hours, days or business days |
| Minimum and maximum order | No | Outside these the method is unavailable |
| Payment methods | No | Empty means all |
| Where it is available | No | Empty means everywhere delivery is available |
| Location rates | No | Own fee, time, "No free delivery here" |

The most precise rate applies: district, then city, region, country and finally the general fee.

**Impact:** a new fee applies to later orders.

**Restriction:** the last active method cannot be turned off; an active method cannot be deleted - turn it off first.

## 16. Pickup locations
**Where:** Commerce → Pickup locations. **Permission:** Pickup locations: View, Create, Edit, Delete, Activate, Deactivate.

| Field | Required | Note |
|---|---|---|
| Name (KA), Address (KA) | Yes | EN is optional |
| City, Working hours, Phone, Email | No | The shopper sees them at checkout |
| Instructions for the customer | No | For example which document to bring |

**Impact:** shoppers see pickup when three things are true: the Store pickup feature is on, there is an active pickup method and an active location.

## 17. Payment method configuration
![Payment methods](images/admin-en/payment-methods.webp)

**Where:** Commerce → Payment methods. **Permission:** Payment methods: View, Edit, Activate, Deactivate.

| Method | How it works |
|---|---|
| Card | The shopper pays on the bank page; the panel never sees card data |
| On delivery | The money is paid on receipt |
| Bank transfer | The shopper sees your instructions; you confirm the money by hand |

You can change the name, description, instructions, banks, delivery methods, minimum and maximum amount and order. Only the name (KA) is required.

> Put the account number and recipient in the bank transfer instructions. Check every digit before you turn the method on.

**Restriction:** a method that is not set up on the server cannot be turned on: the panel shows the reason. Bank keys are never entered in the panel.

## 18. Transactions
![Transactions](images/admin-en/transactions.webp)

**Where:** Commerce → Transactions. **Permission:** Transactions: View, Export (CSV, XLSX), Manual confirmation, Refresh bank status, Resolve exceptions.

Every payment attempt is a separate row.

| Action | When | How |
|---|---|---|
| Confirm the payment | You have seen the transfer in the bank | Enter the basis (statement number, date) and your password |
| Check with the bank | A shopper says they paid by card | One button; the answer comes from the bank |
| Close the exception | A late, duplicate or different amount | Solve it first, then write the decision |

> Confirm a transfer only when the money is really on the account. A picture sent by the customer is not enough.

**Result:** after confirmation the order is paid, the customer gets an email and the order can be processed.

**Restriction:** card payments and payments on delivery cannot be confirmed by hand. Closing an exception does not refund money.

## 19. Orders and status transitions
![Order list](images/admin-en/orders.webp)

**Where:** Commerce → Orders. **Permission:** Orders: View, View details, one permission for every status, Cancel, Add notes.

![Order details](images/admin-en/order.webp)

| Status | Meaning | Next |
|---|---|---|
| Pending | New order | Processing |
| Processing | Items are being collected | Ready or Shipped |
| Ready | Packed; for pickup the customer can come | Shipped; for pickup Completed |
| Shipped | With the courier | Completed |
| Completed | The customer has it | Return |
| Cancelled | The order is closed | None |

1. Open the order and check the items, address and payment.
2. Press the button of the next status. Add a note if needed.
3. To cancel, press Cancel the order. For a shipped order state whether the goods came back to the warehouse.

**Result:** the customer is notified. Stock is released on cancellation. An order paid on delivery counts as paid when it is completed.

**Restriction:** an unpaid card or transfer order is not processed. A status does not go back. A completed order cannot be cancelled: use [23. Return requests](#23-return-requests). Cancelling a paid order does not refund it: the mark "Refund needed" appears and you must complete [24. Refund operations](#24-refund-operations).

There are two kinds of notes: internal (staff only) and for the customer. Check which one is selected before you add it.

## 20. Staff order assignment
**Where:** the order details → Assigned to; for several orders tick them in the list. **Permission:** Assign staff; Bulk actions.

1. Choose a staff member and press Assign.
2. After a bulk action you see the result for each order.

**Result:** the list shows who is responsible and can be filtered. An assignment does not change permissions and customers do not see it.

## 21. Delivery tracking
**Where:** the order details → Delivery progress → Edit. **Permission:** Manage shipping details.

| Field | Note |
|---|---|
| Delivery state | Handed to courier, in transit, out for delivery, delivered, failed, returned |
| Courier, Tracking number, Tracking link | The customer sees them on the order page |
| Estimated delivery or ready time | The customer sees it |

All fields are optional. The state can be changed only on a shipped order.

> "Delivered" does not complete the order. Change the status to Completed at the end.

## 22. Order documents
**Where:** the order details → PDF (KA) and PDF (EN); the list → Export CSV. **Permission:** View details; Export (CSV).

- The PDF is an order summary: items, discounts, delivery, payment. It is not a tax document.
- The CSV contains customer data, so it needs its own permission and is recorded in the audit log.

> Keep exported files safe and delete them when you no longer need them.

## 23. Return requests
![Returns and refunds](images/admin-en/returns.webp)

**Where:** Commerce → Returns and refunds → Requests. **Permission:** Returns & exchanges: View, Review, Approve, Reject, Receive and inspect, Restock, Complete.

![Return request](images/admin-en/return.webp)

| Step | What you do |
|---|---|
| Requested → Under review | Start the review; look at the reason and photos |
| Approved | Approve; the customer must send the item back |
| Awaiting the goods → Received | Mark it when the item arrives |
| Inspected | Choose the condition of every item: Sellable, Damaged or No item to restock |
| Finish | Refund the money or create an exchange |

**Result:** the customer is notified at every step. Sellable items are added to stock once, when the inspection is finished.

**Restriction:** rejecting and cancelling need a reason, which the customer sees. The inspection result cannot be changed later. Approval does not refund money.

The list of reasons is on the Reasons tab. A reason in use cannot be deleted - make it inactive. The return period and exclusions: [35. System settings](#35-system-settings).

## 24. Refund operations
**Where:** an order or return request → Refund; the list: Returns and refunds → Refunds. **Permission:** Refunds: View, Create, Confirm completion, Cancel.

1. Choose the payment, items and quantity; add a delivery or other amount if needed. The system shows the maximum.
2. Enter a reason and confirm with your password.
3. If the refund is manual, make the transfer in the bank, then enter the bank operation number in the panel and confirm.

**Result:** after completion the customer is notified and the order shows the refunded amount.

**Restriction:** you cannot refund more than was received. A refund does not change stock. A completed refund cannot be cancelled.

## 25. Exchanges
**Where:** an inspected request → Create the exchange. **Permission:** Create exchange.

1. Search for the new product, choose the variant and quantity.
2. Look at the difference. If the new item costs more, choose how the difference is paid: on delivery or by bank transfer.
3. Confirm with your password.

**Result:** a new order with free delivery is created and stock is reserved. Process it like any other order. If the new item is cheaper, refund the difference.

**Restriction:** the customer cannot cancel the replacement order. Staff cancel it, and the credit is released.

## 26. Notifications
**Where:** the bell in the top bar; Communications → Notifications. **Permission:** you see only the subjects you may view (orders, transactions, returns, stock).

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

Pressing a notification opens the record. Mark as read affects only your own list.

## 27. Notification templates
![Notification templates](images/admin-en/templates.webp)

**Where:** Communications → Notification templates. **Permission:** Notifications: View templates, Edit templates.

1. Choose the event and channel (email or SMS).
2. Edit the subject and text in both languages. Insert a placeholder such as `{{customerName}}` with its button.
3. Look at the preview and save.

**Result:** the new text is used from the next message. Default text restores the standard one; earlier versions are kept.

**Restriction:** an unknown placeholder is refused. Security emails cannot be changed. SMS is not sent until a provider is connected.

## 28. Delivery history
**Where:** Communications → Delivery history. **Permission:** Notifications: Delivery history, Retry sending.

| Status | Meaning |
|---|---|
| Queued | Will be sent soon or is being retried |
| Sent | Accepted by the mail service |
| Captured (test mode) | Test environment, not sent |
| Failed | All attempts are used |
| Skipped | Turned off by the customer or the channel is not available |

For a failed message press Retry; one message can be retried by hand 5 times. Expired codes are never sent again. The filter separates order messages from marketing.

## 29. Customers
**Where:** Customers → Customers. **Permission:** Customers: View, View details, Activate, Deactivate, Export (CSV).

- The list has pages, a search, and filters by status, segment and tag. Orders and their value are shown if you may view orders.
- The details show contacts, addresses and orders (if you may view orders). The full card is described in [42. Customer card, tags and segments](#42-customer-card-tags-and-segments).
- "Deactivate account": the customer can no longer sign in; orders stay.
- The export needs its own permission and is recorded in the audit log.

Staff cannot see or change a customer password: customers reset it themselves.

### 29.1 Reviews
Customers → Reviews. **Permission:** Reviews: View, Approve, Reject, Delete. Only published reviews appear in the store.

## 30. Promotions and promo codes
**Where:** Promotions and content → Promo codes, Campaigns, Bundles. **Permission:** each section has its own: View, Create, Edit, Delete, Activate, Deactivate.

| Promo code field | Required | Note |
|---|---|---|
| Code | Yes | 3-30 characters: A-Z, 0-9, hyphen, underscore |
| Type | Yes | Percentage, fixed amount or free delivery |
| Value | Except free delivery | Percentage or GEL |
| Minimum order, maximum discount | No | |
| Usage limit; limit per customer | No | Empty means unlimited |
| Start, end | No | Tbilisi time |
| Applies without a code | No | The discount is added by itself when the conditions are met |
| Products, categories, brands | No | The discount covers only these items. Empty means all |
| Minimum quantity, first order only | No | |
| Customers, segments | No | Only these customers can use it |
| Can be combined, priority | No | Rules act together only when all of them allow it |

- A **campaign** groups products on the Offers page with a timer. It does not change prices: set the discount on the product.
- A **bundle** is at least 2 products with one percentage. The discount applies when all of them are in the cart.

**Impact:** an active code works at once. One code is used per order. Turning it off does not change confirmed orders.

## 31. Banners
**Where:** Marketing and content → Banners. **Permission:** Banners: View, Create, Edit, Delete, Activate, Deactivate.

| Field | Required | Note |
|---|---|---|
| Title (KA) | Yes | EN is optional |
| Image for desktop | No | 1200×460 recommended |
| Image for phones | No | 800×800; the desktop image is used when empty |
| Button text, link | No | For example `/offers` |
| Start, end, countdown | No | The banner appears and disappears by itself |

**Impact:** the banner appears in the homepage slider when the Hero banners section is on.

## 32. Homepage management
![Homepage sections](images/admin-en/homepage.webp)

**Where:** Marketing and content → Homepage. **Permission:** Homepage: View, Edit, Publish.

1. Add a section or change the title, source, number of items and dates of an existing one.
2. Change the order with the arrows; turn a section off to hide it temporarily.
3. Save the draft, look at Preview and publish.

**Result:** the store changes only when you publish. Restore puts an earlier published version into the draft.

**Restriction:** a section without products is not shown in the store. A manual list has at most 20 products.

## 33. Static page management
![Pages](images/admin-en/pages.webp)

**Where:** Marketing and content → Pages. **Permission:** Pages: View, Create, Edit, Publish, Archive.

| Field | Required | Note |
|---|---|---|
| Title (KA) | Yes | EN is optional |
| Text | No | Headings, lists, links, tables, images |
| Address | Yes | Cannot be changed after publishing |
| Visibility | No | Header, footer, display order |
| Customers accept this page at checkout | No | The version is stored with the order |
| SEO title and description | No | For search engines |

Save draft does not change the store; Publish creates a new version. An old version can be restored to the draft from Versions. Archive removes the page from the store but keeps its text.

> Have the texts of the terms, privacy policy and returns checked by a lawyer.

## 34. FAQ management
**Where:** Marketing and content → FAQ. **Permission:** FAQ: View, Create, Edit, Delete, Activate, Deactivate.

The question (KA) and answer (KA) are required. Category, translation and display order are optional; questions of one category are shown together. **Result:** an active question appears in the store at once.

## 35. System settings
![System settings](images/admin-en/settings.webp)

**Where:** Administration → System settings. **Permission:** Store settings: View and a separate permission for each tab.

| Tab | What you change | Impact |
|---|---|---|
| Contact | Top bar, phone, email, address, hours, social networks | Shown in the store |
| Store | Name, description, logo, browser icon, support contact, default language | The store and emails |
| Ordering | Minimum amount, maximum quantity, payment deadlines, preselected delivery, customer cancellation, cart without an account, comment, confirmation text | Later orders |
| Returns | Period in days, stage, exchange, excluded products and categories | The rule is stored with each new order |
| Features | Wishlist, reviews, promo codes, comparison, pickup, returns, notifications | A feature that is off disappears from the store, its data stays |
| Maintenance | Message, start, end | The store closes temporarily; the panel keeps working |
| Messages | Attempts, pause, messages per minute, how long in-app notifications are kept | All email and SMS |
| Customers | After how many days a customer counts as inactive | Segments and the customer card |
| CRM and marketing | External delivery, channels, abandoned cart, product alerts, message limit per customer | Everything is off until you turn it on |
| Changes | Who changed what and when | View only |

The card payment deadline is 15-1440 minutes, the bank transfer deadline 1-720 hours. After it the order is cancelled and stock is released.

**Restriction:** if someone else changed the settings meanwhile, the panel warns you and the page must be refreshed. Passwords and keys are not managed here.

## 36. Staff management
![Staff](images/admin-en/staff.webp)

**Where:** Administration → Staff. **Permission:** Staff: View and a separate permission for each action; all of them concern security.

1. "Add staff member": first name, email, temporary password, role.
2. Give the temporary password to the person in a safe way. They change it at the first sign-in and turn on 2FA.

| Action | Result |
|---|---|
| Change role | New permissions apply at once |
| Deactivate | Access ends at once; the account stays |
| Reset password | A new temporary password; all sessions end |
| Reset 2FA | A one-time code for 24 hours; the person turns 2FA on again |
| End sessions | Signed out on every device |
| Delete | Permanent; audit entries stay |

> Before you reset 2FA, make sure the request really comes from that person: call them or meet them.

**Restriction:** only an administrator can add staff and assign roles. You cannot change your own role or status. The last active administrator cannot be deactivated.

## 37. Roles and permissions
![Roles and permissions](images/admin-en/roles.webp)

**Where:** Administration → Roles and permissions. **Permission:** View needs "Roles & permissions: View"; only an administrator can change roles.

1. Press add and enter the role name (required) and description.
2. Tick the permissions by section. A related permission such as View is ticked automatically.
3. Save; for sensitive permissions enter your password.

**Result:** the change applies at once to everyone with the role.

**Restriction:** the administrator role is protected and cannot be changed. A role that someone has cannot be deleted. Existing roles do not receive new permissions automatically.

> Give only the permissions needed for the job.

## 38. Audit log
![Audit log](images/admin-en/audit.webp)

**Where:** Administration → Audit log. **Permission:** Audit log: View, View details, Export.

It shows the staff member, time, action, object, result, and the previous and new values. Filter by staff member, section, result and date.

**Restriction:** entries cannot be changed or deleted. The export needs its own permission and is itself recorded.

## 39. Common errors

| Message or problem | Reason | What to do |
|---|---|---|
| A section or button is missing | You do not have the permission | Ask an administrator |
| The code is incorrect | The phone clock is wrong or the code was already used | Turn on automatic time, wait for the next code |
| Too many requests | Many attempts in a short time | Wait 15 minutes |
| Changed by someone else meanwhile | Two people edit the same record | Refresh the page and repeat |
| An order cannot be processed | The payment is not confirmed | [18. Transactions](#18-transactions) |
| A data migration is needed | The new configuration is not active yet | Contact the system administrator |
| An image does not upload | Format or size | JPG, PNG, WebP, GIF, AVIF up to 12 MB |
| An image or category cannot be deleted | It is in use | Remove the use, archive it or make it inactive |
| A customer did not get an email | Wrong address or a sending error | Look at the delivery history |

## 40. Frequently asked questions

**Why is a new product not in the store?** Check that "Visible in the store" is on and that the category and all its parents are active.

**How do I change an item or address in a confirmed order?** The content of an order cannot be changed. Cancel it and agree with the customer on a new one.

**A customer paid twice. What do I do?** The second payment is marked "Needs a decision" in Transactions. Refund the extra amount and close the exception.

**Why is stock reserved?** There is an order waiting for payment. Stock is released at the deadline.

**How do I close the store temporarily?** [35. System settings](#35-system-settings) → Maintenance.

**Where can I see who changed a price?** In the audit log, in the details of the action.

**Can I make a role inactive instead of deleting it?** Yes. Staff with that role lose access until it is active again.

## 41. Analytics
**Where:** Analytics. **Permission:** Analytics: a separate permission for each group of reports, and Export.

1. Choose the period and, if you like, the comparison. The period stays in the address, so you can send the link.
2. Open a tab: Overview, Sales, Orders, Products, Categories, Brands, Customers, Payments, Delivery, Returns or Reports.
3. Press a table heading to sort. "Table" shows the figures of a chart.
4. To save the report press CSV or XLSX (Excel).

| Figure | How it is calculated |
|---|---|
| Orders and their value | Orders created in the period, by the day of the order |
| Net sales | Goods sold after discounts, less refunded goods |
| Average order | Value of paid orders divided by their number |
| Refunds | Completed refunds by the day of completion |

**Restriction:** the panel does not know the purchase cost of a product, so it shows no margin or profit. Customer names appear only if you may view customers. A file has at most 20,000 rows, and every export is recorded in the audit log.

All formulas: [Business management release](../technical/Arigato_Business_Release_EN.md#21-definitions).

## 42. Customer card, tags and segments
**Where:** Customers → Customers → open a customer; Customers → Segments and tags. **Permission:** CRM: View, Full customer profile, tags, segments and notes.

The card shows purchases, tags, segments, marketing consent, returns, personal offers and recent messages. You see only the parts you have permission for.

- A **tag** is a label you give by hand, for example "VIP". In the customer list you can select several customers and assign a tag to all of them; the panel first shows how many will change.
- A **segment** by conditions is filled by itself, for example "at least 3 purchases". A manual list changes only by hand. Press Preview to see the number of customers before you save.
- An **internal note** is visible to staff only. You can edit only your own note; the previous text stays in its history.

**Restriction:** a tag or segment that is in use cannot be deleted; make it inactive. The customer never sees tags, segments and notes, but still write politely and do not enter card numbers, passwords or health information.

## 43. Marketing
**Where:** Customers → Marketing. **Permission:** Marketing: a separate permission for each action.

Marketing messages go only to customers who chose both the channel and the topic themselves. Staff cannot give consent for a customer.

**Impact:** all channels and automations are off at first. An administrator turns them on in [35. System settings](#35-system-settings). Email and SMS must also be allowed on the server.

### 43.1 Personal offers
1. Open Personal offers and press New offer.
2. Enter the name, discount, conditions and period, and choose customers or segments.
3. Save. The customer sees the offer under My offers.

An offer that was used cannot be deleted; turn it off.

### 43.2 Campaigns
1. Press New campaign, choose the channel, audience and text in both languages, and save the draft.
2. Check the number of recipients and how many customers are skipped for lack of consent.
3. Send now or choose a time. The panel asks you to confirm.

| Action | Result |
|---|---|
| Pause | Sending stops; Resume continues with the remaining customers |
| Cancel campaign | Messages still in the queue are not sent |
| Archive | A finished campaign leaves the list, the results stay |

**Restriction:** a message that was sent cannot be recalled. If the number of customers changed after the preview, the panel asks you to look again.

### 43.3 Abandoned carts and product alerts
A customer who agreed gets a reminder when a cart is left without an order. Reminders stop after an order, or when the cart changes or is emptied. Product alerts are requested by customers on the product page: when an item is back in stock or its price falls.

## 44. System health
**Where:** Administration → System health. **Permission:** System: View health.

The page shows the state of the database, background jobs, messages, payments and the server. It only shows information: nothing can be changed here and no passwords or keys are displayed. If a job or the message queue has a warning, send the page to the system administrator.
