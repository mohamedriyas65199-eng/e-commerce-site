# Northlane — E-Commerce Web Application

A basic online store with product management and order tracking, built by **Mohamed Riyas A**.
Original demo branding and products (bags, watches, shoes, electronics, home, fitness).

- **Frontend:** HTML, CSS, vanilla JavaScript (no build step)
- **Backend:** Django + Django REST Framework, token authentication, role-based access (Admin/User)
- **Database:** SQLite locally, PostgreSQL in production (Neon or Supabase)
- **Payments:** Cash on Delivery + clearly-labelled **test-mode** UPI/Card (no real money)

## Features
- Public product catalog (12 seeded demo products), search, category filter, sort, product detail popup
- Cart with quantity controls, totals, free shipping above ₹999 (else ₹79)
- Register/login/logout; checkout requires login (name, phone, address, city, pincode)
- Orders with price snapshot, stock decrement and stock validation
- My Orders with tracking timeline: Placed → Confirmed → Shipped → Delivered, plus cancel (restores stock)
- Admin dashboard (admin role only): stats (products, orders, revenue, customers, low stock),
  product add/edit/delete, all orders with customer details, order-status updates, customers list
- Normal users get **403** on every admin API; users only ever see their own orders

## Run locally (Windows)
Open the extracted `ecommerce-store` folder in VS Code, then in the terminal:

```powershell
py -m venv venv
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
venv\Scripts\activate
pip install -r backend\requirements.txt
cd backend
py manage.py migrate
py manage.py seed_products
py manage.py runserver
```

In a **second terminal**:

```powershell
cd frontend
py -m http.server 5500
```

Open http://127.0.0.1:5500 — the catalog loads without login. Register to check out.

### Create your admin account (local)
Option A — interactive:
```powershell
cd backend
py manage.py createsuperuser
```
Option B — environment variables (same method used on Render):
```powershell
$env:ADMIN_USERNAME="mohamed"; $env:ADMIN_EMAIL="you@example.com"; $env:ADMIN_PASSWORD="choose-a-strong-password"
py manage.py seed_admin
```
Then log in on the storefront with that username — the **Admin** tab appears.
Never hardcode the password in code and never share it in chat.

## Push to GitHub
1. Create a public repo named `ecommerce-store` (do **not** tick "Add a README").
2. Click "uploading an existing file".
3. Upload everything **inside** the `ecommerce-store` folder:
   `backend`, `frontend`, `README.md`, `SUBMISSION.md`, `render.yaml`, `.gitignore`, `.env.example`
4. Do **not** upload `venv`, `.env`, or `backend\db.sqlite3`.
5. Commit. Repo root must show `backend/`, `frontend/`, `render.yaml`.

## Deploy free (₹0): Neon/Supabase → Render → Netlify

### 1. Database (Neon or Supabase PostgreSQL)
- **Neon:** neon.tech → sign up with GitHub → Create project `ecommerce-store` → **Connect** → copy the connection string.
- **Supabase:** supabase.com → New project → set a database password → **Connect** → copy the
  **Session pooler / Direct** connection string (`postgresql://...`).
- ⚠️ The connection string contains your database password. Paste it **only** into Render.
  Never send it in chat. If it ever leaks, reset the database password immediately.

### 2. Backend (Render manual Web Service — not Blueprint)
Render free plan allows only one free Render database, so the database stays on Neon/Supabase.

1. dashboard.render.com → **New + → Web Service** → select `ecommerce-store` repo → Connect.
   (If the repo is not listed: Configure GitHub → tick `ecommerce-store` → Save → refresh.)
2. Settings:
   ```text
   Name: ecommerce-store-api
   Branch: main
   Root Directory: backend
   Runtime: Python
   Build Command: bash build.sh
   Start Command: gunicorn config.wsgi:application --bind 0.0.0.0:$PORT
   Instance Type: Free
   ```
   `build.sh` installs packages, migrates, seeds the 12 demo products, and seeds the admin
   from env vars (all idempotent — safe on every deploy; existing stock is not overwritten).
3. Environment Variables (KEY = VALUE, one row each):
   ```text
   DATABASE_URL = paste your Neon/Supabase connection string here yourself
   DEBUG = False
   ALLOWED_HOSTS = .onrender.com,localhost,127.0.0.1
   CORS_ALLOWED_ORIGINS = http://127.0.0.1:5500
   SECRET_KEY = click Generate on that row
   ADMIN_USERNAME = mohamed
   ADMIN_EMAIL = your email
   ADMIN_PASSWORD = choose a strong password, type it only in Render
   ```
4. **Deploy Web Service**, wait for **Live**. Copy the backend URL,
   e.g. `https://ecommerce-store-api-xxxx.onrender.com`.
   Check: opening `<backend-url>/api/products/` returns the product list as JSON.

### 3. Point the frontend at the backend
On GitHub: `frontend/js/config.js` → Edit → replace all code with:
```javascript
const API_BASE_URL = "https://your-render-url.onrender.com";
```
Commit changes.

### 4. Frontend (Netlify)
1. app.netlify.com → **Add new site → Import an existing project → GitHub** → select `ecommerce-store`.
2. Build settings:
   ```text
   Branch: main
   Base directory: leave empty
   Build command: leave empty
   Publish directory: frontend
   ```
3. Deploy. Copy the Netlify URL.

### 5. Allow the frontend in CORS
Render → your service → **Environment** → edit `CORS_ALLOWED_ORIGINS` to:
```text
https://your-site.netlify.app,http://127.0.0.1:5500
```
(no trailing slash) → Save → wait for Live again.

### 6. Test checklist
- [ ] Catalog loads without login; search, category, sort work
- [ ] Add to cart, change quantity, totals + shipping correct
- [ ] Register, check out with COD and with Test UPI (transaction ID shown)
- [ ] My Orders shows the order with tracking; cancel restores stock
- [ ] Log in as admin: stats, orders, customers visible; update an order to Shipped
- [ ] Admin adds/edits a product; it appears in the shop
- [ ] Normal user has no Admin tab

Note: free Render backends sleep — first load can take 30–60 seconds. That is normal.

## Honest limitations
- **Test payments only.** Real UPI/card payments need a payment gateway account
  (Razorpay/Stripe) with KYC, plus secret keys stored only in Render env vars — never in chat or GitHub.
- Product images are coloured initial tiles (no external images), by design for a demo.
- Cart is stored in the browser (`localStorage`); login token also in `localStorage`.
- No email/SMS notifications, no password-reset flow, no coupons.
- Stock is reserved at checkout; there is no payment-failure rollback because test payments always succeed.
