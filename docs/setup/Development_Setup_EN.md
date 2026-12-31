# Development setup on a new computer

| Document version | Last updated | Language |
|---|---|---|
| 1.1 | 2026-12-31 | English ([ქართული](Development_Setup_KA.md)) |

These steps are for Windows and PowerShell. On macOS and Linux the `npm` and `git` commands are the same.

> The real `backend/.env` points to the shared development database. A backend started with it works with shared data: it saves every change you make, creates missing indexes and runs background jobs. If an email provider is configured, it also sends queued emails. For experiments and testing, use the [isolated environment](#8-isolated-test-environment).

## 1. What you need

| Program | Version | Check |
|---|---|---|
| Node.js | 20.19 or newer, below 25. This release was checked with 24.18.1 | `node --version` |
| npm | Comes with Node.js. This release was checked with 12.0.2 | `npm --version` |
| Git | Any current version | `git --version` |

- Install Node.js 24 LTS from [nodejs.org](https://nodejs.org/en/download). Open a new PowerShell window after the installation.
- The isolated environment downloads MongoDB 8.0.17 at its first start and keeps it in your user folder. Leave about 2 GB free on the system drive.
- If PowerShell refuses to run `npm`, use `npm.cmd` instead.

## 2. Clone the arigato branch

```powershell
git clone --branch arigato https://github.com/LukaKakhniashvili/Arigato.git
cd Arigato
git status
```

`git status` must show `On branch arigato`. Work continues on this branch; `main` and `develop` stay as they are.

## 3. Install the dependencies

`npm ci` installs exactly the versions from the lock files.

```powershell
cd backend; npm ci; cd ..
cd frontend; npm ci; cd ..
cd admin-frontend; npm ci; cd ..
cd testing; npm ci; npm run browser:install; cd ..
```

`browser:install` downloads the Chromium that the browser tests use. The programs themselves do not need it.

## 4. Restore the configuration files

Copy the three real files from the old computer to the same places. They are not in Git.

| File | Example with all variables |
|---|---|
| `backend/.env` | [backend/.env.example](../../backend/.env.example) |
| `frontend/.env` | [frontend/.env.example](../../frontend/.env.example) |
| `admin-frontend/.env` | [admin-frontend/.env.example](../../admin-frontend/.env.example) |

Check that Git ignores them. The command must print all three names:

```powershell
git check-ignore backend/.env frontend/.env admin-frontend/.env
```

- Keep `JWT_SECRET`, `STAFF_JWT_SECRET`, `STAFF_MFA_ENCRYPTION_KEY` and `APP_ACCESS_CODE_HASH` as they are. With another `STAFF_MFA_ENCRYPTION_KEY`, nobody on the staff can sign in with their authenticator.
- No new variable is required for this release. `BOG_CALLBACK_PUBLIC_KEY` is optional.
- MongoDB Atlas accepts connections only from allowed addresses. If the backend cannot connect, add the IP address of the new computer in Atlas under Network Access.
- Send the files only over a protected channel, never through Git, chat or email.

## 5. Start the backend

```powershell
cd backend
npm run dev
```

The API opens at `http://localhost:5000`. Open `http://localhost:5000/api/health` to check it.

The shared database has the commerce configuration already, but not the business migration (analytics, CRM, marketing). The backend works without it; the migration is a separate approved step.

## 6. Start the store

In a second PowerShell window:

```powershell
cd frontend
npm run dev
```

The store opens at `http://localhost:5173`.

## 7. Start the administration panel

In a third PowerShell window:

```powershell
cd admin-frontend
npm run dev
```

The panel opens at `http://localhost:5174`. Sign in with your own staff account and authenticator code.

## 8. Isolated test environment

One command starts everything: a temporary database with invented data, the API, the store, the panel and the mailbox.

```powershell
cd testing
npm start
```

Wait for the line that starts with `READY`. The first start takes longer because it downloads MongoDB.

| What | Address |
|---|---|
| Store | `http://127.0.0.1:5183` |
| Panel | `http://127.0.0.1:5184` |
| Mailbox | `http://127.0.0.1:5101` |
| API | `http://127.0.0.1:5100/api` |

- It does not read the `.env` files and uses its own ports, so it can run next to the normal servers.
- It can open only the temporary database on this computer. Any other address stops the start, even if a real connection string is set. `npm run test:isolation` checks this.
- `Ctrl+C` stops it, and all data disappears. The next start creates it again.

| Account | Role |
|---|---|
| `admin@arigato.test`, `admin2@arigato.test`, `operator@arigato.test` | Administrator |
| `manager@arigato.test` | Manager |
| `stock@arigato.test` | Warehouse |
| `viewer@arigato.test` | Inventory, view only |
| `content@arigato.test` | Content |
| `filters@arigato.test` | Attributes and filters |
| `analyst@arigato.test`, `crm@arigato.test`, `marketing@arigato.test` | Analyst, CRM, Marketing |
| `sample1@arigato.test` ... `sample20@arigato.test` | Customers with a year of invented orders |
| `customer@arigato.test`, `nino@arigato.test`, `giorgi@arigato.test` | Customers |

The password is printed in the terminal and on the mailbox page. It works only in this environment. At the first sign-in a staff account sets up two-factor authentication with any authenticator app.

Sample files for the import page are in [testing/samples](../../testing/samples).

## 9. Test mailbox and SMS

- No email is sent. Every message, including confirmation codes, appears at `http://127.0.0.1:5101`; the page refreshes itself.
- No SMS is sent. The phone code is always `000000`.
- Three buttons on the mailbox page simulate time: they expire trusted devices, expire unpaid card orders, or run the marketing jobs (abandoned carts, product alerts, campaigns).
- A fourth button turns the access code of the store and the panel on or off, as on the shared DEV environment. It is off at the start; the page shows the local code.

## 10. Sandbox payments

1. In the isolated store, add a product to the cart and choose card payment at checkout.
2. The sandbox page opens instead of a bank page. Choose the result: paid, declined or cancelled.
3. The order and the transaction in the panel show the result. Refunds of sandbox payments also complete without a bank.

No bank is contacted and no card data is needed. The sandbox is switched off when `NODE_ENV=production`.

## 11. Backend tests

```powershell
cd backend
npm test                            # all tests
node --test test/returns.test.js    # one file
```

The tests use their own temporary databases and do not read `backend/.env`.

## 12. Browser tests

```powershell
cd testing
npm test                                  # everything
node browser/run.cjs admin-pages          # one group
```

If the isolated environment is not running, the command starts it and stops it at the end.

| Group | What it checks |
|---|---|
| `store-pages`, `admin-pages` | Every page in both languages and on narrow and wide screens |
| `admin-english` | No Georgian interface text is left in the English panel |
| `admin-roles` | Limited roles see only their sections |
| `store-flows` | Checkout, sandbox payment, return, account |
| `business-flows` | Consent, product alerts, offers, analytics, customer card, segments, campaigns, new roles |
| `admin-flows` | Orders, refunds, returns, exchange, content, media, settings |

The scenarios change data. Before running `store-flows`, `admin-flows` or `business-flows` again, restart the environment.

## 13. Production builds

```powershell
cd frontend; npm run build; cd ..
cd admin-frontend; npm run build; cd ..
```

The result is written to `dist`, which is not in Git.

## 14. Continuing the work

1. `git pull` on `arigato` before you start.
2. Try changes in the isolated environment first.
3. Before a commit, run the backend tests, the browser tests and both builds.
4. Add every new interface text in both languages. New server messages go to [serverMessages.js](../../admin-frontend/src/utils/serverMessages.js) and, if shoppers see them, to [en.js](../../frontend/src/i18n/en.js).
5. `git push origin arigato`, without force.

A push does not change the shared database. Migrations and the Render deployment are separate approved steps: [release document](../technical/Arigato_Commerce_Core_Release_EN.md).

## 15. If something does not work

| Sign | Reason | What to do |
|---|---|---|
| `Port 5100 is in use` | Another copy of the environment is running | Stop it with `Ctrl+C` in its window |
| `Run "npm ci" in ... first` | Dependencies are missing | Repeat [step 3](#3-install-the-dependencies) |
| The browser tests do not find Chromium | It is not installed | `npm run browser:install` in `testing` |
| MongoDB is not downloaded | No internet connection or a closed firewall | Allow `fastdl.mongodb.org` and start again |
| The backend cannot connect to Atlas | The new IP address is not allowed | Atlas → Network Access |
| CORS error | The page is open at another address or port | Use the addresses from this document |

More: [technical documentation](../technical/Arigato_Technical_Documentation_EN.md).
