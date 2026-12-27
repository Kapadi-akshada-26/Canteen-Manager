# MealFlow

Corporate canteen management and automated billing. Phase 1 covers corporate customers only.

```
Canteen-Manager/
├── server/   Express 5 API, Prisma 7 + MySQL 8, JWT auth, Zod validation
└── client/   React 19 + Vite, Tailwind CSS 4, shadcn/ui, React Router, Axios
```

## Local setup (Windows PowerShell)

Requirements: Node.js 20.19 or newer, MySQL 8 running as the `MySQL80` service, and a database named `mealflow`.

```powershell
# 1. Server dependencies (also generates the Prisma client)
cd C:\Dev\Canteen_Manager\server
npm install
Copy-Item .env.example .env
notepad .env     # set DATABASE_URL, JWT_SECRET and ADMIN_* values

# 2. Create the tables and the admin login
npx prisma migrate dev
npx prisma db seed

# 3. Start the API (http://localhost:5000)
npm run dev
```

In a second PowerShell window:

```powershell
cd C:\Dev\Canteen_Manager\client
npm install
npm run dev      # http://localhost:5173
```

In development the client forwards `/api` requests to the server, so no extra configuration is needed.

## Server scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the API and restart on file changes |
| `npm start` | Start the API (production) |
| `npm run db:migrate` | Apply migrations / create one after editing `prisma/schema.prisma` |
| `npx prisma generate` | Rebuild the Prisma client. Run after every migrate (Prisma 7 no longer does it automatically) |
| `npm run db:deploy` | Apply existing migrations (production) |
| `npm run db:seed` | Create the admin from `ADMIN_*` in `.env` (skips if it exists) |
| `npm run db:studio` | Browse the database in Prisma Studio |
| `npm test` | Run the 32 API tests against a throw-away `TEST_DATABASE_URL` database (see DEPLOY.md) |

## API

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | No | API and database status |
| POST | `/api/auth/login` | No | `{ email, password }` → `{ token, admin }`. 10 failed tries per email and IP lock it for 15 minutes |
| GET | `/api/auth/me` | Bearer | Current admin |
| POST | `/api/auth/logout` | Bearer | Client then deletes its token |
| GET / POST | `/api/companies` | Bearer | List (`search`, `status`) / add |
| GET / PUT | `/api/companies/:id` | Bearer | Details with order stats / edit |
| PATCH | `/api/companies/:id/status` | Bearer | `{ isActive }` |
| GET / POST | `/api/food-items` | Bearer | List (`search`, `category`, `status`) / add |
| PUT | `/api/food-items/:id` | Bearer | Edit (new price applies to new orders only) |
| PATCH | `/api/food-items/:id/status` | Bearer | `{ isActive }` |
| GET / POST | `/api/orders` | Bearer | List (`companyId`, `status`, `billed`, `from`, `to`, `search`, `page`) / create |
| GET / PUT | `/api/orders/:id` | Bearer | Details / edit (not when billed or cancelled) |
| PATCH | `/api/orders/:id/status` | Bearer | `{ status }`, blocked once billed |
| GET | `/api/invoices/preview` | Bearer | What an invoice would contain (`companyId`, `periodStart`, `periodEnd`, `gstEnabled`, `gstRate`) |
| GET / POST | `/api/invoices` | Bearer | List (`companyId`, `status`, `open`, `from`, `to`) / generate |
| GET / DELETE | `/api/invoices/:id` | Bearer | Details / delete (only without payments; orders become unbilled) |
| GET / POST | `/api/payments` | Bearer | List (`companyId`, `invoiceId`, `method`, `from`, `to`) / record |
| DELETE | `/api/payments/:id` | Bearer | Remove a payment entered by mistake |
| GET | `/api/companies/:id/ledger` | Bearer | Opening balance, invoices and payments with running balance |
| GET | `/api/companies/:id/payables` | Bearer | Open invoices and opening balance still due |
| GET | `/api/invoices/:id/pdf` | Bearer | Download the invoice PDF (A4), or the small receipt-printer bill with `?size=80mm` |
| GET / PUT | `/api/settings` | Bearer | Canteen details printed on invoices |
| GET | `/api/dashboard` | Bearer | Today's and this month's figures, 30-day sales, dues, recent transactions |
| GET | `/api/reports` | Bearer | Sales by day/week/month, company revenue, top items, outstanding, collections (`from`, `to`, `groupBy`) |

"Sales" in the dashboard and reports means delivered orders by order date, before GST. "Today" is worked out in India time (IST).

Order status changes: Pending → Confirmed / Delivered / Cancelled; Confirmed → Pending / Delivered / Cancelled; Delivered → Confirmed (undo); Cancelled → Pending (restore).

## Database design

See `server/prisma/schema.prisma`. Key rules:

- **Price snapshot:** each order item stores the item name and unit price at order time, so menu price changes never change old orders or bills.
- **No double billing:** an order has a single `invoiceId`. Once set, the order is billed and locked against edits and cancellation.
- **Invoices** take only delivered orders in the period that are not billed yet. A late delivery can go on a second invoice for the same period without double billing.
- **GST is optional per invoice** (checkbox and rate), split equally into CGST and SGST.
- **Payments** are made against a specific invoice (partial payments allowed, never more than what is due, enforced in one SQL statement so two payments at once can't overpay). A payment without an invoice settles the opening balance.
- **Company ledger:** balance = opening balance + invoice totals − payments.
- **Billing cycle per company** (daily, weekly or monthly) pre-selects the invoice period.
- **Money** is `DECIMAL(12,2)`. Order and billing dates are `DATE`.
- **Categories** are a fixed enum: Breakfast, Tea, Lunch, Evening Snacks, Others.


## Progress

- [x] Milestone 1: environment and project setup
- [x] Milestone 2: backend foundation (server, env validation, Prisma schema, auth, error handling)
- [x] Milestone 3: frontend foundation (layout, sidebar, login, protected routes)
- [x] Milestone 4: companies, menu, orders
- [x] Milestone 5: billing, ledger, payments
- [x] Milestone 6: PDF invoices, dashboard, reports
- [x] Milestone 7: automated tests and deployment setup

## Deployment

See [DEPLOY.md](DEPLOY.md) for putting MealFlow online with TiDB Cloud (database), Render (API, using `render.yaml`) and Vercel (website).
