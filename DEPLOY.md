# Putting MealFlow online

MealFlow runs on three free services:

| Part | Service | What it hosts |
| --- | --- | --- |
| Database | **TiDB Cloud Starter** | MySQL-compatible database (free tier) |
| API | **Render** | The Express server in `server/` |
| Website | **Vercel** | The React app in `client/` |

Do the steps in this order: the database first, then Render, then Vercel, and last one change on Render.
Each step is done in the browser. You need the GitHub account that owns this repository.

> Why TiDB and not plain MySQL? Aiven's free tier and PlanetScale's free tier no longer include MySQL.
> TiDB Cloud Starter speaks the MySQL protocol, and every migration and all the API tests pass on TiDB 8.5 over SSL.

---

## 1. Database: TiDB Cloud

1. Go to <https://tidbcloud.com> and sign up (Google or GitHub login works).
2. Create a cluster: choose **Starter** (free). For the region, pick **AWS Singapore (ap-southeast-1)** if it is listed, because the Render server also runs in Singapore. Name it `mealflow`.
3. When it is ready, click **Connect**. In the dialog:
   - Connection type: **Public**
   - Connect with: **General** (or **Prisma**)
   - Click **Generate password** and copy it now (it is shown only once).
4. From the dialog, note the **HOST**, **PORT** (4000) and **USERNAME** (it looks like `abc123xyz.root`).
5. Build your connection string. Replace the three placeholders and keep `?sslaccept=strict` at the end:

   ```
   mysql://USERNAME:PASSWORD@HOST:4000/mealflow?sslaccept=strict
   ```

   If the password contains `#`, `@`, `%`, `/` or `:`, encode it first in PowerShell and use the output instead:

   ```powershell
   node -e "console.log(encodeURIComponent(process.argv[1]))" 'YOUR_PASSWORD'
   ```

   You don't need to create the `mealflow` database yourself. The first deploy creates it.

Keep this string private. It is the key to all your data.

## 2. API: Render

1. Go to <https://render.com> and sign up with **GitHub**.
2. Click **New** > **Blueprint**, connect your GitHub if asked, and pick the **Canteen-Manager** repository.
   Render reads `render.yaml` from the repository and shows a service called **mealflow-api**.
3. Render asks for the values marked secret. Fill in:

   | Key | Value |
   | --- | --- |
   | `DATABASE_URL` | The connection string from step 1.5 |
   | `CLIENT_URL` | `http://localhost:5173` for now. You change it in step 4 |
   | `ADMIN_EMAIL` | The email you will log in with |
   | `ADMIN_PASSWORD` | A strong password, at least 8 characters (12 or more is better) |

   `JWT_SECRET` is generated for you. `NODE_ENV`, `NODE_VERSION` and the others are already set.
4. Click **Deploy Blueprint**. The first build takes a few minutes. It installs the packages, creates every table in TiDB and creates your admin login.
5. When the status shows **Live**, copy the service address at the top of the page, for example `https://mealflow-api.onrender.com`.
   Open `https://YOUR-RENDER-ADDRESS/api/health` in a browser. You should see `"status":"ok","database":"connected"`.

If the build fails, open **Logs**. The most common causes are a typo in `DATABASE_URL` or a password that wasn't encoded.

## 3. Website: Vercel

1. Go to <https://vercel.com> and sign up with **GitHub**.
2. Click **Add New** > **Project** and **Import** the **Canteen-Manager** repository.
3. Before deploying, set:
   - **Root Directory**: click **Edit** and choose `client`
   - **Framework Preset**: Vite (detected automatically)
   - **Environment Variables**: add `VITE_API_URL` with the value `https://YOUR-RENDER-ADDRESS/api` (your Render address from step 2.5, plus `/api`)
4. Click **Deploy**. When it finishes, copy the site address, for example `https://canteen-manager.vercel.app`.

## 4. Allow the website to call the API

1. In Render, open **mealflow-api** > **Environment**.
2. Change `CLIENT_URL` to your Vercel address from step 3.4, with no `/` at the end. Click **Save, rebuild, and deploy**.
3. When it is Live again, open your Vercel address, log in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`, and fill in **Settings** first (canteen name, address, GSTIN, payment details). They are printed on every invoice.

## Things to know

- **The free server sleeps.** After 15 minutes with no visits, Render stops the API. The next visit wakes it, which takes about a minute. The login page wakes it as soon as it opens, and if a request still fails, wait a moment and try again. Render's paid Starter plan removes the sleep.
- **Regular orders need the server awake.** Each day's scheduled orders are created when the server wakes, so open MealFlow once each day. A day on which nobody opens it is not filled in later by itself.
- **Updating:** `prisma migrate deploy` runs on each deploy. Before an update that changes the database, take a backup, because migrations can't be undone automatically.
- **Updates deploy themselves.** When you merge a pull request into `main`, Render and Vercel both redeploy. New database migrations are applied by Render's build automatically.
- **Changing `VITE_API_URL`** only takes effect after a new deploy on Vercel (**Deployments** > **...** > **Redeploy**), because Vite builds it into the site.
- **The admin login** is created only once. Later deploys leave it unchanged, and you may delete `ADMIN_PASSWORD` from Render's environment after the first deploy.
- **Backups:** before you rely on this for real money, check the backup options for your cluster in the TiDB Cloud console, and download important invoice PDFs.

## Running the tests on your PC

The API tests use a separate database that they delete and re-create every run. Your real `mealflow` data is never touched.

1. Add this line to `server\.env`, with your local MySQL password (the database name must contain `test`):

   ```
   TEST_DATABASE_URL="mysql://root:YOUR_MYSQL_ROOT_PASSWORD@localhost:3306/mealflow_test"
   ```

2. Run:

   ```powershell
   cd C:\Dev\Canteen_Manager\server
   npm test
   ```

   It creates `mealflow_test`, applies the migrations and runs 33 checks: login and lockout, companies, menu, orders and price snapshots, invoices and GST, payments (including two at once), the ledger, PDFs, reports, the dashboard and settings. The last lines should say `# pass 33` and `# fail 0`.
