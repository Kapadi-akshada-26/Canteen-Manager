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
| `npm test` | Run the 74 API tests against a throw-away `TEST_DATABASE_URL` database (see DEPLOY.md) |

## API

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | No | API and database status |
| POST | `/api/auth/login` | No | `{ email, password }` → `{ token, admin }`. 10 failed tries per email and IP lock it for 15 minutes |
| GET | `/api/auth/me` | Bearer | Current admin |
| POST | `/api/auth/logout` | Bearer | Client then deletes its token |
| GET / POST | `/api/companies` | Bearer | List (`search`, `status`) / add |
| GET / PUT / DELETE | `/api/companies/:id` | Bearer | Details with order stats / edit / delete (only if never used) |
| PATCH | `/api/companies/:id/status` | Bearer | `{ isActive }` |
| GET / POST | `/api/food-items` | Bearer | List (`search`, `category`, `status`) / add |
| PUT / DELETE | `/api/food-items/:id` | Bearer | Edit (new price applies to new orders only) / delete (only if never used) |
| GET | `/api/menu-images/:key` | No | A menu item's photo (JPEG). Sent as `image` (data URL, or `null` to remove) when adding or editing an item |
| PATCH | `/api/food-items/:id/status` | Bearer | `{ isActive }` |
| GET / POST | `/api/orders` | Bearer | List (`companyId`, `status`, `deliveryStatus`, `mealSession`, `billed`, `date`, `week`, `month`, `from`, `to`, `search`, `page`) / create |
| GET / PUT / DELETE | `/api/orders/:id` | Bearer | Delete (only pending or cancelled, not billed) / details with change history / edit (not when billed or cancelled; needs a `reason` once confirmed) |
| PATCH | `/api/orders/:id/status` | Bearer | `{ status, reason }`, blocked once billed |
| PATCH | `/api/orders/:id/delivery` | Bearer | `{ deliveryStatus: "UNDELIVERED" or "PENDING", reason }` |
| GET / POST | `/api/schedules` | Bearer | List (`companyId`, `status`) / add a recurring schedule |
| PUT | `/api/schedules/:id` | Bearer | Edit (orders already created don't change) |
| PATCH | `/api/schedules/:id/status` | Bearer | `{ status }`: ACTIVE, PAUSED or CANCELLED |
| POST | `/api/schedules/generate` | Bearer | `{ date, companyId? }` creates the scheduled orders of one date. Safe to repeat |
| GET / POST | `/api/closures` | Bearer | List (`from`) / add a holiday or closed date |
| DELETE | `/api/closures/:id` | Bearer | Remove a holiday or closed date |
| GET | `/api/companies/:id/history` | Bearer | Orders by day with items, changes and invoice, plus invoices and payments (`date`, or `from` and `to`) |
| GET | `/api/invoices/preview` | Bearer | What an invoice would contain (`companyId`, `periodStart`, `periodEnd`, `gstEnabled`, `gstRate`, `discountType`, `discountValue`) |
| GET / POST | `/api/invoices` | Bearer | List (`companyId`, `status`, `open`, `from`, `to`) / generate |
| GET / DELETE | `/api/invoices/:id` | Bearer | Details / delete (only without payments; orders become unbilled) |
| PUT | `/api/invoices/:id/discount` | Bearer | `{ discountType: "PERCENT" or "AMOUNT", discountValue, reason }`. Never below what is already paid |
| GET / POST | `/api/customers` | Bearer | Credit (Udhari) customers with what each owes. Filters: `search`, `status` |
| GET / PUT / DELETE | `/api/customers/:id` | Bearer | GET returns the full history with a running balance |
| PATCH | `/api/customers/:id/status` | Bearer | `{ isActive }` |
| POST | `/api/customers/:id/purchases` | Bearer | `{ purchaseDate, items: [{ foodItemId, quantity } or { name, price, quantity }], notes }` |
| POST | `/api/customers/:id/payments` | Bearer | `{ paymentDate, amount, method, notes }` |
| DELETE | `/api/customers/purchases/:id`, `/api/customers/payments/:id` | Bearer | Moves a wrong entry to the recycle bin |
| GET / PUT | `/api/companies/:id/rates` | Bearer | The company's own prices. `{ rates: [{ foodItemId, price }] }`, `price: null` = menu price |
| GET / POST | `/api/daily-sheet` | Bearer | One day for all companies. GET `?date=`; POST `{ date, entries: [{ companyId, mealSession, requestedDeliveryTime, items }] }` |
| PUT | `/api/daily-sheet/columns` | Bearer | What each sheet column stands for: `{ columns: [{ name, foodItemId, mealSession }] }` |
| POST | `/api/daily-sheet/read` | Bearer | Reads an uploaded `.xlsx` file (the file itself is the body). Saves nothing |
| GET | `/api/daily-sheet/excel` | Bearer | The day's sheet as an Excel file (`?date=`) |
| POST | `/api/daily-sheet/deliver` | Bearer | `{ date }`. Marks all open orders of the day delivered |
| GET / POST | `/api/payments` | Bearer | List (`companyId`, `invoiceId`, `method`, `from`, `to`) / record, for one invoice (`invoiceId`) or split over several (`allocations`) |
| DELETE | `/api/payments/:id` | Bearer | Remove a payment entered by mistake |
| POST | `/api/recycle-bin/unlock` | Bearer | `{ password }` → `{ token }` for 15 minutes, sent as `X-Recycle-Bin-Token` |
| GET | `/api/recycle-bin` | Bearer + bin token | Deleted records (`type`, `page`) |
| POST | `/api/recycle-bin/:id/restore` | Bearer + bin token | Put a record back, or say why not |
| GET | `/api/companies/:id/ledger` | Bearer | Opening balance, invoices and payments with running balance |
| GET | `/api/companies/:id/payables` | Bearer | Open invoices and opening balance still due |
| GET | `/api/invoices/:id/pdf` | Bearer | Download the invoice PDF (A4), or the small receipt-printer bill with `?size=80mm` |
| GET | `/api/export` | Bearer | All data as one Excel file |
| GET / PUT | `/api/settings` | Bearer | Canteen details printed on invoices |
| GET | `/api/dashboard` | Bearer | Today's and this month's figures, 30-day sales, dues, recent transactions |
| GET | `/api/reports` | Bearer | Sales by day/week/month, company revenue, top items, outstanding, collections (`from`, `to`, `groupBy`) |

"Sales" in the dashboard and reports means delivered orders by order date, before discounts and GST. "Today" is worked out in India time (IST).

Order status changes: Pending → Confirmed / Delivered / Cancelled; Confirmed → Pending / Delivered / Cancelled; Delivered → Confirmed (undo); Cancelled → Pending (restore).

Delivery status is separate: Pending, Delivered, Undelivered or Cancelled. Only delivered orders can be billed.

## Database design

See `server/prisma/schema.prisma`. Key rules:

- **Price snapshot:** each order item stores the item name and unit price at order time, so menu price changes never change old orders or bills.
- **No double billing:** an order has a single `invoiceId`. Once set, the order is billed and locked against edits and cancellation.
- **Invoices** take only delivered orders in the period that are not billed yet. A late delivery can go on a second invoice for the same period without double billing.
- **Prices**: an order line uses the company's own rate, or the menu price if it has none, and keeps that price for good. Changing a rate affects new orders only.
- **Daily sheet**: each company and meal on it is one normal order. Saving again changes that order, so nothing is entered twice. Billed meals are locked.
- **Profit** = sales minus the item's cost price, before discounts and GST. Each order line keeps the cost it had when entered; orders from before that use the first cost entered.
- **Credit customers** have no bills. What they owe is the old balance plus purchases minus payments, worked out each time. Below zero means paid in advance. Their purchases count in sales and profit.
- **Discounts** are a percentage or an amount, taken off the subtotal before GST. A company's usual percentage is filled in on each new invoice, and an invoice's discount can be changed later.
- **GST is optional per invoice** (checkbox and rate), split equally into CGST and SGST.
- **Payments** are divided over invoices by `PaymentAllocation` rows, usually just one (partial payments allowed, never more than what is due, enforced in one SQL statement so two payments at once can't overpay). An allocation without an invoice settles the opening balance.
- **Company ledger:** balance = opening balance + invoice totals − payments.
- **Billing cycle per company** (daily, weekly or monthly) pre-selects the invoice period.
- **Order history:** every change to an order writes an `OrderChange` row with who, when, why, what changed and a full copy of the order, so the order as first confirmed is never lost.
- **Recurring schedules** create normal pending orders. A unique key on schedule and date means a date is never created twice, and an existing order is never overwritten. The server creates today's orders at startup and checks every 5 minutes while it runs. It does not fill in past days by itself.
- **Recycle bin:** a deleted order, invoice, payment, company or menu item is copied in full to `DeletedRecord` (with who, when and an optional `reason`) and then removed, so no total can include it. Restoring puts it back under its old number, and is refused if it would overpay an invoice, bill an order twice or change what was billed.
- **Closed dates** stop schedules, but orders can still be added by hand.
- **Traceable bills:** invoice lines are grouped by meal, item and price, and the invoice lists the orders behind them.
- **Money** is `DECIMAL(12,2)`. Order and billing dates are `DATE`.
- **Categories** are a fixed enum: Breakfast, Tea, Lunch, Evening Snacks, Others. An order's **meal session** is separate; orders from before it existed show "Other".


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
